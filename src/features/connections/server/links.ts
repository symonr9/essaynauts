import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { displayTitle } from "@/features/essays/shared/essays";
import { describePlace, kindLabel } from "@/features/notes/shared/notes";
import type { Db } from "@/server/db/library";
import { pageOf, readCursor } from "@/server/db/query";
import { book, connection, essay, note, subject } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import type { Linkable, LinkedItem, LinkedPage } from "../shared/connections";

const PAGE_SIZE = 50;
export interface RecordRef {
  kind: Linkable;
  id: string;
}

const COLUMNS = {
  note: [connection.noteId, connection.otherNoteId],
  essay: [connection.essayId, connection.otherEssayId],
  subject: [connection.subjectId, connection.otherSubjectId],
} as const;

/** Find a record the reader owns. A Note or essay in Trash cannot gain or change links. */
export function findRecord(app: App, tx: Db, kind: Linkable, id: string): void {
  const found =
    kind === "subject"
      ? tx
          .select({ id: subject.id })
          .from(subject)
          .where(and(eq(subject.id, id), eq(subject.ownerId, app.ownerId)))
          .get()
      : kind === "note"
        ? tx
            .select({ id: note.id })
            .from(note)
            .where(and(eq(note.id, id), eq(note.ownerId, app.ownerId), isNull(note.trashedAt)))
            .get()
        : tx
            .select({ id: essay.id })
            .from(essay)
            .where(and(eq(essay.id, id), eq(essay.ownerId, app.ownerId), isNull(essay.trashedAt)))
            .get();
  if (!found) throw notFound(kind === "note" ? "Note" : kind);
}

/** Link two records once, whichever end the reader started from. */
export function linkRecords(app: App, tx: Db, from: RecordRef, to: RecordRef): void {
  findRecord(app, tx, from.kind, from.id);
  findRecord(app, tx, to.kind, to.id);
  if (from.kind === to.kind && from.id === to.id) {
    throw new AppError("invalid_input", 400, "Choose something else to link to.");
  }
  const [first, second] = [from, to].sort((a, b) => (`${a.kind}:${a.id}` < `${b.kind}:${b.id}` ? -1 : 1)) as [
    RecordRef,
    RecordRef,
  ];
  const ends =
    first.kind === second.kind
      ? {
          note: { noteId: first.id, otherNoteId: second.id },
          essay: { essayId: first.id, otherEssayId: second.id },
          subject: { subjectId: first.id, otherSubjectId: second.id },
        }[first.kind]
      : { [`${first.kind}Id`]: first.id, [`${second.kind}Id`]: second.id };
  tx.insert(connection)
    .values({
      ...ends,
      id: randomUUID(),
      ownerId: app.ownerId,
      pair: `${first.kind}:${first.id} ${second.kind}:${second.id}`,
      createdAt: app.timestamp(),
    })
    .onConflictDoNothing()
    .run();
}

/** Everything linked to one record, newest link first. Records in Trash are left out, counts included. */
export function listLinks(app: App, { kind, id }: RecordRef, after: string | null): LinkedPage {
  findRecord(app, app.db, kind, id);
  const [first, second] = COLUMNS[kind];
  // For a pair of the same kind, the far end is whichever column does not hold this record.
  const far = (other: Linkable) => {
    const [one, two] = COLUMNS[other];
    return other === kind
      ? sql<string | null>`case when ${one} = ${id} then ${two} else ${one} end`
      : sql<string | null>`coalesce(${one}, ${two})`;
  };
  const visible = and(
    eq(connection.ownerId, app.ownerId),
    or(eq(first, id), eq(second, id)),
    isNull(note.trashedAt),
    isNull(essay.trashedAt),
  );
  const rows = app.db
    .select({
      id: connection.id,
      key: connection.createdAt,
      noteId: note.id,
      noteKind: note.kind,
      noteText: sql<string | null>`substr(${note.text}, 1, 200)`,
      url: note.url,
      chapter: note.chapter,
      page: note.page,
      bookTitle: book.title,
      bookMedium: book.medium,
      essayId: essay.id,
      essayTitle: essay.title,
      essayState: essay.state,
      subjectId: subject.id,
      subjectName: subject.name,
      main: sql<number>`exists (select 1 from subject as s where s.id = ${connection.subjectId} and s.main_essay_id = ${connection.essayId})`,
    })
    .from(connection)
    .leftJoin(note, eq(note.id, far("note")))
    .leftJoin(book, eq(book.id, note.bookId))
    .leftJoin(essay, eq(essay.id, far("essay")))
    .leftJoin(subject, eq(subject.id, far("subject")))
    .where(and(visible, readCursor(after, connection.createdAt, connection.id, true)))
    .orderBy(desc(connection.createdAt), desc(connection.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const { items, next } = pageOf(rows, PAGE_SIZE);
  const { total } = app.db
    .select({ total: sql<number>`count(*)` })
    .from(connection)
    .leftJoin(note, eq(note.id, far("note")))
    .leftJoin(essay, eq(essay.id, far("essay")))
    .where(visible)
    .get()!;
  const links = items.map((item): LinkedItem => {
    const main = Boolean(item.main);
    if (item.noteId !== null) {
      const place = describePlace(item.chapter!, item.page!, item.bookMedium ?? "book");
      return {
        id: item.id,
        kind: "note",
        recordId: item.noteId,
        title: item.noteText || item.url || "",
        main,
        detail: [kindLabel(item.noteKind!), item.bookTitle, place].filter(Boolean).join(" · "),
      };
    }
    if (item.essayId !== null) {
      const detail = item.essayState === "complete" ? "Essay · Complete" : "Essay · Draft";
      return {
        id: item.id,
        kind: "essay",
        recordId: item.essayId,
        title: displayTitle(item.essayTitle!),
        main,
        detail: main ? `${detail} · Main essay` : detail,
      };
    }
    return {
      id: item.id,
      kind: "subject",
      recordId: item.subjectId!,
      title: item.subjectName!,
      main,
      detail: main ? "Subject · This is its main essay" : "Subject",
    };
  });
  return { links, next, total };
}

export async function addLink(app: App, from: RecordRef, to: RecordRef): Promise<LinkedPage> {
  await app.write((tx) => linkRecords(app, tx, from, to));
  return listLinks(app, from, null);
}

/** Remove one link. Both records stay. */
export async function removeLink(app: App, from: RecordRef, linkId: string): Promise<LinkedPage> {
  await app.write((tx) => {
    findRecord(app, tx, from.kind, from.id);
    const [first, second] = COLUMNS[from.kind];
    const found = tx
      .select()
      .from(connection)
      .where(
        and(
          eq(connection.id, linkId),
          eq(connection.ownerId, app.ownerId),
          or(eq(first, from.id), eq(second, from.id)),
        ),
      )
      .get();
    if (!found) throw notFound("link");
    tx.delete(connection).where(eq(connection.id, linkId)).run();
    app.audit(tx, "link.remove", linkId);
    if (found.subjectId && found.essayId) {
      // The main essay is always linked, so it stops being the main one with its link.
      tx.update(subject)
        .set({ mainEssayId: null })
        .where(and(eq(subject.id, found.subjectId), eq(subject.mainEssayId, found.essayId)))
        .run();
    }
  });
  return listLinks(app, from, null);
}
