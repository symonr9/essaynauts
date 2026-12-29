import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, lte, ne, sql } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import type { z } from "zod";
import { findBook } from "@/features/library/server/books";
import { readCrop } from "@/features/library/shared/cover-crop";
import { hasTag, tagsOf } from "@/features/library/server/tags";
import { findUsableNote } from "@/features/notes/server/notes";
import { describePlace } from "@/features/notes/shared/notes";
import { getSettings } from "@/features/settings/server/settings";
import { effectiveMinimum } from "@/features/settings/shared/settings";
import { isRange } from "@/features/notes/shared/anchor";
import { linkPrompt, promptOf } from "@/features/prompts/server/prompts";
import { freshSeed, settleCreature } from "@/features/worlds/server/settle";
import { findEvent } from "@/features/worlds/server/wonders";
import type { Db } from "@/server/db/library";
import { contains, pageOf, readCursor } from "@/server/db/query";
import {
  auditEvent,
  book,
  creature,
  edition,
  essay,
  essayBook,
  essayCitation,
  essayImage,
  essayNote,
  image,
  note,
  recoveryPoint,
  specimen,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { EMPTY_BATCH, type EmptyTrash, FAUNA_LISTED } from "@/server/trash";
import type { Emptied, TrashCount } from "@/ui/empty-trash";
import { type Citation, usedLabels } from "../shared/citations";
import {
  countWords,
  emptyDocument,
  type EssayDocument,
  imageNames,
  isEssayDocument,
  ownWords,
} from "../shared/document";
import { readCandidates } from "@/features/words/server/keywords";
import { pickKeywords } from "@/features/worlds/shared/keywords";
import { readThemes } from "@/features/worlds/shared/motifs";
import {
  type changeInput,
  type citeInput,
  type createInput,
  type deleteInput,
  type Essay,
  type EssayBook,
  type EssayPage,
  type EssaySort,
  type EssayView,
  MINI_TARGET,
  type Presence,
  type presenceInput,
  type saveInput,
} from "../shared/essays";
import { asDoc } from "../shared/markdown";
import { documentFrom } from "../shared/outlines";
import { removeUnusedImages } from "./images";
import { findOutline, linkOutline, outlineOf } from "./outlines";

type Row = typeof essay.$inferSelect;

const PAGE_SIZE = 30;
const POINT_EVERY_MS = 5 * 60_000;
/** Far above any essay that can be saved. A damaged or altered point must not unpack without end. */
const MAX_POINT_BYTES = 32 * 1024 * 1024;
const POINT_KEEP_MS = 24 * 60 * 60_000;

const hashOf = (title: string, content: string) =>
  createHash("sha256").update(title).update("\0").update(content).digest("hex");
const missing = () => new AppError("not_found", 404, "Couldn’t find this essay.");

function find(app: App, id: string): Row {
  const row = app.db
    .select()
    .from(essay)
    .where(and(eq(essay.id, id), eq(essay.ownerId, app.ownerId)))
    .get();
  if (!row) throw missing();
  return row;
}

/** An essay in Trash can be restored or removed and nothing else. */
function findUsable(app: App, id: string): Row {
  const row = find(app, id);
  if (row.trashedAt) throw new AppError("in_trash", 409, "This essay is in Trash. Restore it to open it.");
  return row;
}

const place = (row: Row): EssayView => (row.trashedAt ? "trash" : row.archivedAt ? "archive" : "active");

const bookColumns = {
  id: book.id,
  title: book.title,
  author: book.author,
  medium: book.medium,
  cover: book.coverFile,
  coverCrop: book.coverCrop,
};

function citationsOf(app: App, essayId: string): Citation[] {
  const rows = app.db
    .select({
      id: essayCitation.id,
      label: essayCitation.label,
      noteId: essayCitation.noteId,
      bookId: essayCitation.bookId,
      text: essayCitation.text,
      source: essayCitation.source,
      start: essayCitation.start,
      end: essayCitation.end,
      book: bookColumns,
    })
    .from(essayCitation)
    .leftJoin(book, eq(book.id, essayCitation.bookId))
    .where(eq(essayCitation.essayId, essayId))
    .all();
  // Many citations can come from one long Quote, so each Quote is read once.
  const texts = new Map<string, string | undefined>();
  const textOf = (noteId: string) => {
    if (!texts.has(noteId)) {
      const found = app.db
        .select({ text: note.text })
        .from(note)
        .where(and(eq(note.id, noteId), eq(note.ownerId, app.ownerId), isNull(note.trashedAt)))
        .get();
      texts.set(noteId, found?.text);
    }
    return texts.get(noteId);
  };
  return rows.map(({ start, end, ...citation }) => {
    const now = textOf(citation.noteId);
    const saved = now === undefined ? "gone" : now.slice(start, end) === citation.text ? "same" : "changed";
    const from = citation.book && { ...citation.book, coverCrop: readCrop(citation.book.coverCrop) };
    return { ...citation, book: from, saved };
  });
}

function parse(content: string): EssayDocument | null {
  try {
    const value: unknown = JSON.parse(content);
    return isEssayDocument(value) ? value : null;
  } catch {
    return null;
  }
}

function latestFallback(app: App, essayId: string) {
  const points = app.db
    .select()
    .from(recoveryPoint)
    .where(and(eq(recoveryPoint.essayId, essayId), ne(recoveryPoint.reason, "damaged")))
    .orderBy(desc(recoveryPoint.revision))
    .all();
  for (const point of points) {
    try {
      const document = parse(
        gunzipSync(point.content, { maxOutputLength: MAX_POINT_BYTES }).toString("utf8"),
      );
      if (document) return { document, at: point.createdAt };
    } catch {
      // An unreadable point is skipped. An older one may still open.
    }
  }
  return null;
}

function read(app: App, row: Row): Essay["content"] {
  if (hashOf(row.title, row.content) !== row.contentHash) {
    return { status: "damaged", raw: row.content, fallback: latestFallback(app, row.id) };
  }
  const document = parse(row.content);
  return document ? { status: "ready", document } : { status: "unsupported", raw: row.content };
}

const isUnlocked = (app: App, essayId: string) =>
  app.db
    .select({ id: creature.id })
    .from(creature)
    .where(and(eq(creature.essayId, essayId), isNotNull(creature.unlockedAt)))
    .get() !== undefined;

function present(app: App, row: Row): Essay {
  return {
    id: row.id,
    title: row.title,
    state: row.state,
    type: row.type,
    wordCount: row.wordCount,
    modifiedAt: row.modifiedAt,
    unlocked: isUnlocked(app, row.id),
    revision: row.revision,
    wordTarget: row.wordTarget,
    sidebarOpen: row.sidebarOpen,
    createdAt: row.createdAt,
    place: place(row),
    minimum: effectiveMinimum(getSettings(app).completionMinimum),
    citations: citationsOf(app, row.id),
    books: booksOf(app, row.id),
    tags: tagsOf(app, "essays", row.id),
    startedFrom: app.db
      .select({ id: note.id, text: sql<string>`substr(${note.text}, 1, 200)` })
      .from(essayNote)
      .innerJoin(note, eq(note.id, essayNote.noteId))
      .where(and(eq(essayNote.essayId, row.id), isNull(note.trashedAt)))
      .all(),
    prompt: promptOf(app, row.id),
    outline: outlineOf(app, row.id),
    content: read(app, row),
  };
}

export function getEssay(app: App, id: string): Essay {
  return present(app, findUsable(app, id));
}

interface EssayQuery {
  view: EssayView;
  after: string | null;
  search?: string;
  tagId?: string | null;
  sort?: EssaySort;
  down?: boolean;
}

/** A card shows a few lines, so this much of the saved copy is enough however long the essay is. */
const PREVIEW_READ = 12_000;
export const PREVIEW_LENGTH = 240;

/**
 * The first words of an essay, from the start of its saved copy. Reading a fixed amount keeps a list of long essays
 * as quick as a list of short ones. A cut at the end of what was read only shortens the preview.
 */
export function previewOf(head: string): string {
  const decode = (raw: string) => {
    try {
      // Only an odd run of backslashes at the very end, or a \u with fewer than four digits, was cut off mid-escape.
      const whole = raw.replace(/(?<!\\)((?:\\\\)*)\\(u[0-9a-fA-F]{0,3})?$/, "$1");
      return JSON.parse(`"${whole}"`) as string;
    } catch {
      return "";
    }
  };
  const source = head.includes('"mode":"source"') ? /"content":"((?:[^"\\]|\\.)*)/.exec(head) : null;
  const words = source
    ? decode(source[1]!)
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
        .replace(/[*_`~]|!?\[([^\]]*)\]\([^)]*\)/g, (_, label: string | undefined) => label ?? "")
    : [...head.matchAll(/"text":"((?:[^"\\]|\\.)*)"/g)].map((match) => decode(match[1]!)).join(" ");
  const flat = words.replace(/\s+/g, " ").trim();
  return flat.length > PREVIEW_LENGTH ? `${flat.slice(0, PREVIEW_LENGTH).trimEnd()}…` : flat;
}

export function listEssays(app: App, query: EssayQuery): EssayPage {
  const { view, search, tagId } = query;
  const byTitle = query.sort === "title";
  const down = query.down ?? !byTitle;
  const by = byTitle ? sql`fold(${essay.title})` : sql`${essay.modifiedAt}`;
  const inView = {
    active: and(isNull(essay.trashedAt), isNull(essay.archivedAt)),
    archive: and(isNull(essay.trashedAt), isNotNull(essay.archivedAt)),
    trash: isNotNull(essay.trashedAt),
  }[view];
  const matching = and(
    eq(essay.ownerId, app.ownerId),
    inView,
    search ? contains(essay.title, search) : undefined,
    tagId ? hasTag("essays", essay.id, tagId) : undefined,
  );
  const rows = app.db
    .select({
      id: essay.id,
      title: essay.title,
      state: essay.state,
      type: essay.type,
      wordCount: essay.wordCount,
      modifiedAt: essay.modifiedAt,
      unlockedAt: creature.unlockedAt,
      head: sql<string>`substr(${essay.content}, 1, ${PREVIEW_READ})`,
      key: by,
    })
    .from(essay)
    .leftJoin(creature, eq(creature.essayId, essay.id))
    .where(and(matching, readCursor(query.after, by, essay.id, down)))
    .orderBy(down ? desc(by) : asc(by), down ? desc(essay.id) : asc(essay.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const { items, next } = pageOf(rows, PAGE_SIZE);
  return {
    essays: items.map(({ unlockedAt, head, ...row }) => ({
      ...row,
      unlocked: unlockedAt !== null,
      preview: previewOf(head),
    })),
    next,
    total: app.db.select({ total: count() }).from(essay).where(matching).get()!.total,
  };
}

/** Create an essay and reserve its one creature in the same commit. */
export async function createEssay(app: App, input: z.output<typeof createInput>): Promise<Essay> {
  return app.write((tx) => {
    const id = input.id ?? randomUUID();
    const existing = tx
      .select()
      .from(essay)
      .where(and(eq(essay.id, id), eq(essay.ownerId, app.ownerId)))
      .get();
    if (existing) return present(app, existing);
    const now = app.timestamp();
    const begun = input.outline === null ? null : findOutline(app, input.outline);
    const document = begun ? documentFrom(begun.sections) : emptyDocument();
    const content = JSON.stringify(document);
    const row: Row = {
      id,
      ownerId: app.ownerId,
      title: input.title,
      revision: 1,
      content,
      contentHash: hashOf(input.title, content),
      lastOperation: null,
      state: "draft",
      type: input.type,
      wordTarget: input.mini ? MINI_TARGET : null,
      wordCount: countWords(asDoc(document)),
      sidebarOpen: getSettings(app).sidebarStartsOpen,
      createdAt: now,
      modifiedAt: now,
      completedAt: null,
      archivedAt: null,
      trashedAt: null,
    };
    tx.insert(essay).values(row).run();
    linkBooks(app, tx, row.id, input.books);
    if (input.noteId) {
      findUsableNote(app, tx, input.noteId);
      tx.insert(essayNote).values({ essayId: row.id, noteId: input.noteId }).run();
    }
    if (input.prompt) linkPrompt(app, tx, row.id, input.prompt, input.books);
    if (begun) linkOutline(tx, row.id, begun);
    tx.insert(creature)
      .values({
        id: randomUUID(),
        ownerId: app.ownerId,
        essayId: row.id,
        seed: freshSeed(),
        reservedAt: now,
      })
      .run();
    return present(app, row);
  });
}

function addPoint(app: App, tx: Db, row: Row, reason: "interval" | "conversion" | "damaged") {
  tx.insert(recoveryPoint)
    .values({
      id: randomUUID(),
      essayId: row.id,
      revision: row.revision,
      reason,
      title: row.title,
      content: gzipSync(row.content),
      createdAt: app.timestamp(),
    })
    .run();
}

/** Keep one point per five minutes of writing for a day. The newest point and damaged originals always stay. */
function maintainPoints(app: App, tx: Db, row: Row) {
  const now = app.clock.now().getTime();
  const newest = tx
    .select({ id: recoveryPoint.id, createdAt: recoveryPoint.createdAt })
    .from(recoveryPoint)
    .where(and(eq(recoveryPoint.essayId, row.id), ne(recoveryPoint.reason, "damaged")))
    .orderBy(desc(recoveryPoint.revision))
    .limit(1)
    .get();
  // A point from the future was made before the computer's clock was corrected.
  if (newest && Math.abs(now - Date.parse(newest.createdAt)) < POINT_EVERY_MS) return;
  addPoint(app, tx, row, "interval");
  tx.delete(recoveryPoint)
    .where(
      and(
        eq(recoveryPoint.essayId, row.id),
        ne(recoveryPoint.reason, "damaged"),
        lt(recoveryPoint.createdAt, new Date(now - POINT_KEEP_MS).toISOString()),
      ),
    )
    .run();
}

export interface Saved {
  revision: number;
  wordCount: number;
  modifiedAt: string;
  state: Row["state"];
  unlocked: boolean;
}

/**
 * The only way essay text reaches storage. A requested unlock or completion commits with the text it was
 * checked against, so neither can refer to words that were not saved.
 */
export async function saveEssay(app: App, id: string, input: z.output<typeof saveInput>): Promise<Saved> {
  const content = JSON.stringify(input.document);
  const contentHash = hashOf(input.title, content);
  const images = imageNames(input.document);
  const doc = asDoc(input.document);
  return app.write((tx) => {
    const current = findUsable(app, id);
    const result = (row: Row): Saved => ({
      revision: row.revision,
      wordCount: row.wordCount,
      modifiedAt: row.modifiedAt,
      state: row.state,
      unlocked: isUnlocked(app, id),
    });
    if (current.lastOperation === input.operationId) return result(current);
    if (!app.writers.mayWrite(id, input.tab)) {
      throw new AppError("not_writer", 409, "You’re editing this essay in another tab.", {
        revision: current.revision,
      });
    }
    if (current.revision !== input.baseRevision) {
      throw new AppError("stale_revision", 409, "A newer version of this essay is already saved.", {
        revision: current.revision,
      });
    }
    const stored = read(app, current);
    if (stored.status === "unsupported") {
      throw new AppError(
        "unsupported_format",
        409,
        "This essay was saved by a newer version of Essaynauts. Update the app to edit it.",
      );
    }
    if (stored.status === "damaged") {
      if (!input.repair) {
        throw new AppError(
          "damaged",
          409,
          "This essay’s file is damaged, so it can’t be opened. We haven’t changed it.",
        );
      }
      addPoint(app, tx, current, "damaged");
    } else if (input.converting) addPoint(app, tx, current, "conversion");

    const now = app.timestamp();
    const changed = contentHash !== current.contentHash;
    const cited = tx
      .select({ id: essayCitation.id, label: essayCitation.label, used: essayCitation.used })
      .from(essayCitation)
      .where(eq(essayCitation.essayId, id))
      .all();
    const labels = new Set(cited.map((citation) => citation.label.toLowerCase()));
    if (cited.length) {
      // Before anything below asks what the essay is about.
      const inText = usedLabels(doc);
      for (const { id: citationId, label, used } of cited) {
        if (used === inText.has(label.toLowerCase())) continue;
        tx.update(essayCitation).set({ used: !used }).where(eq(essayCitation.id, citationId)).run();
      }
    }
    const wordCount = countWords(doc, labels);
    const next: Row = {
      ...current,
      title: input.title,
      content,
      contentHash,
      wordCount,
      lastOperation: input.operationId,
      revision: current.revision + 1,
      modifiedAt: changed ? now : current.modifiedAt,
    };
    if (input.action === "unlock" || input.action === "complete") {
      const settings = getSettings(app);
      const minimum = effectiveMinimum(settings.completionMinimum);
      if (wordCount < minimum) {
        throw new AppError("below_minimum", 409, `This essay needs ${minimum} words. It has ${wordCount}.`, {
          wordCount,
          minimum,
        });
      }
      // Completing an essay later finds nothing left to unlock.
      if (!isUnlocked(app, id)) {
        const own = ownWords(doc).join(" ");
        const bookIds = booksOf(app, id).map((item) => item.id);
        const opened = tx
          .update(creature)
          .set({
            unlockedAt: now,
            context: JSON.stringify({
              v: 1,
              type: current.type,
              bookIds,
              wordCount,
              // Names of themes, such as "tide", and the essay's nouns and verbs one by one. They go when the essay does.
              themes: readThemes([input.title, own].join(" ")),
              keywords: pickKeywords(readCandidates(input.title, own), wordCount, settings.worlds),
            }),
          })
          .where(and(eq(creature.essayId, id), isNull(creature.unlockedAt)))
          .run();
        if (opened.changes) app.audit(tx, "creature.unlock", id);
      }
    }
    if (input.action === "complete" && current.state !== "complete") {
      next.state = "complete";
      next.completedAt = now;
      app.audit(tx, "essay.complete", id);
      findEvent(
        app,
        tx,
        id,
        booksOf(app, id).map((item) => item.id),
      );
    }
    if (input.action === "draft" && current.state !== "draft") {
      next.state = "draft";
      next.completedAt = null;
      app.audit(tx, "essay.draft", id);
    }
    const { changes } = tx
      .update(essay)
      .set(next)
      .where(and(eq(essay.id, id), eq(essay.ownerId, app.ownerId), eq(essay.revision, input.baseRevision)))
      .run();
    if (changes !== 1) throw missing();
    if (images.length) {
      const known = tx
        .select({ fileName: image.fileName })
        .from(image)
        .where(and(eq(image.ownerId, app.ownerId), inArray(image.fileName, images)))
        .all();
      for (const { fileName } of known) {
        tx.insert(essayImage).values({ essayId: id, fileName }).onConflictDoNothing().run();
      }
    }
    if (changed) maintainPoints(app, tx, next);
    return result(next);
  });
}

/** Change an essay's setup. None of these alter its text, revision or last modified time. */
export async function changeEssay(app: App, id: string, input: z.output<typeof changeInput>) {
  return app.write((tx) => {
    const current = findUsable(app, id);
    const { mini, ...values } = input;
    tx.update(essay)
      .set({
        type: values.type === undefined ? current.type : values.type,
        sidebarOpen: values.sidebarOpen ?? current.sidebarOpen,
        wordTarget: mini === undefined ? current.wordTarget : mini ? MINI_TARGET : null,
      })
      .where(and(eq(essay.id, id), eq(essay.ownerId, app.ownerId)))
      .run();
    const { type, sidebarOpen, wordTarget } = find(app, id);
    return { type, sidebarOpen, wordTarget };
  });
}

export function reportPresence(app: App, id: string, input: z.output<typeof presenceInput>): Presence {
  const row = findUsable(app, id);
  if (input.release) {
    app.writers.release(id, input.tab);
    return { writer: false, quitting: app.writers.quitting, revision: row.revision };
  }
  const writer = app.writers.report(id, input.tab, input.dirty, input.take);
  return { writer, quitting: app.writers.quitting, revision: row.revision };
}

export type Move = "archive" | "unarchive" | "trash" | "restore";

/** Reversible moves. Links, status and the creature stay with the essay. */
export async function moveEssay(app: App, id: string, move: Move): Promise<{ place: EssayView }> {
  return app.write((tx) => {
    const current = move === "restore" ? find(app, id) : findUsable(app, id);
    const now = app.timestamp();
    const change = {
      archive: { archivedAt: current.archivedAt ?? now },
      unarchive: { archivedAt: null },
      trash: { trashedAt: now },
      restore: { trashedAt: null },
    }[move];
    tx.update(essay)
      .set(change)
      .where(and(eq(essay.id, id), eq(essay.ownerId, app.ownerId)))
      .run();
    app.audit(tx, `essay.${move}`, id);
    return { place: place({ ...current, ...change }) };
  });
}

/** Remove essays from Trash for good. Every listed essay goes, or none do. */
export async function deleteEssays(app: App, input: z.output<typeof deleteInput>) {
  const removedCreatures: string[] = [];
  await app.write((tx) => {
    for (const { id, keepCreature } of input.items) {
      const current = find(app, id);
      if (!current.trashedAt) {
        throw new AppError("not_in_trash", 409, "Move the essay to Trash before you delete it forever.");
      }
      const unlocked = isUnlocked(app, id);
      if (keepCreature && unlocked) {
        // Choose its home while its books are still known.
        const settled = settleCreature(app, tx, id);
        // Keep the day it was found and nothing that points back to the writing. Its books stay only while it still
        // needs them to choose a home.
        tx.update(creature)
          .set({
            essayId: null,
            // Its words go with the essay in any case.
            context: settled
              ? null
              : sql`iif(json_valid(${creature.context}), json_remove(${creature.context}, '$.keywords'), null)`,
          })
          .where(eq(creature.essayId, id))
          .run();
      } else {
        const own = tx.select({ id: creature.id }).from(creature).where(eq(creature.essayId, id));
        removedCreatures.push(...own.all().map((row) => row.id));
        tx.delete(specimen).where(inArray(specimen.id, own)).run();
        tx.delete(creature).where(eq(creature.essayId, id)).run();
      }
      tx.delete(essay)
        .where(and(eq(essay.id, id), eq(essay.ownerId, app.ownerId)))
        .run();
      // Earlier entries named this essay. Keep what happened and when, without the identity that was removed.
      tx.update(auditEvent).set({ objectId: null }).where(eq(auditEvent.objectId, id)).run();
      app.audit(tx, "essay.delete", null, keepCreature && unlocked ? "fauna_kept" : "done");
    }
  });
  // The essays are gone from here on, so a file that will not go yet must not look like a failed deletion.
  const pendingImages = await removeUnusedImages(app).catch(() => 1);
  app.library.forget();
  return { removed: input.items.length, pendingImages, creatures: removedCreatures };
}

/** What emptying Trash would remove now. */
export function countTrash(app: App, drafts: string[] = []): TrashCount {
  const at = app.timestamp();
  const inTrash = and(eq(essay.ownerId, app.ownerId), lte(essay.trashedAt, at));
  const total = (where = inTrash) => app.db.select({ total: count() }).from(essay).where(where).get()!.total;
  const found = and(inTrash, isNotNull(creature.unlockedAt));
  const fauna = app.db
    .select({ id: essay.id, title: essay.title })
    .from(essay)
    .innerJoin(creature, eq(creature.essayId, essay.id))
    .where(found)
    .orderBy(asc(essay.trashedAt), asc(essay.id))
    .limit(FAUNA_LISTED)
    .all();
  const faunaTotal = app.db
    .select({ total: count() })
    .from(essay)
    .innerJoin(creature, eq(creature.essayId, essay.id))
    .where(found)
    .get()!.total;
  return {
    at,
    total: total(),
    fauna,
    faunaTotal,
    hasDraft: total(and(inTrash, inArray(essay.id, drafts))) > 0,
  };
}

/** Remove the next batch of what the reader was asked about. */
export async function emptyTrash(app: App, input: EmptyTrash): Promise<Emptied> {
  const inTrash = and(eq(essay.ownerId, app.ownerId), lte(essay.trashedAt, input.before));
  const batch = app.db
    .select({ id: essay.id })
    .from(essay)
    .where(inTrash)
    .orderBy(asc(essay.trashedAt), asc(essay.id))
    .limit(EMPTY_BATCH)
    .all();
  const removed = batch.map(({ id }) => id);
  const { pendingImages, creatures } = removed.length
    ? await deleteEssays(app, {
        items: removed.map((id) => ({ id, keepCreature: !input.removeFauna.includes(id) })),
      })
    : { pendingImages: 0, creatures: [] };
  const left = app.db.select({ total: count() }).from(essay).where(inTrash).get()!.total;
  return { removed, creatures, left, pendingImages };
}

/** "A. Vale, The Orchard Gate, p. 17." Uses only what the reader recorded. */
export function describeSource(source: { title: string; author: string } | null, location: string): string {
  const parts = [source?.author, source?.title, location].map((part) => part?.trim()).filter(Boolean);
  return parts.length ? `${parts.join(", ").replace(/\.$/, "")}.` : "Source not recorded.";
}

/** "The Orchard Gate (Paperback, 2001)". Tells two editions of one work apart. */
function withEdition(title: string, details: typeof edition.$inferSelect | null): string {
  const known = [details?.binding, details?.year].filter(Boolean).join(", ");
  return known ? `${title} (${known})` : title;
}

interface WordsInput {
  noteId: string;
  start?: number;
  end?: number;
  /** The words the reader saw. */
  words?: string;
}

/** Find exact words in a saved Quote with their source. Refuses words that the Quote no longer holds. */
export function findWords(app: App, tx: Db, input: WordsInput) {
  const found = tx
    .select({ note, book, edition })
    .from(note)
    .leftJoin(book, eq(note.bookId, book.id))
    .leftJoin(edition, eq(note.editionId, edition.id))
    .where(
      and(
        eq(note.id, input.noteId),
        eq(note.ownerId, app.ownerId),
        eq(note.kind, "quote"),
        isNull(note.trashedAt),
      ),
    )
    .get();
  if (!found) throw new AppError("not_found", 404, "Couldn’t find that quote.");
  const start = input.start ?? 0;
  const end = input.end ?? found.note.text.length;
  const text = found.note.text.slice(start, end);
  if (input.words !== undefined && input.words !== text) {
    throw new AppError("stale_revision", 409, "This quote was edited. Find it again to add the new version.");
  }
  if (!isRange(found.note.text, { start, end }) || !text.trim()) {
    throw new AppError("invalid_input", 400, "Select some text from the quote.");
  }
  const source = describeSource(
    found.book
      ? { author: found.book.author, title: withEdition(found.book.title, found.edition) }
      : { title: "", author: found.note.attribution },
    describePlace(found.note.chapter, found.note.page, found.book?.medium ?? "book"),
  );
  return {
    noteId: found.note.id,
    noteRevision: found.note.revision,
    bookId: found.note.bookId,
    start,
    end,
    text,
    source,
  };
}

/** Verify the selected words against the saved Quote and remember exactly what was cited. */
export async function citeQuote(app: App, id: string, input: z.output<typeof citeInput>): Promise<Citation> {
  return app.write((tx) => {
    findUsable(app, id);
    const words = findWords(app, tx, input);
    const existing = tx
      .select()
      .from(essayCitation)
      .where(
        and(eq(essayCitation.essayId, id), eq(sql`lower(${essayCitation.label})`, input.label.toLowerCase())),
      )
      .get();
    // The page never asks for a name it knows, so the same words under the same name repeat a request whose reply was lost.
    const isRepeat =
      existing?.noteId === words.noteId &&
      existing.start === words.start &&
      existing.end === words.end &&
      existing.text === words.text;
    if (existing && !input.relink && !isRepeat) {
      throw new AppError("label_taken", 409, "That reference name is already used in this essay.");
    }
    const row = {
      id: existing?.id ?? randomUUID(),
      essayId: id,
      label: existing?.label ?? input.label,
      ...words,
      createdAt: app.timestamp(),
      used: true,
    };
    tx.insert(essayCitation).values(row).onConflictDoUpdate({ target: essayCitation.id, set: row }).run();
    return citationsOf(app, id).find((citation) => citation.id === row.id)!;
  });
}

function linkBooks(app: App, tx: Db, essayId: string, books: string[]) {
  const chosen = [...new Set(books)];
  const kept = tx.select().from(essayBook).where(eq(essayBook.essayId, essayId)).all();
  for (const row of kept) {
    if (chosen.includes(row.bookId)) continue;
    tx.delete(essayBook)
      .where(and(eq(essayBook.essayId, essayId), eq(essayBook.bookId, row.bookId)))
      .run();
  }
  const now = app.timestamp();
  for (const bookId of chosen) {
    findBook(app, tx, bookId);
    tx.insert(essayBook).values({ essayId, bookId, addedAt: now }).onConflictDoNothing().run();
  }
}

/** The books an essay is about: those the writer chose and those its text cites, each once. */
export function booksOf(app: App, essayId: string): EssayBook[] {
  const chosen = app.db
    .select(bookColumns)
    .from(essayBook)
    .innerJoin(book, eq(book.id, essayBook.bookId))
    .where(eq(essayBook.essayId, essayId))
    .orderBy(essayBook.addedAt, book.title)
    .all();
  const cited = app.db
    .selectDistinct(bookColumns)
    .from(essayCitation)
    .innerJoin(book, eq(book.id, essayCitation.bookId))
    .where(and(eq(essayCitation.essayId, essayId), eq(essayCitation.used, true)))
    .orderBy(book.title)
    .all();
  const isCited = new Set(cited.map((item) => item.id));
  return [
    ...chosen.map((item) => ({ ...item, chosen: true, cited: isCited.has(item.id) })),
    ...cited
      .filter((item) => !chosen.some((other) => other.id === item.id))
      .map((item) => ({ ...item, chosen: false, cited: true })),
  ].map((item) => ({ ...item, coverCrop: readCrop(item.coverCrop) }));
}

/** Choose the books for an essay. Text, citations and the creature stay as they are. */
export async function chooseBooks(app: App, id: string, books: string[]): Promise<{ books: EssayBook[] }> {
  await app.write((tx) => {
    findUsable(app, id);
    linkBooks(app, tx, id, books);
  });
  return { books: booksOf(app, id) };
}
