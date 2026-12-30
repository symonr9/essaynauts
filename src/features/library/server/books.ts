import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "@/server/db/library";
import {
  book,
  edition,
  essay,
  essayBook,
  essayCitation,
  importLink,
  milestone,
  note,
  noteBook,
  planet,
} from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { contains, pageOf, readCursor } from "@/server/db/query";
import type {
  Book,
  bookChange,
  bookInput,
  BookPage,
  BookSummary,
  DiscoveryPage,
  editionChange,
  editionInput,
  newEditionInput,
  Sort,
} from "../shared/library";
import { readCrop } from "../shared/cover-crop";
import { checkFacts, formOf, hasPage, type Medium, readFacts, writeFacts } from "../shared/media";
import { showPresetWorld } from "@/features/worlds/server/settle";
import { readSeries, type WorldKind } from "@/features/worlds/shared/worlds";
import { attachTag, hasTag, tagsOf } from "./tags";

type Row = typeof book.$inferSelect;
type Status = Row["status"];
const PAGE_SIZE = 50;

export const own = (app: App, id: string) => and(eq(book.id, id), eq(book.ownerId, app.ownerId));

export function findBook(app: App, db: Db, id: string): Row {
  const row = db.select().from(book).where(own(app, id)).get();
  if (!row) throw notFound("work");
  return row;
}

/** The service behind a search result, for the audit record. */
const sourceOf = (key: string) => (key.startsWith("/") ? "open_library" : key.split(":")[0]!);

const newSeed = () => randomBytes(16).toString("hex");

/** Record a first start or finish that this status proves. Returns how many were new. */
export function recordMilestones(
  app: App,
  tx: Db,
  bookId: string,
  status: Status,
  source: "reader" | "import",
): number {
  const earned =
    status === "unread"
      ? []
      : status === "finished"
        ? (["started", "finished"] as const)
        : (["started"] as const);
  const now = app.timestamp();
  let added = 0;
  for (const kind of earned) {
    added += tx
      .insert(milestone)
      .values({
        id: randomUUID(),
        ownerId: app.ownerId,
        bookId,
        kind,
        seed: newSeed(),
        source,
        createdAt: now,
        // The reader is looking at this book, so nothing waits to be revealed.
        revealedAt: source === "reader" ? now : null,
      })
      .onConflictDoNothing()
      .run().changes;
  }
  return added;
}

/** Give a work its one world, unless it has one. Returns how many were new. */
function addWorld(app: App, tx: Db, bookId: string, source: "reader" | "import"): number {
  const now = app.timestamp();
  return tx
    .insert(planet)
    .values({
      id: randomUUID(),
      ownerId: app.ownerId,
      bookId,
      seed: newSeed(),
      createdAt: now,
      revealedAt: source === "reader" ? now : null,
    })
    .onConflictDoNothing()
    .run().changes;
}

/** Links pile up unread, so an article earns its world by being started. Anything else has one from the beginning. */
const hasWorld = (medium: Medium, status: Status) => medium !== "article" || status !== "unread";

/** Add a book with its first edition, and its one world unless that waits. */
export function insertBook(
  app: App,
  tx: Db,
  values: Partial<Row> & { title: string; author: string },
  details: z.output<typeof editionInput>,
  source: "reader" | "import",
): { bookId: string; editionId: string; gained: number } {
  const now = app.timestamp();
  const { id: bookId = randomUUID() } = values;
  const editionId = randomUUID();
  const status = values.status ?? "unread";
  tx.insert(book)
    .values({
      ...readSeries(values.title),
      ...values,
      id: bookId,
      ownerId: app.ownerId,
      preferredEditionId: editionId,
      readCount: values.readCount || (status === "finished" ? 1 : 0),
      createdAt: now,
      updatedAt: now,
    })
    .run();
  tx.insert(edition)
    .values({ ...details, id: editionId, ownerId: app.ownerId, bookId, createdAt: now })
    .run();
  const worlds = hasWorld(values.medium ?? "book", status) ? addWorld(app, tx, bookId, source) : 0;
  return { bookId, editionId, gained: worlds + recordMilestones(app, tx, bookId, status, source) };
}

