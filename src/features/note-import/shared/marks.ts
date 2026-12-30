/** What stands around a passage on its line: who said it, where it is from, and the marks of slanted or bold letters. */

/** Small words inside a name, such as "Mara von Example". */
const INSIDE = new Set("von van der den de del della di da la le al el bin ibn of the st".split(" "));
/** A title often begins with one of these, and a name never does. */
const NO_NAME = new Set(
  "a an and answer are as at book chapter christ consolation context context day days definition do does episode every example ex faith for from god he her his how i idea in into is it journal key lesson letters main meaning my no not note notes nota on or our part poem prayer proverb psalm ps question quote quotes scripture section she summary that the their these they this thought thoughts to tldr verse we week what when where who why with you your".split(
    " ",
  ),
);
/** These stand in no place of a name. */
const NO_PART = new Set(
  "a an and are as at by for from her his i in into is it my not on or our that the this to we what when where who why with your".split(
    " ",
  ),
);
const TITLE =
  /^(?:dr|mr|mrs|ms|prof|professor|pastor|rev|reverend|father|fr|sister|brother|bishop|pope|sir|saint|st)\.?$/i;
const WORD = /^\p{Lu}[\p{L}\p{M}.'’-]*$/u;

/** Around a word or more. "2**10" and "f**k" hold no bold letters. */
const BOLD = /(?<![\p{L}\p{N}*])\*\*(?=[^\s*])([^*]*[^\s*]|[^\s*])\*\*(?![\p{L}\p{N}*])/gu;
/** One half that a copy left at an edge of the line. */
const HALF =
  /^(\s*(?:[-*•◦▪●○■‣–]\s+|>\s*|#{1,6}\s*)?)\*\*(?=[^\s*]|\*[^\s*])|(?<=[^\s*\p{L}\p{N}]|\p{L}{4}|(?<![\p{L}\p{N}*])\*[^\s*][^*]*\*)\*\*(?=\s*$)/gu;
const withoutBold = (line: string) =>
  line.includes("**") ? line.replace(BOLD, "$1").replace(HALF, "$1") : line;

/** Whether some words could be the name of a person. "Full" asks for two of them. This cannot tell a short title apart. */
export function isPerson(words: string, isFull = false): boolean {
  const all = words.trim().split(/\s+/);
  while (all.length > 1 && TITLE.test(all[0]!)) all.shift();
  if (all.length > 5 || (isFull && all.length < 2 && words.trim() === all[0])) return false;
  const [first, last] = [all[0]!, all.at(-1)!];
  return (
    WORD.test(first) &&
    WORD.test(last) &&
    !all.some((word) => NO_PART.has(word.toLowerCase()) && !INSIDE.has(word)) &&
    !NO_NAME.has(first.toLowerCase()) &&
    all.every((word) => WORD.test(word) || INSIDE.has(word)) &&
    // "EX" and "NB" are short for something else. "C.S." is not.
    !all.every((word) => /^\p{Lu}{2,}$/u.test(word))
  );
}

const BIBLE =
  "genesis|gen|exodus|exod?|leviticus|lev|numbers|num|deuteronomy|deut|joshua|josh|judges|ruth|samuel|sam|kings|kgs|chronicles|chron?|ezra|nehemiah|neh|esther|job|psalms?|pss?|proverbs|prov|ecclesiastes|eccl?|song of (?:songs|solomon)|isaiah|isa|jeremiah|jer|lamentations|lam|ezekiel|ezek|daniel|dan|hosea|hos|joel|amos|obadiah|jonah|micah|mic|nahum|habakkuk|hab|zephaniah|zeph|haggai|hag|zechariah|zech|malachi|mal|matthew|matt?|mark|mk|luke|lk|john|jn|acts|romans|rom|corinthians|cor|galatians|gal|ephesians|eph|philippians|phil|colossians|col|thessalonians|thess?|timothy|tim|titus|philemon|hebrews|heb|james|jas|peter|pet|jude|revelation|rev";
const VERSE = `(?:(?:[1-3]|i{1,3}|1st|2nd|3rd)\\s*)?(?:${BIBLE})\\.?\\s+\\d{1,3}(?:\\s*:\\s*\\d{1,3}(?:\\s*[-–—,]\\s*\\d{1,3}(?::\\d{1,3})?)*)?`;
const ONLY_VERSE = new RegExp(
  `^\\(?${VERSE}(?:\\s*;\\s*${VERSE})*(?:,?\\s*\\(?[A-Z]{2,5}\\)?)?\\)?\\.?$`,
  "i",
);
/** Whether some words only name a place in the Bible, such as "John 3:16" or "1 Cor. 13:4-7 (NIV)". */
export const isVerse = (words: string): boolean => words.length <= 120 && ONLY_VERSE.test(words.trim());

const LONGEST_CREDIT = 120;
export interface Credit {
  /** Who said it, as it is written. */
  person: string;
  /** Whether more than the name stands there. */
  hasMore: boolean;
  /** A place in the Bible. */
  verse: string;
  /** All of it, as it is written. */
  words: string;
}
/** Read "- Ada Example", "~ Ada Example, The Quiet Harbor" or "(John 3:16)". */
export function creditOf(text: string): Credit | null {
  const words = text.trim();
  if (!words || words.length > LONGEST_CREDIT) return null;
  const bare = words.replace(/^[.,;]?\s*[-–—~]{1,3}\s*/, "");
  const credit = { person: "", hasMore: false, verse: "", words: bare };
  if (isVerse(bare)) return { ...credit, verse: bare.replace(/^\((.*)\)\.?$/, "$1") };
  if (bare === words) return null;
  const name = bare.replace(/[.]$/, "");
  if (isPerson(bare)) return { ...credit, person: bare };
  if (isPerson(name)) return { ...credit, person: name };
  const [first = "", ...rest] = bare.split(/,\s+|\s+\(/);
  return rest.length && isPerson(first, true) ? { ...credit, person: first, hasMore: true } : null;
}

export interface Passage {
  /** What stands before it on the line without the colon, such as a name. */
  before: string;
  words: string;
  credit: Credit | null;
  isItalic: boolean;
}
const BULLET = /^\s*(?:>\s?)*\s*(?:(?:[-*•◦▪●○■‣–]|\d{1,3}[.)])\u200b?\s+)?/;
const LONGEST_BEFORE = 80;
const PAIRS: Record<string, string> = { "“": "”", "„": "“", "«": "»", '"': '"', "*": "*", _: "_" };

/**
 * A line that is one passage and nothing else but who said it: “*Salt keeps.* - Ada Example” or “Ada Example: "Salt
 * keeps."”. The stars stand for slanted letters. Null when the reader's own words are around it.
 */
export function passageOf(line: string): Passage | null {
  const rest = withoutBold(line).replace(BULLET, "").trim();
  const start = rest.search(/[*_“„«"]/);
  if (start < 0 || start > LONGEST_BEFORE + 2) return null;
  const mark = rest[start]!;
  const isItalic = mark === "*" || mark === "_";
  const before = rest.slice(0, start).trim();
  if (before && !before.endsWith(":")) return null;
  const name = before.replace(/\s*:$/, "");
  // A sentence can lead up to words in quotation marks. Then it is the reader's own.
  if (name && !isItalic && !isPerson(name)) return null;
  let end = rest.lastIndexOf(PAIRS[mark]!);
  if (mark === "„" && end <= start) end = rest.lastIndexOf("”");
  if (end <= start + 1) return null;
  const inside = rest.slice(start + 1, end);
  if (!/[\p{L}\p{N}]/u.test(inside) || /^\s|\s$/.test(inside)) return null;
  if (isItalic && inside.includes(mark)) return null;
  if (mark === '"' && (inside.match(/"/g)?.length ?? 0) % 2) return null;
  // Two passages with words between them are no single one.
  if (!isItalic && mark !== '"' && inside.includes(PAIRS[mark]!) && !inside.includes(mark)) return null;
  const after = rest.slice(end + 1);
  const isEnd = /^[.,;:!?…]*$/.test(after.trim());
  const credit = isEnd ? null : creditOf(after);
  if (!isEnd && !credit) return null;
  const words = isItalic
    ? inside + (isEnd ? after.trim() : "")
    : rest.slice(start, end + 1) + (isEnd ? after.trim() : "");
  return { before: name, words, credit, isItalic };
}
export const isItalic = (line: string): boolean => passageOf(line)?.isItalic ?? false;

/** Without the marks of bold letters, and without those around a line that is slanted as a whole. */
export function withoutMarks(line: string): string {
  const bare = withoutBold(line);
  const lead = BULLET.exec(bare)![0];
  const found = /^([^*_]*:\s*)?([*_])(?=\S)([^\n]*\S)\2([^*_]*)$/.exec(bare.slice(lead.length).trimEnd());
  if (!found || found[3]!.includes(found[2]!) || !isItalic(bare)) return bare;
  return lead + (found[1] ?? "") + found[3]! + found[4]!;
}

/** The words of a passage without who said it, and with the mark of its bullet. */
export function onlyWords(line: string): string {
  const passage = passageOf(line);
  return passage ? BULLET.exec(withoutBold(line))![0] + passage.words : withoutMarks(line);
}

/** Translations of the Bible. Other capital letters after a title can be short for a name. */
const VERSIONS = new Set("AMP ASV CEV CSB ESV KJV MSG NASB NET NIV NKJV NLT NRSV RSV".split(" "));
/** A title and a person on one line, whichever way round. */
export interface Named {
  title: string;
  person: string;
}
const isSentence = (words: string) => /[.!”"]$/.test(words.trim()) || words.length > 120;
/** Read "Title - Person", "Title, Person", "Person: Title" or "Title by Person". Null when no part is a person. */
export function namedIn(words: string): Named | null {
  const line = words.trim();
  if (!line || line.length > 200) return null;
  // Someone who writes no capital letters writes none in a name.
  const isLow = line === line.toLowerCase();
  const isNamed = (name: string, isFull = false) =>
    isPerson(
      isLow ? name.replace(/(?<![\p{L}.'’])\p{Ll}/gu, (letter) => letter.toUpperCase()) : name,
      isFull,
    );
  const parts = line.split(/\s+[-–—|]\s+(?!.*\s[-–—|]\s)/);
  if (parts.length === 2) {
    const [first, last] = parts.map((part) => part.trim()) as [string, string];
    if (isNamed(last, isLow) && !isSentence(first)) return { title: first, person: last };
    if (isPerson(first, true) && !isSentence(last)) return { title: last, person: first };
    return null;
  }
  const by = /^(.{2,}?),?\s+by\s+(\S.*)$/i.exec(line);
  if (by && isPerson(by[2]!, true)) return { title: by[1]!, person: by[2]! };
  const comma = /^(.{2,}),\s+([^,]+)$/.exec(line);
  const hasName =
    comma !== null &&
    (isLow
      ? TITLE.test(comma[2]!.split(" ")[0]!) && isNamed(comma[2]!)
      : isPerson(comma[2]!, true) || (/^\p{Lu}{2,4}$/u.test(comma[2]!) && !VERSIONS.has(comma[2]!)));
  if (comma && hasName && !isSentence(comma[1]!)) return { title: comma[1]!, person: comma[2]! };
  const colon = /^([^:]{3,80}):\s+(\S.*)$/.exec(line);
  if (colon && isPerson(colon[1]!, true) && !isSentence(colon[2]!) && !passageOf(line))
    return { title: colon[2]!, person: colon[1]! };
  return null;
}

/** Numbers of verses inside a text, one after the other, as a copy of a Bible page has them. */
export function isCopied(text: string): boolean {
  const words = text.match(/\S+/g)?.length ?? 0;
  if (words < 25) return false;
  // The place alone on the first line, and then the words.
  if (isVerse(text.trim().split("\n")[0]!)) return true;
  const numbers = [...text.matchAll(/(?:^|[\s.,;:!?”"’])(\d{1,3})\s?(?=[\p{Lu}“"])/gu)].map(([, number]) =>
    Number(number),
  );
  return numbers.some((number, at) => numbers[at + 1] === number + 1 && numbers[at + 2] === number + 2);
}

const LINK = /\bhttps?:\/\/[^\s<>"”\]]+/i;
export function linkIn(text: string): string | null {
  const found = LINK.exec(text)?.[0].replace(/[.,;]$/, "");
  // A bracket belongs to an address only when it began there.
  return found === undefined ? null : found.includes("(") ? found : found.split(")")[0]!;
}
/** The rest of a word that a line or a scan parted, such as "litera-ture". */
export const PARTED = /(?<![\p{L}-])(\p{L}{2,})-\s?(\p{Ll}{2,})(?![\p{L}-])/gu;
