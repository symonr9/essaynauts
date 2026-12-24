import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/server/db/library";
import { fold } from "@/server/db/query";
import { book, bookTag, edition, importLink, tag } from "@/server/db/schema";
import { tagKey } from "@/features/library/shared/library";
import type { App } from "@/server/platform/app";
import { type Medium, wordsFor } from "@/features/library/shared/media";
import type { ParsedRow } from "../shared/cells";
import {
  type Additions,
  type Candidate,
  type FieldChange,
  type FieldName,
  type FieldValue,
  type Incoming,
  MAX_BOOK_TAGS,
  mediumOf,
  type Proposal,
  type Target,
} from "../shared/imports";

type Book = typeof book.$inferSelect;
type Link = typeof importLink.$inferSelect;
type Values = Partial<Record<FieldName, FieldValue>>;

export const readValues = (json: string): Values => JSON.parse(json) as Values;

/** Two records of the same work: equal title and author, whatever the case, accents or spacing. */
const plain = (words: string) => fold(words).replace(/\s+/g, " ").trim();
const workKey = (title: string, author: string) => `${plain(title)}|${plain(author)}`;
/**
 * Anything but a book goes by its title alone here, because files often name no creator. `isSameWork` then looks at the
 * year.
 */
const keyOf = (medium: Medium, title: string, author: string) =>
  medium === "book" ? workKey(title, author) : `${medium}:${plain(title)}`;

/** Whether two films, shows or games with one title are one work. Null when nothing settles it. */
function isSameWork(
  medium: Medium,
  a: { author: string; firstYear?: number | null },
  b: { author: string; firstYear?: number | null },
): boolean | null {
  // A remake has the title of the first film and another year.
  if (a.firstYear && b.firstYear) {
    if (a.firstYear === b.firstYear) return true;
    // Sources can disagree by a year about when a show began.
    if (medium !== "show" || Math.abs(a.firstYear - b.firstYear) > 1) return false;
  }
  return a.author && plain(a.author) === plain(b.author) ? true : null;
}

/** More than this many rows or matches for one title is a damaged file, and comparing them all would be slow. */
const MAX_SAME_WORK = 20;

/** An ISBN-10 and the ISBN-13 made from it name the same edition. */
export function isbnKey(isbn: string): string {
  if (isbn.length === 13) return isbn;
  const digits = `978${isbn.slice(0, 9)}`;
  const sum = [...digits].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return `${digits}${(10 - (sum % 10)) % 10}`;
}

/** Everything needed to recognize a book, read once for a whole file or batch. */
export class LibraryIndex {
  readonly books = new Map<string, Book>();
  readonly links = new Map<string, Link>();
  readonly linksOf = new Map<string, Link[]>();
  readonly tagsOf = new Map<string, Set<string>>();
  private readonly works = new Map<string, Book[]>();
  private readonly isbns = new Map<string, Set<string>>();
  private readonly editionsOf = new Map<string, Set<string>>();

  constructor(app: App, db: Db) {
    for (const row of db.select().from(book).where(eq(book.ownerId, app.ownerId)).all()) this.addBook(row);
    for (const row of db.select().from(edition).where(eq(edition.ownerId, app.ownerId)).all()) {
      this.addEdition(row.bookId, row.isbn);
    }
    for (const row of db.select().from(importLink).where(eq(importLink.ownerId, app.ownerId)).all()) {
      this.links.set(row.sourceKey, row);
      this.linksOf.set(row.bookId, [...(this.linksOf.get(row.bookId) ?? []), row]);
    }
    for (const row of db
      .select({ id: bookTag.itemId, key: tag.key })
      .from(bookTag)
      .innerJoin(tag, eq(bookTag.tagId, tag.id))
      .innerJoin(book, eq(bookTag.itemId, book.id))
      .where(eq(book.ownerId, app.ownerId))
      .all()) {
      this.tagsOf.set(row.id, (this.tagsOf.get(row.id) ?? new Set<string>()).add(row.key));
    }
  }

  addBook(row: Book) {
    this.books.set(row.id, row);
    const key = keyOf(row.medium, row.title, row.author);
    const same = this.works.get(key);
    if (same) same.push(row);
    else this.works.set(key, [row]);
  }

  addEdition(bookId: string, isbn: string | null) {
    if (!isbn) return;
    const key = isbnKey(isbn);
    this.isbns.set(key, (this.isbns.get(key) ?? new Set()).add(bookId));
    this.editionsOf.set(bookId, (this.editionsOf.get(bookId) ?? new Set()).add(key));
  }

  withIsbn(incoming: Incoming): Book[] {
    if (mediumOf(incoming) !== "book") return [];
    const keys = [incoming.isbn, incoming.otherIsbn].filter((isbn) => isbn !== null).map(isbnKey);
    const ids = new Set(keys.flatMap((key) => [...(this.isbns.get(key) ?? [])]));
    return [...ids].map((id) => this.books.get(id)!);
  }

