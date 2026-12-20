import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/server/db/library";
import { fold } from "@/server/db/query";
import { book, edition, importLink } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import type { ParsedRow } from "../shared/goodreads";
import type {
  Candidate,
  FieldChange,
  FieldName,
  FieldValue,
  Incoming,
  Proposal,
  Target,
} from "../shared/imports";

type Book = typeof book.$inferSelect;
type Link = typeof importLink.$inferSelect;
type Values = Partial<Record<FieldName, FieldValue>>;

export const readValues = (json: string): Values => JSON.parse(json) as Values;

/** Two records of the same work: equal title and author, whatever the case, accents or spacing. */
const workKey = (title: string, author: string) =>
  `${fold(title).replace(/\s+/g, " ").trim()}|${fold(author).replace(/\s+/g, " ").trim()}`;

/** An ISBN-10 and the ISBN-13 made from it name the same edition. */
function isbnKey(isbn: string): string {
  if (isbn.length === 13) return isbn;
  const digits = `978${isbn.slice(0, 9)}`;
  const sum = [...digits].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return `${digits}${(10 - (sum % 10)) % 10}`;
}

/** Everything needed to recognize a book, read once for a whole file or batch. */
export class LibraryIndex {
  readonly books = new Map<string, Book>();
  readonly links = new Map<string, Link>();
  private readonly works = new Map<string, Book[]>();
  private readonly isbns = new Map<string, string[]>();
  private readonly editionsOf = new Map<string, string[]>();

  constructor(app: App, db: Db) {
    for (const row of db.select().from(book).where(eq(book.ownerId, app.ownerId)).all()) this.addBook(row);
    for (const row of db.select().from(edition).where(eq(edition.ownerId, app.ownerId)).all()) {
      this.addEdition(row.bookId, row.isbn);
    }
    for (const row of db.select().from(importLink).where(eq(importLink.ownerId, app.ownerId)).all()) {
      this.links.set(row.sourceKey, row);
    }
  }

  private addBook(row: Book) {
    this.books.set(row.id, row);
    const key = workKey(row.title, row.author);
    this.works.set(key, [...(this.works.get(key) ?? []), row]);
  }

  private addEdition(bookId: string, isbn: string | null) {
    if (!isbn) return;
    const key = isbnKey(isbn);
    this.isbns.set(key, [...new Set([...(this.isbns.get(key) ?? []), bookId])]);
    this.editionsOf.set(bookId, [...(this.editionsOf.get(bookId) ?? []), key]);
  }

  withIsbn(incoming: Incoming): Book[] {
    const keys = [incoming.isbn, incoming.otherIsbn].filter((isbn) => isbn !== null).map(isbnKey);
    const ids = new Set(keys.flatMap((key) => this.isbns.get(key) ?? []));
    return [...ids].map((id) => this.books.get(id)!);
  }

  withWork(incoming: Incoming): Book[] {
    return this.works.get(workKey(incoming.title, incoming.author)) ?? [];
  }

  /** True when the book has a known edition and it is not this one. */
  hasOtherEdition(bookId: string, incoming: Incoming): boolean {
    const known = this.editionsOf.get(bookId) ?? [];
    return known.length > 0 && incoming.isbn !== null && !known.includes(isbnKey(incoming.isbn));
  }
}

const isBlank = (field: FieldName, value: FieldValue) =>
  value === null ||
  value === "" ||
  (field === "status" && value === "unread") ||
  (field === "readCount" && value === 0);

/**
 * Compare a file's values with the reader's. A value the reader never touched follows the file. A value that changed on
 * both sides waits for a choice. A blank in the file never removes anything.
 */
export function compare(
  incoming: Incoming,
  current: Book,
  link: Link | undefined,
  careful: boolean,
): FieldChange[] {
  const applied = link ? readValues(link.applied) : {};
  const declined = link ? readValues(link.declined) : {};
  const changes: FieldChange[] = [];
  const consider = (field: FieldName) => {
    const value = incoming[field];
    const local = current[field];
    if (value === null || value === "" || value === local || value === declined[field]) return;
    const last = applied[field];
    if (last === value) return;
    const untouched = last === undefined ? isBlank(field, local) : last === local;
    changes.push({ field, local, incoming: value, ask: careful || !untouched });
  };
  // Without an earlier import there is no reason to prefer the file's spelling of a title or name.
  if (link) (["title", "author"] as const).forEach(consider);
  (["status", "rating", "finishedOn"] as const).forEach(consider);
  if ((incoming.readCount ?? 0) > current.readCount) {
    changes.push({
      field: "readCount",
      local: current.readCount,
      incoming: incoming.readCount,
      ask: careful,
    });
  }
  return changes;
}

