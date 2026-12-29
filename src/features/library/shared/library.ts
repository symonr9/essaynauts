import { z } from "zod";
import { isKeyFor, lookupKey } from "@/features/lookup/shared/lookup";
import { cleanAddress, MAX_ADDRESS } from "./address";
import type { CoverCrop } from "./cover-crop";
import {
  checkFacts,
  factsInput,
  hasPage,
  isCalendarDate,
  medium,
  type Medium,
  wordsFor,
  type WorkFacts,
} from "./media";

export const STATUSES = [
  { value: "unread" },
  { value: "reading" },
  { value: "finished" },
  { value: "stopped" },
] as const;
export type Status = (typeof STATUSES)[number]["value"];
export const statusLabel = (status: Status, kind: Medium) => wordsFor(kind).status[status];

export const SORTS = [
  { value: "recent", label: "Date changed" },
  { value: "added", label: "Date added" },
  { value: "title", label: "Title" },
  { value: "author", label: "Author" },
  { value: "rating", label: "Rating" },
  { value: "finished", label: "Date finished" },
] as const;
export type Sort = (typeof SORTS)[number]["value"];

/** A day as the reader wrote it. It never moves with the time zone. */
export const calendarDate = z.string().refine(isCalendarDate, "Enter a real date, like 2026-02-18.");

/** When something was read or happened, as exactly as the reader knows: a year, a month or a day. */
export const readingDate = z
  .string()
  .refine(
    (value) => /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(value) || isCalendarDate(value),
    "Enter a year, month or day, like 2026, 2026-02 or 2026-02-18.",
  );

const optional = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.trim() || null)
    .nullable();
const required = (max: number, message: string) => z.string().trim().min(1, message).max(max);

/** Keep an ISBN as text. Spaces and hyphens go, and leading zeros stay. */
export const cleanIsbn = (value: string) => value.replace(/[\s-]/g, "").toUpperCase();
export const isIsbn = (value: string) => /^(\d{9}[\dX]|\d{13})$/.test(value);

const isbn = z
  .string()
  .max(40)
  .transform(cleanIsbn)
  .refine((value) => !value || isIsbn(value), "An ISBN has 10 or 13 digits.")
  .transform((value) => value || null)
  .nullable();

const editionFields = {
  isbn: isbn.default(null),
  binding: optional(100).default(null),
  publisher: optional(200).default(null),
  year: z.int().min(0).max(9999).nullable().default(null),
  pages: z.int().min(1).max(100_000).nullable().default(null),
  language: optional(100).default(null),
  /** The works inside an anthology, one per line and in order. */
  contents: optional(10_000).default(null),
};
export const editionInput = z.strictObject(editionFields);
/** New details with the ones they replace, so a change made elsewhere is never lost. */
export const newEditionInput = editionInput.extend({ id: z.uuid().optional() });
export const editionChange = z.strictObject({ ...editionFields, base: editionInput });

const title = required(500, "Add a title.");
const author = z.string().trim().max(300);
const status = z.enum(STATUSES.map((option) => option.value) as [Status, ...Status[]]);
const firstYear = z.int().min(0).max(9999).nullable();
const seriesPlace = z.number().min(0).max(999).nullable();
/** Half stars count, so 3.5 is a rating. No rating is null, never 0. */
const rating = z.number().min(0.5).max(5).multipleOf(0.5).nullable();
/** The page of an article or a talk. An empty one is no address. */
const url = z
  .string()
  .max(MAX_ADDRESS)
  .transform((value, context) => {
    if (!value.trim()) return null;
    const address = cleanAddress(value);
    if (address === null)
      context.addIssue({ code: "custom", message: "Enter a web address, like https://example.com/story." });
    return address;
  })
  .nullable();
export const MAX_REFLECTION = 50_000;
const readCount = z.int().min(0).max(999);

export const cleanTag = (name: string) => name.normalize("NFC").replace(/\s+/g, " ").trim();
export const tagKey = (name: string) => cleanTag(name).toLowerCase();
export const MAX_TAG = 60;
const tagName = z.string().transform(cleanTag).pipe(z.string().min(1).max(MAX_TAG));
/** Tags one new book can bring with it, from a search result or a file. */
export const MAX_NEW_TAGS = 20;

