import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { insertBook, recordMilestones } from "@/features/library/server/books";
import { attachTag } from "@/features/library/server/tags";
import { type Status, tagKey } from "@/features/library/shared/library";
import { checkFacts, writeFacts } from "@/features/library/shared/media";
import type { Db } from "@/server/db/library";
import { book, bookTag, edition, importBatch, importLink, importRow, tag } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { CsvError, parseCsv } from "../shared/csv";
import type { ParsedRow } from "../shared/cells";
import { readExport, UnknownFile } from "../shared/readers";
import {
  APPLICABLE,
  type Choice,
  type choiceInput,
  FIELDS,
  type FieldName,
  MAX_SHELVES,
  type ImportRow,
  type ImportRowPage,
  type ImportSummary,
  type Incoming,
  NO_SHELF,
  mediumOf,
  type Proposal,
  type RowKind,
  type ImportSource,
  sourceOfKey,
  SOURCES,
} from "../shared/imports";
import {
  additions,
  broughtBy,
  compare,
  isbnKey,
  LibraryIndex,
  proposeAgain,
  proposeAll,
  proposeFor,
  isTakenBy,
  proposeWithTarget,
  Waiting,
  readValues,
} from "./matching";

type Batch = typeof importBatch.$inferSelect;
type Row = typeof importRow.$inferSelect;

/** Rows per commit. Small enough that a save in another tab never waits long. */
export const BATCH_ROWS = 50;
const PAGE_SIZE = 50;
const KEEP_MS = 7 * 24 * 60 * 60_000;

const CSV_MESSAGE: Record<CsvError["reason"], string> = {
  empty: "This file is empty.",
  encoding: "Couldn’t read this file. Export it again and don’t edit it before you import it.",
  unfinished: "This file looks incomplete. Export it again.",
  rows: "This file has more than 20,000 rows. Split it into smaller files.",
  columns: "One row has too many columns. Export the file again.",
  field: "One entry in this file is too long to import.",
};

function parse(bytes: Uint8Array): { source: ImportSource; rows: ParsedRow[] } {
  try {
    return readExport(parseCsv(bytes));
  } catch (error) {
    if (error instanceof CsvError) {
      const where = error.line ? ` Look at line ${error.line}.` : "";
      throw new AppError("invalid_file", 400, CSV_MESSAGE[error.reason] + where, { line: error.line });
    }
    if (error instanceof UnknownFile) throw new AppError("invalid_file", 400, error.message);
    throw error;
  }
}

const own = (app: App, id: string) => and(eq(importBatch.id, id), eq(importBatch.ownerId, app.ownerId));

function find(app: App, db: Db, id: string): Batch {
  const row = db.select().from(importBatch).where(own(app, id)).get();
  if (!row) throw notFound("import");
  return row;
}

/** End an import. Outcomes stay, and everything copied from the file goes. */
function close(app: App, tx: Db, batch: Batch, state: "applied" | "cancelled" | "expired") {
  const now = app.timestamp();
  tx.update(importRow)
    .set({ result: "skipped", resultAt: now })
    .where(and(eq(importRow.batchId, batch.id), isNull(importRow.result)))
    .run();
  tx.update(importRow)
    .set({ incoming: null, proposal: null, choice: null, shelf: null })
    .where(eq(importRow.batchId, batch.id))
    .run();
  tx.update(importBatch).set({ state, finishedAt: now }).where(eq(importBatch.id, batch.id)).run();
  const { applied, conflicts, failed } = summarize(tx, { ...batch, state });
  app.audit(tx, `import.${state}`, batch.id, `applied ${applied}, conflict ${conflicts}, failed ${failed}`);
}

const isOpen = inArray(importBatch.state, ["preview", "applying"]);

/** Forget files that nobody finished reviewing. */
export async function expireImports(app: App): Promise<void> {
  const late = and(eq(importBatch.ownerId, app.ownerId), isOpen, lt(importBatch.expiresAt, app.timestamp()));
  if (!app.db.select().from(importBatch).where(late).get()) return;
  await app.write((tx) => {
    for (const batch of tx.select().from(importBatch).where(late).all()) close(app, tx, batch, "expired");
  });
  app.library.forget();
}

