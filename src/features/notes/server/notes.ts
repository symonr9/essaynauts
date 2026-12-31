import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { findBook } from "@/features/library/server/books";
import { readCrop } from "@/features/library/shared/cover-crop";
import { attachTag, hasTag, tagsOf, tagsOfAll } from "@/features/library/server/tags";
import { describeEdition } from "@/features/library/shared/library";
import { countNote, NOTHING } from "@/features/worlds/server/earning";
import type { Earned } from "@/features/worlds/shared/planets";
import type { Db } from "@/server/db/library";
import { checked, contains, pageOf, readCursor } from "@/server/db/query";
import {
  auditEvent,
  book,
  connection,
  edition,
  essay,
  essayBook,
  essayCitation,
  essayNote,
  highlight,
  note,
  noteBook,
  noteRevision,
  reflection,
} from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { EMPTY_BATCH, type EmptyTrash } from "@/server/trash";
import type { Emptied, TrashCount } from "@/ui/empty-trash";
import { follow, isRange } from "../shared/anchor";
import {
  type LinkedWork,
  describePlace,
  type highlightChange,
  type highlightInput,
  type Note,
  type noteChange,
  type noteDeleteInput,
  type noteInput,
  type NoteKind,
  type NotePage,
  type NoteSort,
  type NoteView,
  type QuoteItem,
  type QuotePage,
  type quoteScope,
} from "../shared/notes";

type Row = typeof note.$inferSelect;
const PAGE_SIZE = 50;

const own = (app: App, id: string) => and(eq(note.id, id), eq(note.ownerId, app.ownerId));

function find(app: App, db: Db, id: string): Row {
  const row = db.select().from(note).where(own(app, id)).get();
  if (!row) throw notFound("Note");
  return row;
}

export function findUsableNote(app: App, db: Db, id: string): Row {
  const row = find(app, db, id);
  if (row.trashedAt) throw new AppError("in_trash", 409, "This note is in Trash. Restore it first.");
  return row;
}

const invalid = (message: string) => new AppError("invalid_input", 400, message);
const stale = () =>
  new AppError(
    "stale_revision",
    409,
    "This note was changed in another tab. Reload to see the latest version.",
  );

/** Refuse a Note that is missing what its kind needs, or that names records the reader does not have. */
function check(app: App, tx: Db, row: Pick<Row, "kind" | "text" | "url" | "bookId" | "editionId">) {
  if (row.kind === "link" && !row.url) throw invalid("Add a web address.");
  if (row.kind !== "link" && !row.text.trim()) {
    throw invalid(row.kind === "quote" ? "Add the quote." : "Write something first.");
  }
  if (row.bookId) findBook(app, tx, row.bookId);
  if (row.editionId) {
    const found = tx.select().from(edition).where(eq(edition.id, row.editionId)).get();
    if (!found || found.ownerId !== app.ownerId || found.bookId !== row.bookId) throw notFound("edition");
  }
}

function linkBooks(
  app: App,
  tx: Db,
  noteId: string,
  books: string[] | undefined,
  parts: Record<string, string> = {},
) {
  const before = tx.select().from(noteBook).where(eq(noteBook.noteId, noteId)).all();
  const kept = new Map(before.map(({ bookId, part }) => [bookId, part]));
  const named = new Map(Object.entries(parts));
  tx.delete(noteBook).where(eq(noteBook.noteId, noteId)).run();
  for (const bookId of new Set(books ?? kept.keys())) {
    findBook(app, tx, bookId);
    const part = named.get(bookId) ?? kept.get(bookId) ?? "";
    tx.insert(noteBook).values({ noteId, bookId, part }).run();
  }
}

