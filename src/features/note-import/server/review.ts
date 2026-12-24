import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { wordList } from "@/features/words/server/thesaurus";
import type { BookLabel } from "@/features/notes/shared/notes";
import { describePlace } from "@/features/notes/shared/notes";
import { splitBy } from "../shared/read";
import type { Db } from "@/server/db/library";
import { contains } from "@/server/db/query";
import { note, noteImport, noteImportFile, noteImportRow, noteImportWork } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import type { WorkRef } from "../shared/fields";
import { personIn } from "../shared/people";
import { cleanUp, type Repair, repairKey } from "../shared/clean-up";
import {
  DEFAULT_SETTINGS,
  paragraphsOf,
  PASSAGES,
  type ReadSettings,
  settingsKey,
  settingsOf,
  START_SETTINGS,
} from "../shared/read";
import {
  type AddedNote,
  type answerInput,
  type Change,
  type changeInput,
  type cleanInput,
  type CleanPreview,
  countNotes,
  type Draft,
  type editInput,
  type FileView,
  type Filter,
  FILTERS,
  type Group,
  LIMITS,
  type Looks,
  MAX_REPAIRS,
  MAX_WORDS,
  type Outcome,
  type Review,
  type RowDetail,
  type RowPage,
  type RowView,
  type settingsInput,
  type WorkView,
  workName,
} from "../shared/review";
import { MAX_ALSO, MAX_NOTE_TAGS } from "../shared/fields";
import { composeWords, join, unusedIn } from "./compose";
import {
  type Earlier,
  Marks,
  type NewRow,
  openFile,
  shownSettings,
  readAll,
  shorten,
  type SourceFile,
  type StoredFile,
  titlesOf,
} from "./reading";
import { refKey, WorkIndex } from "./works";

export type Batch = typeof noteImport.$inferSelect;
export type Row = typeof noteImportRow.$inferSelect;
type Work = typeof noteImportWork.$inferSelect;
/** A Thought that became the comment of a Quote remembers which one, to go back when the Quote starts over. */
type Stored = Draft & {
  joined?: { to: number; out: boolean };
  /** Make a Quote of each paragraph. It says how many there are, or 1 when it cannot be divided as it is now. */
  split?: number;
};

const KEEP_MS = 7 * 24 * 60 * 60_000;
const PAGE_SIZE = 50;

const own = (app: App, id: string) => and(eq(noteImport.id, id), eq(noteImport.ownerId, app.ownerId));
const inBatch = (batch: Pick<Batch, "id">) => eq(noteImportRow.batchId, batch.id);
const isOpen = inArray(noteImport.state, ["preview", "applying"]);
export const expiry = (app: App) => new Date(app.clock.now().getTime() + KEEP_MS).toISOString();
export const draftOf = (row: Row) => JSON.parse(row.draft!) as Stored;
const candidatesOf = (work: Work) => JSON.parse(work.candidates) as string[];
export const refOf = (work: Work) => JSON.parse(work.ref) as WorkRef;

export function find(app: App, db: Db, id: string): Batch {
  const row = db.select().from(noteImport).where(own(app, id)).get();
  if (!row) throw notFound("import");
  return row;
}

/** An import that still waits, as the reader last saw it. */
export function findOpen(app: App, tx: Db, id: string, generation: number, states: Batch["state"][]): Batch {
  const batch = find(app, tx, id);
  if (!states.includes(batch.state)) {
    throw new AppError("import_over", 409, "This import ended in another tab.");
  }
  if (batch.generation !== generation) {
    throw new AppError("stale_import", 409, "This import changed in another tab. Try again.");
  }
  return batch;
}

/** Whether nothing about this work is left to ask. */
export const isSettled = (work: Work) =>
  work.answer === "none" || work.answer === "new" || work.bookId !== null;

export const worksOf = (db: Db, batchId: string) =>
  new Map(
    db
      .select()
      .from(noteImportWork)
      .where(eq(noteImportWork.batchId, batchId))
      .all()
      .map((work) => [work.id, work]),
  );

const namedBy = ({ work, also }: Draft) => (work ? [work, ...also] : also);

/** Why a Note cannot be saved as it is, apart from its work. */
function problemOf(draft: Draft): string | null {
  if (draft.kind === "link" && !draft.url) return "A Link needs an address.";
  if (draft.kind !== "link" && !draft.text.trim()) return "It has no words.";
  const { text, commentary } = composeWords(draft);
  return text.length > MAX_WORDS || commentary.length > MAX_WORDS ? "It is too long for one Note." : null;
}

export function statusOf(row: Pick<Row, "out" | "known">, draft: Stored, works: Map<string, Work>) {
  if (draft.joined !== undefined) return "joined";
  if (row.out) return row.known === "already" ? "already" : "out";
  const waits = problemOf(draft) !== null || namedBy(draft).some((id) => !isSettled(works.get(id)!));
  return waits ? "choice" : "ready";
}

interface Saved {
  row: Row;
  draft: Stored;
  out: boolean;
  edited: boolean;
  before: string | null;
}

/** Write what changed in some rows, and what follows from it. One statement, because a change can cover every Note. */
function save(tx: Db, rows: Saved[], works: Map<string, Work>) {
  const values = rows.map(({ row, draft, out, edited, before }) => [
    row.id,
    JSON.stringify(draft.split ? { ...draft, split: piecesOf(draft).length } : draft),
    draft.kind,
    draft.work,
    statusOf({ ...row, out }, draft, works),
    Number(out),
    Number(edited),
    before,
  ]);
  const value = (index: number) => sql.raw(`json_extract(changed.value, '$[${index}]')`);
  tx.run(sql`update ${noteImportRow}
    set draft = ${value(1)}, kind = ${value(2)}, work_id = ${value(3)}, status = ${value(4)},
      "out" = ${value(5)}, edited = ${value(6)}, before = ${value(7)}
    from json_each(${JSON.stringify(values)}) as changed
    where ${noteImportRow.id} = ${value(0)}`);
}

/** Answers and matches decide whether a Note is ready, so look at all of them again. */
export function refreshStatuses(tx: Db, batch: Batch) {
  const works = worksOf(tx, batch.id);
  for (const row of tx
    .select()
    .from(noteImportRow)
    .where(and(inBatch(batch), inArray(noteImportRow.status, ["ready", "choice"])))
    .all()) {
    const status = statusOf(row, draftOf(row), works);
    if (status !== row.status) {
      tx.update(noteImportRow).set({ status }).where(eq(noteImportRow.id, row.id)).run();
    }
  }
}

export function countRows(db: Db, batchId: string) {
  const counts = { ready: 0, choice: 0, out: 0, already: 0, joined: 0, added: 0 };
  for (const { status, total } of db
    .select({ status: noteImportRow.status, total: count() })
    .from(noteImportRow)
    .where(eq(noteImportRow.batchId, batchId))
    .groupBy(noteImportRow.status)
    .all()) {
    counts[status] = total;
  }
  return counts;
}

const countNewer = (db: Db, batchId: string) =>
  db
    .select({ total: count() })
    .from(noteImportRow)
    .where(
      and(
        eq(noteImportRow.batchId, batchId),
        eq(noteImportRow.status, "out"),
        eq(noteImportRow.known, "changed"),
        isNotNull(noteImportRow.earlierId),
      ),
    )
    .get()!.total;

/** A draft that stays one Note. */
function wholeOf(draft: Stored): Stored {
  const whole = { ...draft };
  delete whole.split;
  return whole;
}
/** The texts of the Notes that one row becomes. */
export const piecesOf = ({ split, kind, text }: Stored): string[] => {
  const pieces = split && kind === "quote" ? paragraphsOf(text) : [];
  return pieces.length > 1 && pieces.length <= MAX_PIECES ? pieces : [text];
};
/** They are all added together, so more would hold up other saves. */
const MAX_PIECES = 200;