const expiry = (app: App) => new Date(app.clock.now().getTime() + KEEP_MS).toISOString();

/** Read a file and compare it with the library. Nothing in the library changes here. */
export async function previewImport(
  app: App,
  bytes: Uint8Array,
  exportedOn: string | null,
): Promise<ImportSummary> {
  const { source, rows } = parse(bytes);
  const { shelf: usual, isWhole } = SOURCES[source];
  if (new Set(rows.map((row) => row.incoming?.shelf)).size > MAX_SHELVES) {
    throw new AppError("invalid_file", 400, `This file has more than ${MAX_SHELVES} different shelves.`);
  }
  const id = await app.write((tx) => {
    for (const open of tx
      .select()
      .from(importBatch)
      .where(and(eq(importBatch.ownerId, app.ownerId), isOpen))
      .all()) {
      close(app, tx, open, hasApplied(tx, open.id) ? "applied" : "cancelled");
    }
    const index = new LibraryIndex(app, tx);
    // Another service has its own files and its own dates.
    const theirs = [...index.links.values()].filter((link) => sourceOfKey(link.sourceKey) === source);
    const newest = theirs.reduce<string | null>(
      (latest, link) => (link.exportedOn && (!latest || link.exportedOn > latest) ? link.exportedOn : latest),
      null,
    );
    // Only a file known to be at least as new as the last one may update anything without asking.
    const careful = index.books.size > 0 && (!exportedOn || (newest !== null && exportedOn < newest));
    const proposals = proposeAll(rows, index, careful);
    const present = new Set(rows.flatMap((row) => (row.incoming ? [row.incoming.sourceKey] : [])));
    const missing = isWhole
      ? theirs.filter((link) => !present.has(link.sourceKey) && !index.books.get(link.bookId)!.hiddenAt)
          .length
      : 0;
    const batch: Batch = {
      id: randomUUID(),
      ownerId: app.ownerId,
      source,
      state: "preview",
      generation: 1,
      exportedOn,
      careful,
      missing,
      createdAt: app.timestamp(),
      expiresAt: expiry(app),
      finishedAt: null,
    };
    tx.insert(importBatch).values(batch).run();
    const hasUsual = usual !== null && rows.some((row) => row.incoming?.shelf === usual);
    for (const [position, row] of rows.entries()) {
      const proposal = proposals[position]!;
      const ready = APPLICABLE.includes(proposal.kind) && proposal.kind !== "choose";
      tx.insert(importRow)
        .values({
          id: randomUUID(),
          batchId: batch.id,
          line: row.line,
          shelf: row.incoming?.shelf ?? null,
          incoming: row.incoming && JSON.stringify(row.incoming),
          proposal: JSON.stringify(proposal),
          choice: "{}",
          // Finished books come first. A file without that shelf starts with everything.
          selected: ready && (!hasUsual || row.incoming?.shelf === usual),
          targetRevision: proposal.bookId ? index.books.get(proposal.bookId)!.revision : null,
          result: proposal.kind === "invalid" ? "failed" : null,
          bookId: proposal.bookId,
        })
        .run();
    }
    app.audit(tx, "import.preview", batch.id, `rows ${rows.length}`);
    return batch.id;
  });
  app.library.forget();
  return getImport(app, id);
}

const hasApplied = (db: Db, batchId: string) =>
  db
    .select({ id: importRow.id })
    .from(importRow)
    .where(and(eq(importRow.batchId, batchId), eq(importRow.result, "applied")))
    .get() !== undefined;

const kindOf = sql<RowKind | null>`json_extract(${importRow.proposal}, '$.kind')`;
/** Selected and not done. A conflict waits again once the reader selects it after looking at what changed. */
const isPending = and(
  eq(importRow.selected, true),
  or(isNull(importRow.result), eq(importRow.result, "conflict")),
);

