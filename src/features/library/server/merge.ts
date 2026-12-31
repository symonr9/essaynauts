import "server-only";
import { and, count, eq, gt, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { removeUnusedImages } from "@/features/essays/server/images";
import { creditFor } from "@/features/lookup/shared/lookup";
import type { Db } from "@/server/db/library";
import {
  auditEvent,
  book,
  earning,
  bookTag,
  creature,
  edition,
  essay,
  essayBook,
  essayCitation,
  importBatch,
  importDraft,
  importLink,
  importRow,
  importSource,
  milestone,
  note,
  noteBook,
  planetEvent,
  planetSource,
  plant,
  savedPromptBook,
  specimen,
  wonder,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { showPresetsOf } from "@/features/worlds/server/settle";
import { type Book, MAX_REFLECTION } from "../shared/library";
import { checkFacts, oneOf, readFacts, writeFacts } from "../shared/media";
import type { mergeInput, MergePreview } from "../shared/merge";
import { findBook, getBook, own, stale } from "./books";

type Row = typeof book.$inferSelect;
type Edition = typeof edition.$inferSelect;

/** Find both entries, and refuse a pair that cannot become one. */
function pairOf(app: App, db: Db, id: string, fromId: string): { into: Row; from: Row } {
  if (id === fromId) throw new AppError("invalid_input", 400, "Choose another entry.");
  const [into, from] = [findBook(app, db, id), findBook(app, db, fromId)];
  if (into.medium !== from.medium) {
    throw new AppError(
      "other_medium",
      409,
      `One is ${oneOf(into.medium)} and the other ${oneOf(from.medium)}, so they can’t be merged.`,
    );
  }
  return { into, from };
}

const DETAILS = ["isbn", "binding", "publisher", "year", "pages", "language", "contents"] as const;
const isBlank = (one: Edition) => DETAILS.every((name) => one[name] === null);
const isSame = (one: Edition, two: Edition) => DETAILS.every((name) => one[name] === two[name]);

const editionsOf = (db: Db, bookId: string) =>
  db.select().from(edition).where(eq(edition.bookId, bookId)).all();

/** Two worlds share one event, whichever way round they are named. */
const pairKey = (one: string, two: string) => [one, two].sort().join(" ");

/** Which finds of the other entry can move, and which have no place because this one already has the same. */
function wondersOf(db: Db, intoId: string, fromId: string) {
  const touching = (id: string) =>
    db
      .select()
      .from(wonder)
      .where(or(eq(wonder.bookId, id), eq(wonder.otherBookId, id)))
      .all();
  const partner = (row: typeof wonder.$inferSelect, id: string) =>
    row.bookId === id ? row.otherBookId : row.bookId;
  const mine = touching(intoId);
  const hasArtifact = mine.some(({ kind }) => kind === "artifact");
  const met = new Set(mine.filter(({ kind }) => kind === "celestial").map((row) => partner(row, intoId)));
  const theirs = touching(fromId).map((row) => {
    const other = partner(row, fromId);
    const isLeft = row.kind === "artifact" ? hasArtifact : other === intoId || met.has(other);
    return { id: row.id, kind: row.kind, other, isLeft };
  });
  const left = theirs.filter(({ isLeft }) => isLeft);
  return {
    moves: theirs.filter(({ isLeft }) => !isLeft),
    left,
    between: left.filter(({ other }) => other === intoId),
  };
}

/** Milestones this entry has too, whose Flora was never drawn. A drawn one is a resident by now, and moves. */
const ungrown = (db: Db, intoId: string, fromId: string) =>
  db
    .select({ id: milestone.id })
    .from(milestone)
    .where(
      and(
        eq(milestone.bookId, fromId),
        inArray(
          milestone.kind,
          db.select({ kind: milestone.kind }).from(milestone).where(eq(milestone.bookId, intoId)),
        ),
        notInArray(milestone.id, db.select({ id: specimen.id }).from(specimen)),
      ),
    )
    .all();

export function previewMerge(app: App, id: string, fromId: string): MergePreview {
  const { db } = app;
  const { into, from } = pairOf(app, db, id, fromId);
  const kept = { ...into, ...filled(into, from) };
  /** What this entry leaves blank and does not take. */
  const lost = <Name extends "startedOn" | "finishedOn" | "description">(name: Name) =>
    kept[name] === null ? from[name] : null;
  const exists = (part: ReturnType<typeof sql>) => sql`exists (select 1 from ${part})`;
  const total = (table: typeof note | typeof specimen, where: ReturnType<typeof and>) =>
    db.select({ total: count() }).from(table).where(where).get()!.total;
  const linked = (essayId: unknown, bookId: string) =>
    or(
      exists(sql`${essayBook} where ${essayBook.essayId} = ${essayId} and ${essayBook.bookId} = ${bookId}`),
      exists(
        sql`${essayCitation} where ${essayCitation.essayId} = ${essayId} and ${essayCitation.bookId} = ${bookId} and ${essayCitation.used}`,
      ),
    );
  const mine = editionsOf(db, id);
  const tagsOf = (bookId: string) =>
    db.select({ id: bookTag.tagId }).from(bookTag).where(eq(bookTag.itemId, bookId));
  const { left, between } = wondersOf(db, id, fromId);
  const theirs = editionsOf(db, fromId);
  return {
    from: { id: from.id, title: from.title, author: from.author, revision: from.revision },
    notes: total(
      note,
      and(
        isNull(note.trashedAt),
        or(
          eq(note.bookId, fromId),
          exists(sql`${noteBook} where ${noteBook.noteId} = ${note.id} and ${noteBook.bookId} = ${fromId}`),
        ),
      ),
    ),
    essays: db
      .select({ total: count() })
      .from(essay)
      .where(and(isNull(essay.trashedAt), linked(essay.id, fromId)))
      .get()!.total,
    tags: db
      .select({ total: count() })
      .from(bookTag)
      .where(and(eq(bookTag.itemId, fromId), notInArray(bookTag.tagId, tagsOf(id))))
      .get()!.total,
    editionIds: theirs.map((one) => one.id),
    editions: theirs.filter((one) => !isBlank(one) && !mine.some((own) => isSame(own, one))).length,
    residents: total(specimen, eq(specimen.bookId, fromId)),
    flora: ungrown(db, id, fromId).length,
    startedOn: lost("startedOn"),
    finishedOn: lost("finishedOn"),
    description: lost("description") !== null,
    // Everything a Note says about either entry comes together in one place.
    parts: db.get<{ total: number }>(sql`select count(*) as total from (
      select id from (
        select ${note.id} as id, ${note.chapter} as part from ${note}
          where ${note.bookId} in (${id}, ${fromId}) and ${note.trashedAt} is null
        union
        select ${note.id}, ${noteBook.part} from ${noteBook} join ${note} on ${note.id} = ${noteBook.noteId}
          where ${noteBook.bookId} in (${id}, ${fromId}) and ${note.trashedAt} is null
      ) where part <> '' group by id having count(*) > 1)`)!.total,
    artifacts: left.filter(({ kind }) => kind === "artifact").length,
    events: left.filter(({ kind }) => kind === "celestial").length - between.length,
    between: between.length > 0,
  };
}

/**
 * The dates of one reading. Both finished, and one knows when it began and the other when it ended: that is one
 * reading. Anything else could be two, so the dates move as a pair or not at all.
 */
function datesOf(into: Row, from: Row): Pick<Row, "startedOn" | "finishedOn"> {
  const { startedOn, finishedOn } = into;
  if (!startedOn && !finishedOn) return { startedOn: from.startedOn, finishedOn: from.finishedOn };
  const [start, finish] = [startedOn ?? from.startedOn, finishedOn ?? from.finishedOn];
  const isAgreed =
    (!from.startedOn || from.startedOn === start) && (!from.finishedOn || from.finishedOn === finish);
  if (into.status !== "finished" || from.status !== "finished" || !isAgreed || !start || !finish) {
    return { startedOn, finishedOn };
  }
  // A year alone is compared as a year.
  const size = Math.min(start.length, finish.length);
  return start.slice(0, size) <= finish.slice(0, size)
    ? { startedOn: start, finishedOn: finish }
    : { startedOn, finishedOn };
}

/** Values for the entry that stays. Its own always win, and the other one fills what it leaves blank. */
function filled(into: Row, from: Row): Partial<Row> {
  const blank = <Name extends keyof Row>(...names: Name[]) =>
    names.every((name) => into[name] === null)
      ? (Object.fromEntries(names.map((name) => [name, from[name]])) as Pick<Row, Name>)
      : {};
  const [mine, theirs] = [into.reflection?.trim(), from.reflection?.trim()];
  const reflection = mine && theirs && mine !== theirs ? `${mine}\n\n${theirs}` : mine || theirs || null;
  if (reflection && reflection.length > MAX_REFLECTION) {
    throw new AppError(
      "too_long",
      409,
      "Your two reflections are too long to combine. Shorten one, then merge.",
    );
  }
  // Details a newer version wrote stay as they are.
  const known = readFacts(into.medium, into.facts);
  const isReadable = into.facts === null || Object.keys(known).length > 0;
  const facts = checkFacts(into.medium, {
    ...readFacts(into.medium, from.facts),
    ...known,
  });
  // Words from a catalog need its credit, which comes from the search result. The two never part.
  const lends = ({ lookupKey }: Row) => Boolean(lookupKey && creditFor(lookupKey)?.words);
  const takesKey = into.lookupKey === null && (into.description === null || !lends(from));
  const takesWords = takesKey || into.lookupKey === from.lookupKey || (!lends(from) && !lends(into));
  return {
    // Values that only make sense together move together, so two readings or two series never mix.
    ...datesOf(into, from),
    ...blank("series", "seriesPlace"),
    // A cover that was lost leaves its source behind, so only the picture counts.
    ...(into.coverFile === null &&
      from.coverFile !== null && {
        coverFile: from.coverFile,
        coverSource: from.coverSource,
        coverCrop: from.coverCrop,
      }),
    ...blank("rating"),
    ...blank("genre"),
    ...blank("firstYear"),
    ...(takesWords && blank("description")),
    ...(takesKey && blank("lookupKey")),
    ...blank("url"),
    author: into.author || from.author,
    status: into.status === "unread" ? from.status : into.status,
    readCount: Math.max(into.readCount, from.readCount),
    reflection,
    ...(isReadable && facts && { facts: writeFacts(facts) }),
  };
}

/** Move the other entry's editions, joining those that say the same. Returns the one to show first. */
function moveEditions(app: App, tx: Db, into: Row, from: Row): string | null {
  const mine = editionsOf(tx, into.id);
  let theirs = from.preferredEditionId;
  for (const one of editionsOf(tx, from.id)) {
    const twin = isBlank(one) ? undefined : mine.find((own) => isSame(own, one));
    if (!twin) {
      tx.update(edition).set({ bookId: into.id }).where(eq(edition.id, one.id)).run();
      continue;
    }
    tx.update(note).set({ editionId: twin.id }).where(eq(note.editionId, one.id)).run();
    tx.update(importLink).set({ editionId: twin.id }).where(eq(importLink.editionId, one.id)).run();
    tx.delete(edition).where(eq(edition.id, one.id)).run();
    if (theirs === one.id) theirs = twin.id;
  }
  const all = editionsOf(tx, into.id);
  const named = (id: string | null) => all.find((one) => one.id === id && !isBlank(one))?.id;
  const preferred = named(into.preferredEditionId) ?? named(theirs) ?? into.preferredEditionId;
  const isUsed = (id: string) =>
    tx.select({ id: note.id }).from(note).where(eq(note.editionId, id)).limit(1).get() ??
    tx.select({ id: importLink.id }).from(importLink).where(eq(importLink.editionId, id)).limit(1).get();
  // An edition that says nothing and that nothing names would only stand beside the others.
  for (const { id } of all.filter((one) => isBlank(one) && one.id !== preferred && !isUsed(one.id))) {
    tx.delete(edition).where(eq(edition.id, id)).run();
  }
  return preferred;
}

/** Discoveries keep their shape and their planet. Only the work they came from changes. */
function moveDiscoveries(tx: Db, intoId: string, fromId: string): void {
  const has = tx
    .select({ id: planetSource.planetId })
    .from(planetSource)
    .where(eq(planetSource.bookId, intoId));
  tx.delete(planetSource)
    .where(and(eq(planetSource.bookId, fromId), inArray(planetSource.planetId, has)))
    .run();
  tx.update(planetSource).set({ bookId: intoId }).where(eq(planetSource.bookId, fromId)).run();
  tx.update(plant).set({ bookId: intoId }).where(eq(plant.bookId, fromId)).run();
  tx.update(specimen).set({ bookId: intoId }).where(eq(specimen.bookId, fromId)).run();
  tx.update(planetEvent).set({ bookId: intoId }).where(eq(planetEvent.bookId, fromId)).run();
  // Both entries are one work, so it counts once, and not again if either already led to a planet.
  const countOf = (id: string) => and(eq(earning.kind, "work"), eq(earning.itemId, id));
  const theirs = tx.select().from(earning).where(countOf(fromId)).get();
  if (theirs) {
    if (tx.select().from(earning).where(countOf(intoId)).get()) {
      if (!theirs.waits) tx.update(earning).set({ waits: false }).where(countOf(intoId)).run();
      tx.delete(earning).where(countOf(fromId)).run();
    } else tx.update(earning).set({ itemId: intoId }).where(countOf(fromId)).run();
  }
  const earned = tx.select({ kind: milestone.kind }).from(milestone).where(eq(milestone.bookId, intoId));
  tx.delete(milestone)
    .where(and(eq(milestone.bookId, fromId), inArray(milestone.kind, earned)))
    .run();
  tx.update(milestone).set({ bookId: intoId }).where(eq(milestone.bookId, fromId)).run();
  const { moves, left } = wondersOf(tx, intoId, fromId);
  for (const { id } of left) tx.delete(wonder).where(eq(wonder.id, id)).run();
  for (const { id, other } of moves) {
    const [bookId, otherBookId = null] = other ? pairKey(intoId, other).split(" ") : [intoId];
    tx.update(wonder).set({ bookId: bookId!, otherBookId }).where(eq(wonder.id, id)).run();
  }
}

/** A Note linked to both entries keeps the part it names, such as an episode, when only one link has it. */
function keepParts(tx: Db, intoId: string, fromId: string): void {
  tx.run(sql`update note_book set part = other.part from note_book as other
    where note_book.book_id = ${intoId} and note_book.part = ''
    and other.part <> '' and other.note_id = note_book.note_id and other.book_id = ${fromId}`);
}

/** Point every link at the entry that stays, once each. */
function moveLinks(app: App, tx: Db, intoId: string, fromId: string): void {
  tx.update(note).set({ bookId: intoId }).where(eq(note.bookId, fromId)).run();
  tx.update(essayCitation).set({ bookId: intoId }).where(eq(essayCitation.bookId, fromId)).run();
  tx.update(importLink).set({ bookId: intoId }).where(eq(importLink.bookId, fromId)).run();
  tx.update(importRow).set({ bookId: intoId }).where(eq(importRow.bookId, fromId)).run();
  for (const [links, column, item] of [
    [noteBook, noteBook.bookId, noteBook.noteId],
    [essayBook, essayBook.bookId, essayBook.essayId],
    [savedPromptBook, savedPromptBook.bookId, savedPromptBook.promptId],
  ] as const) {
    if (links === noteBook) keepParts(tx, intoId, fromId);
    const has = tx.select({ id: item }).from(links).where(eq(column, intoId));
    tx.delete(links)
      .where(and(eq(column, fromId), inArray(item, has)))
      .run();
    tx.update(links).set({ bookId: intoId }).where(eq(column, fromId)).run();
  }
  const has = tx.select({ id: bookTag.tagId }).from(bookTag).where(eq(bookTag.itemId, intoId));
  tx.delete(bookTag)
    .where(and(eq(bookTag.itemId, fromId), inArray(bookTag.tagId, has)))
    .run();
  tx.update(bookTag).set({ itemId: intoId }).where(eq(bookTag.itemId, fromId)).run();
  // A Quote from one that also linked to the other now has it as its source only.
  tx.run(sql`update note set chapter = link.part from note_book as link
    where note.book_id = ${intoId} and note.chapter = ''
    and link.note_id = note.id and link.book_id = ${intoId} and link.part <> ''`);
  const quoted = tx.select({ id: note.id }).from(note).where(eq(note.bookId, intoId));
  tx.delete(noteBook)
    .where(and(eq(noteBook.bookId, intoId), inArray(noteBook.noteId, quoted)))
    .run();
  // These hold IDs inside JSON. An ID is random, so it cannot be part of anything else.
  tx.update(creature)
    .set({ context: sql`replace(${creature.context}, ${fromId}, ${intoId})` })
    .where(and(eq(creature.ownerId, app.ownerId), sql`instr(${creature.context}, ${fromId}) > 0`))
    .run();
  tx.update(importSource)
    .set({ bookId: intoId })
    .where(and(eq(importSource.ownerId, app.ownerId), eq(importSource.bookId, fromId)))
    .run();
  tx.update(importDraft)
    .set({ book: sql`replace(${importDraft.book}, ${fromId}, ${intoId})` })
    .where(eq(importDraft.ownerId, app.ownerId))
    .run();
  // A tab that has a review open still knows the old ID, so it has to open the review again.
  tx.update(importSource)
    .set({ editor: null, proposal: sql`replace(${importSource.proposal}, ${fromId}, ${intoId})` })
    .where(and(eq(importSource.ownerId, app.ownerId), sql`instr(${importSource.proposal}, ${fromId}) > 0`))
    .run();
}

/** Bring everything from one entry into another and remove the empty one. All of it happens, or none does. */
export async function mergeBooks(app: App, id: string, input: z.output<typeof mergeInput>): Promise<Book> {
  await app.write((tx) => {
    const { into, from } = pairOf(app, tx, id, input.from);
    if (into.revision !== input.baseRevision || from.revision !== input.fromRevision) throw stale();
    // An open import has already decided which entry each of its rows belongs to.
    const open = tx
      .select({ id: importBatch.id })
      .from(importBatch)
      .where(
        and(
          eq(importBatch.ownerId, app.ownerId),
          inArray(importBatch.state, ["preview", "applying"]),
          gt(importBatch.expiresAt, app.timestamp()),
        ),
      )
      .get();
    if (open) {
      throw new AppError(
        "import_open",
        409,
        "You have an import in progress. Finish or cancel it, then merge.",
      );
    }
    const values = filled(into, from);
    moveLinks(app, tx, into.id, from.id);
    const preferredEditionId = moveEditions(app, tx, into, from);
    moveDiscoveries(tx, into.id, from.id);
    // Nothing about a hidden work is sent, so what waited takes its built-in design.
    if (into.hiddenAt) showPresetsOf(app, tx, into.id);
    tx.delete(book).where(own(app, from.id)).run();
    tx.update(book)
      .set({ ...values, preferredEditionId, revision: into.revision + 1, updatedAt: app.timestamp() })
      .where(own(app, into.id))
      .run();
    tx.update(auditEvent).set({ objectId: null }).where(eq(auditEvent.objectId, from.id)).run();
    app.audit(tx, "book.merge", into.id);
  });
  app.library.forget();
  // The other entry's cover, when this one kept its own.
  await removeUnusedImages(app).catch(() => {});
  return getBook(app, id);
}
