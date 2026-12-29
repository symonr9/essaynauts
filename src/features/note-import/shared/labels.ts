import type { Medium } from "@/features/library/shared/media";

/** What a reader can write before a colon to say what a line is. */
export type Label = "quote" | "context" | "author" | "work";
export interface Labeled {
  label: Label;
  /** What stands after the colon, as it was written. */
  words: string;
  medium: Medium;
}

const WORKS: Record<string, Medium> = {
  book: "book",
  movie: "film",
  film: "film",
  "tv show": "show",
  game: "game",
  article: "article",
  podcast: "talk",
};
/** A bullet, a heading or a mark of bold letters can stand before a label. */
const START =
  /^\s*(?:(?:[-*•]|\d{1,3}[.)])\s+|>\s*|#{1,6}\s*)?(\*\*)?(\p{L}{2,8}(?: \p{L}{4})?)(?:\s?:\1|\1\s?:)/u;
/** A name takes one line. Anything longer is a sentence. */
const LONGEST_NAME = 200;

/** Read "Quote:", "Context:", "Book:" or "Author:" at the start of a line. Small and capital letters are the same. */
export function labelOf(line: string): Labeled | null {
  const found = START.exec(line);
  if (!found) return null;
  const name = found[2]!.toLowerCase();
  const words = line.slice(found[0].length).trim();
  if (name === "quote" || name === "context") return { label: name, words, medium: "book" };
  const medium = WORKS[name];
  if (!medium && name !== "author") return null;
  if (!/[\p{L}\p{N}]/u.test(words) || words.length > LONGEST_NAME) return null;
  return { label: medium ? "work" : "author", words, medium: medium ?? "book" };
}

/** Take "Quote:" from the start of a Quote. The rest stays as it is. */
export const withoutQuoteLabel = (text: string): string =>
  labelOf(text)?.label === "quote" ? text.replace(START, "").trimStart() : text;

/** "Title - Person". A comma can stand in a title, so it divides nothing. */
export function creditIn(words: string): { title: string; person: string } {
  const [title, person = ""] = words.split(/\s+[-–—]\s+(?!.*\s[-–—]\s)/);
  return { title: title!.trim(), person: person.trim() };
}