export async function createBook(app: App, input: z.output<typeof bookInput>): Promise<Book> {
  const { edition: details, tags, series, seriesPlace, facts, ...values } = input;
  // Without a series, the title may still name one.
  const place = series ? { series, seriesPlace } : {};
  const id = values.id ?? randomUUID();
  await app.write((tx) => {
    if (tx.select({ id: book.id }).from(book).where(own(app, id)).get()) return;
    const stored = writeFacts(checkFacts(values.medium, facts) ?? {});
    insertBook(app, tx, { ...values, ...place, facts: stored, id }, details, "reader");
    for (const name of tags) attachTag(app, tx, "books", id, name);
    if (values.lookupKey) app.audit(tx, `book.added_from_${sourceOf(values.lookupKey)}`, id);
  });
  return getBook(app, id);
}

/** A place in it, another version, an import or a search result only makes sense for what the work is now. */
function isMediumFixed(app: App, db: Db, row: Row): boolean {
  if (row.lookupKey) return true;
  const used = db
    .select({
      notes: sql<number>`exists (select 1 from ${note} where ${note.bookId} = ${row.id})
        or exists (select 1 from ${noteBook} where ${noteBook.bookId} = ${row.id} and ${noteBook.part} <> '')`,
      links: sql<number>`exists (select 1 from ${importLink} where ${importLink.bookId} = ${row.id})`,
      editions: sql<number>`(select count(*) from ${edition} where ${edition.bookId} = ${row.id})`,
    })
    .from(book)
    .where(own(app, row.id))
    .get()!;
  return Boolean(used.notes) || Boolean(used.links) || used.editions > 1;
}

export function getBook(app: App, id: string): Book {
  const row = findBook(app, app.db, id);
  const editions = app.db
    .select({
      id: edition.id,
      isbn: edition.isbn,
      binding: edition.binding,
      publisher: edition.publisher,
      year: edition.year,
      pages: edition.pages,
      language: edition.language,
      contents: edition.contents,
      // Two entries of a file can name the same edition.
      source: sql<
        string | null
      >`(select min(${importLink.sourceKey}) from ${importLink} where ${importLink.editionId} = "edition"."id")`,
    })
    .from(edition)
    .where(eq(edition.bookId, id))
    .orderBy(asc(edition.createdAt), asc(edition.id))
    .all();
  const earned = app.db.select().from(milestone).where(eq(milestone.bookId, id)).all();
  const world = app.db.select().from(planet).where(eq(planet.bookId, id)).get();
  const essays = app.db
    .select({ id: essay.id, title: essay.title })
    .from(essay)
    .where(
      and(
        eq(essay.ownerId, app.ownerId),
        isNull(essay.trashedAt),
        or(
          sql`exists (select 1 from ${essayBook} where ${essayBook.essayId} = ${essay.id} and ${essayBook.bookId} = ${id})`,
          sql`exists (select 1 from ${essayCitation} where ${essayCitation.essayId} = ${essay.id} and ${essayCitation.bookId} = ${id} and ${essayCitation.used})`,
        ),
      ),
    )
    .orderBy(desc(essay.modifiedAt))
    .limit(PAGE_SIZE)
    .all();
  return {
    id: row.id,
    medium: row.medium,
    form: formOf(row.medium, readFacts(row.medium, row.facts)),
    facts: readFacts(row.medium, row.facts),
    mediumFixed: isMediumFixed(app, app.db, row),
    revision: row.revision,
    title: row.title,
    author: row.author,
    status: row.status,
    rating: row.rating,
    startedOn: row.startedOn,
    finishedOn: row.finishedOn,
    readCount: row.readCount,
    genre: row.genre,
    series: row.series,
    seriesPlace: row.seriesPlace,
    firstYear: row.firstYear,
    description: row.description,
    reflection: row.reflection,
    preferredEditionId: row.preferredEditionId,
    cover: row.coverFile,
    coverCrop: readCrop(row.coverCrop),
    lookupKey: row.lookupKey,
    url: row.url,
    hidden: row.hiddenAt !== null,
    editions: editions.map(({ source, ...item }) => ({
      ...item,
      goodreadsId: source?.startsWith("id:") ? source.slice(3) : null,
    })),
    tags: tagsOf(app, "books", id),
    discoveries: {
      planetRevealed: Boolean(world?.revealedAt),
      started: earned.some((item) => item.kind === "started"),
      finished: earned.some((item) => item.kind === "finished"),
    },
    essays,
  };
}

