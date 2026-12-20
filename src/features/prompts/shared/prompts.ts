import { z } from "zod";
import { calendarDate } from "@/features/library/shared/library";

const id = z.string().min(1).max(64);
const key = z.string().min(1).max(64);

/** The most books an essay can begin with. A longer period offers its latest. */
export const MAX_BOOKS = 50;

/** Nothing outside the selection is read. An empty one means every book the reader has begun. */
export const selectionInput = z
  .strictObject({
    books: z.array(id).max(MAX_BOOKS).default([]),
    period: z.strictObject({ from: calendarDate, to: calendarDate }).nullable().default(null),
  })
  .refine(({ books, period }) => !period || !books.length, "Choose books or a period, not both.")
  .refine(({ period }) => !period || period.from <= period.to, "The period ends before it begins.");
export type Selection = z.output<typeof selectionInput>;

export const offerInput = z.strictObject({
  selection: selectionInput,
  /** Offer prompts the reader has already seen, when nothing new is left. */
  again: z.boolean().default(false),
});

/** A prompt is named by its key. Its words always come from the catalog. */
export const promptRef = z.strictObject({ key, noteId: id.nullable().default(null) });
export const saveInput = promptRef.extend({ books: z.array(id).max(MAX_BOOKS).default([]) });

export interface PromptBook {
  id: string;
  title: string;
  author: string;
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
  /** Asks the writer to make something up. */
  invented: boolean;
  books: PromptBook[];
  /** Null when the prompt needs no Quote, or when its Quote is in Trash or deleted. */
  quote: PromptQuote | null;
}

export interface Offer {
  /** Null when every suitable prompt was seen or set aside. */
  prompt: Prompt | null;
  /** Prompts seen before could be offered again. */
  canRepeat: boolean;
  /** Prompts the reader asked not to see. */
  aside: number;
  /** All books in the selection, which can be more than the prompt lists. */
  books: number;
  /** Books a period leaves out because they have no reading dates. */
  undated: number;
  quotes: number;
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
