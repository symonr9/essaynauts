import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { findWords } from "@/features/essays/server/essays";
import { displayTitle } from "@/features/essays/shared/essays";
import { findArtifacts } from "@/features/worlds/server/wonders";
import { pageOf, readCursor } from "@/server/db/query";
import { auditEvent, essay, note, reflection, reflectionEvidence, subject, wonder } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import {
  type Evidence,
  type Reflection,
  type reflectionChange,
  type reflectionInput,
  type ReflectionPage,
} from "../shared/connections";
import { findRecord, type RecordRef } from "./links";

const PAGE_SIZE = 20;
const own = (app: App, id: string) => and(eq(reflection.id, id), eq(reflection.ownerId, app.ownerId));
const STARTED = { note: reflection.noteId, essay: reflection.essayId, subject: reflection.subjectId };

/** Newest first. Every reflection keeps the words it rested on, and says when the Note has changed since. */
export function listReflections(
  app: App,
  from: RecordRef | null,
  after: string | null,
  only: string | null = null,
): ReflectionPage {
  const matching = and(
    eq(reflection.ownerId, app.ownerId),
    from ? eq(STARTED[from.kind], from.id) : undefined,
    only ? eq(reflection.id, only) : undefined,
  );
  const rows = app.db
    .select({
      reflection,
      key: reflection.createdAt,
      id: reflection.id,
      noteText: sql<string | null>`case when ${note.trashedAt} is null then substr(${note.text}, 1, 80) end`,
      essayTitle: sql<string | null>`case when ${essay.trashedAt} is null then ${essay.title} end`,
      subjectName: subject.name,
    })
    .from(reflection)
    .leftJoin(note, eq(note.id, reflection.noteId))
    .leftJoin(essay, eq(essay.id, reflection.essayId))
    .leftJoin(subject, eq(subject.id, reflection.subjectId))
    .where(and(matching, readCursor(after, reflection.createdAt, reflection.id, true)))
    .orderBy(desc(reflection.createdAt), desc(reflection.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const { items, next } = pageOf(rows, PAGE_SIZE);
  const { total } = app.db
    .select({ total: sql<number>`count(*)` })
    .from(reflection)
    .where(matching)
    .get()!;
  const evidence = new Map<string, Evidence[]>();
  const artifacts = new Map<string, string[]>();
  if (items.length) {
    const ids = items.map((item) => item.id);
    // Many passages can come from one long Quote, so each Quote is read once.
    const texts = new Map<string, string | null>();
    const textOf = (noteId: string) => {
      if (!texts.has(noteId)) {
        const found = app.db
          .select({ text: note.text })
          .from(note)
          .where(and(eq(note.id, noteId), eq(note.ownerId, app.ownerId), isNull(note.trashedAt)))
          .get();
        texts.set(noteId, found?.text ?? null);
      }
      return texts.get(noteId)!;
    };
    for (const row of app.db
      .select()
      .from(reflectionEvidence)
      .where(inArray(reflectionEvidence.reflectionId, ids))
      .orderBy(asc(reflectionEvidence.position))
      .all()) {
      const { id, reflectionId, text, source, start, end, noteId } = row;
      const now = noteId === null ? null : textOf(noteId);
      const list = evidence.get(reflectionId) ?? [];
      list.push({
        id,
        noteId: now === null ? null : noteId,
        text,
        source,
        changed: now !== null && now.slice(start, end) !== text,
      });
      evidence.set(reflectionId, list);
    }
    for (const { name, reflectionId } of app.db
      .select({ name: wonder.name, reflectionId: wonder.reflectionId })
      .from(wonder)
      .where(inArray(wonder.reflectionId, ids))
      .orderBy(asc(wonder.name))
      .all()) {
      artifacts.set(reflectionId!, [...(artifacts.get(reflectionId!) ?? []), name]);
    }
  }
  return {
    reflections: items.map(({ reflection: row, noteText, essayTitle, subjectName }): Reflection => ({
      id: row.id,
      revision: row.revision,
      claim: row.claim,
      question: row.question,
      decision: row.decision,
      text: row.text,
      from:
        row.subjectId && subjectName !== null
          ? { kind: "subject", id: row.subjectId, title: subjectName }
          : row.noteId && noteText !== null
            ? { kind: "note", id: row.noteId, title: noteText || "a Link" }
            : row.essayId && essayTitle !== null
              ? { kind: "essay", id: row.essayId, title: displayTitle(essayTitle) }
              : null,
      createdAt: row.createdAt,
      correctedAt: row.correctedAt,
      evidence: evidence.get(row.id) ?? [],
      artifacts: artifacts.get(row.id) ?? [],
    })),
    next,
    total,
  };
}

const getReflection = (app: App, id: string): Reflection => {
  const [found] = listReflections(app, null, null, id).reflections;
  if (!found) throw notFound("reflection");
  return found;
};

export async function createReflection(
  app: App,
  input: z.output<typeof reflectionInput>,
): Promise<Reflection> {
  const { from, evidence, id = randomUUID(), ...values } = input;
  await app.write((tx) => {
    if (tx.select({ id: reflection.id }).from(reflection).where(own(app, id)).get()) return;
    if (from) findRecord(app, tx, from.kind, from.id);
    const sources = [...evidence.map((item) => item.noteId), ...(from?.kind === "note" ? [from.id] : [])];
    const fromAnecdote = !!tx
      .select({ id: note.id })
      .from(note)
      .where(and(inArray(note.id, sources), eq(note.ownerId, app.ownerId), eq(note.kind, "anecdote")))
      .get();
    tx.insert(reflection)
      .values({
        ...values,
        id,
        ownerId: app.ownerId,
        revision: 1,
        subjectId: from?.kind === "subject" ? from.id : null,
        noteId: from?.kind === "note" ? from.id : null,
        essayId: from?.kind === "essay" ? from.id : null,
        fromAnecdote,
        createdAt: app.timestamp(),
      })
      .run();
    for (const [position, item] of evidence.entries()) {
      const { noteId, noteRevision, start, end, text, source } = findWords(app, tx, item);
      tx.insert(reflectionEvidence)
        .values({
          id: randomUUID(),
          reflectionId: id,
          position,
          noteId,
          noteRevision,
          start,
          end,
          text,
          source,
        })
        .run();
    }
    findArtifacts(
      app,
      tx,
      id,
      evidence.map((item) => item.noteId),
    );
  });
  return getReflection(app, id);
}

export async function changeReflection(
  app: App,
  id: string,
  { baseRevision, ...values }: z.output<typeof reflectionChange>,
): Promise<Reflection> {
  await app.write((tx) => {
    const current = tx.select().from(reflection).where(own(app, id)).get();
    if (!current) throw notFound("reflection");
    if (current.revision !== baseRevision) {
      throw new AppError(
        "stale_revision",
        409,
        "This was changed in another tab. Reload to see the latest version.",
      );
    }
    tx.update(reflection)
      .set({ ...values, revision: current.revision + 1, correctedAt: app.timestamp() })
      .where(own(app, id))
      .run();
  });
  return getReflection(app, id);
}

/** Remove a reflection with its copied evidence. The writing it came from stays. */
export async function deleteReflection(app: App, id: string): Promise<{ id: string }> {
  await app.write((tx) => {
    if (!tx.delete(reflection).where(own(app, id)).run().changes) throw notFound("reflection");
    tx.update(auditEvent).set({ objectId: null }).where(eq(auditEvent.objectId, id)).run();
    app.audit(tx, "reflection.delete", null);
  });
  app.library.forget();
  return { id };
}