/** How many Notes more than rows there will be, because some are divided. */
export const countExtra = (db: Db, batchId: string, statuses: Row["status"][] = ["ready"]) =>
  db
    .select({
      total: sql<number>`coalesce(sum(json_extract(${noteImportRow.draft}, '$.split') - 1), 0)`,
    })
    .from(noteImportRow)
    .where(and(eq(noteImportRow.batchId, batchId), inArray(noteImportRow.status, statuses)))
    .get()!.total;

/** Whether some Note is long and holds empty lines, so it is likely to be many. */
const hasPassages = (db: Db, batchId: string) =>
  db
    .select({ id: noteImportRow.id })
    .from(noteImportRow)
    .where(
      and(
        eq(noteImportRow.batchId, batchId),
        inArray(noteImportRow.status, ["ready", "choice"]),
        sql`length(json_extract(${noteImportRow.draft}, '$.text')) > 1500`,
        sql`instr(json_extract(${noteImportRow.draft}, '$.text'), ${"\n\n"}) > 0`,
      ),
    )
    .limit(1)
    .get() !== undefined;

export function summarize(db: Db, batch: Batch): Review {
  const { ready, choice, out, already, added } = countRows(db, batch.id);
  const files = db
    .select({ total: count(), unreadable: count(noteImportFile.problem) })
    .from(noteImportFile)
    .where(eq(noteImportFile.batchId, batch.id))
    .get()!;
  const works = worksOf(db, batch.id);
  const open = new Set<string>();
  for (const row of choice
    ? db
        .select()
        .from(noteImportRow)
        .where(and(inBatch(batch), eq(noteImportRow.status, "choice")))
        .all()
    : []) {
    for (const id of namedBy(draftOf(row))) if (!isSettled(works.get(id)!)) open.add(id);
  }
  return {
    id: batch.id,
    state: batch.state,
    generation: batch.generation,
    ...settingsOf(batch),
    passages: !batch.blanks && batch.state === "preview" && hasPassages(db, batch.id),
    undo: batch.undo,
    counts: { ready, choice, out, already },
    extra: countExtra(db, batch.id),
    newer: countNewer(db, batch.id),
    added,
    files: files.total,
    unreadable: files.unreadable,
    questions: open.size,
    recheck: batch.recheck,
    outcome: batch.outcome ? (JSON.parse(batch.outcome) as Outcome) : null,
  };
}

export const getImport = (app: App, id: string): Review => summarize(app.db, find(app, app.db, id));

/** The import that waits for the reader, and the last one that ended, to look at it again or undo it. */
export function currentImport(app: App): { current: Review | null; last: Review | null } {
  const newest = (where: ReturnType<typeof and>) => {
    const batch = app.db
      .select()
      .from(noteImport)
      .where(and(eq(noteImport.ownerId, app.ownerId), where))
      .orderBy(desc(noteImport.createdAt), desc(noteImport.id))
      .limit(1)
      .get();
    return batch ? summarize(app.db, batch) : null;
  };
  return { current: newest(isOpen), last: newest(eq(noteImport.state, "applied")) };
}

/** Forget what the files said. The Notes that were added stay, with a way to find them. */
export function close(app: App, tx: Db, batch: Batch, state: "applied" | "cancelled" | "expired"): Batch {
  const counts = countRows(tx, batch.id);
  const works = worksOf(tx, batch.id);
  const { unreadable } = summarize(tx, batch);
  const rows = tx.select().from(noteImportRow).where(inBatch(batch)).all();
  const arrived = new Set(rows.filter(({ status }) => status === "added").map(({ position }) => position));
  /** Comments of a Quote that stayed out stayed out with it. */
  const lostParts = rows.filter(
    (row) => row.status === "joined" && !arrived.has(draftOf(row).joined!.to),
  ).length;
  // A file with Notes that were neither added nor left out has to be offered again.
  const unfinished = [
    ...new Set(
      rows.filter(({ status }) => status === "ready" || status === "choice").map(({ file }) => file),
    ),
  ];
  const outcome: Outcome = {
    added: counts.added,
    out: counts.out + lostParts,
    already: counts.already,
    newer: countNewer(tx, batch.id),
    unanswered: counts.choice + counts.ready,
    unreadable,
    worksAdded: [...works.values()].filter((work) => work.created).length,
  };
  tx.delete(noteImportRow)
    .where(and(inBatch(batch), ne(noteImportRow.status, "added")))
    .run();
  tx.delete(noteImportWork).where(eq(noteImportWork.batchId, batch.id)).run();
  const files = eq(noteImportFile.batchId, batch.id);
  if (state !== "applied") tx.delete(noteImportFile).where(files).run();
  tx.update(noteImportFile)
    .set({ unfinished: true })
    .where(and(files, inArray(noteImportFile.position, unfinished)))
    .run();
  tx.update(noteImportFile).set({ name: "", text: null, remarks: null }).where(files).run();
  const next: Batch = {
    ...batch,
    state,
    undo: null,
    recheck: false,
    outcome: JSON.stringify(outcome),
    finishedAt: app.timestamp(),
  };
  tx.update(noteImport).set(next).where(own(app, batch.id)).run();
  app.audit(
    tx,
    `note_import.${state}`,
    batch.id,
    `added ${outcome.added}, left out ${outcome.out}, already ${outcome.already}, unanswered ${outcome.unanswered}`,
  );
  return next;
}

/** Forget imports that nobody finished reviewing. */
export async function expireNoteImports(app: App): Promise<void> {
  const late = and(eq(noteImport.ownerId, app.ownerId), isOpen, lt(noteImport.expiresAt, app.timestamp()));
  if (!app.db.select().from(noteImport).where(late).get()) return;
  await app.write((tx) => {
    for (const batch of tx.select().from(noteImport).where(late).all()) {
      close(app, tx, batch, countRows(tx, batch.id).added ? "applied" : "expired");
    }
  });
  app.library.forget();
}

/** Names each work of an import once, and matches the new ones with the library. */
class WorkList {
  readonly added: (typeof noteImportWork.$inferInsert)[] = [];
  private readonly ids = new Map<string, string>();
  private index: WorkIndex | null = null;

  constructor(
    private readonly app: App,
    private readonly db: Db,
    private readonly batchId: string,
    known: Iterable<Work> = [],
  ) {
    for (const { key, id } of known) this.ids.set(key, id);
  }

  idOf = (ref: WorkRef): string => {
    const key = refKey(ref);
    const known = this.ids.get(key);
    if (known) return known;
    this.index ??= new WorkIndex(this.app, this.db);
    if (this.ids.size >= LIMITS.works) {
      throw new AppError(
        "too_many_works",
        413,
        `These files name more than ${LIMITS.works.toLocaleString("en")} works. Import fewer files at a time.`,
      );
    }
    const id = randomUUID();
    this.ids.set(key, id);
    const found = this.index.match(ref);
    // Looking for near titles reads the whole library, so only the first questions get them.
    const near = !found.candidates.length && !found.bookId && this.added.length < 300;
    this.added.push({
      id,
      batchId: this.batchId,
      key,
      ref: JSON.stringify(ref),
      match: found.match,
      candidates: JSON.stringify(near ? this.index.near(ref) : found.candidates),
      bookId: found.bookId,
      hidden: found.bookId ? this.index.books.get(found.bookId)!.hidden : false,
    });
    return id;
  };
}

interface Kept {
  draft: Stored;
  out: boolean;
  edited: boolean;
  id: string;
}

