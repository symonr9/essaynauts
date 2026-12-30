import "server-only";
import { and, eq } from "drizzle-orm";
import { researchBook } from "@/features/answers/server/ask";
import { findBook } from "@/features/library/server/books";
import { storedKind, wordsFor } from "@/features/library/shared/media";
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

/** Ask the chosen model which places, objects and themes a work holds, and keep the names for its world. */
export async function research(app: App, bookId: string, request: Request): Promise<WorldResearch> {
  const asked = findBook(app, app.db, bookId);
  const { medium, title, author, firstYear } = asked;
  const words = wordsFor(medium);
  const { research: found, by } = await researchBook(
    app,
    {
      medium: storedKind(medium, asked.facts),
      title,
      creator: author,
      // A remake shares its title, so the year says which one is meant.
      ...(medium !== "book" && firstYear !== null ? { year: firstYear } : {}),
    },
    request,
  );
  const names = [...found.settings, ...found.objects, ...found.themes];
  if (!found.known || !names.length) {
    throw new AppError("book_unknown", 409, `${by} doesn’t know enough about this ${words.noun}.`);
  }
  const now = findBook(app, app.db, bookId);
  const isSame = (["medium", "title", "author"] as const).every((field) => now[field] === asked[field]);
  if (!isSame || (medium !== "book" && now.firstYear !== firstYear)) {
    throw new AppError(
      "answer_stale",
      409,
      medium === "book"
        ? "The book’s title or author just changed. Try again."
        : `The ${words.noun}’s details just changed. Try again.`,
    );
  }
  return setResearch(app, bookId, names.join(", "));
}