/** Works without a date come last, whichever way the list goes. "~" sorts after every year. */
const finishedKey = (down: boolean) => sql`coalesce(${book.finishedOn}, ${down ? "" : "~"})`;
const finishedYear = sql<string>`substr(${book.finishedOn}, 1, 4)`;

const ORDER: Record<Exclude<Sort, "finished">, { by: SQL; down: boolean }> = {
  recent: { by: sql`${book.updatedAt}`, down: true },
  added: { by: sql`${book.createdAt}`, down: true },
  title: { by: sql`fold(${book.title})`, down: false },
  author: { by: sql`fold(${book.author})`, down: false },
  rating: { by: sql`coalesce(${book.rating}, 0)`, down: true },
};

export interface BookQuery {
  search: string;
  status: Status | null;
  tagId: string | null;
  sort: Sort;
  down?: boolean;
  hidden: boolean;
  /** Systems are books in a series and anthologies. Every other book is a planet of its own. */
  kind?: WorldKind;
  medium?: Medium | null;
  /** One kind of talk. */
  form?: string | null;
  /** Four digits. Finds every work finished that year, however exact its date is. */
  year?: string | null;
  /** Leave out one work, when the reader looks for another copy of it. */
  except?: string | null;
  after: string | null;
  /** Fewer than a page, for a short list. */
  limit?: number;
}

const summaryColumns = {
  id: book.id,
  medium: book.medium,
  facts: book.facts,
  title: book.title,
  author: book.author,
  status: book.status,
  rating: book.rating,
  finishedOn: book.finishedOn,
  cover: book.coverFile,
  coverCrop: book.coverCrop,
};

/** A list names the kind of a talk and leaves its other details out. */
const summaryOf = <T extends Pick<Row, "medium" | "facts" | "coverCrop">>({ facts, ...row }: T) => ({
  ...row,
  coverCrop: readCrop(row.coverCrop),
  form: formOf(row.medium, readFacts(row.medium, facts)),
});

/** What a list shows of these books, in the order given. */
export function summariesOf(app: App, ids: string[]): BookSummary[] {
  if (!ids.length) return [];
  const rows = app.db
    .select(summaryColumns)
    .from(book)
    .where(and(eq(book.ownerId, app.ownerId), inArray(book.id, ids)))
    .all()
    .map(summaryOf);
  return ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
}

export function listBooks(app: App, query: BookQuery): BookPage {
  const order = query.sort === "finished" ? null : ORDER[query.sort];
  const down = query.down ?? order?.down ?? true;
  const by = order?.by ?? finishedKey(down);
  const isSystem = sql`(${book.series} is not null or exists (select 1 from ${edition} where ${edition.id} = ${book.preferredEditionId} and ${edition.contents} is not null))`;
  const matching = and(
    eq(book.ownerId, app.ownerId),
    { all: undefined, system: isSystem, planet: sql`not ${isSystem}` }[query.kind ?? "all"],
    query.hidden ? isNotNull(book.hiddenAt) : isNull(book.hiddenAt),
    query.status ? eq(book.status, query.status) : undefined,
    query.medium ? eq(book.medium, query.medium) : undefined,
    query.medium === "talk" && query.form
      ? sql`case when json_valid(${book.facts}) then json_extract(${book.facts}, '$.kind') end = ${query.form}`
      : undefined,
    query.year ? eq(finishedYear, query.year) : undefined,
    query.except ? ne(book.id, query.except) : undefined,
    query.tagId ? hasTag("books", book.id, query.tagId) : undefined,
    query.search
      ? or(
          contains(book.title, query.search),
          contains(book.author, query.search),
          contains(sql`coalesce(${book.series}, '')`, query.search),
          sql`exists (select 1 from ${edition} where ${edition.bookId} = ${book.id} and ${edition.isbn} = ${query.search.replace(/[\s-]/g, "").toUpperCase()})`,
        )
      : undefined,
  );
  const size = query.limit ?? PAGE_SIZE;
  const rows = app.db
    .select({ ...summaryColumns, key: by })
    .from(book)
    .where(and(matching, readCursor(query.after, by, book.id, down)))
    .orderBy(down ? desc(by) : asc(by), down ? desc(book.id) : asc(book.id))
    .limit(size + 1)
    .all();
  const { items, next } = pageOf(rows, size);
  const { total } = app.db
    .select({ total: sql<number>`count(*)` })
    .from(book)
    .where(matching)
    .get()!;
  return { books: items.map(summaryOf), next, total };
}

