import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, max, notExists, or, sql } from "drizzle-orm";
import { insertBook } from "@/features/library/server/books";
import { editionInput } from "@/features/library/shared/library";
import { insertNote } from "@/features/notes/server/notes";
import { noteInput } from "@/features/notes/shared/notes";
import type { Db } from "@/server/db/library";
import {
  connection,
  essayCitation,
  essayNote,
  highlight,
  note,
  noteImport,
  noteImportMark,
  noteImportRow,
  noteImportWork,
  noteTag,
  essayPrompt,
  reflection,
  reflectionEvidence,
  savedPrompt,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { LIMITS, type Outcome, type Review } from "../shared/review";
import { composeWords } from "./compose";
import {
  type Batch,
  close,
  countExtra,
  countRows,
  draftOf,
  expiry,
  find,
  findOpen,
  piecesOf,
  refOf,
  refreshStatuses,
  type Row,
  summarize,
  worksOf,
} from "./review";
import { titleKey, WorkIndex } from "./works";

/** How many Notes one request adds. A save in another tab waits for no more than this. */
export const APPLY_ROWS = 50;
/** How many works one request adds, give or take what one Note names. A new work costs more than a Note. */
const APPLY_WORKS = 200;

type Works = ReturnType<typeof worksOf>;
type Work = typeof noteImportWork.$inferSelect;

const worksIn = (row: Row) => {
  const { work, also } = draftOf(row);
  return work ? [work, ...also] : also;
};

/**
 * Look again at the works these Notes use. A match that no longer holds becomes a question, because attaching a Note
 * to something the reader did not see would be hard to notice. Returns how many changed.
 */
function recheck(app: App, tx: Db, works: Works, rows: Row[]): number {
  const created = new Set([...works.values()].flatMap((work) => (work.created ? [work.bookId!] : [])));
  const index = new WorkIndex(app, tx, created);
  const used = new Set(rows.flatMap(worksIn));
  let changed = 0;
  for (const id of used) {
    const work = works.get(id)!;
    if (work.created || work.answer === "none") continue;
    const book = work.bookId ? index.books.get(work.bookId) : undefined;
    const isSame = book !== undefined && book.hidden === work.hidden;
    let candidates: string[] | null = null;
    if (work.answer === "library") {
      if (!isSame) candidates = work.bookId && book ? [work.bookId] : [];
    } else {
      const again = index.match(refOf(work));
      if (work.answer === "new") {
        // Works the reader turned down do not count, only ones that came into the library since.
        const seen = new Set(JSON.parse(work.candidates) as string[]);
        const matching = again.bookId ? [again.bookId] : again.candidates;
        if (matching.some((one) => !seen.has(one))) candidates = [...new Set([...matching, ...seen])];
      } else if (!isSame || again.bookId !== work.bookId) {
        const known = [work.bookId, again.bookId, ...again.candidates].filter((one) => one !== null);
        candidates = [...new Set(known)].filter((one) => index.books.has(one));
      }
    }
    if (!candidates) continue;
    changed++;
    const next: Partial<Work> = {
      answer: null,
      bookId: null,
      hidden: false,
      match: candidates.length ? "several" : "none",
      candidates: JSON.stringify(candidates),
    };
    tx.update(noteImportWork).set(next).where(eq(noteImportWork.id, id)).run();
    works.set(id, { ...work, ...next });
  }
  return changed;
}

/**
 * Which new works are one and the same, when files name them differently, such as with and without the author. A name
 * without an author or a year joins another only when there is a single one it can mean.
 */
function sameNew(works: Works): Map<string, Work[]> {
  const only = (values: (string | number | null)[]) => {
    const known = new Set(values.filter(Boolean));
    return known.size === 1 ? [...known][0]! : "";
  };
  const titles = new Map<string, Work[]>();
  for (const work of works.values()) {
    if (work.answer !== "new" && !work.created) continue;
    const { medium, name } = refOf(work);
    const key = JSON.stringify([medium ?? "book", titleKey(name)]);
    const known = titles.get(key);
    if (known) known.push(work);
    else titles.set(key, [work]);
  }
  const same = new Map<string, Work[]>();
  for (const group of titles.values()) {
    const authorOf = (work: Work) => titleKey(refOf(work).author);
    const sole = only(group.map(authorOf));
    const byAuthor = Map.groupBy(group, (work) => authorOf(work) || sole);
    for (const mine of byAuthor.values()) {
      const year = only(mine.map((work) => refOf(work).year));
      for (const one of Map.groupBy(mine, (work) => refOf(work).year ?? year).values()) {
        for (const work of one) same.set(work.id, one);
      }
    }
  }
  return same;
}

type Groups = ReturnType<typeof sameNew>;

/** The library work to attach. The first Note that needs a new work adds it. */
function bookFor(app: App, tx: Db, works: Works, groups: Groups, id: string): string | null {
  const work = works.get(id)!;
  if (work.answer === "none") return null;
  if (work.bookId) return work.bookId;
  const group = groups.get(id)!.map((one) => works.get(one.id)!);
  const made = group.find((one) => one.created);
  const refs = group.map(refOf);
  const { name, medium } = refOf(work);
  const kind = medium ?? "book";
  const isbn = refs.find((ref) => ref.isbn)?.isbn ?? null;
  const bookId =
    made?.bookId ??
    insertBook(
      app,
      tx,
      {
        title: name,
        author: refs.find((ref) => ref.author)?.author ?? "",
        medium: kind,
        firstYear: refs.find((ref) => ref.year)?.year ?? null,
      },
      editionInput.parse({ isbn: kind === "book" ? isbn : null }),
      "import",
    ).bookId;
  const next = { bookId, answer: "library", created: !made } as const;
  tx.update(noteImportWork).set(next).where(eq(noteImportWork.id, id)).run();
  works.set(id, { ...work, ...next });
  return bookId;
}

/** The Thoughts that became the comment of each Quote. */
function partsOf(tx: Db, batch: Batch): Map<number, Row[]> {
  const parts = new Map<number, Row[]>();
  for (const row of tx
    .select()
    .from(noteImportRow)
    .where(and(eq(noteImportRow.batchId, batch.id), eq(noteImportRow.status, "joined")))
    .all()) {
    const quote = draftOf(row).joined!.to;
    parts.set(quote, [...(parts.get(quote) ?? []), row]);
  }
  return parts;
}

/** One value for the tags of a Note, so a later look can tell whether they changed. */
const tagsOn = (tx: Db, noteId: string) =>
  createHash("sha256")
    .update(
      tx
        .select({ id: noteTag.tagId })
        .from(noteTag)
        .where(eq(noteTag.itemId, noteId))
        .orderBy(asc(noteTag.tagId))
        .all()
        .map(({ id }) => id)
        .join(),
    )
    .digest("hex");

/** What the file said is not kept once a Note is added. */
const FORGOTTEN = { read: null, draft: null, original: null, before: null };
const lastPosition = (tx: Db, batch: Batch) =>
  tx
    .select({ last: max(noteImportRow.position) })
    .from(noteImportRow)
    .where(eq(noteImportRow.batchId, batch.id))
    .get()!.last ?? 0;

function addNote(app: App, tx: Db, batch: Batch, row: Row, works: Works, groups: Groups, parts: Row[]) {
  const draft = draftOf(row);
  const { kind, tags, chapter, page, speaker, url, date } = draft;
  const bookId = draft.work && bookFor(app, tx, works, groups, draft.work);
  const books = draft.also.map((id) => bookFor(app, tx, works, groups, id)).filter((id) => id !== null);
  const [first, ...others] = piecesOf(draft);
  const input = noteInput.parse({
    id: row.id,
    kind,
    ...composeWords({ ...draft, text: first! }),
    bookId,
    chapter,
    page,
    attribution: kind === "quote" || kind === "link" ? speaker : "",
    url: kind === "link" ? url : null,
    happenedOn: kind === "anecdote" ? date : null,
    books: [...new Set(books)].filter((id) => id !== bookId),
    tags,
  });
  insertNote(app, tx, { ...input, id: row.id });
  // Each other paragraph gets a row of its own, so the end of the import and its undo see all of them.
  let position = others.length ? lastPosition(tx, batch) : 0;
  for (const text of others) {
    const id = randomUUID();
    insertNote(app, tx, { ...input, id, text, commentary: "" });
    tx.insert(noteImportRow)
      .values({ ...row, id, position: ++position, status: "added", tags: tagsOn(tx, id), ...FORGOTTEN })
      .run();
  }
  // The Thoughts in this Quote's comment came in with it.
  for (const { exact, words, place } of [row, ...parts]) {
    const mark = { words, place, batchId: batch.id, noteId: row.id, createdAt: app.timestamp() };
    // A Note that is still here keeps its fingerprint, even when the reader brings its words in twice.
    tx.insert(noteImportMark)
      .values({ ownerId: app.ownerId, exact, ...mark })
      .onConflictDoUpdate({
        target: [noteImportMark.ownerId, noteImportMark.exact],
        set: mark,
        setWhere: isNull(noteImportMark.noteId),
      })
      .run();
  }
  tx.update(noteImportRow)
    .set({ status: "added", tags: tagsOn(tx, row.id), ...FORGOTTEN })
    .where(eq(noteImportRow.id, row.id))
    .run();
}

/**
 * Add the next Notes the reader approved. Each call is one transaction, so after an interruption the next call goes on
 * where the last one ended.
 */
export async function applyNotes(
  app: App,
  id: string,
  generation: number,
  limit = APPLY_ROWS,
): Promise<Review> {
  const review = await app.write((tx) => {
    let batch = findOpen(app, tx, id, generation, ["preview", "applying"]);
    const isFirst = batch.state === "preview";
    const works = worksOf(tx, id);
    const waiting = (most: number) =>
      tx
        .select()
        .from(noteImportRow)
        .where(and(eq(noteImportRow.batchId, id), eq(noteImportRow.status, "ready")))
        .orderBy(asc(noteImportRow.position))
        .limit(most)
        .all();
    // The first call looks at everything the reader approved, before any of it is added.
    const changed = recheck(app, tx, works, waiting(isFirst ? LIMITS.notes : limit));
    if (changed) refreshStatuses(tx, batch);
    const store = (next: Partial<Batch>) => {
      batch = { ...batch, ...next };
      tx.update(noteImport).set(batch).where(eq(noteImport.id, id)).run();
    };
    if (isFirst && changed) {
      store({ generation: generation + 1, recheck: true, undo: null });
      return summarize(tx, batch);
    }
    if (isFirst) {
      const { ready } = countRows(tx, id);
      if (!ready) throw new AppError("nothing_to_import", 409, "No Note is ready to import.");
      app.audit(tx, "note_import.approve", id, `Notes ${ready + countExtra(tx, id)}`);
      store({ state: "applying", recheck: false, undo: null, expiresAt: expiry(app) });
    } else if (changed) store({ recheck: true });
    const parts = partsOf(tx, batch);
    // After a change, other Notes move up that nobody looked at yet. The next call does.
    const groups = sameNew(works);
    const made = () => [...works.values()].filter(({ created }) => created).length;
    const before = made();
    let notes = 0;
    for (const row of changed ? [] : waiting(limit)) {
      if (made() - before >= APPLY_WORKS || notes >= limit) break;
      // A divided Quote is added whole, so this can go past the limit by one of them.
      notes += piecesOf(draftOf(row)).length;
      addNote(app, tx, batch, row, works, groups, parts.get(row.position) ?? []);
    }
    if (!countRows(tx, id).ready) {
      // Notes whose match changed meanwhile were approved for something else, so the reader looks at them again.
      if (batch.recheck) store({ state: "preview", generation: generation + 1 });
      else batch = close(app, tx, batch, "applied");
    }
    return summarize(tx, batch);
  });
  if (review.state === "applied") app.library.forget();
  return review;
}

/** Stop here. Notes that were added stay, and the rest is forgotten. */
export async function endImport(app: App, id: string): Promise<Review> {
  const review = await app.write((tx) => {
    const batch = find(app, tx, id);
    if (batch.state !== "preview" && batch.state !== "applying") return summarize(tx, batch);
    return summarize(tx, close(app, tx, batch, countRows(tx, id).added ? "applied" : "cancelled"));
  });
  app.library.forget();
  return review;
}

/**
 * Move the Notes of an import to Trash, except those that were changed or used since. Their fingerprints go too, so the
 * same files can be imported again.
 */
export async function undoImport(app: App, id: string): Promise<Review> {
  return app.write((tx) => {
    const batch = find(app, tx, id);
    if (batch.state !== "applied") {
      throw new AppError("import_over", 409, "Only a finished import can be undone.");
    }
    const added = tx
      .select({ id: noteImportRow.id })
      .from(noteImportRow)
      .where(and(eq(noteImportRow.batchId, id), eq(noteImportRow.status, "added")));
    const mine = and(eq(note.ownerId, app.ownerId), inArray(note.id, added), isNull(note.trashedAt));
    const one = sql`1`;
    const untouched = and(
      mine,
      eq(note.revision, 1),
      eq(note.updatedAt, note.createdAt),
      notExists(tx.select({ one }).from(highlight).where(eq(highlight.noteId, note.id))),
      notExists(tx.select({ one }).from(essayCitation).where(eq(essayCitation.noteId, note.id))),
      notExists(tx.select({ one }).from(essayNote).where(eq(essayNote.noteId, note.id))),
      notExists(
        tx
          .select({ one })
          .from(connection)
          .where(or(eq(connection.noteId, note.id), eq(connection.otherNoteId, note.id))),
      ),
      notExists(tx.select({ one }).from(reflection).where(eq(reflection.noteId, note.id))),
      notExists(tx.select({ one }).from(reflectionEvidence).where(eq(reflectionEvidence.noteId, note.id))),
      notExists(tx.select({ one }).from(savedPrompt).where(eq(savedPrompt.noteId, note.id))),
      notExists(tx.select({ one }).from(essayPrompt).where(eq(essayPrompt.noteId, note.id))),
    );
    const at = app.timestamp();
    const total = tx
      .select({ total: sql<number>`count(*)` })
      .from(note)
      .where(mine)
      .get()!.total;
    const chosen = tx
      .select({ id: note.id, tags: noteImportRow.tags })
      .from(note)
      .innerJoin(noteImportRow, eq(noteImportRow.id, note.id))
      .where(untouched)
      .all()
      .filter(({ id: noteId, tags }) => tags === tagsOn(tx, noteId))
      .map(({ id: noteId }) => noteId);
    const inTrash = sql`(select value from json_each(${JSON.stringify(chosen)}))`;
    tx.update(note)
      .set({ trashedAt: at })
      .where(sql`${note.id} in ${inTrash}`)
      .run();
    const trashed = chosen.length;
    // The parts of a divided Quote share a fingerprint, which stays as long as one of them does.
    const staying = tx
      .selectDistinct({ exact: noteImportRow.exact })
      .from(noteImportRow)
      .innerJoin(note, eq(note.id, noteImportRow.id))
      .where(and(eq(noteImportRow.batchId, id), isNull(note.trashedAt)))
      .all()
      .map(({ exact }) => exact);
    tx.delete(noteImportMark)
      .where(
        and(
          eq(noteImportMark.batchId, id),
          sql`${noteImportMark.exact} in (select ${noteImportRow.exact} from ${noteImportRow} where ${noteImportRow.id} in ${inTrash})`,
          sql`${noteImportMark.exact} not in (select value from json_each(${JSON.stringify(staying)}))`,
        ),
      )
      .run();
    const outcome = JSON.parse(batch.outcome!) as Outcome;
    const next = {
      ...batch,
      state: "undone" as const,
      outcome: JSON.stringify({ ...outcome, trashed, kept: total - trashed } satisfies Outcome),
    };
    tx.update(noteImport).set(next).where(eq(noteImport.id, id)).run();
    app.audit(tx, "note_import.undo", id, `trashed ${trashed}, kept ${total - trashed}`);
    return summarize(tx, next);
  });
}
