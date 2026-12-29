import { z } from "zod";
import { IDEA_WORDS } from "./menagerie/words";
import type { Tuning } from "./tuning";

/** One noun or verb that an essay used, in its plain form, before any are chosen. */
export interface Candidate {
  word: string;
  kind: "noun" | "verb";
  /** How often it is in the title and in the writer's own paragraphs. */
  title: number;
  body: number;
  /** How common it is in ordinary English. A rarer word says more about an essay. */
  common: number;
  /** It looks like the name of a person or a place, so it stays on this device. */
  isName?: boolean;
}

/** A chosen word and how much it counts, strongest first in a list. */
export const keyword = z.strictObject({
  word: z.string().regex(/^[a-z]{3,40}$/),
  kind: z.enum(["noun", "verb"]),
  weight: z.number().min(0).max(1_000_000),
  /** Missing on words kept before names were looked for. */
  isName: z.boolean().optional(),
});
export type Keyword = z.infer<typeof keyword>;

const FEWEST = 12;
/** A long essay keeps no more than this, so a creature's record stays small. */
export const MOST_KEYWORDS = 400;

/** How many words to keep for an essay this long. */
export const keywordTotal = (wordCount: number, rate: number) =>
  Math.min(MOST_KEYWORDS, Math.max(FEWEST, Math.round((wordCount * rate) / 100)));

/** The nouns and verbs that say most about an essay. A longer essay gives more of them. */
export function pickKeywords(found: readonly Candidate[], wordCount: number, tuning: Tuning): Keyword[] {
  const ranked = found
    .map(({ word, kind, title, body, common, isName }) => ({
      word,
      kind,
      weight:
        Math.round(
          (((title * tuning.titleWeight + body) * (IDEA_WORDS.has(word) ? tuning.ideaWeight : 1)) /
            Math.log(8 + common)) *
            100,
        ) / 100,
      isName: isName ?? false,
    }))
    .filter(({ weight }) => weight > 0)
    .sort((one, other) => other.weight - one.weight || (one.word < other.word ? -1 : 1));
  const total = keywordTotal(wordCount, tuning.keywordRate);
  const verbs = ranked
    .filter(({ kind }) => kind === "verb")
    .slice(0, Math.round((total * tuning.verbShare) / 100));
  const nouns = ranked.filter(({ kind }) => kind === "noun").slice(0, total - verbs.length);
  const kept = new Set([...nouns, ...verbs]);
  return ranked.filter((one) => kept.has(one));
}