/** The years the reader finished something in, newest first. */
export const finishedYears = (app: App): { years: string[] } => ({
  years: app.db
    .selectDistinct({ year: finishedYear })
    .from(book)
    .where(and(eq(book.ownerId, app.ownerId), isNull(book.hiddenAt), isNotNull(book.finishedOn)))
    .orderBy(desc(finishedYear))
    .all()
    .map(({ year }) => year),
});

export const stale = () =>
  new AppError("stale_revision", 409, "This was changed in another tab. Reload to see the latest version.");

export async function changeBook(app: App, id: string, input: z.output<typeof bookChange>): Promise<Book> {
  await app.write((tx) => {
    const current = findBook(app, tx, id);
    const { baseRevision, facts, ...changes } = input;
    if (current.revision !== baseRevision) throw stale();
    if (changes.preferredEditionId) {
      const mine = tx
        .select()
        .from(edition)
        .where(and(eq(edition.id, changes.preferredEditionId), eq(edition.bookId, id)))
        .get();
      if (!mine) throw notFound("edition");
    }
    const kind = changes.medium ?? current.medium;
    const isOther = kind !== current.medium;
    if (isOther && isMediumFixed(app, tx, current)) {
      throw new AppError(
        "medium_fixed",
        409,
        "You can’t change the type, because this already has quotes, versions or details from a search or import.",
      );
    }
    const checked = facts && checkFacts(kind, facts);
    if (checked === null)
      throw new AppError(
        "invalid_input",
        400,
        "Something in these details isn’t right. Check them and try again.",
      );
    if (changes.url && !hasPage(kind)) {
      throw new AppError("invalid_input", 400, "Only articles and talks can have a web address.");
    }
    if (isOther && kind !== "book") {
      // Only a book has these. The one edition is all there is, or the medium could not change.
      tx.update(edition)
        .set({ isbn: null, pages: null, contents: null, publisher: null })
        .where(eq(edition.bookId, id))
        .run();
    }
    const isOngoing =
      kind === "show" || formOf(kind, checked ?? readFacts(current.medium, current.facts)) === "podcast";
    const finishing =
      changes.status === "finished" &&
      current.status !== "finished" &&
      // A show returns to Watching for each new season, and so does a podcast. Catching up is not another time.
      (!isOngoing || current.readCount === 0);
    const renamed =
      (changes.title ?? current.title) !== current.title ||
      (changes.author ?? current.author) !== current.author;
    // Two films can share a title and a director, so for these the year tells them apart.
    const redated =
      kind !== "book" && changes.firstYear !== undefined && changes.firstYear !== current.firstYear;
    tx.update(book)
      .set({
        ...changes,
        // Research names what is in one book. Another title or author may be another book.
        ...(renamed || redated || isOther ? { research: null } : {}),
        ...(hasPage(kind) ? {} : { url: null }),
        ...(checked ? { facts: writeFacts(checked) } : isOther ? { facts: null } : {}),
        readCount: changes.readCount ?? current.readCount + (finishing ? 1 : 0),
        revision: current.revision + 1,
        updatedAt: app.timestamp(),
      })
      .where(own(app, id))
      .run();
    if (hasWorld(kind, changes.status ?? current.status)) addWorld(app, tx, id, "reader");
    if (changes.status) recordMilestones(app, tx, id, changes.status, "reader");
  });
  return getBook(app, id);
}

