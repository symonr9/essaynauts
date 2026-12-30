import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "@/server/db/library";
import { book as bookTable, importDraft } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import type { Habits } from "../shared/questions";
import { type draftInput, NO_DRAFT, type SavedDraft } from "../shared/draft";

const own = (app: App) => eq(importDraft.ownerId, app.ownerId);
const find = (app: App, tx: Pick<Db, "select">) => tx.select().from(importDraft).where(own(app)).get();

export function readDraft(app: App): SavedDraft {
  const row = find(app, app.db);
  if (!row) return { ...NO_DRAFT, revision: 0 };
  return {
    revision: row.revision,
    text: row.text,
    book: row.book === null ? null : (JSON.parse(row.book) as SavedDraft["book"]),
    ...(row.sources === null
      ? { sources: null, isEdited: false, asked: null }
      : (JSON.parse(row.sources) as Pick<SavedDraft, "sources" | "isEdited" | "asked">)),
  };
}

/** Whether something waits in the box. The words themselves stay where they are. */
export function draftState(app: App): "text" | "sources" | null {
  const row = app.db
    .select({
      hasText: sql<number>`trim(${importDraft.text}, char(32, 9, 10, 13)) <> ''`,
      hasSources: sql<number>`${importDraft.sources} is not null`,
    })
    .from(importDraft)
    .where(own(app))
    .get();
  return row?.hasSources ? "sources" : row?.hasText ? "text" : null;
}

export async function saveDraft(
  app: App,
  { base, text, book, sources, isEdited, asked }: z.output<typeof draftInput>,
): Promise<{ revision: number }> {
  const revision = await app.write((tx) => {
    const now = find(app, tx);
    if ((now?.revision ?? 0) !== base) throw draftMoved();
    const values = {
      revision: base + 1,
      text,
      book: book && JSON.stringify(book),
      sources: sources && JSON.stringify({ sources, isEdited, ...(asked && { asked }) }),
      updatedAt: app.timestamp(),
    };
    tx.insert(importDraft)
      .values({ ...values, ownerId: app.ownerId })
      .onConflictDoUpdate({ target: importDraft.ownerId, set: values })
      .run();
    return base + 1;
  });
  if (!text && !sources) app.library.forget();
  return { revision };
}

export const draftMoved = () => new AppError("draft_moved", 409, "You changed this import in another tab.");

const empty = (app: App, tx: Db, revision: number) =>
  tx
    .update(importDraft)
    .set({ revision: revision + 1, text: "", book: null, sources: null, updatedAt: app.timestamp() })
    .where(own(app))
    .run();
/** What the reader answered about how they write. It holds for every source of the long import. */
export const readHabits = (app: App): Habits => {
  const stored = find(app, app.db)?.answers;
  return stored ? (JSON.parse(stored) as Habits) : {};
};
export function saveHabits(app: App, tx: Db, habits: Habits): void {
  const stored = find(app, tx)?.answers;
  const answers = JSON.stringify({ ...(stored ? (JSON.parse(stored) as Habits) : {}), ...habits });
  tx.insert(importDraft)
    .values({ ownerId: app.ownerId, revision: 0, text: "", answers, updatedAt: app.timestamp() })
    .onConflictDoUpdate({ target: importDraft.ownerId, set: { answers } })
    .run();
}
export const forgetHabits = (app: App, tx: Db): void => {
  tx.update(importDraft).set({ answers: null }).where(own(app)).run();
};
/** The words move into an import. A box that holds other words by now keeps them. */
export function takeText(app: App, tx: Db, text: string): void {
  const now = find(app, tx);
  if (now?.text === text) empty(app, tx, now.revision);
}
/** The sources of this revision move into an import. Any other revision holds something newer. */
export function takeSources(app: App, tx: Db, revision: number): void {
  const now = find(app, tx);
  if ((now?.revision ?? 0) !== revision) throw draftMoved();
  if (now) empty(app, tx, revision);
}
/** Give the words back to the box. False when another tab has filled it since. */
export function giveBack(app: App, tx: Db, text: string, bookId: string | null): boolean {
  const now = find(app, tx);
  if (now && (now.text !== "" || now.sources !== null)) return false;
  const chosen =
    bookId === null
      ? undefined
      : tx
          .select({
            id: bookTable.id,
            title: bookTable.title,
            author: bookTable.author,
            medium: bookTable.medium,
          })
          .from(bookTable)
          .where(and(eq(bookTable.id, bookId), eq(bookTable.ownerId, app.ownerId)))
          .get();
  const values = {
    revision: (now?.revision ?? 0) + 1,
    text,
    book: chosen ? JSON.stringify(chosen) : null,
    updatedAt: app.timestamp(),
  };
  tx.insert(importDraft)
    .values({ ...values, ownerId: app.ownerId })
    .onConflictDoUpdate({ target: importDraft.ownerId, set: values })
    .run();
  return true;
}
