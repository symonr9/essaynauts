import "server-only";
import type { App } from "@/server/platform/app";
import {
  type FoundDetails,
  type FoundPage,
  ITEM_KEY,
  PODCAST_KEY,
  type Searched,
  SHOW_KEY,
} from "../shared/lookup";
import { bookDetails, searchBooks } from "./open-library";
import { podcastDetails, searchPodcasts } from "./podcasts";
import { searchShows, showDetails } from "./tvmaze";
import { itemDetails, searchItems } from "./wikidata";

/** Search the source for one medium. Nothing else is asked. */
export function searchWorks(app: App, medium: Searched, text: string, page: number): Promise<FoundPage> {
  if (medium === "book") return searchBooks(app, text, page);
  if (medium === "show") return searchShows(app, text);
  if (medium === "talk") return searchPodcasts(app, text);
  return searchItems(app, medium, text, page);
}

export function workDetails(app: App, key: string): Promise<FoundDetails> {
  if (SHOW_KEY.test(key)) return showDetails(app, key);
  if (PODCAST_KEY.test(key)) return podcastDetails(app, key);
  if (ITEM_KEY.test(key)) return itemDetails(app, key);
  return bookDetails(app, key);
}