/** Hide a book or bring it back. Its Notes, essays and discoveries stay as they are. */
export async function setHidden(app: App, id: string, hidden: boolean): Promise<Book> {
  await app.write((tx) => {
    const current = findBook(app, tx, id);
    tx.update(book)
      .set({
        hiddenAt: hidden ? (current.hiddenAt ?? app.timestamp()) : null,
        revision: current.revision + 1,
      })
      .where(own(app, id))
      .run();
    // Its title may not reach a model any more, so what waits takes its built-in design.
    if (hidden) showPresetWorld(app, tx, id, true);
    app.audit(tx, hidden ? "book.hide" : "book.unhide", id);
  });
  return getBook(app, id);
}

export async function addEdition(
  app: App,
  bookId: string,
  { id = randomUUID(), ...input }: z.output<typeof newEditionInput>,
): Promise<Book> {
  await app.write((tx) => {
    findBook(app, tx, bookId);
    if (tx.select({ id: edition.id }).from(edition).where(eq(edition.id, id)).get()) return;
    tx.insert(edition)
      .values({ ...input, id, ownerId: app.ownerId, bookId, createdAt: app.timestamp() })
      .run();
  });
  return getBook(app, bookId);
}

export async function changeEdition(
  app: App,
  id: string,
  { base, ...input }: z.output<typeof editionChange>,
): Promise<Book> {
  const bookId = await app.write((tx) => {
    const mine = and(eq(edition.id, id), eq(edition.ownerId, app.ownerId));
    const found = tx.select().from(edition).where(mine).get();
    if (!found) throw notFound("edition");
    const names = Object.keys(base) as (keyof typeof base)[];
    if (names.some((name) => base[name] !== found[name])) throw stale();
    tx.update(edition).set(input).where(mine).run();
    return found.bookId;
  });
  return getBook(app, bookId);
}

/** Discoveries from imports that the reader has not opened. Ownership never depends on this. */
export function listDiscoveries(app: App): DiscoveryPage {
  const planets = and(eq(planet.ownerId, app.ownerId), isNull(planet.revealedAt));
  const flora = and(eq(milestone.ownerId, app.ownerId), isNull(milestone.revealedAt));
  const count = { total: sql<number>`count(*)` };
  return {
    planets: app.db.select(count).from(planet).where(planets).get()!.total,
    flora: app.db.select(count).from(milestone).where(flora).get()!.total,
    discoveries: [
      ...app.db
        .select({ id: planet.id, kind: sql<"planet">`'planet'`, bookId: book.id, title: book.title })
        .from(planet)
        .innerJoin(book, eq(book.id, planet.bookId))
        .where(planets)
        .orderBy(asc(planet.createdAt), asc(planet.id))
        .limit(PAGE_SIZE)
        .all(),
      ...app.db
        .select({ id: milestone.id, kind: milestone.kind, bookId: book.id, title: book.title })
        .from(milestone)
        .innerJoin(book, eq(book.id, milestone.bookId))
        .where(flora)
        .orderBy(asc(milestone.createdAt), asc(milestone.bookId), desc(milestone.kind))
        .limit(PAGE_SIZE)
        .all(),
    ],
  };
}

/** Reveal one discovery, or all of them. Nothing is earned or lost here. */
export async function reveal(app: App, id: string | null): Promise<DiscoveryPage> {
  await app.write((tx) => {
    const revealedAt = app.timestamp();
    for (const table of [planet, milestone]) {
      tx.update(table)
        .set({ revealedAt })
        .where(
          and(eq(table.ownerId, app.ownerId), isNull(table.revealedAt), id ? eq(table.id, id) : undefined),
        )
        .run();
    }
  });
  return listDiscoveries(app);
}