function isUndecided(proposal: Proposal, choice: Choice): boolean {
  if (proposal.kind === "choose" && !choice.target) return true;
  return proposal.changes.some((change) => change.ask && !choice.fields?.[change.field]);
}

function summarize(db: Db, batch: Batch): ImportSummary {
  const inBatch = eq(importRow.batchId, batch.id);
  const tally = (where: SQL | undefined) =>
    db
      .select({ count: sql<number>`count(*)` })
      .from(importRow)
      .where(and(inBatch, where))
      .get()!.count;
  const kinds = db
    .select({ kind: kindOf, count: sql<number>`count(*)` })
    .from(importRow)
    .where(inBatch)
    .groupBy(kindOf)
    .all();
  const canApply = inArray(kindOf, APPLICABLE);
  const shelves = db
    .select({
      shelf: importRow.shelf,
      rows: sql<number>`count(*)`,
      selected: sql<number>`sum(${importRow.selected})`,
    })
    .from(importRow)
    .where(and(inBatch, canApply))
    .groupBy(importRow.shelf)
    .orderBy(desc(sql`count(*)`), asc(importRow.shelf))
    .all();
  const questions = db
    .select({ proposal: importRow.proposal, choice: importRow.choice })
    .from(importRow)
    .where(and(inBatch, isPending, inArray(kindOf, ["conflict", "choose"])))
    .all();
  return {
    id: batch.id,
    source: batch.source,
    state: batch.state,
    generation: batch.generation,
    exportedOn: batch.exportedOn,
    careful: batch.careful,
    missing: batch.missing,
    total: tally(undefined),
    kinds: Object.fromEntries(kinds.flatMap(({ kind, count }) => (kind ? [[kind, count]] : []))),
    shelves: shelves
      .map((item) => ({ ...item, name: item.shelf ?? NO_SHELF }))
      .map(({ shelf, ...item }) => {
        void shelf;
        return item;
      }),
    selected: tally(and(eq(importRow.selected, true), batch.state === "preview" ? isPending : undefined)),
    undecided: questions.filter((row) => isUndecided(JSON.parse(row.proposal!), JSON.parse(row.choice!)))
      .length,
    pending: tally(isPending),
    applied: tally(eq(importRow.result, "applied")),
    conflicts: tally(eq(importRow.result, "conflict")),
    failed: tally(eq(importRow.result, "failed")),
    gained:
      db
        .select({ total: sql<number | null>`sum(${importRow.gained})` })
        .from(importRow)
        .where(inBatch)
        .get()!.total ?? 0,
  };
}

export const getImport = (app: App, id: string): ImportSummary => summarize(app.db, find(app, app.db, id));

/** The import to continue, if one is open. */
export async function currentImport(app: App): Promise<{ current: ImportSummary | null }> {
  await expireImports(app);
  const open = app.db
    .select()
    .from(importBatch)
    .where(and(eq(importBatch.ownerId, app.ownerId), isOpen))
    .get();
  return { current: open ? summarize(app.db, open) : null };
}

const present = (row: Row): ImportRow => ({
  line: row.line,
  shelf: row.shelf,
  incoming: row.incoming ? (JSON.parse(row.incoming) as Incoming) : null,
  proposal: JSON.parse(row.proposal!) as Proposal,
  choice: JSON.parse(row.choice ?? "{}") as Choice,
  selected: row.selected,
  result: row.result,
});

export function listRows(app: App, id: string, kinds: RowKind[], after: number): ImportRowPage {
  const batch = find(app, app.db, id);
  if (batch.state !== "preview" && batch.state !== "applying") return { rows: [], next: null };
  const rows = app.db
    .select()
    .from(importRow)
    .where(
      and(
        eq(importRow.batchId, id),
        gt(importRow.line, after),
        kinds.length ? inArray(kindOf, kinds) : undefined,
      ),
    )
    .orderBy(asc(importRow.line))
    .limit(PAGE_SIZE + 1)
    .all();
  const shown = rows.slice(0, PAGE_SIZE);
  return { rows: shown.map(present), next: rows.length > PAGE_SIZE ? shown.at(-1)!.line : null };
}