/** Add a Note inside a transaction the caller holds. A repeated ID changes nothing and returns null. */
export function insertNote(
  app: App,
  tx: Db,
  input: z.output<typeof noteInput> & { id: string },
  /** The day an imported one was written. */
  written: string | null = null,
  /** The import that brought it, because one import finishes one plant for each work. */
  importId: string | null = null,
): { fed: ReturnType<typeof countNote> } | null {
  const { books, parts, tags, id, ...values } = input;
  if (tx.select({ id: note.id }).from(note).where(own(app, id)).get()) return null;
  // Noon is the same day in nearly every time zone.
  const now = written === null ? app.timestamp() : `${written}T12:00:00.000Z`;
  // Remember the edition at hand, so changing the preferred one later leaves this source alone.
  const atHand =
    values.kind === "quote" && values.bookId ? findBook(app, tx, values.bookId).preferredEditionId : null;
  const row = {
    ...values,
    editionId: values.editionId ?? atHand,
    id,
    ownerId: app.ownerId,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };
  check(app, tx, row);
  tx.insert(note).values(row).run();
  linkBooks(app, tx, id, books, parts);
  for (const name of tags) attachTag(app, tx, "notes", id, name);
  return { fed: countNote(app, tx, id, values.bookId ?? books?.[0] ?? null, importId) };
}

export async function createNote(
  app: App,
  input: z.output<typeof noteInput>,
): Promise<Note & { earned: Earned }> {
  const { id = randomUUID() } = input;
  const added = await app.write((tx) => insertNote(app, tx, { ...input, id }));
  return { ...getNote(app, id), earned: { ...NOTHING, plant: added?.fed ?? null } };
}

export async function changeNote(app: App, id: string, input: z.output<typeof noteChange>): Promise<Note> {
  await app.write((tx) => {
    const current = findUsableNote(app, tx, id);
    const { baseRevision, books, parts, ...changes } = input;
    if (current.revision !== baseRevision) throw stale();
    const next = { ...current, ...changes, revision: current.revision + 1, updatedAt: app.timestamp() };
    if (!changes.editionId) {
      // The same book keeps its edition. Another book starts with the edition at hand.
      const kept = next.bookId === current.bookId ? current.editionId : null;
      next.editionId = kept ?? (next.bookId ? findBook(app, tx, next.bookId).preferredEditionId : null);
    }
    check(app, tx, next);
    if (next.text !== current.text) {
      tx.insert(noteRevision)
        .values({ noteId: id, revision: current.revision, text: current.text, createdAt: next.updatedAt })
        .run();
      for (const item of tx.select().from(highlight).where(eq(highlight.noteId, id)).all()) {
        if (item.unplaced) continue;
        const range = follow(current.text, next.text, item);
        tx.update(highlight)
          .set(range ? { ...range, noteRevision: next.revision } : { unplaced: true })
          .where(eq(highlight.id, item.id))
          .run();
      }
    }
    tx.update(note).set(next).where(own(app, id)).run();
    if (books || parts) linkBooks(app, tx, id, books, parts);
  });
  return getNote(app, id);
}

/** What each Note on one page of a list is about, read at once. */
function booksOfAll(app: App, ids: string[]): Map<string, LinkedWork[]> {
  const found = new Map<string, LinkedWork[]>();
  const rows = app.db
    .select({ noteId: noteBook.noteId, part: noteBook.part, ...sourceBook })
    .from(noteBook)
    .innerJoin(book, eq(book.id, noteBook.bookId))
    .where(and(inArray(noteBook.noteId, ids), checked(book.ownerId, app.ownerId)))
    .orderBy(asc(book.title))
    .all();
  for (const { noteId, ...one } of rows) found.set(noteId, [...(found.get(noteId) ?? []), withCrop(one)]);
  return found;
}

const sourceBook = {
  id: book.id,
  title: book.title,
  author: book.author,
  medium: book.medium,
  cover: book.coverFile,
  coverCrop: book.coverCrop,
};
const withCrop = <T extends { coverCrop: string | null }>(work: T) => ({
  ...work,
  coverCrop: readCrop(work.coverCrop),
});

