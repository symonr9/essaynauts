import "server-only";
import { Parser } from "htmlparser2";
import type { FoundEdition } from "../shared/lookup";

/** Characters that could reorder or hide text. */
const HIDDEN = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u{e0000}-\u{e007f}]/gu;

/** Letters only, on one line, with the characters that could reorder or hide text removed. */
export const clean = (value: unknown, max: number): string =>
  typeof value === "string"
    ? value
        .normalize("NFC")
        .replace(HIDDEN, " ")
        .replace(/\p{Cc}/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
        .trim()
    : "";
export const whole = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, 500) : []);
export const first = (value: unknown, max: number): string | null =>
  list(value)
    .map((item) => clean(item, max))
    .find(Boolean) ?? null;

export const NO_FOUND_EDITION: FoundEdition = {
  isbn: null,
  binding: null,
  publisher: null,
  year: null,
  pages: null,
  language: null,
};

const DESCRIPTION = 5000;

const NAMED = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);
function character(code: number): string {
  try {
    return String.fromCodePoint(code);
  } catch {
    return " ";
  }
}
/** Any other name HTML has, such as "rsquo". Each is looked up once. */
const looked = new Map<string, string>();
function named(name: string): string | undefined {
  const known = NAMED.get(name) ?? NAMED.get(name.toLowerCase()) ?? looked.get(name);
  if (known !== undefined || looked.size > 3000) return known;
  let text = "";
  const parser = new Parser({ ontext: (part) => void (text += part) }, { decodeEntities: true });
  parser.end(`&${name};`);
  // Only the start of it was a name, as in "&nothing;".
  if (text.endsWith(";")) text = `&${name};`;
  looked.set(name, text);
  return text;
}
/** Replace each "&amp;" and its like once, so text that spells out a tag stays text. */
export const decode = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z][a-z0-9]{1,24}));/gi, (whole, dec, hex, name) =>
    dec || hex ? character(dec ? Number(dec) : parseInt(hex, 16)) : (named(name) ?? whole),
  );

/** Plain paragraphs from a short piece of HTML. The page shows the result as text, never as markup. */
export function readHtml(value: unknown, isWhole = false): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .slice(0, 40_000)
    .replace(/<(script|style)\b[\s\S]*?(<\/\1\s*>|$)/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)\s*>/gi, "\n\n")
    .replace(/<\/?[a-z][^<>]*>/gi, "");
  return readDescription(decode(text), isWhole);
}

/**
 * What a work is about, in plain paragraphs. Open Library keeps Markdown, sources and lists of editions in here. The
 * words of a feed are kept whole, because a rule there only divides them.
 */
export function readDescription(value: unknown, isWhole = false): string | null {
  const raw = typeof value === "string" ? value : (value as { value?: unknown } | null)?.value;
  if (typeof raw !== "string") return null;
  const lines = raw
    .slice(0, 40_000)
    .normalize("NFC")
    .replace(HIDDEN, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n]/gu, " ")
    .split("\n");
  const kept: string[] = [];
  for (const line of lines) {
    const text = line
      .replace(/!?\[([^[\]]{0,300})\](\([^()]{0,500}\)|\[[^[\]]{0,20}\])/g, "$1")
      .replace(/\\(['"\\*_])/g, "$1")
      .replace(/(\*\*|__)(?=\S)([^*_]{1,300})\1/g, "$2")
      .replace(/<\/?[a-z][^<>]{0,300}>/gi, "")
      // Whatever still looks like a tag, or an address on its own, is not about the book.
      .replace(/<(?=[a-z/!])/gi, "")
      .replace(/\b(https?:\/\/|www\.)\S{1,500}/gi, "")
      .replace(/[^\S\n]+/g, " ")
      .trim();
    // A rule, or a list of other editions, starts the part that is not about the book.
    if (
      /^([-*_=] ?){3,}$/.test(text) ||
      /^(also )?(contained|issued|published|available) in\b.{0,20}:/i.test(text)
    ) {
      if (!isWhole && kept.some(Boolean)) break;
      continue;
    }
    // Where a link in the text leads, and where the text came from.
    if (isWhole) {
      kept.push(text);
      continue;
    }
    if (/^\[[^\]]{1,20}\]:/.test(text) || /^\W{0,3}(source|from wikipedia)\b.{0,80}$/i.test(text)) continue;
    kept.push(text.replace(/\s*\((source|from)\b[^()]{0,120}\)\s*$/i, ""));
  }
  const text = kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= DESCRIPTION) return text || null;
  const cut = text.slice(0, DESCRIPTION);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
  return end > DESCRIPTION / 2 ? cut.slice(0, end + 1) : cut.trimEnd();
}

/** The usual names of genres, and the subjects that stand for each. */
const GENRES: [string, RegExp][] = [
  ["Science fiction", /science[- ]fiction|space opera|cyberpunk/],
  ["Fantasy", /fantasy/],
  ["Horror", /horror/],
  ["Mystery", /mystery|detective/],
  ["Thriller", /thriller|suspense|spy stories/],
  ["Romance", /romance|love stories/],
  ["Historical fiction", /historical fiction|fiction, historical/],
  ["Graphic novel", /graphic novel|comic books|manga/],
  ["Short stories", /short stories/],
  ["Poetry", /poetry|poems/],
  ["Drama", /drama|plays/],
  ["Memoir", /memoir|autobiograph/],
  ["Biography", /biograph/],
  ["Philosophy", /philosophy/],
  ["Essays", /essays/],
  ["History", /history/],
  ["Science", /^(popular )?science$/],
];

