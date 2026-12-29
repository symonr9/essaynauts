import { z } from "zod";
import type { QuoteItem } from "@/features/notes/shared/notes";

/** What a search result opens. Words highlighted in a Quote open that Quote. */
export type RootKind = "note" | "essay" | "book" | "reflection";

export const STYLES = [
  { value: "balanced", label: "Words and meaning", hint: "Finds your exact words and ideas close to them." },
  { value: "exact", label: "Exact words", hint: "Only results that contain every word." },
  { value: "themes", label: "Themes", hint: "Looks past the wording to what a passage is about." },
] as const;
export type SearchStyle = (typeof STYLES)[number]["value"];

export const PLACES = [
  { value: "", label: "All types" },
  { value: "quote", label: "Quotes and highlights" },
  { value: "thought", label: "Thoughts" },
  { value: "anecdote", label: "Anecdotes" },
  { value: "link", label: "Links" },
  { value: "essay", label: "Essays" },
  { value: "reflection", label: "Reflections" },
  { value: "book", label: "Works in your library" },
] as const;
export type Place = (typeof PLACES)[number]["value"];

const id = z.string().min(1).max(64);
export const MAX_ASKED = 2000;
export const MAX_CITED = 500;
export const searchInput = z.strictObject({
  text: z.string().trim().min(1).max(MAX_ASKED),
  style: z.enum(["balanced", "exact", "themes"]).default("balanced"),
  place: z.enum(["", "quote", "thought", "anecdote", "link", "essay", "reflection", "book"]).default(""),
  /** Only what belongs to this book. */
  book: id.nullable().default(null),
  /** The essay being written. Its own books count for more and its own text is left out. */
  essay: id.nullable().default(null),
});
export type SearchInput = z.input<typeof searchInput>;
export type Search = z.output<typeof searchInput>;

/** Saved Quotes for the paragraph being written. */
export const quotesInput = z.strictObject({ text: z.string().trim().min(1).max(20_000), essay: id });

/** A search of the library beside the essay being written. */
export const besideInput = z.strictObject({
  text: z.string().trim().min(1).max(MAX_ASKED),
  essay: id,
  /** Set when the sidebar looks by itself while the reader writes. `cited` holds the Notes the essay cites. */
  writing: z
    .strictObject({ cited: z.array(id).max(MAX_CITED) })
    .nullable()
    .default(null),
});

/** Passages that a page still shows. */
export const keptInput = z.strictObject({
  passages: z
    .array(
      z.strictObject({
        id: z.string().max(200),
        text: z.string().max(5_000),
        quote: z.string().max(5_000).nullable(),
      }),
    )
    .max(20),
});
export type KeptPassage = z.output<typeof keptInput>["passages"][number];

/** Why a result was found, in the order that matters most. */
export type Reason =
  | { kind: "phrase" }
  | { kind: "words"; words: string[] }
  | { kind: "meaning"; close: boolean }
  | { kind: "thoughts" }
  | { kind: "source" }
  | { kind: "highlight" }
  | { kind: "tag"; names: string[] }
  | { kind: "essay" };

export interface Found {
  /** Stays the same for one passage of one record. */
  id: string;
  root: { kind: RootKind; id: string };
  /** Such as Quote, Highlight, Thought or Essay. */
  label: string;
  /** The passage that matched, exactly as saved. */
  text: string;
  /** Where it is from, such as an author and title. */
  source: string;
  /** The matching words are the reader's thoughts on a Quote, not the Quote. */
  isThought: boolean;
  /** The Quote those thoughts are about, cut short when it is long. */
  quote: string | null;
  why: Reason[];
  /** Out of 100. It orders results and says nothing about truth. */
  score: number;
  /** Other matching passages in the same record. */
  more: number;
}

/**
 * "unavailable" means that this copy of Essaynauts lacks a part it needs, so a download would not help. `received` then
 * says whether a model from before is still here.
 */
export type ModelState = "none" | "downloading" | "ready" | "failed" | "unavailable";
export interface SearchStatus {
  model: { state: ModelState; bytes: number; received: number; problem: string | null };
  /** Passages still to be read for meaning. */
  waiting: number;
  passages: number;
}

export interface SearchReply {
  results: Found[];
  /** Whether meaning was compared as well as words. */
  byMeaning: boolean;
  /** Words of the search that no saved passage or its source contains. */
  unmatched: string[];
  status: SearchStatus;
}

export interface BesideReply extends SearchReply {
  /** The Quotes among the results that can go into the essay, by the id of the passage that found each. */
  quotes: Record<string, QuoteItem>;
}

/** Whose words a passage holds. This follows from what was saved and is never guessed. */
export const GROUPS = [
  { value: "book", label: "From your library" },
  { value: "thought", label: "What you thought" },
  { value: "essay", label: "From your essays" },
] as const;
type Group = (typeof GROUPS)[number]["value"];
const groupOf = ({ root, label, isThought }: Found): Group =>
  root.kind === "essay"
    ? "essay"
    : root.kind === "book" || (!isThought && (label === "Quote" || label === "Highlight"))
      ? "book"
      : "thought";

/** Put passages in groups. The group with the best match comes first, and each keeps the order of the search. */
export function grouped(results: Found[]): { value: Group; label: string; results: Found[] }[] {
  const order = [...new Set(results.map(groupOf))];
  return order.map((value) => ({
    ...GROUPS.find((group) => group.value === value)!,
    results: results.filter((found) => groupOf(found) === value),
  }));
}

export interface QuoteSuggestions {
  quotes: (QuoteItem & { why: Reason[] })[];
  byMeaning: boolean;
}

export const hrefOf = ({ kind, id }: Found["root"]): string =>
  kind === "note"
    ? `/notes/${id}`
    : kind === "essay"
      ? `/essays/${id}`
      : kind === "book"
        ? `/library/${id}`
        : "/notes?tab=reflections";

/** "Why this match?" in one sentence. */
export function explain(why: Reason[]): string {
  const parts = why.map((reason) => {
    switch (reason.kind) {
      case "phrase":
        return "it contains your exact phrase";
      case "words":
        return `it contains ${reason.words.map((word) => `“${word}”`).join(", ")}`;
      case "meaning":
        return reason.close ? "its meaning is close" : "its meaning may be related";
      case "thoughts":
        return "your thoughts on it match";
      case "source":
        return "its title, creator or tag matches";
      case "highlight":
        return "you highlighted it";
      case "tag":
        return `you tagged it ${reason.names.join(", ")}`;
      case "essay":
        return "its source is in this essay";
    }
  });
  const text = new Intl.ListFormat("en", { type: "conjunction" }).format(parts);
  return text ? `${text[0]!.toUpperCase()}${text.slice(1)}.` : "";
}
