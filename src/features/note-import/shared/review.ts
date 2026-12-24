import { z } from "zod";
import { calendarDate, cleanTag, MAX_TAG } from "@/features/library/shared/library";
import { medium } from "@/features/library/shared/media";
import { type BookLabel, isWebAddress, KINDS, type NoteKind } from "@/features/notes/shared/notes";
import { CLEAN_RULES, type CleanRule, type Repair } from "./clean-up";
import { MAX_ALSO, MAX_NOTE_TAGS, type WorkRef } from "./fields";

export const LIMITS = { bytes: 50 * 1024 * 1024, files: 2_000, notes: 10_000, works: 2_000 } as const;
export const MAX_WORDS = 500_000;

const id = z.string().min(1).max(64);
const kind = z.enum(KINDS.map(({ value }) => value) as [NoteKind, ...NoteKind[]]);
const words = z
  .string()
  .max(MAX_WORDS)
  .transform((text) => text.replace(/\r\n?/g, "\n"));
const short = z.string().trim().max(200);
const tag = z.string().transform(cleanTag).pipe(z.string().min(1).max(MAX_TAG));

/** What one Note will be. Works are named by their place in this import, not by their library ID. */
export const draftInput = z.strictObject({
  kind,
  text: words,
  commentary: words,
  work: id.nullable(),
  also: z.array(id).max(MAX_ALSO),
  tags: z.array(tag).max(MAX_NOTE_TAGS),
  chapter: short,
  page: short,
  speaker: short,
  url: z
    .string()
    .trim()
    .max(2000)
    .refine(isWebAddress, "Start the address with https:// or http://.")
    .nullable(),
  date: calendarDate.nullable(),
});
export type Draft = z.output<typeof draftInput>;

const generation = z.int().positive();
export const generationInput = z.strictObject({ generation });

/** The files of one upload, described ahead of their bytes. */
export const uploadHeader = z
  .array(
    z.strictObject({
      name: z.string().min(1).max(500),
      size: z.int().nonnegative().max(LIMITS.bytes),
      pasted: z.boolean().default(false),
    }),
  )
  .min(1)
  .max(LIMITS.files);
export type UploadHeader = z.input<typeof uploadHeader>;

const target = z.union([
  /** A work in the library. */
  z.strictObject({ book: id }),
  /** A work that the files name. */
  z.strictObject({ work: id }),
]);

const rules = z
  .array(z.enum(CLEAN_RULES.map(({ value }) => value) as [CleanRule, ...CleanRule[]]))
  .min(1)
  .max(CLEAN_RULES.length);
/** Kinds of repair that a preview shows. */
export const MAX_REPAIRS = 300;
export const cleanInput = z.strictObject({
  generation,
  rows: z.array(z.int().nonnegative()).min(1).max(LIMITS.notes),
  rules,
});
export interface CleanPreview {
  repairs: (Repair & { count: number })[];
  /** Kinds of repair that did not fit in the list. */
  more: number;
}

export const changeInput = z.strictObject({
  generation,
  /** The Notes to change, by their place in the import. */
  rows: z.array(z.int().nonnegative()).min(1).max(LIMITS.notes),
  /** Change the others when some of them cannot take the change. */
  skip: z.boolean().default(false),
  change: z.discriminatedUnion("set", [
    z.strictObject({ set: z.literal("work"), to: target.nullable() }),
    z.strictObject({ set: z.literal("also"), to: target }),
    z.strictObject({ set: z.literal("kind"), to: kind }),
    z.strictObject({
      set: z.literal("tags"),
      add: z.array(tag).max(MAX_NOTE_TAGS).default([]),
      remove: z.array(tag).max(MAX_NOTE_TAGS).default([]),
    }),
    z.strictObject({ set: z.literal("place"), chapter: short.optional(), page: short.optional() }),
    z.strictObject({ set: z.literal("speaker"), to: short }),
    /** Make a Quote of each paragraph, or keep them as one. */
    z.strictObject({ set: z.literal("split"), to: z.boolean() }),
    z.strictObject({ set: z.literal("out"), to: z.boolean() }),
    z.strictObject({ set: z.literal("comment") }),
    z.strictObject({ set: z.literal("join") }),
    z.strictObject({
      set: z.literal("clean"),
      rules /** The repairs that the reader saw and kept. No other is made. */,
      only: z.array(z.string().max(200)).max(MAX_REPAIRS),
    }),
    z.strictObject({ set: z.literal("reset") }),
  ]),
});
export type Change = z.output<typeof changeInput>["change"];

export const editInput = z.strictObject({ generation, draft: draftInput });
export const answerInput = z.strictObject({
  generation,
  answers: z
    .array(
      z.union([
        z.strictObject({ work: id, to: z.literal("library"), book: id }),
        z.strictObject({
          work: id,
          to: z.literal("new"),
          medium: medium.optional(),
          title: z.string().trim().max(500).optional(),
          author: z.string().trim().max(300).optional(),
        }),
        z.strictObject({ work: id, to: z.literal("none") }),
        /** Go back to the question. */
        z.strictObject({ work: id, to: z.literal("ask") }),
      ]),
    )
    .min(1)
    .max(LIMITS.notes),
});
export const settingsInput = z.strictObject({
  generation,
  headings: z.boolean(),
  quotes: z.boolean(),
  blanks: z.boolean().default(false),
  copied: z.boolean().default(false),
  titled: z.boolean().default(false),
  labels: z.boolean().default(false),
  topics: z.boolean().default(false),
  auto: z.boolean().default(false),
  /** The reader agreed to lose their changes to Notes that would be split or joined. */
  reset: z.boolean().default(false),
});