/** Accept only an answer to the preview the reader is looking at. */
function findOpen(app: App, tx: Db, id: string, generation: number): Batch {
  const batch = find(app, tx, id);
  if (batch.state !== "preview" && batch.state !== "applying") {
    throw new AppError(
      "import_closed",
      409,
      "This import is over. Choose the file again to start a new one.",
    );
  }
  if (batch.generation !== generation) {
    throw new AppError(
      "stale_revision",
      409,
      "This preview has changed. Check it again before you continue.",
    );
  }
  return batch;
}

const lineOf = (db: Db, batchId: string, line: number) =>
  db
    .select()
    .from(importRow)
    .where(and(eq(importRow.batchId, batchId), eq(importRow.line, line)))
    .get();

/** Record choices. Every change makes a new generation, so an approval of older choices cannot be used. */
export async function chooseRows(
  app: App,
  id: string,
  input: z.output<typeof choiceInput>,
): Promise<ImportSummary> {
  return app.write((tx) => {
    const batch = findOpen(app, tx, id, input.generation);
    if (batch.state !== "preview") {
      throw new AppError("import_running", 409, "This import is still running. Wait for it to finish.");
    }
    const open = and(
      eq(importRow.batchId, id),
      or(isNull(importRow.result), eq(importRow.result, "conflict")),
    );
    const canApply = inArray(kindOf, APPLICABLE);
    for (const { name, selected } of input.shelves ?? []) {
      const onShelf = name === NO_SHELF ? isNull(importRow.shelf) : eq(importRow.shelf, name);
      tx.update(importRow)
        .set({ selected })
        .where(and(open, canApply, onShelf))
        .run();
    }
    if (input.rows?.length) {
      const index = new LibraryIndex(app, tx);
      for (const { line, selected, target, fields } of input.rows) {
        const row = tx
          .select()
          .from(importRow)
          .where(and(open, canApply, eq(importRow.line, line)))
          .get();
        if (!row) throw notFound("row");
        const { proposal, choice, incoming } = present(row);
        let next = proposal;
        // The revision belongs to the comparison the reader saw. Only a new comparison may move it.
        let { targetRevision } = row;
        if (target) {
          const read = proposeWithTarget(
            incoming!,
            proposal,
            target,
            index,
            batch.careful,
            (line) => lineOf(tx, id, line)?.bookId ?? null,
          );
          if (proposal.kind !== "choose" || !read) throw notFound("match");
          next = read;
          targetRevision = read.bookId ? index.books.get(read.bookId)!.revision : null;
          // Joining a row that adds a book needs that row too.
          if (target !== "new" && "line" in target && !read.bookId) {
            tx.update(importRow)
              .set({ selected: true })
              .where(and(open, canApply, eq(importRow.line, target.line)))
              .run();
          }
        }
        tx.update(importRow)
          .set({
            selected: selected ?? (target ? true : row.selected),
            proposal: JSON.stringify(next),
            choice: JSON.stringify({
              target: target ?? choice.target,
              fields: target ? {} : { ...choice.fields, ...fields },
            }),
            bookId: next.bookId,
            targetRevision,
          })
          .where(eq(importRow.id, row.id))
          .run();
      }
    }
    if (input.all) {
      for (const row of tx
        .select()
        .from(importRow)
        .where(and(open, eq(importRow.selected, true), inArray(kindOf, ["conflict", "choose"])))
        .all()) {
        const { proposal, choice } = present(row);
        const asked = proposal.changes.filter((change) => change.ask).map((change) => change.field);
        const fields = Object.fromEntries(asked.map((field) => [field, input.all]));
        tx.update(importRow)
          .set({ choice: JSON.stringify({ ...choice, fields: { ...fields, ...choice.fields } }) })
          .where(eq(importRow.id, row.id))
          .run();
      }
    }
    const next = { ...batch, generation: batch.generation + 1, expiresAt: expiry(app) };
    tx.update(importBatch).set(next).where(own(app, id)).run();
    return summarize(tx, next);
  });
}

