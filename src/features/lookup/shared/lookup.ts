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
}

export const MAX_RESULTS = 24;
export const WORK_KEY = /^\/works\/OL[1-9]\d{0,11}W$/;
export const lookupKey = z.string().regex(WORK_KEY, "That is not an Open Library work.");
export const coverId = z.int().min(1).max(9_999_999_999);
export const coverFromLookup = z.strictObject({ coverId });

/** The address of a work on Open Library, for a link the reader can follow. */
export const workUrl = (key: string) => `https://openlibrary.org${key}`;