  withWork(incoming: Incoming): Book[] {
    const medium = mediumOf(incoming);
    const same = this.works.get(keyOf(medium, incoming.title, incoming.author)) ?? [];
    if (medium === "book") return same;
    const found: Book[] = [];
    for (const row of same) {
      if (isSameWork(medium, incoming, row) !== false) found.push(row);
      if (found.length > MAX_SAME_WORK) break;
    }
    return found;
  }

  /** True when the book has a known edition and it is not this one. */
  hasOtherEdition(bookId: string, incoming: Incoming): boolean {
    const known = this.editionsOf.get(bookId);
    return known !== undefined && incoming.isbn !== null && !known.has(isbnKey(incoming.isbn));
  }
}

/** What earlier files brought beside the values that are compared. */
export const broughtBy = (link: Link): Partial<Additions> => JSON.parse(link.applied) as Partial<Additions>;

/**
 * Tags and a first year that a row brings to a book that is there. What any earlier file already brought is left alone,
 * in case the reader removed it since.
 */
export function additions(
  incoming: Incoming,
  current: Book,
  links: Link[],
  has: ReadonlySet<string>,
): Additions {
  const earlier = links.map(broughtBy);
  const before = new Set(earlier.flatMap(({ tags }) => (tags ?? []).map(tagKey)));
  const firstYear = incoming.firstYear ?? null;
  // Once a file has brought a year, an empty field means that the reader emptied it.
  const isNew = current.firstYear === null && !earlier.some((one) => one.firstYear);
  return {
    tags: (incoming.tags ?? [])
      .filter((name) => !before.has(tagKey(name)) && !has.has(tagKey(name)))
      .slice(0, Math.max(0, MAX_BOOK_TAGS - has.size)),
    firstYear: isNew ? firstYear : null,
  };
}
const NOTHING: Additions = { tags: [], firstYear: null };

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
  // Values taken from a file without a date may be newer than this file.
  const unsure = careful || (link !== undefined && !link.exportedOn);
  const consider = (field: FieldName) => {
    const value = incoming[field];
    const local = current[field];
    if (value === null || value === "" || value === local || value === declined[field]) return;
    const last = applied[field];
    if (last === value) return;
    const untouched = last === undefined ? isBlank(field, local) : last === local;
    changes.push({ field, local, incoming: value, ask: unsure || !untouched });
  };
  // Without an earlier import there is no reason to prefer the file's spelling of a title or name.
  if (link) (["title", "author"] as const).forEach(consider);
  // A film file often names no director, so a work can meet a second service without one.
  else if (current.medium !== "book" && !current.author) consider("author");
  (["status", "rating", "finishedOn"] as const).forEach(consider);
  // Essaynauts counts finishes as well, so only a higher number in the file can add anything.
  const { readCount } = incoming;
  const known = [applied.readCount, declined.readCount];
  if (readCount !== null && readCount > current.readCount && !known.includes(readCount)) {
    const lowered = typeof applied.readCount === "number" && current.readCount < applied.readCount;
    changes.push({
      field: "readCount",
      local: current.readCount,
      incoming: readCount,
      ask: unsure || lowered,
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
    return {
      ...bare,
      kind: "hidden",
      bookId: current.id,
      reason: `You hid this ${wordsFor(current.medium).noun}, so it stays hidden.`,
    };
  }
  const link = index.links.get(incoming.sourceKey);
  const changes = compare(incoming, current, link, careful);
  const links = index.linksOf.get(current.id) ?? [];
  const found = additions(incoming, current, links, index.tagsOf.get(current.id) ?? new Set());
  const brings = found.tags.length > 0 || found.firstYear !== null;
  // A file that may be old adds nothing by itself.
  const adds = careful ? NOTHING : found;
  const kind = changes.some((change) => change.ask)
    ? "conflict"
    : changes.length || (link && brings && !careful)
      ? "update"
      : link
        ? "same"
        : "connect";
  const reason =
    careful && brings
      ? `This file may be old, so its shelves and first year are not added to your ${wordsFor(current.medium).noun}.`
      : null;
  return { ...bare, kind, reason, bookId: current.id, changes, adds };
}

/** Whether an earlier row of the file may name the same work. A book is found by its whole key already. */
const mayBeTwin = (one: Incoming, other: Incoming) =>
  mediumOf(one) === "book" || isSameWork(mediumOf(one), one, other) !== false;

/** Whether the service that names this entry already has another one for the work. It lists each work once. */
export const isTakenBy = (sourceKey: string, links: readonly { sourceKey: string }[]) => {
  const service = `${sourceKey.split(":")[0]!}:`;
  return links.some((link) => link.sourceKey !== sourceKey && link.sourceKey.startsWith(service));
};

/** Decide what one row would do. Anything uncertain becomes a question with its candidates. */
function propose(
  row: ParsedRow,
  index: LibraryIndex,
  careful: boolean,
  earlier: Map<string, ParsedRow>,
  /** Earlier rows with this title. */
  titled: readonly ParsedRow[],
  /** Works that other rows of the file already have. */
  claimed: ReadonlySet<string>,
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
          reason: "An earlier row describes it differently. That row is used.",
        };
  }
  const link = index.links.get(incoming.sourceKey);
  if (link) return proposeFor(incoming, index.books.get(link.bookId)!, index, careful);

  const medium = mediumOf(incoming);
  const twin = titled.find((one) => one.incoming && mayBeTwin(incoming, one.incoming));
  const byIsbn = index.withIsbn(incoming);
  const byWork = index.withWork(incoming);
  if (medium !== "book") {
    const same = byWork.filter((row) => isSameWork(medium, incoming, row));
    const isTaken = (id: string) =>
      claimed.has(id) || isTakenBy(incoming.sourceKey, index.linksOf.get(id) ?? []);
    const [only] = same;
    if (only && same.length === 1 && !isTaken(only.id) && !twin) {
      return proposeFor(incoming, only, index, careful);
    }
  }
  if (byIsbn.length === 1 && byWork.some((item) => item.id === byIsbn[0]!.id)) {
    return proposeFor(incoming, byIsbn[0]!, index, careful);
  }
  if (
    medium === "book" &&
    !byIsbn.length &&
    byWork.length === 1 &&
    !index.hasOtherEdition(byWork[0]!.id, incoming)
  ) {
    return proposeFor(incoming, byWork[0]!, index, careful);
  }
  const candidates = [...new Set([...byIsbn, ...byWork])].slice(0, MAX_SAME_WORK).map(inLibrary);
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
    : medium === "book"
      ? "This may be another edition of a book you already have."
      : "It has the same title as another, and nothing here says whether they are the same.";
  return { ...bare, kind: "choose", reason, candidates };
}

