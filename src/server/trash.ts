import "server-only";
import { z } from "zod";

/** The records a page holds unsaved text about, from its address. */
export const draftIds = (query: URLSearchParams) =>
  (query.get("drafts") ?? "").split(",").filter(Boolean).slice(0, 100);

/** Trash as it was when the reader was asked. What arrived later stays. */
export const emptyTrashInput = z.strictObject({
  before: z.iso.datetime(),
  /** Essays whose found creature goes too. Every other creature stays in the Field Journal. */
  removeFauna: z.array(z.string().max(64)).max(500).default([]),
});
export type EmptyTrash = z.output<typeof emptyTrashInput>;

/** How many essays with Fauna the question lists. The rest keep theirs. */
export const FAUNA_LISTED = 500;

/** One request removes this many, so a long Trash never holds up typing in another tab. */
export const EMPTY_BATCH = 100;
