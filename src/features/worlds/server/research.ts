import "server-only";
import { and, eq } from "drizzle-orm";
import { researchBook } from "@/features/answers/server/ask";
import { findBook } from "@/features/library/server/books";
import { book } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import type { WorldResearch } from "../shared/worlds";

export const getResearch = (app: App, bookId: string): WorldResearch => ({
  research: findBook(app, app.db, bookId).research,
});

export async function setResearch(app: App, bookId: string, research: string | null): Promise<WorldResearch> {
  await app.write((tx) => {
    findBook(app, tx, bookId);
    tx.update(book)
      .set({ research })
      .where(and(eq(book.id, bookId), eq(book.ownerId, app.ownerId)))
      .run();
    app.audit(tx, research === null ? "book.research_removed" : "book.research", bookId);
  });
  return getResearch(app, bookId);
}

/** Ask the chosen model which places, objects and themes a book holds, and keep the names for its world. */
export async function research(app: App, bookId: string, request: Request): Promise<WorldResearch> {
  const { title, author } = findBook(app, app.db, bookId);
  const { research: found, by } = await researchBook(app, { title, author }, request);
  const names = [...found.settings, ...found.objects, ...found.themes];
  if (!found.known || !names.length) {
    throw new AppError("book_unknown", 409, `${by} does not know this book well enough to help.`);
  }
  const now = findBook(app, app.db, bookId);
  if (now.title !== title || now.author !== author) {
    throw new AppError("answer_stale", 409, "The book’s title or author changed meanwhile. Try again.");
  }
  return setResearch(app, bookId, names.join(", "));
}
