import type { Medium } from "@/features/library/shared/media";
import { z } from "zod";
import { calendarDate } from "@/features/library/shared/library";
import type { BookSummary } from "@/features/library/shared/library";

const id = z.string().min(1).max(64);
const key = z.string().min(1).max(64);

/** The most books an essay can begin with. A longer period offers its latest. */
export const MAX_BOOKS = 50;

/** Nothing outside the selection is read. An empty one means any book the reader has begun. */
export const selectionInput = z
  .strictObject({
    /** Leave books out altogether. */
    bookless: z.boolean().default(false),
    books: z.array(id).max(MAX_BOOKS).default([]),
    period: z.strictObject({ from: calendarDate, to: calendarDate }).nullable().default(null),
  })
  .refine(
    ({ bookless, books, period }) =>
      [bookless, books.length > 0, period !== null].filter(Boolean).length <= 1,
    "Choose just one: works, a time period, or not about your library.",
  )
  .refine(({ period }) => !period || period.from <= period.to, "The last day comes before the first.");
export type Selection = z.output<typeof selectionInput>;

export const offerInput = z.strictObject({
  selection: selectionInput,
  /** Keep this book and change the prompt. */
  book: id.nullable().default(null),
  /** Keep this prompt and change the book. Another comes when the new book does not suit it. */
  prompt: key.nullable().default(null),
  /** The book on screen, so another one takes its place. */
  not: id.nullable().default(null),
});

/** A prompt is named by its key. Its words always come from the catalog. */
export const promptRef = z.strictObject({ key, noteId: id.nullable().default(null) });
export const saveInput = promptRef.extend({ books: z.array(id).max(MAX_BOOKS).default([]) });

export interface PromptBook {
  id: string;
  title: string;
  author: string;
  medium: Medium;
}

/** Saved words a prompt is about. */
export interface PromptQuote {
  noteId: string;
  text: string;
  source: string;
}

export interface Prompt {
  key: string;
  text: string;
  form: string;
  /** The books it is about: none, one, or two to compare. */
  books: PromptBook[];
  /** Null when the prompt needs no Quote, or when its Quote is in Trash or deleted. */
  quote: PromptQuote | null;
}

export interface Offer {
  /** Null when every suitable prompt was set aside. */
  prompt: Prompt | null;
  /** Prompts the reader asked not to see. */
  aside: number;
  /** All books in the selection. The prompt is about one or two of them. */
  books: number;
  /** Books a period leaves out because they have no reading dates. */
  undated: number;
}

/** An offer with what the page shows about its books. */
export interface OfferPage extends Offer {
  cards: BookSummary[];
}

export interface SavedPrompt extends Prompt {
  id: string;
  createdAt: string;
}

export interface SavedPromptPage {
  prompts: SavedPrompt[];
  next: string | null;
  total: number;
}