const bookFields = z.strictObject({
  /** Chosen by the page, so a repeated request finds the record the first one made. */
  id: z.uuid().optional(),
  medium: medium.default("book"),
  facts: factsInput.default({}),
  title,
  author: author.default(""),
  status: status.default("unread"),
  /** Asked for here because a world takes its shape as soon as it is first shown. */
  description: optional(5000).default(null),
  edition: editionInput.prefault({}),
  genre: optional(200).default(null),
  series: optional(200).default(null),
  seriesPlace: seriesPlace.default(null),
  firstYear: firstYear.default(null),
  rating: rating.default(null),
  startedOn: readingDate.nullable().default(null),
  finishedOn: readingDate.nullable().default(null),
  /** 0 when the reader did not say. A finished book then counts as read once. */
  readCount: readCount.default(0),
  reflection: optional(MAX_REFLECTION).default(null),
  tags: z.array(tagName).max(MAX_NEW_TAGS).default([]),
  /** The search result the reader picked, kept so the work can be recognized in later searches. */
  lookupKey: lookupKey.nullable().default(null),
  /** Where an article or a talk is on the web. */
  url: url.default(null),
});
export const bookInput = bookFields
  .refine(({ medium: kind, facts }) => checkFacts(kind, facts) !== null, {
    path: ["facts"],
    message: "Something in these details isn’t right. Check them and try again.",
  })
  .refine(({ medium: kind, lookupKey: key }) => key === null || isKeyFor(key, kind), {
    path: ["lookupKey"],
    message: "That result is a different type.",
  })
  .refine(({ medium: kind, url: address }) => address === null || hasPage(kind), {
    path: ["url"],
    message: "Only articles and talks can have a web address.",
  });

export const bookChange = z.strictObject({
  baseRevision: z.int().positive(),
  medium: medium.optional(),
  /** Checked against the medium the work ends up with. */
  facts: factsInput.optional(),
  title: title.optional(),
  author: author.optional(),
  status: status.optional(),
  rating: rating.optional(),
  startedOn: readingDate.nullable().optional(),
  finishedOn: readingDate.nullable().optional(),
  readCount: readCount.optional(),
  genre: optional(200).optional(),
  series: optional(200).optional(),
  seriesPlace: seriesPlace.optional(),
  firstYear: firstYear.optional(),
  url: url.optional(),
  description: optional(5000).optional(),
  reflection: optional(MAX_REFLECTION).optional(),
  preferredEditionId: z.string().min(1).max(64).optional(),
});

export interface Edition {
  id: string;
  isbn: string | null;
  binding: string | null;
  publisher: string | null;
  year: number | null;
  pages: number | null;
  language: string | null;
  contents: string | null;
}

export interface Tag {
  id: string;
  name: string;
}

export interface BookSummary {
  id: string;
  medium: Medium;
  /** The kind of talk, such as "podcast". Null for everything else. */
  form: string | null;
  title: string;
  author: string;
  status: Status;
  rating: number | null;
  finishedOn: string | null;
  /** Names the stored cover. It changes whenever the picture does. */
  cover: string | null;
  coverCrop: CoverCrop | null;
}

export interface BookPage {
  total: number;
  books: BookSummary[];
  next: string | null;
}

export interface Book extends BookSummary {
  revision: number;
  facts: WorkFacts;
  /** Something here depends on what it is, so that can no longer change. */
  mediumFixed: boolean;
  startedOn: string | null;
  readCount: number;
  genre: string | null;
  series: string | null;
  seriesPlace: number | null;
  firstYear: number | null;
  description: string | null;
  reflection: string | null;
  preferredEditionId: string | null;
  lookupKey: string | null;
  /** Where an article or a talk is on the web. */
  url: string | null;
  hidden: boolean;
  editions: (Edition & { goodreadsId: string | null })[];
  tags: Tag[];
  /** Discoveries already earned. They stay when the status changes. */
  discoveries: { planetRevealed: boolean; started: boolean; finished: boolean };
  essays: { id: string; title: string }[];
}

/** One thing the reader has earned and not looked at yet. */
export interface Discovery {
  id: string;
  kind: "planet" | "started" | "finished";
  bookId: string;
  title: string;
}

export interface DiscoveryPage {
  discoveries: Discovery[];
  planets: number;
  flora: number;
}

/** What a book's edition is called when nothing is recorded about it. */
export const NO_DETAILS = "Edition without details";

/** A version of anything but a book with nothing recorded has no words, because most works have only one. */
export function describeEdition(edition: Edition, kind: Medium): string {
  const parts = [
    edition.binding,
    edition.publisher,
    edition.year?.toString(),
    edition.language,
    edition.isbn && `ISBN ${edition.isbn}`,
  ].filter(Boolean);
  return parts.join(", ") || (kind === "book" ? NO_DETAILS : "");
}

export const tagInput = z.strictObject({
  name: tagName,
});
/** One tag for everything the reader selected on one page of a list, or off all of it. */
export const tagManyInput = z.strictObject({
  ids: z.array(z.string().min(1).max(64)).min(1).max(100),
  name: tagName,
  off: z.boolean().default(false),
});
export const TAGGED = ["books", "notes", "essays"] as const;
export type Tagged = (typeof TAGGED)[number];