type Outcome = { result: "applied" | "conflict" | "failed"; bookId: string | null; gained: number };

function addEdition(app: App, tx: Db, bookId: string, incoming: Incoming): string {
  const details = {
    isbn: incoming.isbn,
    binding: incoming.binding,
    publisher: incoming.publisher,
    year: incoming.year,
    pages: incoming.pages,
  };
  const isbns = [incoming.isbn, incoming.otherIsbn].filter((isbn) => isbn !== null).map(isbnKey);
  const known = tx
    .select()
    .from(edition)
    .where(eq(edition.bookId, bookId))
    .orderBy(asc(edition.createdAt))
    .all();
  // A file says nothing about which version of anything but a book the reader has.
  if (mediumOf(incoming) !== "book" && known[0]) return known[0].id;
  const linked = new Set(
    tx
      .select({ id: importLink.editionId })
      .from(importLink)
      .where(eq(importLink.bookId, bookId))
      .all()
      .map((item) => item.id),
  );
  // Use the edition with this ISBN, or one the reader left blank. An edition they described differently stays theirs.
  const match =
    known.find((item) => item.isbn && isbns.includes(isbnKey(item.isbn))) ??
    known.find(
      (item) =>
        !linked.has(item.id) &&
        Object.entries(details).every(([field, value]) =>
          [null, value].includes(item[field as keyof typeof details]),
        ),
    );
  if (!match) {
    const id = randomUUID();
    tx.insert(edition)
      .values({ ...details, id, ownerId: app.ownerId, bookId, createdAt: app.timestamp() })
      .run();
    return id;
  }
  const filled = Object.fromEntries(
    Object.entries(details).map(([field, value]) => [field, match[field as keyof typeof details] ?? value]),
  );
  tx.update(edition).set(filled).where(eq(edition.id, match.id)).run();
  return match.id;
}

function saveLink(
  app: App,
  tx: Db,
  batch: Batch,
  incoming: Incoming,
  place: { bookId: string; editionId: string },
  applied: object,
  declined: object,
) {
  const values = {
    ...place,
    applied: JSON.stringify(applied),
    declined: JSON.stringify(declined),
    exportedOn: batch.exportedOn,
    updatedAt: app.timestamp(),
  };
  // An older file never hides that a newer one was used. Nobody knows how new an undated file is, so its date stays open.
  const newest = batch.exportedOn && sql`max(coalesce(${importLink.exportedOn}, ''), ${batch.exportedOn})`;
  tx.insert(importLink)
    .values({ ...values, id: randomUUID(), ownerId: app.ownerId, sourceKey: incoming.sourceKey })
    .onConflictDoUpdate({
      target: [importLink.ownerId, importLink.sourceKey],
      set: { ...values, exportedOn: newest },
    })
    .run();
}

const tagsOn = (tx: Db, bookId: string) =>
  new Set(
    tx
      .select({ key: tag.key })
      .from(bookTag)
      .innerJoin(tag, eq(bookTag.tagId, tag.id))
      .where(eq(bookTag.itemId, bookId))
      .all()
      .map(({ key }) => key),
  );

/** Whether a book that the preview did not know, and no row of the file has, may be the one a new row would add. */
function isHereNow(tx: Db, stored: Row, incoming: Incoming, index: LibraryIndex): boolean {
  if (index.withWork(incoming).length) return true;
  if (mediumOf(incoming) !== "book") return false;
  const near = index.withNear(incoming).map((row) => row.id);
  if (!near.length) return false;
  const taken = tx
    .select({ id: importRow.bookId })
    .from(importRow)
    .where(and(eq(importRow.batchId, stored.batchId), inArray(importRow.bookId, near)))
    .all();
  return near.some((id) => !taken.some((row) => row.id === id));
}

