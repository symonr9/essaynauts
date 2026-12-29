import type { SearchStyle } from "./search";

/** What is known about one passage for one search. Each is from 0 to 1. */
export interface Signals {
  meaning: number;
  wording: number;
  emphasis: number;
  tags: number;
  context: number;
}

/** How much each signal counts. The numbers follow docs/ai/README.md. */
export const WEIGHTS: Record<SearchStyle, Signals> = {
  balanced: { meaning: 45, wording: 25, emphasis: 15, tags: 10, context: 5 },
  themes: { meaning: 70, wording: 10, emphasis: 5, tags: 10, context: 5 },
  exact: { meaning: 0, wording: 85, emphasis: 5, tags: 5, context: 5 },
};

/** Which signals this search can use at all. A missing one is left out for every result, so scores stay comparable. */
export type Available = Record<keyof Signals, boolean>;

export function scoreOf(signals: Signals, weights: Signals, available: Available): number {
  let [sum, total] = [0, 0];
  for (const name of Object.keys(weights) as (keyof Signals)[]) {
    if (!available[name]) continue;
    sum += signals[name] * weights[name];
    total += weights[name];
  }
  return total ? (sum / total) * 100 : 0;
}

/**
 * The model puts two unrelated texts near 0.37 and close ones near 0.65. These numbers were set on the labeled searches
 * in tests/fixtures/search, which are few. Raising the least one hides more true matches than false ones.
 */
const [FAR, NEAR] = [0.37, 0.66];
export const meaningOf = (likeness: number) => Math.min(1, Math.max(0, (likeness - FAR) / (NEAR - FAR)));
/** Below this a passage is not shown for its meaning alone. */
export const LEAST_LIKENESS = 0.46;
/** Nor when it is this far behind the closest one. */
export const LAG = 0.12;
/** An answer is read together with its passages, and a weaker one can still complete it. */
export const WIDE = { least: 0.42, lag: 0.2 };
export const CLOSE = 0.55;

/** How alike two texts are, from their numbers. Search asks SQLite for this. The tests hold SQLite to this one. */
export function likeness(one: Int8Array, other: Int8Array): number {
  let [dot, a, b] = [0, 0, 0];
  for (let at = 0; at < one.length; at++) {
    dot += one[at]! * other[at]!;
    a += one[at]! ** 2;
    b += other[at]! ** 2;
  }
  return a && b ? dot / Math.sqrt(a * b) : 0;
}

const SMALL = new Set(
  (
    "a an and are as at be been but by can did do does for from had has have he her hers him his how i if in into is it its " +
    "me my no not of on or our she so some than that the their them then there these they this those to us was we were what " +
    "when where which who whom why will with would you your about"
  ).split(" "),
);
/** In a question these say where to look and not what for, as in "what do my notes say about". */
const FRAME = new Set(
  (
    "say says said think thinks thought thoughts feel feels felt write writes wrote written note notes save saved according " +
    "book books read reading library anything something ever"
  ).split(" "),
);
const isQuestion = (text: string) =>
  /\?\s*$|^\s*(what|why|how|who|when|where|which|do|does|did|is|are|have|has|can|should)\s/i.test(text);
const MOST_TERMS = 12;

/**
 * Write a text the one way that both the index and a search use, so é meets e. Only the accents of Latin, Greek and
 * Cyrillic letters go. In other scripts such marks make another letter.
 */
export const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(
      /(?<=[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}][\u0300-\u036f]*)[\u0300-\u036f]/gu,
      "",
    )
    .normalize("NFC")
    .toLowerCase();
export const wordsOf = (text: string): string[] => fold(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** The words of a search that say something. If none do, all of them count. */
export function termsOf(text: string): string[] {
  const words = [...new Set(wordsOf(text))];
  const asks = isQuestion(text);
  const telling = words.filter((word) => !SMALL.has(word) && !(asks && FRAME.has(word)));
  return (telling.length ? telling : words).slice(0, MOST_TERMS);
}

const LONGEST = 900;
const SHORTEST = 240;
/** One record can be long. Past this many passages the rest is left out of search. */
export const MOST_PASSAGES = 400;

/**
 * Cut a text into passages that each hold one idea or so. Paragraphs stay whole when they fit, short ones are joined,
 * and long ones are cut between sentences. Every passage is an exact piece of the text.
 */
export function passagesOf(text: string): string[] {
  const pieces: [start: number, end: number][] = [];
  const add = (start: number, end: number) => {
    const last = pieces.at(-1);
    const joined = last && (last[1] - last[0] < SHORTEST || end - start < SHORTEST);
    if (joined && end - last[0] <= LONGEST) last[1] = end;
    else pieces.push([start, end]);
  };
  for (const { 0: paragraph, index } of text.matchAll(/[^\n]+/g)) {
    if (!paragraph.trim()) continue;
    if (paragraph.length <= LONGEST) {
      add(index, index + paragraph.length);
      continue;
    }
    for (const sentence of new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(paragraph)) {
      for (let at = 0; at < sentence.segment.length; at += LONGEST) {
        const start = index + sentence.index + at;
        add(start, Math.min(start + LONGEST, index + sentence.index + sentence.segment.length));
      }
    }
    if (pieces.length > MOST_PASSAGES * 2) break;
  }
  return pieces
    .map(([start, end]) => text.slice(start, end).trim())
    .filter(Boolean)
    .slice(0, MOST_PASSAGES);
}
