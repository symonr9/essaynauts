/**
 * Repairs for text that came from a camera or a printed page. Each rule is off until the reader picks it, and they see
 * every kind of repair before it is made.
 */
export const CLEAN_RULES = [
  { value: "lines", label: "Join lines that break in the middle of a sentence" },
  { value: "hyphens", label: "Mend words split by a hyphen", hint: "com-munity becomes community" },
  { value: "marks", label: "Remove footnote numbers", hint: "the sea.”24 becomes the sea.”" },
  { value: "letters", label: "Fix letters read as something else", hint: "I's true becomes It's true" },
] as const;
export type CleanRule = (typeof CLEAN_RULES)[number]["value"];

export interface Repair {
  rule: CleanRule;
  from: string;
  to: string;
}
export const repairKey = ({ from, to }: Pick<Repair, "from" | "to">) => `${from}→${to}`;

/** Beginnings that really are written with a hyphen, as in “re-directing” and “co-worker”. */
const KEEPS = new Set("re co pre pro non anti ex self semi mid multi sub inter over under by".split(" "));
/** Beginnings that never are, as in “un-selfish”. */
const GLUED = new Set(["un", "dis"]);
const LIST = /^\s*(?:[-*+•>#|]|\d+[.)]\s)/;
/** Only what cannot be a word in English. */
const MISREAD: [RegExp, string][] = [
  [/(?<![\p{L}\p{N}])I['’]s(?= )/gu, "It's"],
  [/(?<![\p{L}\p{N}])I['’]1l(?![\p{L}\p{N}])/gu, "I'll"],
  // Not in “the 1s and 0s”.
  [/(?<![\p{L}\p{N}.,])(?<!\b(?:the|all|of|in|by|with|and|or|some|many) )1s(?= (?!(?:and|or) ))/gu, "is"],
  [/(?<![\p{L}\p{N}])Id(?= (?:love|like|say|be|have|rather|never)\b)/gu, "I'd"],
];

/** A number below these belongs to them, as in “p.12”, “fig.3” and “Rom.8”. So does one below a single letter. */
const COUNTED =
  "\\p{L}|pp|vv|figs?|nos?|vols?|chs?|chap|secs?|art|eds?|pts?|bk|eq|ver|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|" +
  "gen|exo?d?|lev|num|deut|josh|judg|sam|kgs|chr|neh|ps|prov|eccl|isa|jer|ezek|dan|hos|mic|zech|mal|matt?|mk|lk|jn|rom|" +
  "acts|mark|luke|john|op|para?|sect|app|cor|gal|eph|phil|col|thess|tim|tit|heb|jas|pet|rev";
/** A number right after a word and its closing mark. With a space between, only after a quotation mark. */
const MARKS = new RegExp(
  `(?<=\\p{L})(?<!(?<!\\p{L})(?:${COUNTED}))([.!?,;…]{0,4}["”]|[.!?,;…]{1,4})(\\d{1,3}[a-z®ªº°]?|[®ªº°«]\\d?)(?=\\s|$)`,
  "giu",
);

/** Mend one text. `accept` hears of each repair and can refuse it. `isWord` knows English words. */
export function cleanUp(
  text: string,
  rules: ReadonlySet<CleanRule>,
  isWord: (word: string) => boolean,
  accept: (repair: Repair) => boolean,
): string {
  /** Replace what a rule finds, and show it with the word before it. */
  const mend = (
    rule: CleanRule,
    source: string,
    pattern: RegExp,
    to: (...found: string[]) => string | null,
  ) =>
    source.replace(pattern, (...parts: unknown[]) => {
      const groups = parts.filter((part) => typeof part === "string" || part === undefined) as string[];
      const all = groups[0]!;
      const next = to(...groups);
      if (next === null || next === all) return all;
      const at = parts.find((part) => typeof part === "number") as number;
      const lead = /[^\s]*$/.exec(source.slice(Math.max(0, at - 24), at))![0];
      return accept({ rule, from: (lead + all).replace(/\s*\n\s*/, " ⏎ "), to: lead + next }) ? next : all;
    });
  const isSplit = (first: string, second: string) => {
    const [a, b] = [first.toLowerCase(), second.toLowerCase()];
    if (KEEPS.has(a) || !isWord(a + b)) return false;
    return GLUED.has(a) || !isWord(b) || !isWord(a);
  };

  let result = text;
  if (rules.has("lines")) {
    result = mend(
      "lines",
      result,
      /(?<![\p{L}\p{N}])(\p{L}{1,30})-[ \t]*\n(\p{Ll}{1,30})(?!\p{L})/gu,
      (_all, a, b) => (isSplit(a!, b!) ? a! + b! : `${a}-${b}`),
    );
    // Each part is what one joined line is made of. Only its ends are looked at, however long it gets.
    const joined: string[][] = [];
    let isInList = false;
    for (const line of result.split("\n")) {
      const parts = joined.at(-1);
      const above = parts?.at(-1)?.trimEnd().slice(-24) ?? "";
      const start = line.trimStart().slice(0, 24);
      const isItem = LIST.test(line);
      const goesOn =
        above &&
        !isItem &&
        !isInList &&
        // A cut word is mended above or was refused there.
        !/\p{L}-$/u.test(above) &&
        // The next line starts small, or quotes something that the line above leads up to.
        ((/^["“'‘(]?\p{Ll}/u.test(start) && !/[.!?:]["”’')]*$/.test(above)) ||
          (/^["“]\p{L}/u.test(start) && /[\p{Ll},]$/u.test(above)));
      if (goesOn) {
        const last = /\S*$/.exec(above)![0];
        const first = /^\S*/.exec(start)![0];
        if (accept({ rule: "lines", from: `${last} ⏎ ${first}`, to: `${last} ${first}` })) {
          parts!.push(line);
          continue;
        }
      }
      joined.push([line]);
      isInList = isItem;
    }
    result = joined
      .map((parts) =>
        parts.length === 1
          ? parts[0]!
          : parts
              .map((part, index) => (index ? part.trimStart() : part))
              .map((part, index) => (index < parts.length - 1 ? part.trimEnd() : part))
              .join(" "),
      )
      .join("\n");
  }
  if (rules.has("hyphens")) {
    result = mend(
      "hyphens",
      result,
      /(?<![\p{L}\p{N}-])(\p{L}{1,30})-(\p{Ll}{1,30})(?![\p{L}\p{N}-])/gu,
      (_all, a, b) => (isSplit(a!, b!) ? a! + b! : null),
    );
  }
  if (rules.has("marks")) {
    result = mend("marks", result, MARKS, (_all, mark) => mark!);
    result = mend("marks", result, /(?<=[.!?,;…]["”]) \d{1,3}(?=\s*$|\s+[A-Z])/gmu, () => "");
  }
  if (rules.has("letters")) {
    for (const [pattern, right] of MISREAD) result = mend("letters", result, pattern, () => right);
  }
  return result;
}