/** What a Note holds itself, without looking up what else leads to it. */
export function readNote(app: App, id: string): Omit<Note, "hasLinks" | "hasReflections" | "essays"> {
  const db = app.db;
  const row = find(app, db, id);
  const found = row.bookId
    ? db.select(sourceBook).from(book).where(eq(book.id, row.bookId)).get()
    : undefined;
  const source = found ? withCrop(found) : null;
  const from = row.editionId
    ? db.select().from(edition).where(eq(edition.id, row.editionId)).get()
    : undefined;
  return {
    id: row.id,
    kind: row.kind,
    revision: row.revision,
    text: row.text,
    commentary: row.commentary,
    chapter: row.chapter,
    page: row.page,
    place: describePlace(row.chapter, row.page, source?.medium ?? "book"),
    source,
    edition: from ? { id: from.id, label: describeEdition(from, source?.medium ?? "book") } : null,
    attribution: row.attribution,
    url: row.url,
    happenedOn: row.happenedOn,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    trashed: row.trashedAt !== null,
    books: db
      .select({ ...sourceBook, part: noteBook.part })
      .from(noteBook)
      .innerJoin(book, eq(book.id, noteBook.bookId))
      .where(eq(noteBook.noteId, id))
      .orderBy(asc(book.title))
      .all()
      .map(withCrop),
    tags: tagsOf(app, "notes", id),
    highlights: db
      .select({
        id: highlight.id,
        start: highlight.start,
        end: highlight.end,
        text: highlight.text,
        comment: highlight.comment,
        unplaced: highlight.unplaced,
      })
      .from(highlight)
      .where(eq(highlight.noteId, id))
      .orderBy(asc(highlight.start), asc(highlight.createdAt))
      .all(),
  };
}

export function getNote(app: App, id: string): Note {
  const db = app.db;
  const cites = sql<number>`exists (select 1 from ${essayCitation} where ${essayCitation.essayId} = ${essay.id} and ${essayCitation.noteId} = ${id} and ${essayCitation.used})`;
  const has = (rows: SQL) => Boolean(db.get<{ found: number }>(sql`select exists (${rows}) as found`)?.found);
  const began = sql`exists (select 1 from ${essayNote} where ${essayNote.essayId} = ${essay.id} and ${essayNote.noteId} = ${id})`;
  return {
    ...readNote(app, id),
    hasLinks: has(
      sql`select 1 from ${connection} where ${connection.ownerId} = ${app.ownerId} and (${connection.noteId} = ${id} or ${connection.otherNoteId} = ${id})
        and not exists (select 1 from ${note} where ${note.id} in (${connection.noteId}, ${connection.otherNoteId}) and ${note.id} <> ${id} and ${note.trashedAt} is not null)
        and not exists (select 1 from ${essay} where ${essay.id} = ${connection.essayId} and ${essay.trashedAt} is not null)`,
    ),
    hasReflections: has(
      sql`select 1 from ${reflection} where ${reflection.ownerId} = ${app.ownerId} and ${reflection.noteId} = ${id}`,
    ),
    essays: db
      .select({ id: essay.id, title: essay.title, cites })
      .from(essay)
      .where(and(eq(essay.ownerId, app.ownerId), isNull(essay.trashedAt), or(cites, began)))
      .orderBy(desc(essay.modifiedAt))
      .limit(PAGE_SIZE)
      .all()
      .map((item) => ({ ...item, cites: Boolean(item.cites) })),
  };
}

export interface NoteQuery {
  sort: NoteSort;
  down?: boolean;
  search: string;
  kind: NoteKind | null;
  tagId: string | null;
  /** Notes about this book, or with their source in it. */
  bookId: string | null;
  view: NoteView;
  after: string | null;
  /** Fewer than a whole page, for a card that shows only the newest. */
  limit?: number;
}

/** A long passage opens in full on its own page. */
const PREVIEW = 1200;