function insertRows(tx: Db, batchId: string, rows: NewRow[], kept: Map<number, Kept>) {
  const works = worksOf(tx, batchId);
  const values = rows.map(({ read, ...row }): typeof noteImportRow.$inferInsert => {
    const mine = kept.get(row.position);
    const draft = mine?.draft ?? read;
    const out = mine?.out ?? row.known !== null;
    return {
      ...row,
      id: mine?.id ?? row.id,
      batchId,
      kind: draft.kind,
      workId: draft.work,
      out,
      edited: mine?.edited ?? false,
      status: statusOf({ out, known: row.known }, draft, works),
      read: JSON.stringify(read),
      draft: JSON.stringify(draft),
    };
  });
  for (let at = 0; at < values.length; at += 200) {
    tx.insert(noteImportRow)
      .values(values.slice(at, at + 200))
      .run();
  }
}

/** Files of finished imports, the newest first. */
const appliedFiles = (app: App, db: Db) =>
  db
    .select({
      digest: noteImportFile.digest,
      unfinished: noteImportFile.unfinished,
      state: noteImport.state,
      headings: noteImport.headings,
      quotes: noteImport.quotes,
      blanks: noteImport.blanks,
      copied: noteImport.copied,
      titled: noteImport.titled,
      labels: noteImport.labels,
      topics: noteImport.topics,
      auto: noteImport.auto,
    })
    .from(noteImportFile)
    .innerJoin(noteImport, eq(noteImport.id, noteImportFile.batchId))
    .where(and(eq(noteImport.ownerId, app.ownerId), inArray(noteImport.state, ["applied", "undone"])))
    .orderBy(desc(noteImport.createdAt), desc(noteImport.id));

/** Files that an import finished with, whatever the reader decided about their Notes. */
export const importedDigests = (app: App, db: Db) =>
  new Set(
    appliedFiles(app, db)
      .all()
      .filter(({ unfinished, state }) => !unfinished && state === "applied")
      .map(({ digest }) => digest),
  );

/**
 * How to read these files at first: as they were read before, or like the last import. Read another way, Notes that
 * are here already would not be recognized.
 */
export function lastSettings(app: App, db: Db, digests: string[]): ReadSettings {
  const wanted = new Set(digests);
  const files = appliedFiles(app, db).all();
  return settingsOf(files.find(({ digest }) => wanted.has(digest)) ?? files[0] ?? START_SETTINGS);
}

/** What tells that a file was imported before and is read another way now. */
function earlierOf(app: App, db: Db, settings: ReadSettings): Earlier {
  const ways = new Map<string, ReadSettings>();
  const digests = new Set<string>();
  for (const file of appliedFiles(app, db).all()) {
    const way = settingsOf(file);
    // A file can look like something else since it grew, so both shapes count.
    for (const one of way.auto ? [DEFAULT_SETTINGS, PASSAGES] : [way]) {
      if (ways.size < MAX_WAYS && settingsKey(one) !== settingsKey(settings)) ways.set(settingsKey(one), one);
    }
    if (settingsKey(way) === settingsKey(settings)) continue;
    if (file.state === "applied" && !file.unfinished) digests.add(file.digest);
  }
  return { digests, ways: [...ways.values()] };
}
/** Each one reads a file once more. Few readers use more than two. */
const MAX_WAYS = 3;

/** Read files and keep them for review. Nothing becomes a Note yet. */
export async function startImport(app: App, sources: SourceFile[], replace: boolean): Promise<Review> {
  const files = sources.map(openFile);
  const id = randomUUID();
  const review = await app.write((tx) => {
    const open = tx
      .select()
      .from(noteImport)
      .where(and(eq(noteImport.ownerId, app.ownerId), isOpen))
      .all();
    if (open.length && !replace) {
      throw new AppError("import_open", 409, "Another import is waiting for your review.");
    }
    for (const batch of open) {
      close(app, tx, batch, countRows(tx, batch.id).added ? "applied" : "cancelled");
    }
    const last = lastSettings(
      app,
      tx,
      files.map(({ digest }) => digest),
    );
    const marks = new Marks(app, tx);
    const read = (settings: ReadSettings) => {
      const works = new WorkList(app, tx, id);
      return {
        settings,
        works,
        ...readAll(files, settings, marks, works.idOf, earlierOf(app, tx, settings)),
      };
    };
    let first: ReturnType<typeof read>;
    try {
      first = read(last);
    } catch (error) {
      // Settings can only be changed in a review, so a file they split too often must still get one.
      if (!(error instanceof AppError) || error.code !== "too_many_notes") throw error;
      first = read(DEFAULT_SETTINGS);
    }
    const { settings, works, rows, results } = first;
    const batch: Batch = {
      id,
      ownerId: app.ownerId,
      state: "preview",
      generation: 1,
      ...shownSettings(settings, results),
      undo: null,
      recheck: false,
      outcome: null,
      createdAt: app.timestamp(),
      expiresAt: expiry(app),
      finishedAt: null,
    };
    tx.insert(noteImport).values(batch).run();
    files.forEach((file, position) => {
      const { problem, remarks } = results[position]!;
      tx.insert(noteImportFile)
        .values({ ...file, batchId: id, position, problem, remarks: remarks && JSON.stringify(remarks) })
        .run();
    });
    for (const work of works.added) tx.insert(noteImportWork).values(work).run();
    insertRows(tx, id, rows, new Map());
    app.audit(tx, "note_import.preview", id, `files ${files.length}, Notes ${rows.length}`);
    return summarize(tx, batch);
  });
  app.library.forget();
  return review;
}

/** Remember one step, and forget the step before it. */
function beginChange(tx: Db, batch: Batch) {
  tx.update(noteImportRow)
    .set({ before: null })
    .where(and(inBatch(batch), isNotNull(noteImportRow.before)))
    .run();
  tx.update(noteImportWork)
    .set({ before: null })
    .where(and(eq(noteImportWork.batchId, batch.id), isNotNull(noteImportWork.before)))
    .run();
}

function finishChange(
  app: App,
  tx: Db,
  batch: Batch,
  undo: string | null,
  extra: Partial<Batch> = {},
): Review {
  const next = {
    ...batch,
    ...extra,
    undo,
    generation: batch.generation + 1,
    expiresAt: expiry(app),
  };
  // Dividing Quotes, bringing them back or adding to them can each go past what one import holds.
  const extraNotes = countExtra(tx, batch.id, ["ready", "choice"]);
  if (extraNotes > 0) {
    const { ready, choice } = countRows(tx, batch.id);
    if (ready + choice + extraNotes > LIMITS.notes) {
      throw new AppError(
        "too_many_notes",
        409,
        `One import can add ${LIMITS.notes.toLocaleString("en")} Notes. Divide fewer Quotes.`,
      );
    }
  }
  tx.update(noteImport).set(next).where(own(app, batch.id)).run();
  return summarize(tx, next);
}

const beforeOf = (row: Row) => JSON.stringify({ draft: row.draft, out: row.out, edited: row.edited });

/** Name a library work in this import, for a choice made by hand. */
function pickBook(tx: Db, batch: Batch, index: WorkIndex, works: Map<string, Work>, bookId: string): string {
  const book = index.books.get(bookId);
  if (!book) throw notFound("work");
  const key = `book:${bookId}`;
  const known = [...works.values()].find((work) => work.key === key);
  if (known) {
    // It may have been hidden or asked about since. Choosing it again settles that.
    const next = { answer: "library", bookId, hidden: book.hidden } as const;
    tx.update(noteImportWork).set(next).where(eq(noteImportWork.id, known.id)).run();
    works.set(known.id, { ...known, ...next });
    return known.id;
  }
  const work: Work = {
    id: randomUUID(),
    batchId: batch.id,
    key,
    ref: JSON.stringify({
      medium: book.medium,
      name: book.title,
      author: book.author,
      isbn: null,
      year: null,
    } satisfies WorkRef),
    match: "exact",
    candidates: "[]",
    answer: "library",
    bookId,
    hidden: book.hidden,
    created: false,
    before: null,
  };
  tx.insert(noteImportWork).values(work).run();
  works.set(work.id, work);
  return work.id;
}

