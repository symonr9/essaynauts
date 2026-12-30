// Turn WordNet into one small sorted file that the application can search without loading it all.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SOURCE = "node_modules/wordnet-db/dict";
const PARTS = { noun: "n", verb: "v", adj: "a", adv: "r" };
const MAX_WORDS = 24;
const plain = (word) => word.replaceAll("_", " ").replace(/\((a|p|ip)\)$/, "");

/** The terms that must travel with the words. They open every WordNet file. */
export const wordnetLicense = () =>
  fs
    .readFileSync(path.join(SOURCE, "data.adj"), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("  "))
    .map((line) => line.replace(/^ +\d+ ?/, "").trimEnd())
    .join("\n")
    .trim();

function readSynsets(part) {
  const synsets = new Map();
  for (const line of fs.readFileSync(path.join(SOURCE, `data.${part}`), "utf8").split("\n")) {
    if (!/^\d/.test(line)) continue;
    const [data, gloss = ""] = line.split(" | ");
    const cells = data.split(" ");
    const count = parseInt(cells[3], 16);
    const words = Array.from({ length: count }, (_, index) => plain(cells[4 + index * 2]));
    const pointers = [];
    const at = 4 + count * 2;
    for (let index = 0; index < Number(cells[at]); index++) {
      const [symbol, target, type, ends] = cells.slice(at + 1 + index * 4, at + 5 + index * 4);
      pointers.push({
        symbol,
        target,
        type,
        from: parseInt(ends.slice(0, 2), 16),
        to: parseInt(ends.slice(2), 16),
      });
    }
    // The examples after the meaning are long and add little here.
    synsets.set(cells[0], { words, pointers, gloss: gloss.split(/; "/)[0].trim() });
  }
  return synsets;
}

/** One line for each word: the word, a tab and its senses as JSON, most common first. */
export function thesaurusLines() {
  const entries = new Map();
  for (const [part, letter] of Object.entries(PARTS)) {
    const synsets = readSynsets(part);
    for (const line of fs.readFileSync(path.join(SOURCE, `index.${part}`), "utf8").split("\n")) {
      if (!/^\S/.test(line)) continue;
      const cells = line.trim().split(/\s+/);
      const key = plain(cells[0]);
      const senses = entries.get(key) ?? [];
      for (const offset of cells.slice(-Number(cells[2]))) {
        const { words, pointers, gloss } = synsets.get(offset);
        // People and places are names, not choices of words.
        if (pointers.some(({ symbol }) => symbol === "@i")) continue;
        const others = new Set(words.filter((word) => word.toLowerCase() !== key));
        const own = words.findIndex((word) => word.toLowerCase() === key) + 1;
        const near = new Set();
        const opposite = new Set();
        for (const { symbol, target, from, to } of pointers) {
          if (symbol === "&") for (const word of synsets.get(target).words) near.add(word);
          if (symbol === "!" && from === own) opposite.add(synsets.get(target).words[to - 1]);
        }
        for (const word of others) near.delete(word);
        near.delete(key);
        if (!others.size && !near.size && !opposite.size) continue;
        senses.push([letter, gloss, ...[others, near, opposite].map((set) => [...set].slice(0, MAX_WORDS))]);
      }
      if (senses.length) entries.set(key, senses);
    }
  }
  return [...entries]
    .map(([key, senses]) => [Buffer.from(key), `${key}\t${JSON.stringify(senses)}`])
    .sort(([one], [two]) => Buffer.compare(one, two))
    .map(([, line]) => line);
}

/** Verbs and nouns with how often each was seen in WordNet's own sample of English. */
export function keywordLines() {
  const rows = new Map();
  const rowFor = (word) => {
    if (!rows.has(word)) rows.set(word, { noun: "", verb: "" });
    return rows.get(word);
  };
  const isPlain = (word) => /^[a-z]{2,40}$/.test(word);
  for (const part of ["noun", "verb"]) {
    for (const line of fs.readFileSync(path.join(SOURCE, `index.${part}`), "utf8").split("\n")) {
      const [word] = line.split(" ");
      if (word && isPlain(word)) rowFor(word)[part] = 0;
    }
  }
  for (const line of fs.readFileSync(path.join(SOURCE, "index.sense"), "utf8").split("\n")) {
    const [key, , , count] = line.trim().split(" ");
    const [word, kind] = (key ?? "").split("%");
    const part = { 1: "noun", 2: "verb" }[kind?.[0]];
    if (part && isPlain(word)) rowFor(word)[part] = Number(rowFor(word)[part]) + Number(count);
  }
  return [...rows]
    .sort(([one], [two]) => (one < two ? -1 : 1))
    .map(([word, { noun, verb }]) => [word, noun, verb].join("\t"));
}

export function writeWords(folder) {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "thesaurus.txt"), `${thesaurusLines().join("\n")}\n`);
  fs.writeFileSync(path.join(folder, "keywords.txt"), `${keywordLines().join("\n")}\n`);
  fs.writeFileSync(path.join(folder, "LICENSE.txt"), `${wordnetLicense()}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) writeWords("words");
