import { z } from "zod";
import { cleanTag, MAX_TAG } from "@/features/library/shared/library";
import { MEDIA, type Medium } from "@/features/library/shared/media";
import type { BookLabel } from "@/features/notes/shared/notes";
import { type Asked, asked, habits } from "./questions";
import { NOTE_FLAGS, sortRules } from "./sorting";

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
  /** Chosen by the page, so it can find the paste again before the answer comes. */
  id: z.uuid().optional(),
  text: z
    .string()
    .max(MOST_PASTED, "That’s too long to sort at once. Paste it in smaller parts.")
    .refine((text) => /[\p{L}\p{N}]/u.test(text), "Paste some notes first."),
  /** Split it by empty lines, even when a model is on. */
  isPlain: z.boolean().default(false),
  /** The work in the library that these notes are from, when the reader chose one. */
  bookId: z.string().min(1).max(64).nullable().default(null),
});

/** Why a Note starts out of the import. The reader can put it back. */
export type OutReason = "" | "saved" | "repeated" | "unrelated" | "heading" | "named" | "copied" | "reader";
const FLAGS = [...NOTE_FLAGS, "parted", "copied", "heading"] as const;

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
  /** The reader looked at it and wants it. Without this and without a reason to leave it out, it waits for a review. */
  isIn?: boolean;
  /** The day it was written, when the notes say so. */
  written?: string | null;
  /** What was unclear, for the questions. */
  flags?: (typeof FLAGS)[number][];
  /** The line it began on. */
  line?: number;
  /** The line above that it belongs under. */
  under?: { line: number; text: string } | null;
}

export interface ImportWork {
  title: string;
  author: string;
  medium: Medium;
  /** The kind of a talk, when it is known. */
  kind?: string | null;
  /** Whether a new work is finished, once the reader has said so. */
  isFinished?: boolean;
  /** Where an article is, when the notes say so. */
  url?: string | null;
  /** The same work in the library. Without one, it is added. Its title can differ from what the notes say. */
  book: BookLabel | null;
}

export interface Proposal {
  works: ImportWork[];
  notes: ImportNote[];
  /** The model that sorted it, or nothing when it was split by empty lines. */
  by: string;
  /** What to ask before the review. It goes once the reader is through. */
  asked?: Asked;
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
  const place = [
    note.chapter,
    note.page && (/^\d/.test(note.page) && !note.page.includes(":") ? `p. ${note.page}` : note.page),
    note.speaker,
  ]
    .filter(Boolean)
    .join(", ");
  return [place, words, note.comment].filter((part) => part.trim()).join("\n\n");
}

/** Whether it is added with the others unless the reader says otherwise. */
export const isComing = ({ out }: Pick<ImportNote, "out">) => out === "";

const id = z.string().min(1).max(64);
const words = z.string().max(500_000);
const label = z.string().max(500);
const names = z.array(z.string().max(500)).max(100);
/** The most Notes in one review. Dividing Quotes can go past what one paste may make. */
export const MOST_REVIEWED = 2000;
export const TOO_MANY = "You can review up to 2,000 notes at once. Add some of these first.";
/** A review as the page sends it back. The reader's changes are in it. */
export const reviewInput = z.strictObject({
  editor: z.uuid(),
  /** What the reader answered about how they write, for the other sources of a long import. */
  habits: habits.optional(),
  proposal: z
    .strictObject({
      works: z
        .array(
          z.strictObject({
            title: label,
            author: label,
            medium: z.enum(MEDIA),
            kind: z.string().max(40).nullable().optional(),
            isFinished: z.boolean().optional(),
            url: z.string().max(2000).nullable().optional(),
            book: z
              .strictObject({
                id,
                title: words,
                author: words,
                medium: z.enum(MEDIA),
                form: z.string().max(40).nullable().optional(),
              })
              .nullable(),
          }),
        )
        .max(2000),
      notes: z
        .array(
          z.strictObject({
            id: z.uuid(),
            kind: z.enum(["quote", "thought"]),
            text: words,
            repaired: words.nullable(),
            isRepaired: z.boolean(),
            comment: words,
            speaker: label,
            work: z.int().nonnegative().nullable(),
            chapter: label,
            page: label,
            tags: names,
            suggested: names,
            checks: z.array(words).max(100),
            out: z.enum(["", "saved", "repeated", "unrelated", "heading", "named", "copied", "reader"]),
            isIn: z.boolean().optional(),
            written: z.iso.date().nullable().optional(),
            flags: z.array(z.enum(FLAGS)).max(FLAGS.length).optional(),
            line: z.int().positive().optional(),
            under: z.strictObject({ line: z.int().positive(), text: words }).nullable().optional(),
          }),
        )
        .max(MOST_REVIEWED, TOO_MANY),
      by: label,
      asked: asked.optional(),
    })
    .refine(
      ({ works, notes }) => notes.every(({ work }) => work === null || work < works.length),
      "One of these sources is missing. Choose it again.",
    ) satisfies z.ZodType<Proposal>,
});
export const openInput = z.strictObject({ editor: z.uuid() });
export interface OpenedReview {
  proposal: Proposal;
  /** What was pasted, when it was pasted by itself. */
  text: string;
  /** How many of its Notes were added before. */
  added: number;
  /** Whether the tab that opens it now also had it last, so that no other tab changed it meanwhile. */
  isSameTab: boolean;
}

const short = z.string().trim().max(200);
export const addInput = z.strictObject({
  /** The saved review that these are from. */
  sourceId: z.uuid().nullable().default(null),
  /** The tab that sends them. */
  editor: z.uuid().nullable().default(null),
  /** Whether the review is over. Otherwise the Notes that are not in this request stay in it. */
  isLast: z.boolean().default(true),
  works: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1, "Add a title for each source.").max(500),
        author: z.string().trim().max(500),
        medium: z.enum(MEDIA),
        kind: z.string().max(40).nullable().default(null),
        /** For a work that is added now. One in the library keeps its own. */
        status: z.enum(["unread", "finished"]).default("unread"),
        url: z.string().max(2000).nullable().default(null),
        bookId: z.string().min(1).max(64).nullable(),
      }),
    )
    // As many as a review can hold. Only those that a Note uses are added.
    .max(2000),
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
        written: z.iso.date().nullable().default(null),
        tags: z.array(z.string().transform(cleanTag).pipe(z.string().min(1).max(MAX_TAG))).max(50),
      }),
    )
    .min(1, "You’ve left out every note.")
    .max(2000, "You can add up to 2,000 notes at once. Leave some out first."),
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