const bare = { reason: null, bookId: null, candidates: [], changes: [] };
const inLibrary = (row: Book): Candidate => ({
  in: "library",
  bookId: row.id,
  title: row.title,
  author: row.author,
});

/** Compare a row with the book it belongs to. */
export function proposeFor(
  incoming: Incoming,
  current: Book,
  index: LibraryIndex,
  careful: boolean,
): Proposal {
  if (current.hiddenAt) {
    return { ...bare, kind: "hidden", bookId: current.id, reason: "You hid this book, so it stays hidden." };
  }
  const link = index.links.get(incoming.sourceKey);
  const changes = compare(incoming, current, link, careful);
  const kind = changes.some((change) => change.ask)
    ? "conflict"
    : changes.length
      ? "update"
      : link
        ? "same"
        : "connect";
  return { ...bare, kind, bookId: current.id, changes };
}

/** Decide what one row would do. Anything uncertain becomes a question with its candidates. */
function propose(
  row: ParsedRow,
  index: LibraryIndex,
  careful: boolean,
  earlier: Map<string, ParsedRow>,
): Proposal {
  const { incoming } = row;
  if (!incoming) return { ...bare, kind: "invalid", reason: row.problem };
  const same = earlier.get(incoming.sourceKey)?.incoming;
  if (same) {
    return JSON.stringify(same) === JSON.stringify(incoming)
      ? { ...bare, kind: "repeat", reason: "An earlier row says exactly the same." }
      : {
          ...bare,
          kind: "repeat",
          reason: "An earlier row describes this edition differently. That row is used.",
        };
  }
  const link = index.links.get(incoming.sourceKey);
  if (link) return proposeFor(incoming, index.books.get(link.bookId)!, index, careful);

  const byIsbn = index.withIsbn(incoming);
  const byWork = index.withWork(incoming);
  if (byIsbn.length === 1 && byWork.some((item) => item.id === byIsbn[0]!.id)) {
    return proposeFor(incoming, byIsbn[0]!, index, careful);
  }
  if (!byIsbn.length && byWork.length === 1 && !index.hasOtherEdition(byWork[0]!.id, incoming)) {
    return proposeFor(incoming, byWork[0]!, index, careful);
  }
  const twin = earlier.get(`work:${workKey(incoming.title, incoming.author)}`);
  const candidates = [...new Set([...byIsbn, ...byWork])].map(inLibrary);
  if (twin?.incoming) {
    candidates.push({
      in: "file",
      line: twin.line,
      title: twin.incoming.title,
      author: twin.incoming.author,
    });
  }
  if (!candidates.length) return { ...bare, kind: "new" };
  const reason = byIsbn.length
    ? "Its ISBN belongs to a book with a different title or author."
    : "This may be another edition of a book you already have.";
  return { ...bare, kind: "choose", reason, candidates };
}

export function proposeAll(rows: ParsedRow[], index: LibraryIndex, careful: boolean): Proposal[] {
  const earlier = new Map<string, ParsedRow>();
  return rows.map((row) => {
    const proposal = propose(row, index, careful, earlier);
    if (row.incoming && proposal.kind !== "repeat") {
      earlier.set(row.incoming.sourceKey, row);
      const work = `work:${workKey(row.incoming.title, row.incoming.author)}`;
      if (!earlier.has(work)) earlier.set(work, row);
    }
    return proposal;
  });
}

/** Re-read a row after the reader picked the book it belongs to. Keeps the list so the pick can change. */
export function proposeWithTarget(
  incoming: Incoming,
  before: Proposal,
  target: Target,
  index: LibraryIndex,
  careful: boolean,
): Proposal | null {
  const { candidates, reason } = before;
  if (target === "new") return { ...bare, kind: "choose", candidates, reason };
  if ("line" in target) {
    const known = candidates.some((item) => item.in === "file" && item.line === target.line);
    return known ? { ...bare, kind: "choose", candidates, reason } : null;
  }
  const current = index.books.get(target.bookId);
  if (!current || !candidates.some((item) => item.in === "library" && item.bookId === current.id))
    return null;
  const { changes, bookId } = proposeFor(incoming, current, index, careful);
  return { kind: "choose", candidates, reason, changes, bookId };
}