/** What the review can show. "Already" holds Notes from an earlier import. */
export const FILTERS = [
  { value: "ready", label: "Ready" },
  { value: "choice", label: "Needs a choice" },
  { value: "out", label: "Left out" },
  { value: "already", label: "Already imported" },
] as const;
export type Filter = (typeof FILTERS)[number]["value"];
export const GROUPS = [
  { value: "file", label: "File" },
  { value: "work", label: "Work" },
  { value: "kind", label: "Kind" },
] as const;
export type Group = (typeof GROUPS)[number]["value"];

export interface Outcome {
  added: number;
  out: number;
  already: number;
  /** Of those left out, how many looked like newer versions of Notes that are here. */
  newer: number;
  unanswered: number;
  unreadable: number;
  worksAdded: number;
  /** After the import was undone: how many went to Trash, and how many had changed since and stayed. */
  trashed?: number;
  kept?: number;
}

export interface Review {
  id: string;
  state: "preview" | "applying" | "applied" | "undone" | "cancelled" | "expired";
  generation: number;
  headings: boolean;
  quotes: boolean;
  blanks: boolean;
  copied: boolean;
  titled: boolean;
  labels: boolean;
  topics: boolean;
  /** Each file was read by what it looks like, and the settings say what was found. */
  auto: boolean;
  /** Some Notes are long and hold empty lines, so the reader may want to split there. */
  passages: boolean;
  /** Names the change that can be undone. */
  undo: string | null;
  counts: Record<Filter, number>;
  /** How many Notes more than "ready" says, because some are divided into their paragraphs. */
  extra: number;
  /** Notes left out because they look like newer versions of ones that are here. */
  newer: number;
  added: number;
  files: number;
  unreadable: number;
  /** Works that still need an answer. */
  questions: number;
  /** Something changed in the library, so some matches have to be made again. */
  recheck: boolean;
  outcome: Outcome | null;
}

export interface WorkView {
  id: string;
  ref: WorkRef;
  /** What a new work would be called. */
  guess: { title: string; author: string };
  /** "Title" means that no author was given, so the reader may want to look. */
  match: "exact" | "title" | "several" | "none";
  answer: "library" | "new" | "none" | null;
  book: (BookLabel & { hidden: boolean }) | null;
  candidates: BookLabel[];
  /** How many Notes name it. */
  notes: number;
}

export interface RowView {
  position: number;
  file: string;
  line: number;
  kind: NoteKind;
  status: Filter | "added" | "joined";
  text: string;
  commentary: string;
  url: string | null;
  also: string[];
  work: { id: string; label: string; state: "matched" | "title" | "new" | "ask" } | null;
  place: string;
  speaker: string;
  /** How many Notes it becomes. More than one when each paragraph is a Quote. */
  makes: number;
  tags: string[];
  edited: boolean;
  /** Why it needs a choice, or why it starts left out. */
  reason: string | null;
  /** What this kind of Note has no place for, such as "The date". */
  unused: string[];
  /** The Note from an earlier import that this one may be a newer version of. */
  earlier: { id: string; title: string } | null;
  group: string;
}

/** What the app cannot tell from the text. Each has an answer already, which the reader can change. */
export interface Looks {
  /** Long Quotes of several paragraphs. */
  paragraphs: { position: number; starts: string[]; count: number; split: boolean }[];
  /** How many more there are than the list shows. */
  more: number;
  /** Quotes below a heading that names a person. `said` is null when they differ. */
  speakers: { chapter: string; name: string; author: string; rows: number[]; said: string | null }[];
}
/** The person that a heading such as “from Ada Example” names. */
export const personIn = (chapter: string): string | null => PERSON.exec(chapter)?.[1] ?? null;
const PERSON =
  /(?:^|[\s,])(?:from|by)\s+(\p{Lu}[\p{L}.'’-]*(?:\s+(?:von|van|der|den|de|del|della|di|da|la|le|bin|ibn|of|the|\p{Lu}[\p{L}.'’-]*)){0,5}\s+\p{Lu}[\p{L}.'’-]*)$/u;

export interface RowPage {
  total: number;
  rows: RowView[];
  groups: { key: string; label: string; count: number }[];
  next: number | null;
}

export interface RowDetail extends RowView {
  draft: Draft;
  original: string;
  /** Every work this Note names. */
  works: WorkView[];
  previous: number | null;
  following: number | null;
}

export interface FileView {
  position: number;
  name: string;
  problem: string | null;
  notes: number;
  unknown: { name: string; value: string }[];
  emptyHeadings: string[];
  problems: string[];
}

export interface AddedNote {
  id: string;
  title: string;
  kind: NoteKind;
}

/** A file in the import folder, as the page lists it. */
export interface FolderFile {
  name: string;
  state: "new" | "changed" | "imported" | "unreadable";
  notes: number;
  /** How many of them no earlier import brought. */
  fresh: number;
  reason: string | null;
}
export interface FolderView {
  path: string;
  exists: boolean;
  /** Why the folder cannot be used. */
  problem: string | null;
  files: FolderFile[];
}

export const workName = ({ name, author, isbn }: WorkRef): string =>
  name ? (author ? `${name}, ${author}` : name) : `ISBN ${isbn}`;
/** "12 Notes" or "1 Note". */
export const countNotes = (count: number) =>
  `${count.toLocaleString("en")} ${count === 1 ? "Note" : "Notes"}`;