type Refusal = { refuse: string };
type Extra = Partial<Pick<Row, "out" | "edited">>;
type Add = (row: Row, draft: Stored, extra?: Extra) => void;
const LABEL: Record<Change["set"], string> = {
  work: "the work of",
  also: "the related works of",
  kind: "the kind of",
  tags: "the tags of",
  place: "the place of",
  speaker: "the speaker of",
  split: "the paragraphs of",
  out: "what is left out for",
  comment: "comments made from",
  join: "joining",
  clean: "the clean-up of",
  reset: "starting over with",
};

/** The Notes at these places, in the order of the files. */
function rowsAt(db: Db, batch: Batch, asked: number[]): Row[] {
  const positions = [...new Set(asked)];
  const rows = db
    .select()
    .from(noteImportRow)
    .where(
      and(
        inBatch(batch),
        inArray(noteImportRow.status, ["ready", "choice", "out", "already"]),
        sql`${noteImportRow.position} in (select value from json_each(${JSON.stringify(positions)}))`,
      ),
    )
    .orderBy(asc(noteImportRow.position))
    .all();
  if (rows.length !== positions.length) {
    throw new AppError("stale_import", 409, "Some of these Notes are no longer here. Choose them again.");
  }
  return rows;
}

/** Change many Notes at once. All of them change or none do, unless the reader agreed to skip some. */
export async function changeRows(app: App, id: string, input: z.output<typeof changeInput>): Promise<Review> {
  return app.write((tx) => {
    const batch = findOpen(app, tx, id, input.generation, ["preview"]);
    const { change } = input;
    const rows = rowsAt(tx, batch, input.rows);
    beginChange(tx, batch);
    const works = worksOf(tx, batch.id);
    let target: string | null = null;
    if ((change.set === "work" || change.set === "also") && change.to) {
      if ("book" in change.to) target = pickBook(tx, batch, new WorkIndex(app, tx), works, change.to.book);
      else if (works.has(change.to.work)) target = change.to.work;
      else throw notFound("work");
    }
    const refused: { position: number; title: string; reason: string }[] = [];
    const changed: Saved[] = [];
    const add: Add = (row, draft, { out = row.out, edited = true } = {}) =>
      void changed.push({ row, draft, out, edited, before: beforeOf(row) });
    if (change.set === "comment") {
      joinComments(tx, batch, rows, add, refused);
    } else if (change.set === "join") {
      joinNotes(tx, batch, rows, add, refused);
    } else if (change.set === "clean") {
      const only = new Set(change.only);
      cleanRows(rows, change.rules, (repair) => only.has(repairKey(repair)), add);
      if (!changed.length) throw new AppError("nothing_to_clean", 409, "There is nothing to clean up.");
    } else {
      const partsOf = change.set === "reset" ? joinedTo(tx, batch, rows) : [];
      for (const row of rows) {
        const next = changeOne(row, draftOf(row), change, target);
        if ("refuse" in next) {
          refused.push({ position: row.position, title: titleOf(row), reason: next.refuse });
        } else {
          add(row, next.draft, next.extra);
        }
      }
      for (const row of partsOf) {
        const { joined, ...draft } = draftOf(row);
        add(row, draft, { edited: JSON.stringify(draft) !== row.read, out: joined!.out });
      }
    }
    // A Quote that takes comments was not one of the chosen Notes.
    const count =
      change.set === "comment" || change.set === "join"
        ? changed.filter(({ draft }) => draft.joined).length
        : changed.length;
    if (refused.length && (!input.skip || !changed.length)) {
      const reasons = [...new Set(refused.map(({ reason }) => reason))];
      throw new AppError(
        "cannot_change",
        409,
        `${countNotes(refused.length)} cannot take this change, so nothing changed. ${reasons.slice(0, 2).join(" ")}`,
        { refused: refused.length, others: count, examples: refused.slice(0, 5) },
      );
    }
    save(tx, changed, works);
    // Choosing a work again can settle it for other Notes too.
    if (target) refreshStatuses(tx, batch);
    return finishChange(app, tx, batch, `${LABEL[change.set]} ${countNotes(count)}`);
  });
}

const titleOf = (row: Row) => {
  const { text, url } = draftOf(row);
  return shorten(text) || url || "A Note without words";
};

function changeOne(
  row: Row,
  draft: Stored,
  change: Exclude<Change, { set: "comment" | "join" | "clean" }>,
  target: string | null,
): { draft: Stored; extra?: Extra } | Refusal {
  switch (change.set) {
    case "work":
      return { draft: { ...draft, work: target } };
    case "also": {
      if (draft.also.includes(target!) || draft.work === target) return { draft };
      if (draft.also.length >= MAX_ALSO) return { refuse: `A Note can have ${MAX_ALSO} related works.` };
      return { draft: { ...draft, also: [...draft.also, target!] } };
    }
    case "kind":
      if (change.to === "link" && !draft.url) return { refuse: "A Link needs an address." };
      if (change.to !== "link" && !draft.text.trim()) return { refuse: "It has no words." };
      return { draft: { ...draft, kind: change.to } };
    case "tags": {
      const gone = new Set(change.remove.map((name) => name.toLowerCase()));
      const tags = draft.tags.filter((name) => !gone.has(name.toLowerCase()));
      const has = new Set(tags.map((name) => name.toLowerCase()));
      for (const name of change.add) {
        if (!has.has(name.toLowerCase())) tags.push(name);
        has.add(name.toLowerCase());
      }
      if (tags.length > MAX_NOTE_TAGS) return { refuse: `A Note can have ${MAX_NOTE_TAGS} tags here.` };
      return { draft: { ...draft, tags } };
    }
    case "place":
      return {
        draft: { ...draft, chapter: change.chapter ?? draft.chapter, page: change.page ?? draft.page },
      };
    case "speaker":
      if (draft.kind !== "quote" && draft.kind !== "link")
        return { refuse: "Only a Quote or a Link has a speaker." };
      return { draft: { ...draft, speaker: change.to } };
    case "split": {
      if (!change.to) return { draft: wholeOf(draft) };
      if (draft.kind !== "quote") return { refuse: "Only a Quote can be divided into its paragraphs." };
      const { length } = paragraphsOf(draft.text);
      if (length < 2) return { refuse: "It has only one paragraph." };
      if (length > MAX_PIECES) return { refuse: `It has more than ${MAX_PIECES} paragraphs.` };
      return { draft: { ...draft, split: length } };
    }
    case "out":
      return { draft, extra: { out: change.to, edited: row.edited } };
    case "reset":
      return {
        draft: JSON.parse(row.read!) as Stored,
        extra: { edited: false, out: row.known !== null },
      };
  }
}

/** Thoughts that became comments of these Quotes. */
function joinedTo(tx: Db, batch: Batch, rows: Row[]): Row[] {
  const quotes = new Set(rows.map(({ position }) => position));
  return tx
    .select()
    .from(noteImportRow)
    .where(and(inBatch(batch), eq(noteImportRow.status, "joined")))
    .all()
    .filter((row) => quotes.has(draftOf(row).joined!.to));
}

/** Text that is looked through at once. Many times what a book of notes holds. */
const MAX_CLEAN = 5_000_000;

