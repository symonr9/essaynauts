import { z } from "zod";
import { MEDIA, type Medium, TALK_KINDS, wordsFor } from "@/features/library/shared/media";
import { bulletOf } from "./bullets";
import { beginsDated, datedIn, withoutDated } from "./dated";
import { creditIn, labelOf } from "./labels";
import { isPerson, linkIn, namedIn } from "./marks";

/** The most letters in one paste of many sources. They are sorted a few at a time. */
export const MOST_LETTERS = 500_000;
export const MOST_SOURCES = 300;
/** The most reviews that can wait beside a long import. */
export const MOST_REVIEWS = 50;
/** The first lines of a source, where its name stands. */
const HEAD_LINES = 3;
const HEAD_LETTERS = 160;

export const KINDS = TALK_KINDS.map(({ value }) => value) as [string, ...string[]];

/** What some notes are from. */
export interface SourceName {
  title: string;
  /** The author, director or speaker. For an episode, its guest. */
  person: string;
  /** The podcast or series that this is a part of. It is the entry in the library, and the title names the episode. */
  show: string;
  /** Null for notes that are from nothing in particular. */
  medium: Medium | null;
  /** The kind of a talk. */
  kind: string | null;
  /** Where an article is. */
  url?: string | null;
  /** What passages without a mark are, once the reader has said so. */
  unmarked?: "quote" | "thought" | null;
}
export interface PastedSource extends SourceName {
  id: string;
  text: string;
  isOut: boolean;
  /** A model named the others and gave no name for this one. */
  isGuess?: boolean;
  /** The show was read from names that end alike. They could also be books by one author. */
  isShowGuess?: boolean;
}

const name = z.string().trim().max(300);
export const sourceName = {
  title: name,
  person: name,
  show: name,
  medium: z.enum(MEDIA).nullable(),
  kind: z.enum(KINDS).nullable(),
  url: z.string().max(2000).nullable().optional(),
  unmarked: z.enum(["quote", "thought"]).nullable().optional(),
};
export const sourcesInput = z.strictObject({
  /** The saved box that they are from, which is emptied with this. */
  draft: z.int().nonnegative().optional(),
  sources: z
    .array(
      z
        .strictObject({ ...sourceName, text: z.string().max(MOST_LETTERS) })
        .refine(
          ({ medium, title, show }) => medium === null || title || show,
          "Add a title for each source.",
        ),
    )
    .min(1, "You’ve left out every source.")
    .max(MOST_SOURCES, `Import up to ${MOST_SOURCES} sources at once.`)
    .refine(
      (all) => all.reduce((sum, { text }) => sum + text.length, 0) <= MOST_LETTERS,
      `Paste up to ${MOST_LETTERS.toLocaleString("en")} letters at once.`,
    ),
});
export const headsInput = z.strictObject({
  heads: z
    .array(z.array(z.string().max(HEAD_LETTERS)).max(HEAD_LINES))
    .min(1)
    .max(MOST_SOURCES),
});
export const runInput = z.strictObject({ isPlain: z.boolean().default(false) });

/** One of them as the list shows it. Its text and Notes stay on the server until it is opened. */
export interface SavedSource extends SourceName {
  id: string;
  lines: number;
  state: "waiting" | "sorted" | "failed" | "added";
  /** Why it could not be sorted. */
  problem: "unusable" | "long" | "many" | null;
  /** How many Notes it holds, or how many were added once all are. */
  notes: number;
  /** How many were added before the others. */
  added: number;
}
/** A paste of its own that is not fully reviewed. */
export interface SavedReview {
  id: string;
  title: string;
  notes: number;
  added: number;
  /** Paused is one that the last close of the app cut short. */
  state: "sorting" | "paused" | "failed" | "sorted";
  /** Why it could not be sorted. */
  error: string | null;
}
/** How a review is stored. */
export type StoredReview = Omit<SavedReview, "state" | "error"> & {
  state: SavedSource["state"];
  isWanted: boolean;
};
/** The run through a long import. It goes on when the page is left. */
export interface ImportRun {
  isRunning: boolean;
  /** The reader's account has reached a limit, and the run waits a minute. */
  isLimited: boolean;
  /** The last close of the app cut it short. */
  isPaused: boolean;
  error: string | null;
}
export interface SavedSources {
  sources: SavedSource[];
  /** The newest first. */
  reviews: SavedReview[];
  run: ImportRun;
  /** What the box holds that is not in an import yet. */
  draft: "text" | "sources" | null;
}