export function listNotes(app: App, query: NoteQuery): NotePage {
  const { bookId, search, limit = PAGE_SIZE } = query;
  const searched = [
    ...[note.text, note.commentary, note.chapter, note.attribution],
    ...[note.url, book.title, book.author],
  ];
  const down = query.down ?? true;
  const by = query.sort === "added" ? note.createdAt : note.updatedAt;
  const matching = and(
    // The whole list is sorted by the owner index. One book has its own.
    (bookId ? checked : eq)(note.ownerId, app.ownerId),
    query.view === "trash" ? isNotNull(note.trashedAt) : isNull(note.trashedAt),
    query.kind ? eq(note.kind, query.kind) : undefined,
    query.tagId ? hasTag("notes", note.id, query.tagId) : undefined,
    bookId
      ? sql`${note.id} in (select ${note.id} from ${note} where ${note.bookId} = ${bookId}
          union select ${noteBook.noteId} from ${noteBook} where ${noteBook.bookId} = ${bookId})`
      : undefined,
    search
      ? or(
          ...searched.map((column) => contains(column, search)),
          sql`exists (select 1 from ${noteBook} where ${noteBook.noteId} = ${note.id} and ${noteBook.part} <> '' and ${contains(noteBook.part, search)})`,
        )
      : undefined,
  );
  const rows = app.db
    .select({
      id: note.id,
      kind: note.kind,
      text: note.text,
      commentary: note.commentary,
      chapter: note.chapter,
      page: note.page,
      source: sourceBook,
      attribution: note.attribution,
      url: note.url,
      updatedAt: note.updatedAt,
      key: sql`${by}`,
    })
    .from(note)
    .leftJoin(book, eq(book.id, note.bookId))
    .where(and(matching, readCursor(query.after, by, note.id, down)))
    .orderBy(down ? desc(by) : asc(by), down ? desc(note.id) : asc(note.id))
    .limit(limit + 1)
    .all();
  const { items, next } = pageOf(rows, limit);
  const ids = items.map(({ id }) => id);
  const [books, tags] = [booksOfAll(app, ids), tagsOfAll(app, "notes", ids)];
  return {
    notes: items.map(({ chapter, page, ...item }) => ({
      ...item,
      source: item.source && withCrop(item.source),
      text: item.text.length > PREVIEW ? `${item.text.slice(0, PREVIEW)}…` : item.text,
      place: describePlace(chapter, page, item.source?.medium ?? "book"),
      books: books.get(item.id) ?? [],
      tags: tags.get(item.id) ?? [],
    })),
    next,
    // A list that fits on its first page is its own count, so a search with few results reads every Note once.
    total:
      query.after || next
        ? app.db
            .select({ count: sql<number>`count(*)` })
            .from(note)
            .leftJoin(book, eq(book.id, note.bookId))
            .where(matching)
            .get()!.count
        : items.length,
  };
}

/** Keep to the Quotes the writer asked for. Only links the reader made count. */
function inScope(app: App, { essay: essayId, note: noteId, from }: z.output<typeof quoteScope>) {
  if (noteId) {
    return sql`exists (select 1 from ${connection} where ${connection.ownerId} = ${app.ownerId}
      and ((${connection.noteId} = ${noteId} and ${connection.otherNoteId} = ${note.id})
        or (${connection.otherNoteId} = ${noteId} and ${connection.noteId} = ${note.id})))`;
  }
  if (!essayId) return undefined;
  if (from === "links") {
    return sql`exists (select 1 from ${connection} where ${connection.ownerId} = ${app.ownerId} and ${connection.essayId} = ${essayId} and ${connection.noteId} = ${note.id})`;
  }
  return sql`exists (select 1 from ${essay} where ${essay.id} = ${essayId} and ${essay.ownerId} = ${app.ownerId}) and (exists (select 1 from ${essayBook} where ${essayBook.essayId} = ${essayId} and ${essayBook.bookId} = ${note.bookId})
    or exists (select 1 from ${essayCitation} where ${essayCitation.essayId} = ${essayId} and ${essayCitation.bookId} = ${note.bookId} and ${essayCitation.used}))`;
}

const isOpenQuote = (app: App) =>
  and(eq(note.ownerId, app.ownerId), eq(note.kind, "quote"), isNull(note.trashedAt));
const quoteShared = {
  noteId: note.id,
  chapter: note.chapter,
  page: note.page,
  book: sourceBook,
  attribution: note.attribution,
  edition,
};
const quotePassages = (app: App) =>
  app.db
    .select({
      ...quoteShared,
      id: note.id,
      key: note.createdAt,
      start: sql<number>`0`,
      end: sql<number | null>`null`,
      text: note.text,
      comment: note.commentary,
    })
    .from(note)
    .leftJoin(book, eq(book.id, note.bookId))
    .leftJoin(edition, eq(edition.id, note.editionId));
const quoteMarks = (app: App) =>
  app.db
    .select({
      ...quoteShared,
      id: highlight.id,
      key: highlight.createdAt,
      start: highlight.start,
      end: highlight.end,
      text: highlight.text,
      comment: highlight.comment,
    })
    .from(highlight)
    .innerJoin(note, eq(note.id, highlight.noteId))
    .leftJoin(book, eq(book.id, note.bookId))
    .leftJoin(edition, eq(edition.id, note.editionId));