/** Mend the words of some Notes. Those without anything to mend stay as they are. */
function cleanRows(
  rows: Row[],
  rules: z.output<typeof cleanInput>["rules"],
  accept: (repair: Repair) => boolean,
  add: Add,
) {
  const drafts = rows.map(draftOf);
  if (drafts.reduce((total, { text }) => total + text.length, 0) > MAX_CLEAN) {
    throw new AppError("too_much_text", 413, "That is too much text at once. Choose fewer Notes.");
  }
  // Only these two need to know what a word is.
  const words = rules.includes("lines") || rules.includes("hyphens") ? wordList() : null;
  try {
    const chosen = new Set(rules);
    drafts.forEach((draft, index) => {
      const text = cleanUp(draft.text, chosen, words?.isWord ?? (() => false), accept);
      if (text !== draft.text) add(rows[index]!, { ...draft, text });
    });
  } finally {
    words?.close();
  }
}

/** What a clean-up would do, without doing it. */
export function previewClean(app: App, id: string, input: z.output<typeof cleanInput>): CleanPreview {
  const batch = findOpen(app, app.db, id, input.generation, ["preview"]);
  const found = new Map<string, Repair & { count: number }>();
  cleanRows(
    rowsAt(app.db, batch, input.rows),
    input.rules,
    (repair) => {
      const key = repairKey(repair);
      const known = found.get(key);
      if (known) known.count++;
      else found.set(key, { ...repair, count: 1 });
      return true;
    },
    () => {},
  );
  const repairs = [...found.values()];
  return { repairs: repairs.slice(0, MAX_REPAIRS), more: Math.max(0, repairs.length - MAX_REPAIRS) };
}

/** Make one Note from each run of neighbors, in the order of the file. */
function joinNotes(
  tx: Db,
  batch: Batch,
  rows: Row[],
  add: Add,
  refused: { position: number; title: string; reason: string }[],
) {
  const joined = tx
    .select()
    .from(noteImportRow)
    .where(and(inBatch(batch), eq(noteImportRow.status, "joined")))
    .all();
  const gone = new Set(joined.map(({ position }) => position));
  const holding = new Set(joined.map((row) => draftOf(row).joined!.to));
  const runs: Row[][] = [];
  for (const row of rows) {
    const run = runs.at(-1);
    let above = row.position - 1;
    while (gone.has(above)) above--;
    const last = run?.at(-1);
    if (last?.position === above && last.file === row.file) run!.push(row);
    else runs.push([row]);
  }
  for (const [first, ...others] of runs) {
    if (!others.length) {
      refused.push(refusal(first!, "The Note next to it is not selected."));
      continue;
    }
    const draft = draftOf(first!);
    const size = [first!, ...others].reduce(
      (total, row) => total + composeWords(draftOf(row)).text.length,
      0,
    );
    const parts = others.map((row) => ({ row, mine: draftOf(row) }));
    const problem = parts.some(({ mine }) => mine.kind !== draft.kind || mine.url || draft.url)
      ? "Only Notes of one kind without an address can be joined."
      : parts.some(({ mine }) => mine.work !== draft.work)
        ? "The Notes next to it are from another work."
        : parts.some(({ mine }) => mine.speaker !== draft.speaker)
          ? "The Notes next to it do not name the same speaker."
          : new Set([draft, ...parts.map(({ mine }) => mine)].map(({ date }) => date).filter(Boolean)).size >
              1
            ? "The Notes next to it have another date."
            : parts.some(({ row }) => holding.has(row.position))
              ? "Other text was joined to it. Start over with it first."
              : size + parts.length * 2 > MAX_WORDS
                ? "The text would be too long for one Note."
                : null;
    const names = new Map(
      [draft, ...parts.map(({ mine }) => mine)].flatMap(({ tags }) =>
        tags.map((name) => [name.toLowerCase(), name] as const),
      ),
    );
    const also = [...new Set([draft, ...parts.map(({ mine }) => mine)].flatMap((one) => one.also))];
    const isFull = names.size > MAX_NOTE_TAGS || also.length > MAX_ALSO;
    if (problem || isFull) {
      refused.push(refusal(first!, problem ?? "The Note would have too many tags or related works."));
      continue;
    }
    let { text } = draft;
    for (const { row, mine } of parts) {
      // A passage that goes on in small letters was one sentence.
      text += (/^\s*\p{Ll}/u.test(mine.text) ? " " : "\n\n") + mine.text.trim();
      add(row, { ...mine, joined: { to: first!.position, out: row.out } }, { out: false });
    }
    add(first!, {
      ...wholeOf(draft),
      text,
      commentary: join(draft.commentary, ...parts.map(({ mine }) => mine.commentary)),
      date: draft.date ?? parts.find(({ mine }) => mine.date)?.mine.date ?? null,
      tags: [...names.values()],
      also,
    });
  }
}

/** Make each Thought the comment of the Quote directly above it in the same file. */
function joinComments(
  tx: Db,
  batch: Batch,
  rows: Row[],
  add: Add,
  refused: { position: number; title: string; reason: string }[],
) {
  const all = tx
    .select({
      position: noteImportRow.position,
      file: noteImportRow.file,
      kind: noteImportRow.kind,
      status: noteImportRow.status,
    })
    .from(noteImportRow)
    .where(inBatch(batch))
    .orderBy(asc(noteImportRow.position))
    .all();
  const quotes = new Map<number, { row: Row; draft: Stored; parts: string[]; size: number }>();
  /** Notes that other text was joined to while they were Quotes. */
  const holding = new Set(
    tx
      .select()
      .from(noteImportRow)
      .where(and(inBatch(batch), eq(noteImportRow.status, "joined")))
      .all()
      .map((row) => draftOf(row).joined!.to),
  );
  const joining = new Set<number>();
  // Quotes in the selection stay as they are, so a whole file can be selected at once.
  const texts = rows.filter((row) => row.kind !== "quote");
  if (!texts.length) refused.push(...rows.map((row) => refusal(row, "It is a Quote already.")));
  for (const row of texts) {
    let above = row.position - 1;
    while (above >= 0 && (joining.has(above) || all[above]!.status === "joined")) above--;
    const quote = all[above];
    const canHold =
      quote &&
      quote.file === row.file &&
      quote.kind === "quote" &&
      (quote.status === "ready" || quote.status === "choice");
    if (row.kind !== "thought" || !canHold) {
      refused.push(
        refusal(
          row,
          row.kind === "thought" ? "There is no Quote directly above it." : "It is not a Thought.",
        ),
      );
      continue;
    }
    if (holding.has(row.position)) {
      refused.push(refusal(row, "Other text was joined to it. Start over with it first."));
      continue;
    }
    if (!quotes.has(above)) {
      const found = tx
        .select()
        .from(noteImportRow)
        .where(and(inBatch(batch), eq(noteImportRow.position, above)))
        .get()!;
      const draft = draftOf(found);
      quotes.set(above, { row: found, draft, parts: [], size: composeWords(draft).commentary.length });
    }
    const target = quotes.get(above)!;
    const mine = draftOf(row);
    const { text } = composeWords({ ...mine, kind: "thought" });
    if (target.size + text.length + 2 > MAX_WORDS) {
      refused.push(refusal(row, "The comment would be too long for one Note."));
      continue;
    }
    const names = new Set(target.draft.tags.map((name) => name.toLowerCase()));
    const tags = [...target.draft.tags, ...mine.tags.filter((name) => !names.has(name.toLowerCase()))];
    const about = [...(mine.work ? [mine.work] : []), ...mine.also];
    const also = [...new Set([...target.draft.also, ...about])].filter((id) => id !== target.draft.work);
    if (tags.length > MAX_NOTE_TAGS || also.length > MAX_ALSO) {
      refused.push(refusal(row, "The Quote would have too many tags or related works."));
      continue;
    }
    target.size += text.length + 2;
    target.parts.push(text);
    Object.assign(target.draft, { tags, also });
    joining.add(row.position);
    add(row, { ...mine, joined: { to: above, out: row.out } }, { out: false });
  }
  for (const { row, draft, parts } of quotes.values()) {
    add(row, { ...draft, commentary: join(draft.commentary, ...parts) });
  }
}
const refusal = (row: Row, reason: string) => ({ position: row.position, title: titleOf(row), reason });

