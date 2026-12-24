import { z } from "zod";
import { cleanTag, MAX_TAG } from "@/features/library/shared/library";
import { MEDIA, type Medium } from "@/features/library/shared/media";
import type { BookLabel } from "@/features/notes/shared/notes";
import { sortRules } from "./sorting";

/** The most letters in one paste. A model reads the whole of it at once. */
export const MOST_PASTED = 100_000;

/** What the reader chose under Importing notes in Settings. */
export const importRules = sortRules.extend({
  /** What a Quote of several paragraphs becomes. The app does this itself. */
  longQuotes: z.enum(["one", "paragraphs"]).default("one"),
});
export type ImportRules = z.infer<typeof importRules>;
export const DEFAULT_IMPORT: ImportRules = importRules.parse({});
/** Only what the reader changed, so a second tab with older choices takes none of the others back. */
export const importChange = z.strictObject(
  Object.fromEntries(
    Object.entries(importRules.shape).map(([name, rule]) => [name, rule.unwrap().optional()]),
  ),
) as unknown as z.ZodType<Partial<ImportRules>>;

export const sortInput = z.strictObject({
  text: z
    .string()
    .max(MOST_PASTED, "This is too long to sort at once. Paste it in parts.")
    .refine((text) => /[\p{L}\p{N}]/u.test(text), "Paste some notes first."),
  /** Split it by empty lines, even when a model is on. */
  isPlain: z.boolean().default(false),
  /** The work in the library that these notes are from, when the reader chose one. */
  bookId: z.string().min(1).max(64).nullable().default(null),
});

/** Why a Note starts out of the import. The reader can put it back. */
export type OutReason = "" | "saved" | "repeated" | "unrelated" | "heading" | "named" | "reader";

/** One Note on the review page. */
export interface ImportNote {
  id: string;
  kind: "quote" | "thought";
  /** Word for word as it was pasted. */
  text: string;
  /** With the suggested repairs, or null without any. */
  repaired: string | null;
  isRepaired: boolean;
  comment: string;
  speaker: string;
  /** Its place in the list of works. */
  work: number | null;
  chapter: string;
  page: string;
  /** From headings, or added by the reader. */
  tags: string[];
  suggested: string[];
  /** What the reader should look at. */
  checks: string[];
  out: OutReason;
}

export interface ImportWork {
  title: string;
  author: string;
  medium: Medium;
  /** The kind of a talk, when it is known. */
  kind?: string | null;
  /** Whether a new work is finished, once the reader has said so. */
  isFinished?: boolean;
  /** The same work in the library. Without one, it is added. Its title can differ from what the notes say. */
  book: BookLabel | null;
}

export interface Proposal {
  works: ImportWork[];
  notes: ImportNote[];
  /** The model that sorted it, or nothing when it was split by empty lines. */
  by: string;
}

/** Notes on one page of the review. Dividing Quotes can still add some. */
export const MOST_NOTES = 1000;

/**
 * What the text of a Note will be. Only a Quote keeps a chapter, a page, a speaker and a comment apart, so a Thought
 * takes them into its text and nothing is lost.
 */
export function savedText(
  note: Pick<ImportNote, "kind" | "chapter" | "page" | "speaker" | "comment">,
  words: string,
): string {
  if (note.kind === "quote") return words;
  const place = [note.chapter, note.page && `p. ${note.page}`, note.speaker].filter(Boolean).join(", ");
  return [place, words, note.comment].filter((part) => part.trim()).join("\n\n");
}

const short = z.string().trim().max(200);
export const addInput = z.strictObject({
  /** The source of a long paste that these are from. It is done once they are added. */
  sourceId: z.uuid().nullable().default(null),
  works: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1, "Give every work a title.").max(500),
        author: z.string().trim().max(500),
        medium: z.enum(MEDIA),
        kind: z.string().max(40).nullable().default(null),
        /** For a work that is added now. One in the library keeps its own. */
        status: z.enum(["unread", "finished"]).default("unread"),
        bookId: z.string().min(1).max(64).nullable(),
      }),
    )
    .max(100),
  notes: z
    .array(
      z.strictObject({
        /** Chosen before the review, so a repeated request adds nothing twice. */
        id: z.uuid(),
        kind: z.enum(["quote", "thought"]),
        text: z.string().max(500_000),
        comment: z.string().max(500_000),
        speaker: short,
        work: z.int().nonnegative().nullable(),
        chapter: short,
        page: short,
        tags: z.array(z.string().transform(cleanTag).pipe(z.string().min(1).max(MAX_TAG))).max(50),
      }),
    )
    .min(1, "Every Note is left out.")
    .max(2000, "Add up to 2,000 Notes at once. Leave some out first."),
});
export type AddInput = z.input<typeof addInput>;
export const undoInput = z.strictObject({ ids: z.array(z.uuid()).min(1).max(2000) });

export interface Change {
  text: string;
  kind: "same" | "old" | "new";
}
/** Beyond this many words a comparison is slow and hard to read. */
const MOST_COMPARED = 1500;

/** What the repairs change, word by word. */
export function changesIn(text: string, repaired: string): Change[] {
  const partsOf = (words: string): string[] => words.match(/\s+|\S+/g) ?? [];
  const [a, b] = [partsOf(text), partsOf(repaired)];
  if (a.length > MOST_COMPARED || b.length > MOST_COMPARED) {
    // Compare a long text one paragraph at a time. A paragraph that is too long itself is shown both ways.
    const [old, next] = [text.split(/(?<=\n)/), repaired.split(/(?<=\n)/)];
    if (old.length > 1 && old.length === next.length) {
      return old.flatMap((words, line) => changesIn(words, next[line]!));
    }
    return text === repaired
      ? [{ text, kind: "same" }]
      : [
          { text, kind: "old" },
          { text: repaired, kind: "new" },
        ];
  }
  // The length of the longest run of words that both have, from each place to the end.
  const longest = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      longest[i]![j] =
        a[i] === b[j] ? longest[i + 1]![j + 1]! + 1 : Math.max(longest[i + 1]![j]!, longest[i]![j + 1]!);
    }
  }
  const changes: Change[] = [];
  const add = (words: string, kind: Change["kind"]) => {
    const last = changes.at(-1);
    if (last?.kind === kind) last.text += words;
    else changes.push({ text: words, kind });
  };
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      add(a[i++]!, "same");
      j++;
    } else if (j >= b.length || (i < a.length && longest[i + 1]![j]! >= longest[i]![j + 1]!))
      add(a[i++]!, "old");
    else add(b[j++]!, "new");
  }
  return changes;
}
