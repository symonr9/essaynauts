import { z } from "zod";

export const wordInput = z.strictObject({ word: z.string().max(80) });

export interface Sense {
  part: "noun" | "verb" | "adjective" | "adverb";
  meaning: string;
  /** Words with this meaning. */
  same: string[];
  /** Close in meaning, but not interchangeable. */
  near: string[];
  opposite: string[];
}

export interface WordEntry {
  /** The form that was found, such as "wait" for "waiting". Null when nothing was. */
  word: string | null;
  senses: Sense[];
}

const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
/** "Waiting," becomes "waiting". Accents and inner marks stay. */
export const cleanWord = (text: string) =>
  text.normalize("NFC").replaceAll("’", "'").replace(/\s+/g, " ").replace(EDGES, "").toLowerCase();

const ENDINGS: [RegExp, string][] = [
  [/'s$/, ""],
  [/ies$/, "y"],
  [/(s|x|z|ch|sh)es$/, "$1"],
  [/men$/, "man"],
  [/(?<!s)s$/, ""],
  [/ied$/, "y"],
  [/ed$/, "e"],
  [/ed$/, ""],
  [/ing$/, "e"],
  [/ing$/, ""],
  [/ier$/, "y"],
  [/iest$/, "y"],
  [/er$/, "e"],
  [/er$/, ""],
  [/est$/, "e"],
  [/est$/, ""],
];

/** The word itself, then simpler forms that a word list may hold instead. */
export function wordForms(word: string): string[] {
  const forms = [word];
  for (const [ending, instead] of ENDINGS) {
    const base = word.replace(ending, instead);
    if (base === word || base.length < 2) continue;
    forms.push(base);
    // "stopped" and "running" double the last letter.
    if (instead === "" && /([b-df-hj-np-tv-z])\1$/.test(base)) forms.push(base.slice(0, -1));
  }
  return [...new Set(forms)];
}