function applyRow(app: App, tx: Db, batch: Batch, row: ImportRow, stored: Row, index: LibraryIndex): Outcome {
  const { incoming, proposal, choice } = row;
  const none = { bookId: stored.bookId, gained: 0 };
  if (!incoming) return { ...none, result: "failed" };
  let bookId = proposal.bookId;
  let fromFile = false;
  const { target } = choice;
  if (proposal.kind === "choose" && !bookId) {
    if (!target) return { ...none, result: "failed" };
    if (target !== "new" && "line" in target) {
      const twin = lineOf(tx, batch.id, target.line);
      // Without the earlier row there is nothing to join yet, so this row is asked about again.
      if (twin?.result !== "applied" || !twin.bookId) return { ...none, result: "conflict" };
      bookId = twin.bookId;
      fromFile = true;
    }
  }
  const link = tx
    .select()
    .from(importLink)
    .where(and(eq(importLink.ownerId, app.ownerId), eq(importLink.sourceKey, incoming.sourceKey)))
    .get();

  if (!bookId) {
    // The same book may have been added by hand since the preview.
    if (link || (proposal.kind === "new" && isHereNow(tx, stored, incoming, index)))
      return { ...none, result: "conflict" };
    const values = {
      title: incoming.title,
      author: incoming.author,
      status: incoming.status ?? ("unread" as const),
      rating: incoming.rating,
      finishedOn: incoming.finishedOn,
      readCount: incoming.readCount ?? undefined,
      firstYear: incoming.firstYear ?? null,
      medium: mediumOf(incoming),
      facts: writeFacts(checkFacts(mediumOf(incoming), incoming.facts ?? {}) ?? {}),
    };
    const { isbn, binding, publisher, year, pages } = incoming;
    const added = insertBook(
      app,
      tx,
      values,
      { isbn, binding, publisher, year, pages, language: null, contents: null },
      "import",
    );
    // Later rows of this group must find the book too.
    index.addBook(tx.select().from(book).where(eq(book.id, added.bookId)).get()!);
    index.addEdition(added.bookId, isbn);
    const { title, author, status, rating, finishedOn } = incoming;
    const { readCount } = incoming;
    const tags = incoming.tags ?? [];
    for (const name of tags) attachTag(app, tx, "books", added.bookId, name);
    const applied = Object.fromEntries(
      Object.entries({ title, author, status, rating, finishedOn, readCount }).filter(
        ([, value]) => value !== null,
      ),
    );
    const { firstYear } = values;
    saveLink(app, tx, batch, incoming, added, { ...applied, tags, firstYear }, {});
    return { result: "applied", bookId: added.bookId, gained: added.gained };
  }

  const current = tx
    .select()
    .from(book)
    .where(and(eq(book.id, bookId), eq(book.ownerId, app.ownerId)))
    .get();
  if (!current || current.hiddenAt) return { ...none, result: "conflict" };
  if (!fromFile && current.revision !== stored.targetRevision) return { ...none, result: "conflict" };

  const links = tx
    .select()
    .from(importLink)
    .where(and(eq(importLink.ownerId, app.ownerId), eq(importLink.bookId, bookId)))
    .all();
  // An earlier row may have taken this work since the preview. Only the reader can say that both are the same.
  if (!link && !target && current.medium !== "book" && isTakenBy(incoming.sourceKey, links))
    return { ...none, result: "conflict" };

  const applied = link ? readValues(link.applied) : {};
  const declined = link ? readValues(link.declined) : {};
  const updates: Partial<Record<FieldName, unknown>> = {};
  // The earlier row of the file has only now added the book, so this is the first chance to compare.
  const changes = fromFile ? compare(incoming, current, link, links, batch.careful) : proposal.changes;
  if (fromFile && changes.some((change) => change.ask)) return { bookId, gained: 0, result: "conflict" };
  for (const { field, incoming: value, ask } of changes) {
    const decision = ask ? (choice.fields?.[field] ?? "later") : "use";
    if (decision === "use") {
      updates[field] = value;
      applied[field] = value;
      delete declined[field];
    }
    if (decision === "keep") declined[field] = value;
  }
  for (const field of FIELDS) {
    // Values that already agree become the point that later files are compared with.
    if (incoming[field] !== null && incoming[field] === (updates[field] ?? current[field])) {
      applied[field] = incoming[field];
    }
  }
  if (!link) {
    // Joined although the file names it in another way. The reader's own words stay, now and next time.
    for (const field of ["title", "author"] as const) {
      const isOpen = changes.some((change) => change.field === field);
      if (incoming[field] && applied[field] === undefined && !isOpen) declined[field] = incoming[field];
    }
  }
  const editionId = link?.editionId ?? addEdition(app, tx, bookId, incoming);
  // Compared again, because an earlier row of this file may have brought the same. Only what the preview showed is added,
  // and nothing while a question on the row is still open.
  const waits = changes.some(({ field, ask }) => ask && (choice.fields?.[field] ?? "later") === "later");
  const has = tagsOn(tx, bookId);
  const fresh = additions(incoming, current, links, has);
  const shown = fromFile ? (batch.careful ? undefined : fresh) : proposal.adds;
  const isShown = (name: string) => !waits && shown?.tags.includes(name);
  const added = fresh.tags.filter(isShown);
  for (const name of added) attachTag(app, tx, "books", bookId, name);
  const fills = !waits && shown?.firstYear ? fresh.firstYear : null;
  const before = link ? broughtBy(link) : {};
  // One the reader had already added counts as brought too, so taking it off later lasts.
  const agreed = waits || !shown ? [] : (incoming.tags ?? []).filter((name) => has.has(tagKey(name)));
  const tags = [...new Set([...(before.tags ?? []), ...agreed, ...added])];
  const sameYear = !waits && shown && current.firstYear === incoming.firstYear ? current.firstYear : null;
  const brought = { tags, firstYear: fills ?? before.firstYear ?? sameYear };
  saveLink(app, tx, batch, incoming, { bookId, editionId }, { ...applied, ...brought }, declined);
  const firstYear = current.firstYear ?? fills;
  const revision = current.revision + 1;
  const isOtherMedium = current.medium !== "book";
  // A file of ratings has no count, and a finished work was finished at least once.
  const isFirstFinish =
    isOtherMedium && updates.status === "finished" && !current.readCount && !updates.readCount;
  // The names found for its world may belong to another film of the same title.
  const isAnother =
    isOtherMedium && Boolean(updates.title || updates.author || firstYear !== current.firstYear);
  if (Object.keys(updates).length || firstYear !== current.firstYear) {
    tx.update(book)
      .set({
        ...(updates as Partial<typeof book.$inferInsert>),
        ...(isFirstFinish && { readCount: 1 }),
        ...(isAnother && { research: null }),
        firstYear,
        revision,
        updatedAt: app.timestamp(),
      })
      .where(eq(book.id, bookId))
      .run();
    // Another row for this book that only adds an edition is unaffected by these values.
    for (const other of tx
      .select()
      .from(importRow)
      .where(and(eq(importRow.batchId, batch.id), isPending, eq(importRow.bookId, bookId)))
      .all()) {
      if (other.id !== stored.id && !present(other).proposal.changes.length) {
        tx.update(importRow).set({ targetRevision: revision }).where(eq(importRow.id, other.id)).run();
      }
    }
  }
  const status =
    (updates.status as Status | undefined) ?? (current.status === incoming.status ? current.status : null);
  const gained = status ? recordMilestones(app, tx, bookId, status, "import") : 0;
  return { result: "applied", bookId, gained };
}

