import { z } from "zod";

/** An Open Library work, as Essaynauts keeps it. Nothing else from a reply reaches the page. */
export interface Found {
  key: string;
  title: string;
  authors: string[];
  /** The year the work first appeared, in any edition. */
  year: number | null;
  /** The usual length across editions. */
  pages: number | null;
  coverId: number | null;
  editions: number | null;
  /** A book already in the library that this result names. */
  inLibrary: { id: string; hidden: boolean } | null;
}

export interface FoundPage {
  total: number;
  results: Found[];
  /** The page to ask for next, or null after the last one. */
  next: number | null;
}

/** One printing of a work. A search may choose a different printing from the reader's. */
export interface FoundEdition {
  isbn: string | null;
  binding: string | null;
  publisher: string | null;
  year: number | null;
  pages: number | null;
  language: string | null;
}

/** What Open Library knows about one result, asked for only when the reader picks it. */
export interface FoundDetails {
  description: string | null;
  genre: string | null;
  series: string | null;
  seriesPlace: number | null;
  tags: string[];
  edition: FoundEdition;
  /** Part of the answer did not arrive. */
  partial: boolean;
}

/** Two rows of six. */
export const PAGE_RESULTS = 12;
export const MAX_PAGES = 20;
export const WORK_KEY = /^\/works\/OL[1-9]\d{0,11}W$/;
export const lookupKey = z.string().regex(WORK_KEY, "That is not an Open Library work.");
export const coverId = z.int().min(1).max(9_999_999_999);
export const coverFromLookup = z.strictObject({ coverId });

/** The address of a work on Open Library, for a link the reader can follow. */
export const workUrl = (key: string) => `https://openlibrary.org${key}`;