/** Prizes, lists, shelving notes and headings too broad to help anyone find a book. */
const NOISE = [
  /[:=]/,
  /new york times|\bnyt\b|best ?sell|reviewed|award|prize|winner|accelerated reader|reading level/i,
  /large (type|print)|long now|open library|overdrive|daisy|in library|accessible book|staff pick|readers?$/i,
  /^(fiction|nonfiction|non-fiction|general|literary|classics?|novels?|literature|books?|juvenile (fiction|literature|works))$/i,
  /\b(american|english|british|translations|criticism|fiction and)\b/i,
  // Headings in other languages repeat the English ones.
  /[^\p{ASCII}]/u,
  /\b(romans?|nouvelles?|novela|ficcion|ciencia|et|de|du|des|les?|el|und|der|das|avec)\b/i,
];

const MAX_TAGS = 8;

/** The few subjects worth keeping as tags, and the genre they agree on. */
export function readSubjects(value: unknown): { tags: string[]; genre: string | null } {
  const subjects = list(value)
    .map((item) => clean(item, 200))
    .filter(Boolean);
  const votes = new Map<string, number>();
  for (const subject of subjects) {
    const name = subject.toLowerCase();
    if (/criticism/.test(name)) continue;
    for (const [genre, words] of GENRES) if (words.test(name)) votes.set(genre, (votes.get(genre) ?? 0) + 1);
  }
  const genre = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const tags = new Map<string, string>();
  const keep = (name: string) => {
    const key = name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/s$/, "");
    if (!tags.has(key)) tags.set(key, name[0]!.toUpperCase() + name.slice(1));
  };
  if (genre) keep(genre);
  for (const subject of subjects) {
    const name = subject
      .replace(/^(juvenile )?fiction, /i, "")
      .replace(/^(fantasy|horror|mystery|romance) fiction$/i, "$1")
      .replace(/\s*\([^()]*\)/g, "")
      .replace(/,\s*(general|fiction|juvenile fiction|etc\.?)$/i, "")
      .trim();
    if (name.length < 3 || name.length > 40 || name.split(",").length > 2) continue;
    if (NOISE.some((pattern) => pattern.test(name))) continue;
    // The genre already says this. "Fantasy fiction" adds nothing to "Fantasy".
    if (genre && GENRES.some(([known, words]) => known === genre && words.test(name.toLowerCase()))) continue;
    keep(name);
    if (tags.size >= MAX_TAGS) break;
  }
  return { tags: [...tags.values()], genre };
}

/** Open Library's older codes for languages that have a newer one. */
const CODES: Record<string, string> = {
  fre: "fr",
  ger: "de",
  dut: "nl",
  gre: "el",
  chi: "zh",
  cze: "cs",
  ice: "is",
  per: "fa",
  rum: "ro",
  slo: "sk",
  wel: "cy",
};
const languages = new Intl.DisplayNames("en", { type: "language", fallback: "none" });

export function readLanguage(value: unknown): string | null {
  const [entry] = list(value);
  const code = typeof entry === "string" ? entry : (entry as { key?: unknown } | undefined)?.key;
  const short = typeof code === "string" ? /^(?:\/languages\/)?([a-z]{3})$/.exec(code)?.[1] : undefined;
  if (!short || ["und", "mul", "zxx"].includes(short)) return null;
  return languages.of(CODES[short] ?? short) ?? null;
}

const yearOf = (value: unknown): number | null => {
  const found = /(?<!\d)(1[4-9]\d\d|20\d\d)(?!\d)/.exec(clean(value, 100));
  return found ? Number(found[1]) : null;
};

const isbnFrom = (values: unknown[], valid: (isbn: string) => boolean): string | null => {
  const all = values.map((value) => clean(value, 40).replace(/[\s-]/g, "").toUpperCase()).filter(valid);
  return all.find((isbn) => isbn.length === 13) ?? all[0] ?? null;
};

/** One edition, from its own record. Search results name the same things differently. */
export function readEdition(value: unknown, valid: (isbn: string) => boolean): FoundEdition {
  const item = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const binding = clean(item.physical_format, 100);
  return {
    isbn: isbnFrom([...list(item.isbn_13), ...list(item.isbn_10), ...list(item.isbn)], valid),
    binding: binding ? binding[0]!.toUpperCase() + binding.slice(1) : null,
    publisher: first(item.publishers ?? item.publisher, 200),
    year: yearOf(item.publish_date) ?? yearOf(first(item.publish_date, 100)),
    pages: whole(item.number_of_pages, 1, 100_000),
    language: readLanguage(item.languages ?? item.language),
  };
}

/** The series a search result names, with its place there. */
export function readSeriesOf(item: Record<string, unknown>): {
  series: string | null;
  seriesPlace: number | null;
} {
  const series = first(item.series_name, 200);
  const place = Number(first(item.series_position, 10) ?? Number.NaN);
  return { series, seriesPlace: series && place >= 0 && place <= 999 ? place : null };
}