/**
 * Apply the next rows of an approved import. Each call is one commit, so a stop between calls loses nothing and the next
 * call carries on after the last finished row.
 */
export async function applyImport(
  app: App,
  id: string,
  generation: number,
  limit = BATCH_ROWS,
): Promise<ImportSummary> {
  const summary = await app.write((tx) => {
    let batch = findOpen(app, tx, id, generation);
    if (batch.state === "preview") app.audit(tx, "import.approve", id, `generation ${generation}`);
    batch = { ...batch, state: "applying", expiresAt: expiry(app) };
    const rows = tx
      .select()
      .from(importRow)
      .where(and(eq(importRow.batchId, id), isPending))
      .orderBy(asc(importRow.line))
      .limit(limit)
      .all();
    const index = new LibraryIndex(app, tx);
    for (const { id: rowId } of rows) {
      // Applying an earlier row can update this one, so read it as it is now.
      const stored = tx.select().from(importRow).where(eq(importRow.id, rowId)).get()!;
      const outcome = applyRow(app, tx, batch, present(stored), stored, index);
      tx.update(importRow)
        .set({ ...outcome, selected: outcome.result !== "conflict", resultAt: app.timestamp() })
        .where(eq(importRow.id, stored.id))
        .run();
    }
    const { pending } = summarize(tx, batch);
    let conflicts = 0;
    if (!pending) {
      // Show what changed in the meantime. These rows need a fresh approval.
      const fresh = new LibraryIndex(app, tx);
      const rowsLeft = tx
        .select()
        .from(importRow)
        .where(
          and(
            eq(importRow.batchId, id),
            or(isNull(importRow.result), eq(importRow.result, "conflict")),
            inArray(kindOf, APPLICABLE),
          ),
        )
        .orderBy(asc(importRow.line))
        .all()
        .map((row) => ({ line: row.line, incoming: present(row).incoming!, bookId: row.bookId }));
      const waiting = new Waiting(rowsLeft);
      for (const stored of tx
        .select()
        .from(importRow)
        .where(and(eq(importRow.batchId, id), eq(importRow.result, "conflict")))
        .all()) {
        const row = present(stored);
        const link = fresh.links.get(row.incoming!.sourceKey);
        // A book stays with its row. For the rest, another row may have taken the work, unless the reader picked it.
        const isSettled = mediumOf(row.incoming!) === "book" || Boolean(row.choice.target);
        const known = link?.bookId ?? (isSettled ? stored.bookId : null);
        const proposal = known
          ? proposeFor(row.incoming!, fresh.books.get(known)!, fresh, batch.careful)
          : proposeAgain(row.incoming!, row.line, fresh, batch.careful, waiting);
        // The work that the reader picked stays picked. Only the answers about its values are asked again.
        const picked = known && row.choice.target ? { target: { bookId: known } } : {};
        waiting.move(row.line, proposal.bookId);
        const settled = !APPLICABLE.includes(proposal.kind);
        if (!settled) conflicts++;
        tx.update(importRow)
          .set({
            proposal: JSON.stringify(proposal),
            choice: JSON.stringify(picked),
            selected: false,
            // Both sides may agree by now, which leaves nothing to ask.
            result: settled ? "skipped" : "conflict",
            bookId: proposal.bookId,
            targetRevision: proposal.bookId ? fresh.books.get(proposal.bookId)!.revision : null,
          })
          .where(eq(importRow.id, stored.id))
          .run();
      }
      if (conflicts) batch = { ...batch, state: "preview", generation: generation + 1 };
    }
    tx.update(importBatch).set(batch).where(own(app, id)).run();
    if (!pending && !conflicts) {
      close(app, tx, batch, "applied");
      batch = find(app, tx, id);
    }
    return summarize(tx, batch);
  });
  if (summary.state === "applied") app.library.forget();
  return summary;
}

/** Stop here. Rows that were applied stay applied, and the rest of the file is forgotten. */
export async function endImport(app: App, id: string): Promise<ImportSummary> {
  const summary = await app.write((tx) => {
    const batch = find(app, tx, id);
    if (batch.state === "preview" || batch.state === "applying") {
      close(app, tx, batch, hasApplied(tx, id) ? "applied" : "cancelled");
    }
    return summarize(tx, find(app, tx, id));
  });
  app.library.forget();
  return summary;
}