export function proposeAll(rows: ParsedRow[], index: LibraryIndex, careful: boolean): Proposal[] {
  const earlier = new Map<string, ParsedRow>();
  /** By title. One row stands for all of its year, and for a book the first row is enough. */
  const titled = new Map<string, Map<number | null, ParsedRow>>();
  const titleOf = (one: Incoming) => keyOf(mediumOf(one), one.title, one.author);
  const joined = new Map<string, number>();
  const claimed = new Set<string>();
  return rows.map((row) => {
    const alike = row.incoming && titled.get(titleOf(row.incoming));
    let proposal = propose(row, index, careful, earlier, alike ? [...alike.values()] : [], claimed);
    if (proposal.bookId) claimed.add(proposal.bookId);
    if (row.incoming && proposal.bookId && !index.links.has(row.incoming.sourceKey)) {
      const count = (joined.get(proposal.bookId) ?? 0) + 1;
      joined.set(proposal.bookId, count);
      if (count > MAX_SAME_WORK) {
        const reason = `More than ${MAX_SAME_WORK} rows name this ${wordsFor(mediumOf(row.incoming)).noun}, so the rest are left out.`;
        proposal = { ...bare, kind: "invalid", reason };
      }
    }
    if (row.incoming && proposal.kind !== "repeat") {
      earlier.set(row.incoming.sourceKey, row);
      const year = mediumOf(row.incoming) === "book" ? null : (row.incoming.firstYear ?? null);
      const years = alike ?? new Map<number | null, ParsedRow>();
      if (!years.has(year)) years.set(year, row);
      titled.set(titleOf(row.incoming), years);
    }
    return proposal;
  });
}

/**
 * Decide again about one row, because the library changed after the preview. Earlier rows that are still waiting can be
 * joined, as in the preview.
 */
export function proposeAgain(
  incoming: Incoming,
  line: number,
  index: LibraryIndex,
  careful: boolean,
  waiting: { line: number; incoming: Incoming; bookId: string | null }[],
): Proposal {
  const keyFor = (one: Incoming) => keyOf(mediumOf(one), one.title, one.author);
  const key = keyFor(incoming);
  const twin = waiting.find(
    (row) => row.line < line && keyFor(row.incoming) === key && mayBeTwin(incoming, row.incoming),
  );
  const titled = twin ? [{ line: twin.line, incoming: twin.incoming, problem: null }] : [];
  const claimed = new Set(waiting.flatMap((row) => (row.line !== line && row.bookId ? [row.bookId] : [])));
  return propose({ incoming, line, problem: null }, index, careful, new Map(), titled, claimed);
}

/** Re-read a row after the reader picked the book it belongs to. Keeps the list so the pick can change. */
export function proposeWithTarget(
  incoming: Incoming,
  before: Proposal,
  target: Target,
  index: LibraryIndex,
  careful: boolean,
  /** The library book that an earlier row of the file belongs to, when it already has one. */
  bookOf: (line: number) => string | null,
): Proposal | null {
  const { candidates, reason } = before;
  if (target === "new") return { ...bare, kind: "choose", candidates, reason };
  const listed = candidates.some((item) =>
    item.in === "file"
      ? "line" in target && item.line === target.line
      : "bookId" in target && item.bookId === target.bookId,
  );
  if (!listed) return null;
  const known = "line" in target ? bookOf(target.line) : target.bookId;
  // The earlier row adds this book, so the values are compared once it is there.
  if (!known) return { ...bare, kind: "choose", candidates, reason };
  const current = index.books.get(known);
  if (!current) return null;
  const { changes, bookId, adds } = proposeFor(incoming, current, index, careful);
  return { kind: "choose", candidates, reason, changes, bookId, adds };
}