/** The names that a model reads from the first lines. Each has to stand there. */
const found = z.string().min(1).max(300).nullable();
export const sourceNames = z.strictObject({
  version: z.literal(1),
  sources: z
    .array(
      z.strictObject({
        number: z.number().int().min(1).max(MOST_SOURCES),
        title: found,
        person: found,
        show: found,
        medium: z.enum(MEDIA).nullable(),
        kind: z.enum(KINDS).nullable(),
      }),
    )
    .max(MOST_SOURCES),
});

const isHeading = (line: string) => /^\s*#{1,6}\s*\S/.test(line);
/** A chapter or a page is a part of what stands above it. */
const IS_PLACE =
  /^(?:#{1,6}\s*)?(?:(?:chapter|chap\.|ch\.|part|section|page)\s+(?:\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\p{L}{3,7}teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty(?:-\p{L}+)?)|pp?\.\s*\d+)(?![\p{L}\p{N}])/iu;
/** Whether a line only says which chapter or page follows. */
export const isPlace = (line: string) => IS_PLACE.test(line.trim());
/** A short line that is no sentence, bullet or quotation can name what stands below it. A title can ask a question. */
const isName = (line: string) => {
  const words = line.trim();
  const label = labelOf(line)?.label;
  if (label) return label === "work";
  return (
    !IS_PLACE.test(words) &&
    /[\p{L}\p{N}]/u.test(words) &&
    words.length <= 120 &&
    !/[.!,;][)"”’]?$/.test(words) &&
    !bulletOf(line) &&
    !/^(?:[-*•>"“„«]|\d+[.)]\s)/.test(words)
  );
};

/** The author can stand above the title. */
const isNamed = ([first, second = ""]: string[]) =>
  isName(first!) || (labelOf(first!)?.label === "author" && labelOf(second)?.label === "work");

/** Parts of the text that an empty line or a heading begins, as lines. */
function partsOf(text: string): string[][] {
  const parts: string[][] = [];
  let before = "";
  for (const line of text.split(/\r\n?|\n/)) {
    const isStart = !before.trim() || (isHeading(line) && !isHeading(before));
    before = line;
    if (!line.trim()) continue;
    if (isStart || !parts.length) parts.push([line]);
    else parts.at(-1)!.push(line);
  }
  return parts;
}

/** A heading on its own belongs to what follows. So does anything that does not begin with a name, to what came before. */
export function divide(text: string): string[] {
  const lines = text.split(/\r\n?|\n/);
  const dated = datedIn(lines, LAST_DAY);
  if (!dated.length) return divideRest(text);
  // Numbered thoughts are one source together, wherever they stand. Only then do all of them show which ones they are and
  // whether the day or the month comes first.
  const sources: string[] = [];
  let [from, place] = [0, 0];
  dated.forEach(({ start, end }, at) => {
    const before = lines.slice(from, start - 1).join("\n");
    if (before.trim()) sources.push(...divideRest(before));
    if (at === 0) place = sources.push("") - 1;
    from = end;
  });
  sources[place] = dated.map(({ start, end }) => lines.slice(start - 1, end).join("\n")).join("\n\n");
  const after = lines.slice(from).join("\n");
  return after.trim() ? [...sources, ...divideRest(after)] : sources;
}
/** Where a day falls matters only once the thought is kept. */
const LAST_DAY = "9999-12-31";
export const isDated = (text: string) => beginsDated(text, LAST_DAY);
function divideRest(text: string): string[] {
  const sources: string[][] = [];
  let isOpen = false;
  for (const part of partsOf(text)) {
    if (sources.length && (isOpen || !isNamed(part))) sources.at(-1)!.push(...(isOpen ? [] : [""]), ...part);
    else sources.push([...part]);
    isOpen = sources.at(-1)!.length < HEAD_LINES && sources.at(-1)!.every(isHeading);
  }
  return sources.map((lines) => lines.join("\n"));
}

/** "Title - Person", as a line of its own. */
const IS_CREDITED = /\s[-–—]\s\p{Lu}[\p{L}.'’-]*(?:\s\p{L}[\p{L}.'’-]*){0,3}$/u;
const IS_SENTENCE = /[.!”"]\s+[-–—]\s/;
/** Whether names stand alone above their notes. A quotation with a credit has nothing below it. */
function isNamedAlone(text: string): boolean {
  const all = divide(text).map((source) => source.split("\n").flatMap((line) => line.trim() || []));
  const named = all.filter(
    ([first, ...rest]) =>
      rest.length > 0 &&
      isName(first!) &&
      IS_CREDITED.test(first!) &&
      !IS_SENTENCE.test(first!) &&
      !rest.some((line) => IS_CREDITED.test(line)),
  );
  return named.length >= 3 && named.length >= all.length * SHARE;
}

/** Most parts begin with a name and go on for a while. Notes from one book have many short parts and few names. */
const SHARE = 0.6;
export function isFromMany(whole: string): boolean {
  const lines = whole.split(/\r\n?|\n/);
  const text = withoutDated(lines, datedIn(lines, LAST_DAY)).join("\n");
  const parts = partsOf(text);
  const named = parts.filter((lines) => lines.length >= HEAD_LINES && isNamed(lines));
  if (parts.length < 3) return false;
  if (named.length < parts.length * SHARE) return isNamedAlone(text);
  // Headings can also be the chapters of one book. Those seldom name a person.
  const headed = named.filter(([line]) => isHeading(line!));
  const credited = headed.filter(([line]) => /\s[-–—]\s|,\s| by |:\s/.test(line!));
  return headed.length < named.length / 2 || credited.length >= headed.length / 2;
}

export const headOf = (text: string): string[] =>
  text
    .split("\n")
    .filter((line) => line.trim())
    .slice(0, HEAD_LINES)
    .map((line) => line.trim().slice(0, HEAD_LETTERS));

/** Read "Title - Person" from the first line, or "Book:" and "Author:". */
export function nameFrom(text: string): SourceName {
  if (isDated(text)) return { title: "Numbered thoughts", person: "", show: "", medium: null, kind: null };
  const head = headOf(text);
  const labels = head.map(labelOf);
  const named = labels.find((one) => one?.label === "work");
  const person = labels.find((one) => one?.label === "author")?.words;
  const words = named?.words ?? (head[0] ?? "").replace(/^#{1,6}\s*/, "");
  const name = person ? { title: words, person } : (namedIn(words) ?? creditIn(words));
  const isLink = (line = "") => linkIn(line) === line && line !== "";
  const url = named ? null : (head.slice(0, 2).find(isLink) ?? null);
  // The author can stand on a line of their own, right below the title.
  const next = text.trimStart().split("\n")[1]?.trim() ?? "";
  if (!name.person && next && !labelOf(next) && isPerson(next, true)) name.person = next;
  if (url && url === head[0]) name.title = url.replace(/^https?:\/\/(?:www\.)?/i, "").split("/")[0]!;
  return {
    ...name,
    show: "",
    medium: named?.medium ?? (url ? "article" : "book"),
    kind: null,
    ...(url && { url }),
  };
}

/** What the reader sees as one choice: a medium, a kind of talk, or nothing. */
export const typeOf = ({ medium, kind }: Pick<SourceName, "medium" | "kind">): string =>
  medium === "talk" && kind ? `talk:${kind}` : (medium ?? "");
export const fromType = (type: string): Pick<SourceName, "medium" | "kind"> => {
  const [medium, kind = null] = type.split(":");
  return { medium: (medium || null) as Medium | null, kind };
};
export const TYPES: { value: string; label: string }[] = [
  ...MEDIA.filter((medium) => medium !== "talk").map((medium) => ({
    value: medium as string,
    label: wordsFor(medium).label,
  })),
  ...TALK_KINDS.map(({ value, label }) => ({ value: `talk:${value}`, label })),
  { value: "talk", label: "Another talk" },
  { value: "", label: "No source" },
];
export const typeLabel = (source: Pick<SourceName, "medium" | "kind">): string =>
  TYPES.find(({ value }) => value === typeOf(source))?.label ?? "No source";
