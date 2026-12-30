import { z } from "zod";
import { cleanTag, readingDate, type Tag } from "@/features/library/shared/library";
import type { CoverCrop } from "@/features/library/shared/cover-crop";
import type { Medium } from "@/features/library/shared/media";

export const KINDS = [
  { value: "thought", label: "Thought", hint: "An idea, observation or open question." },
  { value: "quote", label: "Quote", hint: "Exact words from a source." },
  { value: "anecdote", label: "Anecdote", hint: "A memory or story of your own." },
  { value: "link", label: "Link", hint: "A web page, with your own notes about it." },
] as const;
export type NoteKind = (typeof KINDS)[number]["value"];
export const kindLabel = (kind: NoteKind) => KINDS.find((option) => option.value === kind)!.label;

const id = z.string().min(1).max(64);
const short = z.string().trim().max(200);
/** Exact source words are kept as typed. Line breaks use one form, as browsers do, so highlights stay in place. */
const words = z
  .string()
  .max(500_000)
  .transform((text) => text.replace(/\r\n?/g, "\n"));

/** Only these addresses become links. A restored library can hold an address that no form accepted. */
export const isWebAddress = (value: string) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

const fields = {
  text: words,
  commentary: words,
  bookId: id.nullable(),
  editionId: id.nullable(),
  chapter: short,
  page: short,
  attribution: short,
  url: z
    .string()
    .trim()
    .max(2000)
    .refine(isWebAddress, "Enter an address that starts with https:// or http://.")
    .nullable(),
  happenedOn: readingDate.nullable(),
  books: z.array(id).max(50),
};
/** Which part of a linked work a Note is about, by the ID of the work. One left out keeps what it had. */
const parts = z.record(id, short).refine((named) => Object.keys(named).length <= 50);

export const noteInput = z.strictObject({
  /** Chosen by the page, so a repeated request finds the record the first one made. */
  id: z.uuid().optional(),
  kind: z.enum(KINDS.map((kind) => kind.value) as [NoteKind, ...NoteKind[]]),
  text: fields.text.default(""),
  commentary: fields.commentary.default(""),
  bookId: fields.bookId.default(null),
  editionId: fields.editionId.default(null),
  chapter: fields.chapter.default(""),
  page: fields.page.default(""),
  attribution: fields.attribution.default(""),
  url: fields.url.default(null),
  happenedOn: fields.happenedOn.default(null),
  books: fields.books.default([]),
  parts: parts.optional(),
  tags: z
    .array(z.string().transform(cleanTag).pipe(z.string().min(1).max(60)))
    .max(50)
    .default([]),
});

export const noteChange = z
  .strictObject({ ...fields, parts })
  .partial()
  .extend({ baseRevision: z.int().positive() });

export const highlightInput = z.strictObject({
  /** Chosen by the page, so a repeated request finds the record the first one made. */
  id: z.uuid().optional(),
  /** The Note revision whose words the reader selected. */
  revision: z.int().positive(),
  start: z.int().nonnegative(),
  end: z.int().positive(),
  comment: z.string().max(50_000).default(""),
});

/** Change the comment, or confirm where the words are now. */
export const highlightChange = z
  .strictObject({
    comment: z.string().max(50_000).optional(),
    /** The thoughts this change began from, so newer ones are never replaced unseen. */
    baseComment: z.string().max(50_000).optional(),
    place: z
      .strictObject({ revision: z.int().positive(), start: z.int().nonnegative(), end: z.int().positive() })
      .optional(),
  })
  .refine((change) => (change.comment === undefined) === (change.baseComment === undefined));
export const noteDeleteInput = z.strictObject({ ids: z.array(id).min(1).max(500) });
/** Notes the reader selected on one page of a list. */
export const noteMoveInput = z.strictObject({ ids: z.array(id).min(1).max(100) });

export type NoteView = "active" | "trash";

export interface BookLabel {
  id: string;
  title: string;
  author: string;
  medium: Medium;
  /** The kind of a talk, where it is known. */
  form?: string | null;
}

/** A work with what its cover needs, for a card or a page that can show it. */
export interface CoveredWork extends BookLabel {
  cover: string | null;
  coverCrop: CoverCrop | null;
}

/** A work that a Note is about, and the part of it, such as an episode. */
export interface LinkedWork extends CoveredWork {
  part: string;
}

export interface NoteSummary {
  id: string;
  kind: NoteKind;
  text: string;
  commentary: string;
  place: string;
  source: CoveredWork | null;
  attribution: string;
  url: string | null;
  updatedAt: string;
  /** What it is about, apart from its source. */
  books: LinkedWork[];
  tags: Tag[];
}

export const NOTE_SORTS = [
  { value: "recent", label: "Date changed" },
  { value: "added", label: "Date added" },
] as const;
export type NoteSort = (typeof NOTE_SORTS)[number]["value"];

export interface NotePage {
  total: number;
  notes: NoteSummary[];
  next: string | null;
}

export interface Highlight {
  id: string;
  start: number;
  end: number;
  text: string;
  comment: string;
  /** A correction moved these words, and the reader has not confirmed where they are. */
  unplaced: boolean;
}

export interface Note extends NoteSummary {
  revision: number;
  chapter: string;
  page: string;
  /** The edition the words came from. It stays when the preferred edition changes. */
  edition: { id: string; label: string } | null;
  happenedOn: string | null;
  createdAt: string;
  trashed: boolean;
  highlights: Highlight[];
  /** Whether other writing is linked to it, and whether a reflection began from it. */
  hasLinks: boolean;
  hasReflections: boolean;
  /** Essays that began from this Note or cite it. */
  essays: { id: string; title: string; cites: boolean }[];
}

/** A whole Quote, or words highlighted inside one. Both can be found and cited. */
export interface QuoteItem {
  id: string;
  noteId: string;
  start: number;
  end: number;
  text: string;
  comment: string;
  highlighted: boolean;
  place: string;
  book: CoveredWork | null;
  /** Which edition the words are from, when it is known. */
  edition: string | null;
  attribution: string;
}

/** Where to look. Without a scope, every Quote counts. */
const scopeId = z.string().min(1).max(64).optional();
export const quoteScope = z
  .object({
    essay: scopeId,
    from: z.enum(["books", "links"]).optional(),
    /** Quotes linked to this Note, from either end. */
    note: scopeId,
  })
  // Half a scope must never turn into every Quote.
  .refine(({ essay, from }) => !essay === !from)
  .refine(({ essay, note }) => !(essay && note));

export interface QuotePage {
  total: number;
  quotes: QuoteItem[];
  next: string | null;
}

/** "Chapter 3, p. 17". Says only what the reader recorded. */
export function describePlace(chapter: string, page: string, medium: Medium): string {
  // Only a book has numbered chapters and pages. Everywhere else the reader's own words are the place.
  if (medium !== "book") return [chapter, page].filter(Boolean).join(", ");
  const parts = [
    chapter && (/^[\divxlc]+$/i.test(chapter) ? `Chapter ${chapter}` : chapter),
    page && (/^\d+$/.test(page) ? `p. ${page}` : /^\d+\s*[-–]\s*\d+$/.test(page) ? `pp. ${page}` : page),
  ];
  return parts.filter(Boolean).join(", ");
}
