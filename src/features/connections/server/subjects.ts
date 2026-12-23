import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "@/server/db/library";
import { contains, pageOf, readCursor } from "@/server/db/query";
import { auditEvent, connection, essay, reflection, subject } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { nameKey, type Subject, type subjectChange, type SubjectPage } from "../shared/connections";
import { findRecord, linkRecords } from "./links";

const PAGE_SIZE = 50;
const own = (app: App, id: string) => and(eq(subject.id, id), eq(subject.ownerId, app.ownerId));

/** Links of this subject whose other end is a Note or essay the reader still has out of Trash. */
const usable = sql<number>`(
  select count(*) from ${connection} as c
  left join note as n on n.id = coalesce(c.note_id, c.other_note_id)
  left join essay as e on e.id = coalesce(c.essay_id, c.other_essay_id)
  where (c.subject_id = ${sql.raw('"subject"."id"')} or c.other_subject_id = ${sql.raw('"subject"."id"')})
    and n.trashed_at is null and e.trashed_at is null
)`;

function checkName(app: App, tx: Db, name: string, id: string | null) {
  const taken = tx
    .select()
    .from(subject)
    .where(and(eq(subject.ownerId, app.ownerId), eq(subject.key, nameKey(name))))
    .get();
  if (taken && taken.id !== id) {
    throw new AppError("name_taken", 409, "You already have a subject with that name.");
  }
}

export function listSubjects(app: App, search: string, after: string | null): SubjectPage {
  const matching = and(eq(subject.ownerId, app.ownerId), search ? contains(subject.name, search) : undefined);
  const rows = app.db
    .select({ id: subject.id, name: subject.name, links: usable, key: subject.key })
    .from(subject)
    .where(and(matching, readCursor(after, subject.key, subject.id, false)))
    .orderBy(asc(subject.key), asc(subject.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const { items, next } = pageOf(rows, PAGE_SIZE);
  const { total } = app.db
    .select({ total: sql<number>`count(*)` })
    .from(subject)
    .where(matching)
    .get()!;
  return { subjects: items, next, total };
}

export function getSubject(app: App, id: string): Subject {
  const found = app.db
    .select({ id: subject.id, name: subject.name, links: usable, mainId: essay.id, mainTitle: essay.title })
    .from(subject)
    .leftJoin(essay, and(eq(essay.id, subject.mainEssayId), isNull(essay.trashedAt)))
    .where(own(app, id))
    .get();
  if (!found) throw notFound("subject");
  const { mainId, mainTitle, ...item } = found;
  return {
    ...item,
    mainEssay: mainId === null ? null : { id: mainId, title: mainTitle! },
    reflections: app.db
      .select({ total: sql<number>`count(*)` })
      .from(reflection)
      .where(eq(reflection.subjectId, id))
      .get()!.total,
  };
}

export async function createSubject(app: App, name: string): Promise<Subject> {
  const id = randomUUID();
  await app.write((tx) => {
    checkName(app, tx, name, null);
    tx.insert(subject)
      .values({ id, ownerId: app.ownerId, name, key: nameKey(name), createdAt: app.timestamp() })
      .run();
  });
  return getSubject(app, id);
}

export async function changeSubject(
  app: App,
  id: string,
  { name, mainEssayId }: z.output<typeof subjectChange>,
): Promise<Subject> {
  await app.write((tx) => {
    findRecord(app, tx, "subject", id);
    if (name) {
      checkName(app, tx, name, id);
      tx.update(subject)
        .set({ name, key: nameKey(name) })
        .where(own(app, id))
        .run();
    }
    if (mainEssayId !== undefined) {
      // The main essay is always one of the linked essays.
      if (mainEssayId) linkRecords(app, tx, { kind: "subject", id }, { kind: "essay", id: mainEssayId });
      tx.update(subject).set({ mainEssayId }).where(own(app, id)).run();
    }
  });
  return getSubject(app, id);
}

/** Remove a subject with its links. Notes, essays and reflections stay. */
export async function deleteSubject(app: App, id: string): Promise<{ id: string }> {
  await app.write((tx) => {
    findRecord(app, tx, "subject", id);
    tx.delete(subject).where(own(app, id)).run();
    tx.update(auditEvent).set({ objectId: null }).where(eq(auditEvent.objectId, id)).run();
    app.audit(tx, "subject.delete", null);
  });
  app.library.forget();
  return { id };
}