/** Save one Note as the reader wrote it. */
export async function editRow(
  app: App,
  id: string,
  position: number,
  input: z.output<typeof editInput>,
): Promise<Review> {
  return app.write((tx) => {
    const batch = findOpen(app, tx, id, input.generation, ["preview"]);
    const row = findRow(tx, batch, position);
    const works = worksOf(tx, batch.id);
    if (namedBy(input.draft).some((work) => !works.has(work))) throw notFound("work");
    const problem = problemOf(input.draft);
    if (problem) throw new AppError("invalid_input", 400, problem);
    beginChange(tx, batch);
    const { split } = draftOf(row);
    const draft: Stored = { ...input.draft, ...(split && { split }) };
    save(tx, [{ row, draft, out: row.out, edited: true, before: beforeOf(row) }], works);
    return finishChange(app, tx, batch, `your changes to “${titleOf(row)}”`);
  });
}

function findRow(db: Db, batch: Batch, position: number): Row {
  const row = db
    .select()
    .from(noteImportRow)
    .where(and(inBatch(batch), eq(noteImportRow.position, position)))
    .get();
  if (!row?.draft || row.status === "joined" || row.status === "added") throw notFound("Note");
  return row;
}

/** Name a library work for one Note, so the editor can use it like the works the files name. */
export async function nameBook(app: App, id: string, bookId: string): Promise<WorkView> {
  return app.write((tx) => {
    const batch = find(app, tx, id);
    if (batch.state !== "preview") throw notFound("import");
    const works = worksOf(tx, batch.id);
    const index = new WorkIndex(app, tx);
    const work = works.get(pickBook(tx, batch, index, works, bookId))!;
    refreshStatuses(tx, batch);
    return present(work, index, 0);
  });
}

/** Answer which work the files mean. One answer covers every Note that names it. */
export async function answerWorks(
  app: App,
  id: string,
  input: z.output<typeof answerInput>,
): Promise<Review> {
  return app.write((tx) => {
    const batch = findOpen(app, tx, id, input.generation, ["preview"]);
    beginChange(tx, batch);
    const works = worksOf(tx, batch.id);
    const index = new WorkIndex(app, tx);
    for (const answer of input.answers) {
      const work = works.get(answer.work);
      if (!work) throw notFound("work");
      const { ref, bookId, answer: earlier, hidden, match, candidates } = work;
      const choices = [...(bookId ? [bookId] : []), ...candidatesOf(work)];
      const before = JSON.stringify({ ref, bookId, answer: earlier, hidden, match, candidates });
      let next: Partial<Work> = {
        answer: answer.to === "ask" ? null : answer.to,
        bookId: null,
        hidden: false,
      };
      if (answer.to === "library") {
        const book = index.books.get(answer.book);
        if (!book) throw notFound("work");
        next = { ...next, bookId: book.id, hidden: book.hidden };
      } else if (answer.to === "new") {
        const said = refOf(work);
        const title = answer.title || titleFor(said).title;
        if (!title) throw new AppError("invalid_input", 400, "Add a title.");
        const named: WorkRef = {
          ...said,
          name: title,
          author: answer.author ?? titleFor(said).author,
          medium: answer.medium ?? said.medium ?? "book",
        };
        next.ref = JSON.stringify(named);
        // The reader turned these down. Only a work that arrives later asks again.
        const again = index.match(named);
        choices.push(...(again.bookId ? [again.bookId] : again.candidates));
      } else if (answer.to === "ask") {
        // Only a question comes back. Something the library no longer settles must not attach by itself.
        next.match = choices.length ? "several" : "none";
      }
      next.candidates = JSON.stringify([...new Set(choices)]);
      tx.update(noteImportWork)
        .set({ ...next, before })
        .where(eq(noteImportWork.id, work.id))
        .run();
    }
    refreshStatuses(tx, batch);
    const many = input.answers.length;
    return finishChange(
      app,
      tx,
      batch,
      many === 1 ? "your answer about a work" : `your answers about ${many} works`,
    );
  });
}

/** A title and author for a new work. A single word after “by” is more likely part of the title. */
export function titleFor({ name, author }: WorkRef): { title: string; author: string } {
  if (author) return { title: name, author };
  const parts = splitBy(name);
  return parts && /\s/.test(parts.author) ? parts : { title: name, author: "" };
}

/** Reverse the last change, whether it touched one Note or thousands. */
export async function undoChange(app: App, id: string, generation: number): Promise<Review> {
  return app.write((tx) => {
    const batch = findOpen(app, tx, id, generation, ["preview"]);
    if (!batch.undo) throw new AppError("nothing_to_undo", 409, "There is nothing to undo.");
    for (const work of worksOf(tx, batch.id).values()) {
      if (!work.before) continue;
      tx.update(noteImportWork)
        .set({ ...(JSON.parse(work.before) as Partial<Work>), before: null })
        .where(eq(noteImportWork.id, work.id))
        .run();
    }
    const changed = tx
      .select()
      .from(noteImportRow)
      .where(and(inBatch(batch), isNotNull(noteImportRow.before)))
      .all()
      .map((row): Saved => {
        const { draft, ...extra } = JSON.parse(row.before!) as {
          draft: string;
          out: boolean;
          edited: boolean;
        };
        return { row, draft: JSON.parse(draft) as Stored, ...extra, before: null };
      });
    save(tx, changed, worksOf(tx, batch.id));
    refreshStatuses(tx, batch);
    return finishChange(app, tx, batch, null);
  });
}

/** Read the files again with other settings. Notes that come out the same keep the reader's changes. */
export async function changeSettings(
  app: App,
  id: string,
  { generation, reset, ...settings }: z.output<typeof settingsInput>,
): Promise<Review> {
  return app.write((tx) => {
    const batch = findOpen(app, tx, id, generation, ["preview"]);
    if (countRows(tx, id).added) {
      throw new AppError(
        "import_started",
        409,
        "Some of these Notes are added already, so finish this import first.",
      );
    }
    beginChange(tx, batch);
    const files = tx
      .select()
      .from(noteImportFile)
      .where(eq(noteImportFile.batchId, id))
      .orderBy(asc(noteImportFile.position))
      .all();
    const list = new WorkList(app, tx, id, worksOf(tx, id).values());
    const { rows, results } = readAll(
      files.map((file): StoredFile => file),
      settings,
      new Marks(app, tx),
      list.idOf,
      earlierOf(app, tx, settings),
    );
    for (const work of list.added) tx.insert(noteImportWork).values(work).run();
    const keyOf = (row: { file: number; line: number; exact: string }) =>
      `${row.file}:${row.line}:${row.exact}`;
    const next = new Map(rows.map((row) => [keyOf(row), row.position]));
    const kept = new Map<number, Kept>();
    const moved = new Map<number, number>();
    const mine = tx
      .select()
      .from(noteImportRow)
      .where(inBatch(batch))
      .orderBy(asc(noteImportRow.position))
      .all()
      .filter((row) => row.edited || row.out !== (row.known !== null));
    /** A Quote and the text joined to it are kept together or read again together. */
    const familyOf = (row: Row) => draftOf(row).joined?.to ?? row.position;
    const broken = new Set(mine.filter((row) => !next.has(keyOf(row))).map(familyOf));
    const whole = mine.filter((row) => !broken.has(familyOf(row)));
    for (const row of whole) moved.set(row.position, next.get(keyOf(row))!);
    for (const row of whole) {
      const draft = draftOf(row);
      if (draft.joined) draft.joined.to = moved.get(draft.joined.to)!;
      kept.set(moved.get(row.position)!, { id: row.id, draft, out: row.out, edited: row.edited });
    }
    const lost = mine.length - whole.length;
    if (lost && !reset) {
      throw new AppError(
        "would_reset",
        409,
        `You changed ${countNotes(lost)} that would be split or joined. Reading the files again resets ${lost === 1 ? "it" : "them"}.`,
        { count: lost },
      );
    }
    tx.delete(noteImportRow).where(inBatch(batch)).run();
    insertRows(tx, id, rows, kept);
    results.forEach(({ problem, remarks }, position) => {
      tx.update(noteImportFile)
        .set({ problem, remarks: remarks && JSON.stringify(remarks) })
        .where(and(eq(noteImportFile.batchId, id), eq(noteImportFile.position, position)))
        .run();
    });
    return finishChange(app, tx, batch, null, shownSettings(settings, results));
  });
}