type QuoteRow = Omit<ReturnType<ReturnType<typeof quotePassages>["all"]>[number], "key">;
function quoteItem(row: QuoteRow): QuoteItem {
  const { chapter, page, edition: from } = row;
  const { id, noteId, book: source, attribution, start, text, comment } = row;
  return {
    id,
    noteId,
    book: source && withCrop(source),
    attribution,
    start,
    text,
    comment,
    edition: (from && describeEdition(from, source?.medium ?? "book")) || null,
    end: row.end ?? text.length,
    highlighted: row.end !== null,
    place: describePlace(chapter, page, source?.medium ?? "book"),
  };
}

/** One Quote or highlight as the essay sidebar shows it, or null when it can no longer be cited. */
export function findQuote(app: App, kind: "note" | "highlight", id: string): QuoteItem | null {
  const row =
    kind === "note"
      ? quotePassages(app)
          .where(and(isOpenQuote(app), eq(note.id, id)))
          .get()
      : quoteMarks(app)
          .where(and(isOpenQuote(app), eq(highlight.unplaced, false), eq(highlight.id, id)))
          .get();
  if (!row) return null;
  return quoteItem(row);
}

/**
 * Page through every Quote and highlight once. The order uses the moment each was saved, which never changes, so an
 * edit while the reader pages cannot repeat or hide an entry.
 */
