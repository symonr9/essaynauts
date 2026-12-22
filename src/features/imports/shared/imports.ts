import { z } from "zod";
import type { Status } from "@/features/library/shared/library";
import { type Medium, type WorkFacts, wordsFor } from "@/features/library/shared/media";

export const IMPORT_SOURCES = ["goodreads", "letterboxd", "imdb"] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];
interface SourceWords {
  name: string;
  /** What the file lists, one and many. */
  one: string;
  many: string;
  /** The shelf that starts selected. Without one, everything does. */
  shelf: string | null;
  /** Whether one file holds everything the reader has there. */
  isWhole: boolean;
}
export const SOURCES: Record<ImportSource, SourceWords> = {
  goodreads: { name: "Goodreads", one: "book", many: "books", shelf: "read", isWhole: true },
  letterboxd: { name: "Letterboxd", one: "movie", many: "movies", shelf: null, isWhole: false },
  imdb: { name: "IMDb", one: "title", many: "titles", shelf: null, isWhole: false },
};
/** The service a key came from. Goodreads was first, and its keys carry no name. */
export const sourceOfKey = (key: string): ImportSource =>
  key.startsWith("letterboxd:") ? "letterboxd" : key.startsWith("imdb:") ? "imdb" : "goodreads";

/** One work as the file describes it. Null means the file says nothing. */
export interface Incoming {
  sourceKey: string;
  title: string;
  author: string;
  shelf: string | null;
  status: Status | null;
  rating: number | null;
  finishedOn: string | null;
  readCount: number | null;
  isbn: string | null;
  otherIsbn: string | null;
  binding: string | null;
  publisher: string | null;
  year: number | null;
  pages: number | null;
  /** Files read by an earlier version do not have these two. */
  firstYear?: number | null;
  tags?: string[];
  /** Only books come without one. */
  medium?: Medium;
  /** Used only for a work that is new. */
  facts?: WorkFacts;
}
export const mediumOf = (incoming: Pick<Incoming, "medium">): Medium => incoming.medium ?? "book";

export const FIELDS = ["title", "author", "status", "rating", "finishedOn", "readCount"] as const;
export type FieldName = (typeof FIELDS)[number];
export type FieldValue = string | number | null;
export const fieldLabel = (field: FieldName, medium: Medium): string =>
  ({
    title: "Title",
    author: wordsFor(medium).creator,
    status: medium === "book" ? "Reading status" : "Status",
    rating: "Rating",
    finishedOn: "Date finished",
    readCount: wordsFor(medium).times,
  })[field];

export interface FieldChange {
  field: FieldName;
  local: FieldValue;
  incoming: FieldValue;
  /** True when both sides changed, or the file may be old. Nothing happens until the reader chooses. */
  ask: boolean;
}

export const DECISIONS = ["keep", "use", "later"] as const;
export type Decision = (typeof DECISIONS)[number];

/** Another book this row might belong to, in the library or earlier in the same file. */
export type Candidate = { title: string; author: string } & (
  { in: "library"; bookId: string } | { in: "file"; line: number }
);

export const ROW_KINDS = {
  new: "New",
  connect: "Already in your library",
  update: "Will update",
  conflict: "Needs your choice",
  choose: "Choose a match",
  same: "No changes",
  hidden: "Hidden in your library",
  repeat: "Repeated row",
  invalid: "Cannot be read",
} as const;
export type RowKind = keyof typeof ROW_KINDS;
/** Rows that can change the library. */
export const APPLICABLE: RowKind[] = ["new", "connect", "update", "conflict", "choose"];

export interface Proposal {
  kind: RowKind;
  /** Why the row needs attention, in words for the reader. */
  reason: string | null;
  bookId: string | null;
  candidates: Candidate[];
  changes: FieldChange[];
  /** What the row brings to a book that is already there, without replacing anything. Older previews have none. */
  adds?: Additions;
}
export interface Additions {
  tags: string[];
  firstYear: number | null;
}

const target = z.union([
  z.literal("new"),
  z.strictObject({ bookId: z.string().min(1).max(64) }),
  z.strictObject({ line: z.int().positive() }),
]);
export type Target = z.output<typeof target>;

export interface Choice {
  target?: Target;
  fields?: Partial<Record<FieldName, Decision>>;
}

export const MAX_SHELVES = 200;
/** Tags that imports may give one book, counting those it has. */
export const MAX_BOOK_TAGS = 20;

export const choiceInput = z.strictObject({
  generation: z.int().positive(),
  /** Select or clear every row that can be applied on these shelves. Other shelves stay as they are. */
  shelves: z
    .array(z.strictObject({ name: z.string().max(200), selected: z.boolean() }))
    .max(MAX_SHELVES)
    .optional(),
  rows: z
    .array(
      z.strictObject({
        line: z.int().positive(),
        selected: z.boolean().optional(),
        target: target.optional(),
        fields: z.partialRecord(z.enum(FIELDS), z.enum(DECISIONS)).optional(),
      }),
    )
    .max(100)
    .optional(),
  /** Answer every open question on the selected rows. Answers already given stay. */
  all: z.enum(DECISIONS).optional(),
});
export const approveInput = z.strictObject({ generation: z.int().positive() });

export interface ImportRow {
  line: number;
  shelf: string | null;
  incoming: Incoming | null;
  proposal: Proposal;
  choice: Choice;
  selected: boolean;
  result: "applied" | "skipped" | "conflict" | "failed" | null;
}

export interface ImportRowPage {
  rows: ImportRow[];
  next: number | null;
}

export interface ImportSummary {
  id: string;
  source: ImportSource;
  state: "preview" | "applying" | "applied" | "cancelled" | "expired";
  generation: number;
  exportedOn: string | null;
  careful: boolean;
  /** Books from earlier files that this one leaves out. They stay as they are. */
  missing: number;
  total: number;
  kinds: Partial<Record<RowKind, number>>;
  shelves: { name: string; rows: number; selected: number }[];
  selected: number;
  /** Selected rows with a question the reader has not answered. */
  undecided: number;
  pending: number;
  applied: number;
  conflicts: number;
  failed: number;
  gained: number;
}

export const NO_SHELF = "No shelf";
const SHELF_LABEL = new Map([
  ["read", "Read"],
  ["currently-reading", "Currently reading"],
  ["to-read", "Want to read"],
]);
export const shelfLabel = (shelf: string) => SHELF_LABEL.get(shelf) ?? shelf;