function present(work: Work, index: WorkIndex, notes: number): WorkView {
  const label = (id: string): BookLabel | null => {
    const book = index.books.get(id);
    return book ? { id, title: book.title, author: book.author, medium: book.medium } : null;
  };
  const book = work.bookId ? label(work.bookId) : null;
  return {
    id: work.id,
    ref: refOf(work),
    guess: titleFor(refOf(work)),
    match: work.match,
    answer: work.answer,
    book: book && { ...book, hidden: index.books.get(book.id)!.hidden },
    candidates: candidatesOf(work)
      .map(label)
      .filter((one) => one !== null),
    notes,
  };
}

const MOST_LOOKS = 100;
/** Shorter ones are seldom worth a question. The reader can still divide them. */
const LONG_QUOTE = 1000;

/** Quotes of several paragraphs, and Quotes that may be the words of a person their heading names. */
export function listLooks(app: App, id: string): Looks {
  const batch = find(app, app.db, id);
  const works = worksOf(app.db, id);
  const index = new WorkIndex(app, app.db);
  const looks: Looks = { generation: batch.generation, paragraphs: [], more: 0, speakers: [] };
  const speakers = new Map<string, Looks["speakers"][number]>();
  for (const row of app.db
    .select()
    .from(noteImportRow)
    .where(
      and(
        inBatch(batch),
        eq(noteImportRow.kind, "quote"),
        inArray(noteImportRow.status, ["ready", "choice"]),
      ),
    )
    .orderBy(asc(noteImportRow.position))
    .all()) {
    const draft = draftOf(row);
    const parts = draft.text.length < LONG_QUOTE ? [] : paragraphsOf(draft.text);
    if (parts.length > 1 && parts.length <= MAX_PIECES) {
      if (looks.paragraphs.length === MOST_LOOKS) looks.more++;
      else {
        const starts = parts.slice(0, 20).map((part) => shorten(part));
        looks.paragraphs.push({
          position: row.position,
          starts,
          count: parts.length,
          split: draft.split !== undefined,
        });
      }
    }
    const name = personIn(draft.chapter);
    // Somebody else that the file names is no question.
    if (!name || (draft.speaker && draft.speaker !== name)) continue;
    const work = draft.work ? works.get(draft.work) : undefined;
    const author =
      (work?.bookId && index.books.get(work.bookId)?.author) || (work ? titleFor(refOf(work)).author : "");
    if (author.toLowerCase() === name.toLowerCase()) continue;
    const key = JSON.stringify([draft.chapter, author]);
    const known = speakers.get(key);
    if (!known) {
      if (speakers.size === MOST_LOOKS) continue;
      speakers.set(key, { chapter: draft.chapter, name, author, rows: [row.position], said: draft.speaker });
    } else {
      known.rows.push(row.position);
      if (known.said !== draft.speaker) known.said = null;
    }
  }
  return { ...looks, speakers: [...speakers.values()] };
}

const MOST_WORKS = 300;

/** The works that the files name. Open questions come first, then title matches and answers. */
export function listWorks(app: App, id: string): { works: WorkView[]; more: number } {
  const batch = find(app, app.db, id);
  const works = worksOf(app.db, id);
  const used = new Map<string, number>();
  const waiting = new Set<string>();
  for (const row of app.db
    .select()
    .from(noteImportRow)
    .where(and(inBatch(batch), inArray(noteImportRow.status, ["ready", "choice"])))
    .all()) {
    for (const work of new Set(namedBy(draftOf(row)))) {
      used.set(work, (used.get(work) ?? 0) + 1);
      if (!isSettled(works.get(work)!)) waiting.add(work);
    }
  }
  const index = new WorkIndex(app, app.db);
  const rank = (work: Work) =>
    waiting.has(work.id) ? 0 : work.match === "title" && !work.answer ? 1 : work.answer ? 2 : 3;
  const all = [...works.values()]
    .filter((work) => used.has(work.id) && (waiting.has(work.id) || !work.key.startsWith("book:")))
    .sort((a, b) => rank(a) - rank(b) || used.get(b.id)! - used.get(a.id)! || (a.key < b.key ? -1 : 1));
  return {
    works: all.slice(0, MOST_WORKS).map((work) => present(work, index, used.get(work.id)!)),
    more: Math.max(0, all.length - MOST_WORKS),
  };
}

/** The works of this import and what to call them, for a page of rows. */
class Names {
  readonly works: Map<string, Work>;
  readonly index: WorkIndex;
  constructor(app: App, batchId: string) {
    this.works = worksOf(app.db, batchId);
    this.index = new WorkIndex(app, app.db);
  }
  view(id: string | null): (RowView["work"] & { medium: BookLabel["medium"] }) | null {
    const work = id ? this.works.get(id) : undefined;
    if (!work || work.answer === "none") return null;
    const ref = refOf(work);
    const book = work.bookId ? this.index.books.get(work.bookId) : undefined;
    return {
      id: work.id,
      label: book ? [book.title, book.author].filter(Boolean).join(", ") : workName(ref),
      state: book
        ? work.match === "title" && !work.answer
          ? "title"
          : "matched"
        : work.answer === "new"
          ? "new"
          : "ask",
      medium: book?.medium ?? ref.medium ?? "book",
    };
  }
}

const REASONS = {
  changed: "It looks like a newer version of a Note you imported before.",
  elsewhere: "It may be part of something you imported before.",
  twin: "Another Note in this import says the same.",
} as const;

export interface RowQuery {
  filter: Filter;
  search: string;
  group: Group;
}

const kindOrder = ["quote", "thought", "anecdote", "link"];

/** Every matching row, in the order shown, with only what sorting needs. */
function lightRows(app: App, batch: Batch, query: RowQuery, names: Names) {
  const text = (path: string) => sql`json_extract(${noteImportRow.draft}, ${path})`;
  const files = new Map(
    app.db
      .select({ position: noteImportFile.position, name: noteImportFile.name })
      .from(noteImportFile)
      .where(eq(noteImportFile.batchId, batch.id))
      .all()
      .map(({ position, name }) => [position, name]),
  );
  const { filter, search, group } = query;
  const rows = app.db
    .select({
      position: noteImportRow.position,
      file: noteImportRow.file,
      kind: noteImportRow.kind,
      workId: noteImportRow.workId,
    })
    .from(noteImportRow)
    .where(
      and(
        inBatch(batch),
        eq(noteImportRow.status, filter),
        search
          ? or(...["$.text", "$.commentary", "$.tags", "$.url"].map((path) => contains(text(path), search)))
          : undefined,
      ),
    )
    .orderBy(asc(noteImportRow.position))
    .all();
  const labels = new Map<string | null, { key: string; label: string }>();
  const labelOf = (workId: string | null) => {
    const view = names.view(workId);
    // Two ways to name one work belong together once both are known.
    const bookId = view && names.works.get(view.id)!.bookId;
    return view ? { key: bookId ?? view.id, label: view.label } : { key: "", label: "No work" };
  };
  const grouped = rows.map((row) => {
    if (group === "file") return { ...row, key: String(row.file), label: files.get(row.file)! };
    if (group === "kind") return { ...row, key: row.kind, label: row.kind };
    if (!labels.has(row.workId)) labels.set(row.workId, labelOf(row.workId));
    return { ...row, ...labels.get(row.workId)! };
  });
  if (group === "kind") grouped.sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));
  if (group === "work") {
    grouped.sort(
      (a, b) =>
        Number(!a.key) - Number(!b.key) ||
        a.label.localeCompare(b.label, "en") ||
        (a.key < b.key ? -1 : a.key > b.key ? 1 : a.position - b.position),
    );
  }
  return { rows: grouped, files };
}

