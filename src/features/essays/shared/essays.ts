import type { CoverCrop } from "@/features/library/shared/cover-crop";
import type { Medium } from "@/features/library/shared/media";
import { z } from "zod";
import { type PromptQuote, promptRef } from "@/features/prompts/shared/prompts";
import type { Tag } from "@/features/library/shared/library";
import type { EssayArt } from "@/features/worlds/shared/worlds";
import type { Citation } from "./citations";
import { type EssayDocument, isEssayDocument } from "./document";
import type { Outline } from "./outlines";

export const ESSAY_TYPES = [
  { value: "review", label: "Review", example: "What stayed with me after rereading a novel?" },
  { value: "character", label: "Character study", example: "How do two characters respond to betrayal?" },
  {
    value: "analysis",
    label: "Literary analysis",
    example: "How does one sentence develop a recurring theme?",
  },
  { value: "exploratory", label: "Exploratory essay", example: "Can loyalty justify breaking a promise?" },
  {
    value: "personal",
    label: "Personal essay",
    example: "When did I last change my mind about a friend?",
  },
] as const;
export type EssayType = (typeof ESSAY_TYPES)[number]["value"];
export const typeLabel = (type: string | null) =>
  ESSAY_TYPES.find((option) => option.value === type)?.label ?? null;

export const MINI_TARGET = 500;
/** Enough for a very long essay. Larger requests are refused before they are read. */
export const MAX_ESSAY_BYTES = 8 * 1024 * 1024;

const essayType = z.enum(ESSAY_TYPES.map((option) => option.value) as [EssayType, ...EssayType[]]);
const tab = z.string().min(8).max(64);

const bookIds = z.array(z.string().min(1).max(64)).max(50);
export const booksInput = z.strictObject({ books: bookIds });

export const createInput = z.strictObject({
  /** Chosen by the page, so a repeated request finds the record the first one made. */
  id: z.uuid().optional(),
  title: z.string().max(300).default(""),
  type: essayType.nullable().default(null),
  mini: z.boolean().default(false),
  books: bookIds.default([]),
  /** The Note this essay grows from. The Note stays as it is. */
  noteId: z.string().min(1).max(64).nullable().default(null),
  /** The prompt this essay answers. It shows beside the essay and never in it. */
  prompt: promptRef.nullable().default(null),
  /** An outline to begin from, either a saved one or one that comes with Essaynauts. */
  outline: z.string().min(1).max(64).nullable().default(null),
});

export const saveInput = z.strictObject({
  /** Repeating a save with the same value returns the first result. */
  operationId: z.string().min(8).max(64),
  baseRevision: z.int().positive(),
  tab,
  title: z.string().max(300),
  document: z.custom<EssayDocument>(isEssayDocument, "This essay uses a format Essaynauts cannot save."),
  /** Keep the previous version before a change of editor. */
  converting: z.boolean().default(false),
  /** Replace a damaged essay after keeping its bytes. */
  repair: z.boolean().default(false),
  action: z.enum(["unlock", "complete", "draft"]).optional(),
});
export type SaveInput = z.input<typeof saveInput>;

export const changeInput = z.strictObject({
  type: essayType.nullable().optional(),
  mini: z.boolean().optional(),
  sidebarOpen: z.boolean().optional(),
});

export const presenceInput = z.strictObject({
  tab,
  dirty: z.boolean(),
  take: z.boolean().default(false),
  release: z.boolean().default(false),
});
export interface Presence {
  writer: boolean;
  quitting: boolean;
  revision: number;
}

export const citeInput = z.strictObject({
  noteId: z.string().min(1).max(64),
  label: z.string().regex(/^[^\s\][^]{1,60}$/),
  start: z.int().nonnegative().optional(),
  end: z.int().positive().optional(),
  /** The words the reader saw. A Quote that changed since is not cited by mistake. */
  words: z.string().max(500_000).optional(),
  /** Point an existing label at a source again. */
  relink: z.boolean().default(false),
});

export const deleteInput = z.strictObject({
  items: z
    .array(z.strictObject({ id: z.string().max(64), keepCreature: z.boolean() }))
    .min(1)
    .max(500),
});

export const exportInput = z.strictObject({
  /** Markdown in a ZIP with its images, one web page, or a Word document. */
  format: z.enum(["markdown", "web", "word"]).default("markdown"),
  title: z.string().max(300),
  document: z.custom<EssayDocument>(isEssayDocument, "This essay could not be prepared."),
});

export const VIEWS = ["active", "archive", "trash"] as const;
export type EssayView = (typeof VIEWS)[number];

export interface EssaySummary {
  id: string;
  title: string;
  state: "draft" | "complete";
  type: string | null;
  wordCount: number;
  modifiedAt: string;
  unlocked: boolean;
  /** The start of its text, for a card. Only in a list. */
  preview?: string;
  /** Only in a list that asked for it. */
  art?: EssayArt;
}

export const ESSAY_SORTS = [
  { value: "recent", label: "Date changed" },
  { value: "title", label: "Title" },
] as const;
export type EssaySort = (typeof ESSAY_SORTS)[number]["value"];

export interface EssayPage {
  essays: EssaySummary[];
  next: string | null;
  /** How many match in all. */
  total: number;
}

export interface Essay extends EssaySummary {
  revision: number;
  wordTarget: number | null;
  sidebarOpen: boolean;
  createdAt: string;
  place: EssayView;
  /** The word count needed to unlock or complete now. */
  minimum: number;
  citations: Citation[];
  books: EssayBook[];
  tags: Tag[];
  /** Notes this essay began from. */
  startedFrom: { id: string; text: string }[];
  /** The prompt this essay began from. Its Quote is missing once that is in Trash or deleted. */
  prompt: { text: string; quote: PromptQuote | null } | null;
  /** The hints this essay began with. */
  outline: Omit<Outline, "id"> | null;
  content:
    | { status: "ready"; document: EssayDocument }
    /** Written by a newer version. Readable text is offered and nothing is saved over it. */
    | { status: "unsupported"; raw: string }
    | { status: "damaged"; raw: string; fallback: { document: EssayDocument; at: string } | null };
}

/** A book this essay is about. Cited books stay listed until the citation goes. */
export interface EssayBook {
  id: string;
  title: string;
  author: string;
  medium: Medium;
  chosen: boolean;
  cited: boolean;
  /** Names the book's cover when the server sends it. */
  cover?: string | null;
  coverCrop?: CoverCrop | null;
}

export const displayTitle = (title: string) => title.trim() || "Untitled essay";
