import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { tagsOf } from "@/features/library/server/tags";
import type { Db } from "@/server/db/library";
import { checked } from "@/server/db/query";
import { book, edition, note } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import type { BookDetails } from "../shared/motifs";

/** Enough of a book's own words to show what it dwells on. */
const QUOTES = 40;

/**
 * Everything about a book that a world may grow from: its details and its own quoted words. The reader's Notes, essays
 * and reflections are never read here.
 */
export function detailsOf(app: App, tx: Db, bookId: string): BookDetails {
  const mine = and(eq(book.id, bookId), eq(book.ownerId, app.ownerId));
  const found = tx
    .select({
      title: book.title,
      genre: book.genre,
      description: book.description,
      research: book.research,
      series: book.series,
      contents: edition.contents,
    })
    .from(book)
    .leftJoin(edition, eq(edition.id, book.preferredEditionId))
    .where(mine)
    .get();
  const quotes = tx
    .select({ text: note.text })
    .from(note)
    .where(
      and(
        checked(note.ownerId, app.ownerId),
        eq(note.bookId, bookId),
        eq(note.kind, "quote"),
        isNull(note.trashedAt),
      ),
    )
    .orderBy(desc(note.createdAt), desc(note.id))
    .limit(QUOTES)
    .all()
    .map(({ text }) => text);
  return {
    title: found?.title ?? "",
    genre: found?.genre ?? null,
    description: found?.description ?? null,
    research: found?.research ?? null,
    series: found?.series ?? null,
    contents: found?.contents ?? null,
    quotes,
    tags: tagsOf(app, "books", bookId).map((tag) => tag.name),
  };
}

/** The same for several works at once. Each has an equal share, so one long description never speaks for them all. */
export function detailsOfAll(app: App, tx: Db, bookIds: string[]): BookDetails {
  const all = bookIds.map((id) => detailsOf(app, tx, id));
  if (all.length === 1) return all[0]!;
  const share = Math.floor(5000 / Math.max(1, all.length));
  const joined = (name: "genre" | "description" | "research" | "series" | "contents") =>
    all.flatMap((one) => one[name]?.slice(0, share) ?? []).join("\n") || null;
  return {
    title: all.map(({ title }) => title).join("\n"),
    genre: joined("genre"),
    description: joined("description"),
    research: joined("research"),
    series: joined("series"),
    contents: joined("contents"),
    quotes: all.flatMap(({ quotes = [] }) => quotes.slice(0, Math.ceil(QUOTES / all.length))),
    tags: [...new Set(all.flatMap(({ tags }) => tags))],
  };
}
