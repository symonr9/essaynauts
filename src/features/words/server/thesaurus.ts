import "server-only";
import fs from "node:fs";
import path from "node:path";
import { AppError } from "@/server/errors";
import { cleanWord, type Sense, type WordEntry, wordForms } from "../shared/words";

const PARTS = { n: "noun", v: "verb", a: "adjective", r: "adverb" } as const;
type Stored = [part: keyof typeof PARTS, meaning: string, same: string[], near: string[], opposite: string[]];
const MAX_SENSES = 12;

const wordFile = () =>
  path.resolve(/* turbopackIgnore: true */ process.env.ESSAYNAUTS_WORDS ?? "words/thesaurus.txt");

/** Read the whole line that contains a position, with the position where it starts. */
function lineAt(file: number, size: number, position: number): { start: number; line: Buffer } {
  const STEP = 8192;
  let start = position;
  for (;;) {
    const from = Math.max(0, start - STEP);
    const part = Buffer.alloc(start - from);
    fs.readSync(file, part, 0, part.length, from);
    const at = part.lastIndexOf(10);
    start = at < 0 ? from : from + at + 1;
    if (at >= 0 || from === 0) break;
  }
  const parts: Buffer[] = [];
  for (let from = start; from < size; from += STEP) {
    const part = Buffer.alloc(Math.min(STEP, size - from));
    fs.readSync(file, part, 0, part.length, from);
    const at = part.indexOf(10);
    parts.push(at < 0 ? part : part.subarray(0, at));
    if (at >= 0) break;
  }
  return { start, line: Buffer.concat(parts) };
}

/** Find one word by halving the sorted file. About 25 short reads, and nothing stays in memory. */
function findLine(file: number, size: number, word: string): string | null {
  const wanted = Buffer.from(word);
  let low = 0;
  let high = size;
  while (low < high) {
    const { start, line } = lineAt(file, size, Math.floor((low + high) / 2));
    const tab = line.indexOf(9);
    const order = Buffer.compare(line.subarray(0, tab), wanted);
    if (order === 0) return line.subarray(tab + 1).toString("utf8");
    if (order < 0) low = start + line.length + 1;
    else high = start;
  }
  return null;
}

/** Tell English words from others, for many words in one go. Past the limit nothing counts as a word. */
export function wordList(most = 2_000): { isWord: (word: string) => boolean; close: () => void } {
  let file: number;
  try {
    file = fs.openSync(wordFile(), "r");
  } catch {
    throw new AppError("no_words", 503, "The word list is missing. Install Essaynauts again to restore it.");
  }
  const { size } = fs.fstatSync(file);
  const known = new Map<string, boolean>();
  return {
    isWord: (asked) => {
      let is = known.get(asked);
      if (is === undefined) {
        const word = known.size < most ? cleanWord(asked) : "";
        // “ter” is no form of “te”. Of a short word only an “s” is taken away.
        const forms = word.length > 3 ? wordForms(word) : [word, word.replace(/(?<=..)s$/, "")];
        is = Boolean(word) && forms.some((form) => findLine(file, size, form) !== null);
        if (known.size < most) known.set(asked, is);
      }
      return is;
    },
    close: () => fs.closeSync(file),
  };
}

/** Look one word up on this device. The word goes nowhere else and is not recorded. */
export function lookUp(asked: string): WordEntry {
  const word = cleanWord(asked);
  if (!word) throw new AppError("invalid_input", 400, "Select or type a word first.");
  let file: number;
  try {
    file = fs.openSync(wordFile(), "r");
  } catch {
    throw new AppError("no_words", 503, "The word list is missing. Install Essaynauts again to restore it.");
  }
  try {
    const { size } = fs.fstatSync(file);
    for (const form of wordForms(word)) {
      const found = findLine(file, size, form);
      if (!found) continue;
      const senses = (JSON.parse(found) as Stored[]).slice(0, MAX_SENSES);
      return {
        word: form,
        senses: senses.map(([part, meaning, same, near, opposite]): Sense => ({
          part: PARTS[part],
          meaning,
          same,
          near,
          opposite,
        })),
      };
    }
    return { word: null, senses: [] };
  } finally {
    fs.closeSync(file);
  }
}
