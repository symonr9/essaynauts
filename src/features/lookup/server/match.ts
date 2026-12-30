import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { book } from "@/server/db/schema";
import { fold } from "@/server/db/query";
import type { App } from "@/server/platform/app";
import type { Medium } from "@/features/library/shared/media";
import type { Found } from "../shared/lookup";

/**
 * Works already in the library that the results name, by their key or by their title. A title alone is not enough: a
 * book or a podcast needs its author, and anything else its year, because a remake has the same title.
 */
export function matchLibrary(app: App, medium: Medium, results: Omit<Found, "inLibrary">[]): Found[] {
  if (!results.length) return [];
  const keys = results.map((result) => result.key);
  const titles = [...new Set(results.map((result) => fold(result.title)))];
  const rows = app.db
    .select({
      id: book.id,
      title: book.title,
      author: book.author,
      year: book.firstYear,
      key: book.lookupKey,
      hidden: book.hiddenAt,
    })
    .from(book)
    .where(
      and(
        eq(book.ownerId, app.ownerId),
        eq(book.medium, medium),
        or(inArray(book.lookupKey, keys), inArray(sql`fold(${book.title})`, titles)),
      ),
    )
    .limit(500)
    .all();
  const isByAuthor = medium === "book" || medium === "talk";
  return results.map((result) => {
    const first = result.authors[0] ? fold(result.authors[0]) : "";
    const isSame = (row: (typeof rows)[number]) =>
      fold(row.title) === fold(result.title) &&
      // One added from another result with this title is that other work.
      (isByAuthor
        ? first !== "" && fold(row.author).includes(first)
        : row.key === null && row.year !== null && row.year === result.year);
    const row = rows.find((candidate) => candidate.key === result.key) ?? rows.find(isSame);
    const isAlike =
      !row &&
      rows.some(
        ({ title, author, year, key }) =>
          // A podcast from Wikidata has another key, and often another name for its host.
          (key === null || (medium === "talk" && key.startsWith("wikidata:"))) &&
          fold(title) === fold(result.title) &&
          (medium === "book" ? author === "" : medium === "talk" || year === null),
      );
    return {
      ...result,
      ...(isAlike && { isAlike }),
      inLibrary: row ? { id: row.id, hidden: row.hidden !== null } : null,
    };
  });
}