export function listQuotes(
  app: App,
  search: string,
  after: string | null,
  scope: z.output<typeof quoteScope> = {},
): QuotePage {
  const eligible = and(isOpenQuote(app), inScope(app, scope));
  const matching = (...columns: Parameters<typeof contains>[0][]) =>
    search
      ? or(
          ...[...columns, note.chapter, note.attribution, book.title, book.author].map((column) =>
            contains(column, search),
          ),
        )
      : undefined;
  const inPassages = and(eligible, matching(note.text, note.commentary));
  const inMarked = and(eligible, eq(highlight.unplaced, false), matching(highlight.text, highlight.comment));
  const passages = quotePassages(app)
    .where(and(inPassages, readCursor(after, note.createdAt, note.id, true)))
    .orderBy(desc(note.createdAt), desc(note.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const marked = quoteMarks(app)
    .where(and(inMarked, readCursor(after, highlight.createdAt, highlight.id, true)))
    .orderBy(desc(highlight.createdAt), desc(highlight.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const rank = (item: { key: string; id: string }) => `${item.key} ${item.id}`;
  const merged = [...passages, ...marked].sort((a, b) => (rank(a) < rank(b) ? 1 : -1));
  const { items, next } = pageOf(merged, PAGE_SIZE);
  const count = { count: sql<number>`count(*)` };
  return {
    quotes: items.map(quoteItem),
    next,
    total:
      after || next
        ? app.db.select(count).from(note).leftJoin(book, eq(book.id, note.bookId)).where(inPassages).get()!
            .count +
          app.db
            .select(count)
            .from(highlight)
            .innerJoin(note, eq(note.id, highlight.noteId))
            .leftJoin(book, eq(book.id, note.bookId))
            .where(inMarked)
            .get()!.count
        : items.length,
  };
}

function checkedRange(row: Row, place: { revision: number; start: number; end: number }) {
  if (place.revision !== row.revision) throw stale();
  if (!isRange(row.text, place)) throw invalid("Select some text from the quote.");
  const { start, end } = place;
  return { start, end, text: row.text.slice(start, end), noteRevision: row.revision };
}

export async function addHighlight(
  app: App,
  noteId: string,
  input: z.output<typeof highlightInput>,
): Promise<Note> {
  await app.write((tx) => {
    const row = findUsableNote(app, tx, noteId);
    if (row.kind !== "quote") throw invalid("You can only highlight text in a quote.");
    const id = input.id ?? randomUUID();
    if (tx.select({ id: highlight.id }).from(highlight).where(eq(highlight.id, id)).get()) return;
    tx.insert(highlight)
      .values({
        ...checkedRange(row, input),
        id,
        ownerId: app.ownerId,
        noteId,
        comment: input.comment,
        createdAt: app.timestamp(),
      })
      .run();
  });
  return getNote(app, noteId);
}

function findHighlight(app: App, tx: Db, id: string) {
  const row = tx
    .select()
    .from(highlight)
    .where(and(eq(highlight.id, id), eq(highlight.ownerId, app.ownerId)))
    .get();
  if (!row) throw notFound("highlight");
  return row;
}

export async function changeHighlight(
  app: App,
  id: string,
  input: z.output<typeof highlightChange>,
): Promise<Note> {
  const noteId = await app.write((tx) => {
    const item = findHighlight(app, tx, id);
    const row = findUsableNote(app, tx, item.noteId);
    if (input.baseComment !== undefined && input.baseComment !== item.comment) throw stale();
    const place = input.place ? { ...checkedRange(row, input.place), unplaced: false } : {};
    tx.update(highlight)
      .set({ comment: input.comment ?? item.comment, ...place })
      .where(eq(highlight.id, id))
      .run();
    return item.noteId;
  });
  return getNote(app, noteId);
}

export async function removeHighlight(app: App, id: string): Promise<Note> {
  const noteId = await app.write((tx) => {
    const item = findHighlight(app, tx, id);
    tx.delete(highlight).where(eq(highlight.id, id)).run();
    app.audit(tx, "highlight.remove", item.noteId);
    return item.noteId;
  });
  app.library.forget();
  return getNote(app, noteId);
}

/** Move a Note to Trash or back. Links, tags and highlights stay with it. */
export async function moveNote(app: App, id: string, move: "trash" | "restore"): Promise<Note> {
  await app.write((tx) => {
    find(app, tx, id);
    tx.update(note)
      .set({ trashedAt: move === "trash" ? app.timestamp() : null })
      .where(own(app, id))
      .run();
    app.audit(tx, `note.${move}`, id);
  });
  return getNote(app, id);
}

/** Move several Notes at once. If one is not the reader's, none move. Those already there stay as they are. */
export async function moveNotes(app: App, ids: string[], move: "trash" | "restore") {
  const moved = await app.write((tx) => {
    let count = 0;
    for (const id of new Set(ids)) {
      const isThere = find(app, tx, id).trashedAt !== null;
      if (isThere === (move === "trash")) continue;
      tx.update(note)
        .set({ trashedAt: move === "trash" ? app.timestamp() : null })
        .where(own(app, id))
        .run();
      app.audit(tx, `note.${move}`, id);
      count++;
    }
    return count;
  });
  return { moved };
}

/** Remove Notes from Trash for good. Essays keep the words they already cite. */
export async function deleteNotes(app: App, input: z.output<typeof noteDeleteInput>) {
  await app.write((tx) => {
    for (const id of input.ids) {
      if (!find(app, tx, id).trashedAt) {
        throw new AppError("not_in_trash", 409, "Move the note to Trash before you delete it forever.");
      }
      tx.delete(note).where(own(app, id)).run();
      tx.update(auditEvent).set({ objectId: null }).where(eq(auditEvent.objectId, id)).run();
      app.audit(tx, "note.delete", null);
    }
  });
  app.library.forget();
  return { removed: input.ids.length };
}

/** What emptying Trash would remove now. */
export function countNoteTrash(app: App, drafts: string[] = []): TrashCount {
  const at = app.timestamp();
  const inTrash = and(eq(note.ownerId, app.ownerId), lte(note.trashedAt, at));
  const total = (where = inTrash) => app.db.select({ total: count() }).from(note).where(where).get()!.total;
  const hasDraft = total(and(inTrash, inArray(note.id, drafts))) > 0;
  return { at, total: total(), fauna: [], faunaTotal: 0, hasDraft };
}

/** Remove the next batch of what the reader was asked about. */
export async function emptyNoteTrash(app: App, input: EmptyTrash): Promise<Emptied> {
  const inTrash = and(eq(note.ownerId, app.ownerId), lte(note.trashedAt, input.before));
  const removed = app.db
    .select({ id: note.id })
    .from(note)
    .where(inTrash)
    .orderBy(asc(note.trashedAt), asc(note.id))
    .limit(EMPTY_BATCH)
    .all()
    .map(({ id }) => id);
  if (removed.length) await deleteNotes(app, { ids: removed });
  const left = app.db.select({ total: count() }).from(note).where(inTrash).get()!.total;
  return { removed, creatures: [], left, pendingImages: 0 };
}
