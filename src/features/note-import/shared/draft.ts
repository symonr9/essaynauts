import { z } from "zod";
import { MEDIA } from "@/features/library/shared/media";
import type { BookLabel } from "@/features/notes/shared/notes";
import { type Asked, asked } from "./questions";
import { MOST_LETTERS, MOST_SOURCES, type PastedSource, sourceName } from "./sources";

/** What the reader is about to import: the text, and the sources it was divided into. */
export interface PasteDraft {
  text: string;
  book: BookLabel | null;
  sources: PastedSource[] | null;
  /** The reader changed a source, so going back to the text would lose something. */
  isEdited: boolean;
  /** What to ask before the reader sees the sources. */
  asked?: Asked | null;
}
export interface SavedDraft extends PasteDraft {
  revision: number;
}
export const NO_DRAFT: PasteDraft = { text: "", book: null, sources: null, isEdited: false, asked: null };

/** A text that is too long can still be made shorter tomorrow. */
export const MOST_DRAFTED = 2 * MOST_LETTERS;
export const draftInput = z.strictObject({
  /** The revision that this began from. */
  base: z.int().nonnegative(),
  text: z.string().max(MOST_DRAFTED),
  book: z
    .strictObject({
      id: z.string().min(1).max(64),
      title: z.string().max(2000),
      author: z.string().max(2000),
      medium: z.enum(MEDIA),
      form: z.string().max(40).nullable().optional(),
    })
    .nullable(),
  sources: z
    .array(
      z.strictObject({
        ...sourceName,
        id: z.uuid(),
        text: z.string().max(MOST_LETTERS),
        isOut: z.boolean(),
        isGuess: z.boolean().optional(),
        isShowGuess: z.boolean().optional(),
      }),
    )
    .max(MOST_SOURCES)
    .refine((all) => all.reduce((sum, { text }) => sum + text.length, 0) <= MOST_DRAFTED)
    .nullable(),
  isEdited: z.boolean(),
  asked: asked.nullish(),
});
