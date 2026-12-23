import "server-only";
import type { Medium } from "@/features/library/shared/media";
import type { App } from "@/server/platform/app";
import { type FoundDetails, type FoundPage, ITEM_KEY, SHOW_KEY } from "../shared/lookup";
import { bookDetails, searchBooks } from "./open-library";
import { searchShows, showDetails } from "./tvmaze";
import { itemDetails, searchItems } from "./wikidata";

/** Search the source for one medium. Nothing else is asked. */
export function searchWorks(app: App, medium: Medium, text: string, page: number): Promise<FoundPage> {
  if (medium === "book") return searchBooks(app, text, page);
  if (medium === "show") return searchShows(app, text);
  return searchItems(app, medium, text, page);
}

export function workDetails(app: App, key: string): Promise<FoundDetails> {
  if (SHOW_KEY.test(key)) return showDetails(app, key);
  if (ITEM_KEY.test(key)) return itemDetails(app, key);
  return bookDetails(app, key);
}