function viewRow(row: Row, file: string, group: string, names: Names, titles: Map<string, string>): RowView {
  const draft = draftOf(row);
  const work = names.view(draft.work);
  const problem = row.status === "choice" ? problemOf(draft) : null;
  const cut = (text: string) => (text.length > 400 ? `${text.slice(0, 400)}…` : text);
  return {
    position: row.position,
    file,
    line: row.line,
    kind: draft.kind,
    status: row.status,
    text: cut(draft.text),
    commentary: cut(draft.commentary),
    url: draft.url,
    work: work && { id: work.id, label: work.label, state: work.state },
    also: draft.also.flatMap((id) => names.view(id)?.label ?? []),
    place: describePlace(draft.chapter, draft.page, work?.medium ?? "book"),
    speaker: draft.speaker,
    makes: piecesOf(draft).length,
    tags: draft.tags,
    edited: row.edited,
    unused: unusedIn(draft),
    reason:
      problem ??
      (row.status === "choice"
        ? "Choose which work it means."
        : row.known && row.known !== "already"
          ? row.known === "changed" && !row.earlierId
            ? REASONS.elsewhere
            : REASONS[row.known]
          : null),
    earlier:
      row.earlierId && titles.has(row.earlierId)
        ? { id: row.earlierId, title: titles.get(row.earlierId)! }
        : null,
    group,
  };
}

export function listRows(app: App, id: string, query: RowQuery, after: number): RowPage {
  const batch = find(app, app.db, id);
  const names = new Names(app, id);
  const { rows, files } = lightRows(app, batch, query, names);
  // A change can empty the last page. Show the one before it.
  const start = after < rows.length ? after : Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1) * PAGE_SIZE;
  const shown = rows.slice(start, start + PAGE_SIZE);
  const full = new Map(
    (shown.length
      ? app.db
          .select()
          .from(noteImportRow)
          .where(
            and(
              inBatch(batch),
              inArray(
                noteImportRow.position,
                shown.map(({ position }) => position),
              ),
            ),
          )
          .all()
      : []
    ).map((row) => [row.position, row]),
  );
  const titles = titlesOf(
    app,
    [...full.values()].flatMap(({ earlierId }) => earlierId ?? []),
  );
  const here = new Set(shown.map(({ key }) => key));
  const groups = new Map<string, { key: string; label: string; count: number }>();
  for (const { key, label } of rows) {
    if (!here.has(key)) continue;
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { key, label, count: 1 });
  }
  return {
    generation: batch.generation,
    total: rows.length,
    rows: shown.map(({ position, file, key }) =>
      viewRow(full.get(position)!, files.get(file)!, key, names, titles),
    ),
    groups: [...groups.values()],
    next: start + PAGE_SIZE < rows.length ? start + PAGE_SIZE : null,
  };
}

/** The places of every match, or of one group, so a selection can go past the page. */
export function listPositions(app: App, id: string, query: RowQuery, key: string | null) {
  const { rows } = lightRows(app, find(app, app.db, id), query, new Names(app, id));
  return {
    positions: rows.filter((row) => key === null || row.key === key).map(({ position }) => position),
  };
}

/** One whole Note beside the lines it came from. */
export function getRow(app: App, id: string, position: number, query: RowQuery): RowDetail {
  const batch = find(app, app.db, id);
  const row = findRow(app.db, batch, position);
  const names = new Names(app, id);
  const { rows, files } = lightRows(app, batch, query, names);
  const at = rows.findIndex((one) => one.position === position);
  const draft = wholeOf(draftOf(row));
  return {
    ...viewRow(row, files.get(row.file)!, "", names, titlesOf(app, row.earlierId ? [row.earlierId] : [])),
    draft,
    original: row.original!,
    works: namedBy(draft).map((work) => present(names.works.get(work)!, names.index, 0)),
    previous: at > 0 ? rows[at - 1]!.position : null,
    following: at >= 0 ? (rows[at + 1]?.position ?? null) : null,
  };
}

const PROBLEMS = {
  encoding: "This is not a text file, or it uses an older text format. Save it again as UTF-8.",
  empty: "There are no words in it.",
  many: "It holds more than 10,000 Notes. Split it into smaller files.",
  essay: "It is marked as an essay, and essays cannot be imported yet.",
} as const;
export const describeProblem = (problem: keyof typeof PROBLEMS) => PROBLEMS[problem];

/** Files that could not be read, and files that hold something the reader should know about. */
export function listFiles(app: App, id: string): { files: FileView[] } {
  find(app, app.db, id);
  const notes = new Map(
    app.db
      .select({ file: noteImportRow.file, total: count() })
      .from(noteImportRow)
      .where(eq(noteImportRow.batchId, id))
      .groupBy(noteImportRow.file)
      .all()
      .map(({ file, total }) => [file, total]),
  );
  const nothing = { unknown: [], emptyHeadings: [], problems: [] };
  return {
    files: app.db
      .select()
      .from(noteImportFile)
      .where(eq(noteImportFile.batchId, id))
      .orderBy(asc(noteImportFile.position))
      .all()
      .map((file) => ({
        position: file.position,
        name: file.name,
        problem: file.problem && describeProblem(file.problem),
        notes: notes.get(file.position) ?? 0,
        ...(file.remarks
          ? (JSON.parse(file.remarks) as Pick<FileView, "unknown" | "emptyHeadings" | "problems">)
          : nothing),
      }))
      .filter(
        (file) => file.problem || file.unknown.length || file.emptyHeadings.length || file.problems.length,
      ),
  };
}

/** The Notes that an import added and that are still there. */
export function listAdded(
  app: App,
  id: string,
  after: number,
): { notes: AddedNote[]; total: number; next: number | null } {
  const batch = find(app, app.db, id);
  const where = and(
    inBatch(batch),
    eq(noteImportRow.status, "added"),
    eq(note.ownerId, app.ownerId),
    sql`${note.trashedAt} is null`,
  );
  const added = app.db
    .select({ id: note.id, text: sql<string>`substr(${note.text}, 1, 200)`, url: note.url, kind: note.kind })
    .from(noteImportRow)
    .innerJoin(note, eq(note.id, noteImportRow.id))
    .where(where)
    .orderBy(asc(noteImportRow.position))
    .limit(PAGE_SIZE + 1)
    .offset(after)
    .all();
  return {
    notes: added
      .slice(0, PAGE_SIZE)
      .map(({ id: noteId, text, url, kind }) => ({ id: noteId, kind, title: shorten(text) || url || "" })),
    total: app.db
      .select({ total: count() })
      .from(noteImportRow)
      .innerJoin(note, eq(note.id, noteImportRow.id))
      .where(where)
      .get()!.total,
    next: added.length > PAGE_SIZE ? after + PAGE_SIZE : null,
  };
}

export const isFilter = (value: string | null): value is Filter =>
  FILTERS.some((filter) => filter.value === value);
