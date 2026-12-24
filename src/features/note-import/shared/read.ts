import { cleanTag, MAX_TAG } from "@/features/library/shared/library";
import type { NoteKind } from "@/features/notes/shared/notes";
import {
  applyFields,
  type Context,
  EMPTY_CONTEXT,
  type Entry,
  isEssay,
  isFence,
  readFenced,
  readHeadingField,
  readOpen,
  unusedAddress,
  MAX_NOTE_TAGS,
  type WorkRef,
} from "./fields";
import { hasCapitals, isName, personIn } from "./people";

export const FILE_KINDS = [".md", ".markdown", ".txt"] as const;
export const isReadable = (name: string) =>
  FILE_KINDS.some((extension) => name.toLowerCase().endsWith(extension));

export interface ReadSettings {
  /** Decide for each file from what it looks like. The others then only say what was found. */
  auto: boolean;
  /** Every heading starts a Note. */
  headings: boolean;
  /** Each block of lines that start with `>` is a Quote. */
  quotes: boolean;
  /** Every empty line starts a Note. Headings then name the part of the work instead of leading a Note. */
  blanks: boolean;
  /** Words without a `>` are copied from the source, so they are Quotes too. */
  copied: boolean;
  /** The first line is the title of the work, and a line right below it names who made it. */
  titled: boolean;
  /** A short line alone above a passage is a comment on it, when both are copied and split at empty lines. */
  labels: boolean;
  /** A heading below another one is a tag and not a part of the place, when empty lines start Notes. */
  topics: boolean;
}
/** The usual way: headings start Notes, and only marked words are Quotes. */
export const DEFAULT_SETTINGS: ReadSettings = {
  auto: false,
  headings: true,
  quotes: true,
  blanks: false,
  copied: false,
  titled: false,
  labels: false,
  topics: false,
};
/** Passages copied out of a work. */
export const PASSAGES: ReadSettings = {
  ...DEFAULT_SETTINGS,
  blanks: true,
  copied: true,
  titled: true,
  labels: true,
  topics: true,
};
/** What the first import starts with. */
export const START_SETTINGS: ReadSettings = { ...DEFAULT_SETTINGS, auto: true };
export const settingsOf = (all: ReadSettings): ReadSettings => ({
  auto: all.auto,
  headings: all.headings,
  quotes: all.quotes,
  blanks: all.blanks,
  copied: all.copied,
  titled: all.titled,
  labels: all.labels,
  topics: all.topics,
});
/** A short name for a way of reading, to tell two of them apart. */
export const settingsKey = (settings: ReadSettings) =>
  settings.auto ? "auto" : Object.values(settingsOf(settings)).map(Number).join("");

/** One Note as the file describes it. */
export interface ReadNote {
  kind: NoteKind;
  text: string;
  commentary: string;
  work: WorkRef | null;
  also: WorkRef[];
  tags: string[];
  chapter: string;
  page: string;
  speaker: string;
  url: string | null;
  date: string | null;
  /** The heading it came under, to recognize the same place in a later version of the file. */
  heading: string;
  /** The first line of the file it came from, counting from 1. */
  line: number;
  /** The lines it came from. */
  original: string;
}

export interface FileReading {
  /** How it was read in the end. */
  settings: ReadSettings;
  notes: ReadNote[];
  unknown: { name: string; value: string }[];
  emptyHeadings: string[];
  problems: string[];
}

export type Unreadable = "encoding" | "empty" | "essay" | "many";
export class FileProblem extends Error {
  constructor(readonly reason: Unreadable) {
    super(reason);
    this.name = "FileProblem";
  }
}

export function decodeText(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new FileProblem("encoding");
  }
  // Text never holds this character, but pictures and Word files do.
  if (text.includes("\0")) throw new FileProblem("encoding");
  return text;
}

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
/** `#1 Rest` and `#2 Work` lack the space that Markdown wants. */
const NUMBERED = /^ {0,3}(#{1,6})(\d{1,3}\b.*)$/;
/** The marks and the words of a heading. */
const headingOf = (line: string, { blanks }: ReadSettings) =>
  HEADING.exec(line) ?? (blanks ? NUMBERED.exec(line) : null);
const QUOTE = /^ {0,3}>/;
const CODE = /^ {0,3}(`{3,}|~{3,})/;
/** Three marks open a block. With more of them later in the line it is code inside a sentence. */
const codeMark = (line: string): string | undefined => {
  const found = CODE.exec(line);
  if (!found) return undefined;
  const mark = found[1]!;
  return mark[0] === "`" && line.includes("`", found[0].length) ? undefined : mark;
};
const isBlank = (line: string | undefined) => line !== undefined && !line.trim();
/** Lines that only draw a line across the page. */
const isRule = (line: string) => isFence(line) || /^\s*(?:(?:\*\s*){3,}|(?:_\s*){3,})$/.test(line);

/** The words of a heading, without closing marks or bold around all of it. */
const cleanHeading = (raw: string) => {
  const text = raw
    .trim()
    .replace(/(?:^|[ \t])#+$/, "")
    .trim();
  const bold = /^(\*\*|__)((?:(?!\1).)+)\1$/.exec(text);
  return (bold ? bold[2]! : text).trim();
};

const join = (...parts: string[]) => parts.filter((part) => part.trim()).join("\n\n");
const ABOUT_WORK: ReadonlySet<string> = new Set(["author", "isbn", "year"]);
const isUsed = (work: WorkRef) => Boolean(work.name || work.isbn);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A comment and an address belong to the next Note only. A title does too, when it has no heading of its own. */
interface Pending {
  note: string;
  url: string | null;
  title: string;
}
const NOTHING: Pending = { note: "", url: null, title: "" };

interface Block {
  isQuote: boolean;
  text: string;
  /** The first and the last line, counting from 0. */
  from: number;
  to: number;
  context: Context;
  /** It has a `>`. */
  isMarked?: boolean;
  /** A comment and an address written for this block alone. */
  own: Pending;
}

interface Section {
  heading: string;
  line: number;
  blocks: Block[];
  /** Its own fields hold a comment or an address, so it makes a Note even without text. */
  isNote: boolean;
}

/** A heading that a part stands under. One without words names a work, where places start anew. */
interface Place {
  level: number;
  words: string;
  /** It stands below another one, so it is this tag and no part of the place. */
  tag?: string | null;
}

/** `-Ada Example` below words that end with a quotation mark. */
const CREDIT = /^\s*[-–—]\s*(["“']?\p{Lu}.*)$/u;
const MAX_NAME = 200;

/** Longer first lines are the start of the text and not its title. */
const MAX_TITLE = 150;

/** No file written by hand comes near this. It keeps the memory that one file can take within bounds. */
const MAX_LINES = 1_000_000;

/**
 * Split one file into Notes. The rules are in docs/note-import/README.md. `most` stops a file that holds too many
 * before they are all made.
 */
export function readFile(
  source: string,
  asked: ReadSettings = DEFAULT_SETTINGS,
  most = Infinity,
): FileReading {
  // Notes apps use the last two for a line break inside a paragraph.
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?|[\u2028\u2029]/g, "\n");
  let count = 1;
  for (let next = text.indexOf("\n"); next !== -1; next = text.indexOf("\n", next + 1)) {
    if (++count > MAX_LINES) throw new FileProblem("many");
  }
  const lines = text.split("\n");
  const settings = asked.auto ? guessSettings(lines) : asked;
  const reading: FileReading = { settings, notes: [], unknown: [], emptyHeadings: [], problems: [] };
  let context = EMPTY_CONTEXT;
  let pending = NOTHING;
  /** Fields under a heading end with that heading's part of the file. This is what to go back to. */
  const outer: { level: number; context: Context }[] = [];
  /** Authors of nothing. They say too little to find a work. */
  const lonely = new Set<string>();
  let section: Section = { heading: "", line: 0, blocks: [], isNote: false };
  /** The headings that this part stands under, outermost first. One without words names a work, where places start anew. */
  const path: Place[] = [];
  /** Headings that some Note has as its place, so nothing about them is lost. */
  const named = new Set<string>();
  /** What did not fit. Many Notes can share one reason. */
  const unfit = new Set<string>();

  const addBlock = (block: Block) => {
    section.blocks.push(block);
    if (reading.notes.length + section.blocks.length > most) throw new FileProblem("many");
  };
  const take = (entries: Entry[], onto: Context): { context: Context; own: Pending } => {
    for (const { id, label, values } of entries) {
      if (!id) reading.unknown.push({ name: label, value: values.join(", ") });
    }
    const { note, url, title, ...rest } = applyFields(onto, entries, reading.problems);
    return { context: { ...rest, ...NOTHING }, own: { note, url, title } };
  };
  const takeForSection = (entries: Entry[]) => {
    const { context: next, own } = take(entries, context);
    context = next;
    if (own.url && pending.url && own.url !== pending.url) reading.problems.push(unusedAddress(pending.url));
    pending = {
      note: join(pending.note, own.note),
      url: own.url ?? pending.url,
      title: own.title || pending.title,
    };
    return Boolean(own.note || own.url);
  };
  /** Fields right under a title or heading, with or without dashes. */
  const readUnder = (at: number) => {
    const open = readOpen(lines, at);
    if (open) return open;
    let start = at;
    while (isBlank(lines[start])) start++;
    return readFenced(lines, start, true);
  };
  /** The part ends above the line that is read now. */
  const endSection = (isLast = false) => {
    if (settings.labels && settings.blanks && settings.copied) {
      section = { ...section, blocks: withLabels(section.blocks) };
    }
    const { blocks, isNote } = section;
    let { heading } = section;
    const makesNote = blocks.length > 0 || isNote || (isLast && Boolean(pending.note || pending.url));
    if (pending.title && (makesNote || heading || isLast)) {
      // The title from the fields stands in for a missing heading. The first heading often repeats it.
      if (!heading) heading = pending.title;
      else if (!same(heading, pending.title)) reading.emptyHeadings.push(pending.title);
      pending = { ...pending, title: "" };
    }
    if (makesNote) {
      const whole = { ...section, heading };
      const parts = settings.blanks ? inPlace(section, path, named, unfit) : null;
      const made = parts
        ? // A heading is their place now. A title from the fields still belongs in the first one.
          notesOf({ ...whole, heading: section.heading ? "" : heading, blocks: parts }, pending, lines).map(
            (note) => ({
              ...note,
              heading,
            }),
          )
        : blocks.length
          ? notesOf(whole, pending, lines)
          : [leftover(whole, pending, context, lines, at)];
      for (const note of made) reading.notes.push(note);
      if (reading.notes.length > most) throw new FileProblem("many");
      for (const { context: from, isQuote } of blocks) {
        const { author } = from.work;
        if (author && !isUsed(from.work) && !(isQuote && !from.speaker)) lonely.add(`author: ${author}`);
        if (from.work.year && !isUsed(from.work)) lonely.add(`year: ${from.work.year}`);
      }
      pending = NOTHING;
    } else if (heading) reading.emptyHeadings.push(heading);
  };

  /** What a heading sets lasts until another one changes it, also after the part of the file it stands in. */
  const lastInOuter = (entries: Entry[]) => {
    if (!entries.length) return;
    for (const one of outer) {
      const { note, url, title } = one.context;
      one.context = { ...applyFields(one.context, entries, []), note, url, title };
    }
  };

  let at = 0;
  while (isBlank(lines[at])) at++;
  if (at >= lines.length) throw new FileProblem("empty");
  section.line = at;
  const refuseEssay = (entries: Entry[]) => {
    if (isEssay(entries)) throw new FileProblem("essay");
  };
  const top = readFenced(lines, at, false) ?? readOpen(lines, at);
  if (top) {
    refuseEssay(top.entries);
    takeForSection(top.entries);
    at = top.next;
  } else if (settings.headings && headingOf(lines[at]!, settings)) {
    const title = !settings.titled || readUnder(at + 1) ? null : readTitle(lines, at, settings);
    if (title) {
      context = { ...context, work: { ...context.work, name: title.name, author: title.author } };
      at = title.next;
    }
  } else if (isTitle(lines[at]!)) {
    // iPhone Notes starts with the title, so fields may follow it.
    const under = readUnder(at + 1);
    const title = !under && settings.titled ? readTitle(lines, at, settings) : null;
    if (title) {
      context = { ...context, work: { ...context.work, name: title.name, author: title.author } };
      at = title.next;
    }
    if (under) {
      refuseEssay(under.entries);
      const title = HEADING.exec(lines[at]!)?.[2] ?? lines[at]!;
      section = { heading: cleanHeading(title), line: at, blocks: [], isNote: false };
      takeForSection(under.entries);
      at = under.next;
    }
  }

  let start: number | null = null;
  /** Where the paragraph being read starts, and whether it opens with a quotation mark. */
  let paragraph: { from: number; isSaid: boolean } | null = null;
  const endText = (to: number) => {
    if (start === null) return;
    let from = start;
    let last = to;
    while (from <= last && isBlank(lines[from])) from++;
    while (last >= from && isBlank(lines[last])) last--;
    const kept = lines.slice(from, last + 1);
    const isDrawn = (line: string) => isRule(line) || (settings.blanks && /^[\s_*=~–—-]+$/.test(line));
    if (!kept.every((line) => isBlank(line) || isDrawn(line))) {
      const text = kept.join("\n").trimEnd();
      const isQuote = settings.copied && context.kind === null;
      addBlock({ isQuote, text, from, to: last, context, own: NOTHING });
    }
    start = null;
    paragraph = null;
  };
  let code: string | null = null;
  /** After the first heading or words, `type: essay` is about one part and not the whole file. */
  let isStarted = Boolean(top) || section.heading !== "";
  while (at < lines.length) {
    const line = lines[at]!;
    const mark = codeMark(line);
    const isPlain = !code && !mark;
    if (code) {
      // Only the same mark, at least as long and with nothing after it, closes the block.
      if (mark?.startsWith(code) && !line.trim().slice(mark.length)) code = null;
    } else if (mark) code = mark;
    const heading = isPlain && settings.headings ? headingOf(line, settings) : null;
    if (heading) {
      endText(at - 1);
      endSection();
      const words = cleanHeading(heading[2] ?? "");
      const level = heading[1]!.length;
      while (outer.length && outer.at(-1)!.level >= level) context = outer.pop()!.context;
      const field = readHeadingField(words);
      section = { heading: field ? "" : words, line: at, blocks: [], isNote: false };
      while (path.length && path.at(-1)!.level >= level) path.pop();
      if (!field && words) {
        path.push({ level, words, tag: settings.topics && path.length > 0 ? topicOf(words) : null });
      }
      if (field?.id === "chapter") {
        path.push({ level, words: field.values.join(", ") });
      } else if (field?.id === "work") path.push({ level, words: "" });
      if (field) {
        section.isNote = takeForSection([field]);
        lastInOuter([field]);
      }
      at++;
      const under = readUnder(at);
      const isPastFirst = isStarted;
      isStarted = true;
      if (under) {
        // What describes a work lasts as long as the work. The rest ends with this part of the file.
        if (!isPastFirst) refuseEssay(under.entries);
        const about = field ? under.entries.filter(({ id }) => id && ABOUT_WORK.has(id)) : [];
        takeForSection(about);
        lastInOuter(about);
        outer.push({ level, context });
        const rest = under.entries.filter((entry) => !about.includes(entry));
        // A work below “Chapter 3” clears the place before it, but not the one this heading gives.
        const isPlace = field?.id === "chapter" || field?.id === "page";
        if (takeForSection(isPlace ? [field, ...rest] : rest)) section.isNote = true;
        at = under.next;
      }
      continue;
    }
    if (isPlain && settings.quotes && QUOTE.test(line)) {
      endText(at - 1);
      const from = at;
      while (at < lines.length && QUOTE.test(lines[at]!)) at++;
      const text = lines
        .slice(from, at)
        .map((one) => one.replace(/^ {0,3}> ?/, ""))
        .join("\n")
        .replace(/^(?:[ \t]*\n)+/, "")
        .trimEnd();
      const fields = readBelowQuote(lines, at);
      const mine = fields ? take(fields.entries, context) : { context, own: NOTHING };
      if (fields) at = fields.next;
      if (mine.own.title) reading.unknown.push({ name: "title", value: mine.own.title });
      if (text) addBlock({ isQuote: true, isMarked: true, text, from, to: at - 1, ...mine });
      else if (fields) {
        reading.problems.push(
          `The Quote on line ${from + 1} has no words, so the fields below it are not used.`,
        );
      }
      continue;
    }
    if (settings.copied && isPlain && start !== null && paragraph?.isSaid) {
      const { from } = paragraph;
      const speaker = readCredit(line, lines[at - 1]!);
      if (speaker) {
        // Only the paragraph right above the name is theirs.
        endText(from - 1);
        const text = lines.slice(from, at).join("\n").trim();
        const said = { ...context, speaker };
        addBlock({ isQuote: context.kind === null, text, from, to: at, context: said, own: NOTHING });
        paragraph = null;
        at++;
        continue;
      }
    }
    if (settings.blanks && isPlain && isBlank(line)) {
      endText(at - 1);
      at++;
      continue;
    }
    if (isBlank(line)) paragraph = null;
    else {
      isStarted = true;
      start ??= at;
      paragraph ??= { from: at, isSaid: isPlain && /^\s*["“]/.test(line) };
    }
    at++;
  }
  endText(lines.length - 1);
  endSection(true);
  for (const said of lonely) {
    reading.problems.push(`${said} is not used, because no work is named.`);
  }
  for (const problem of unfit) reading.problems.push(problem);
  if (named.size) reading.emptyHeadings = reading.emptyHeadings.filter((one) => !named.has(one));
  for (const list of [reading.unknown, reading.emptyHeadings, reading.problems]) {
    if (list.length > MOST_REMARKS) list.length = MOST_REMARKS;
  }
  return reading;
}

/** A title on the first line, and a name right below it. Null when more than that stands together, or nothing follows. */
function readTitle(
  lines: string[],
  at: number,
  settings: ReadSettings,
): { name: string; author: string; next: number } | null {
  const isHeading = (line: string) => headingOf(line, settings) !== null;
  const name = cleanHeading(lines[at]!.replace(/^ {0,3}#+/, ""));
  let next = at + 1;
  let author = "";
  // “# Chapter 1” is a place and “#1 Rest” is a part.
  if (name.length > MAX_TITLE || (settings.blanks && NUMBERED.test(lines[at]!))) return null;
  if (HEADING.test(lines[at]!) && readHeadingField(name)) return null;
  if (!isBlank(lines[next] ?? "") && !isHeading(lines[next]!)) {
    if (!isTitle(lines[next]!)) return null;
    author = lines[next]!.trim().replace(/^by\s+/i, "");
    next++;
  }
  if (!isBlank(lines[next] ?? "") && !isHeading(lines[next]!)) return null;
  while (isBlank(lines[next])) next++;
  return name && next < lines.length ? { name, author, next } : null;
}

/** The tag that a heading below another one makes. A person named there says whose words follow, which is no topic. */
function topicOf(heading: string): string | null {
  if (heading.length > MAX_NAME || personIn(heading)) return null;
  const tag = cleanTag(heading);
  return tag && tag.length <= MAX_TAG ? tag : null;
}

/** Put short lines such as “To her” into the comment of the passage below them. */
function withLabels(blocks: Block[]): Block[] {
  const kept: Block[] = [];
  /** Short lines that wait for a passage. More than two are a list. */
  let labels: Block[] = [];
  for (const block of blocks) {
    if (isLabel(block)) {
      labels.push(block);
      continue;
    }
    if (labels.length && labels.length < 3 && block.isQuote && block.text.length >= LONG_PASSAGE) {
      const note = join(...labels.map((label) => label.text), block.own.note);
      kept.push({ ...block, from: labels[0]!.from, own: { ...block.own, note } });
    } else {
      for (const label of labels) kept.push(label);
      kept.push(block);
    }
    labels = [];
  }
  for (const label of labels) kept.push(label);
  return kept;
}
const LONG_PASSAGE = 80;
/** A few words without the marks of a sentence, a list or speech. */
const isLabel = ({ isQuote, isMarked, text, context, own }: Block) =>
  isQuote &&
  !isMarked &&
  !context.speaker &&
  !own.note &&
  !own.url &&
  text.length <= 40 &&
  /^\s*[\p{L}\p{N}][^\n"“”]*[\p{L}\p{N}):]$/u.test(text);

/**
 * What a file most likely is. Only two shapes are told apart, because a wrong guess costs the reader more than a
 * question: passages copied from a work, and everything else.
 */
function guessSettings(lines: string[]): ReadSettings {
  let at = 0;
  while (isBlank(lines[at])) at++;
  // Somebody who writes fields or marks Quotes has said how to read the file.
  if (at >= lines.length || readFenced(lines, at, false) || readOpen(lines, at)) return DEFAULT_SETTINGS;
  const hasFields = (from: number) => {
    if (readOpen(lines, from)) return true;
    let next = from;
    while (isBlank(lines[next])) next++;
    return readFenced(lines, next, true) !== null;
  };
  if (hasFields(at + 1)) return DEFAULT_SETTINGS;
  const title = readTitle(lines, at, PASSAGES);
  const isTitled =
    title !== null && title.author !== "" && isName(title.author) && !/[.,;]$/.test(title.name);
  /** Without capitals it can be a topic as well, so something else has to look like a copied text. */
  let isSure = isTitled && hasCapitals(title.author);
  let passages = 0;
  let credits = 0;
  let size = 0;
  let isSaid = false;
  for (let index = isTitled ? title.next : at; index < lines.length; index++) {
    const line = lines[index]!;
    if (QUOTE.test(line) || codeMark(line)) return DEFAULT_SETTINGS;
    const isHeading = headingOf(line, PASSAGES) !== null;
    if (isHeading && hasFields(index + 1)) return DEFAULT_SETTINGS;
    if (isBlank(line) || isHeading) {
      isSure ||= isHeading;
      size = 0;
      continue;
    }
    if (size === 0) isSaid = /^\s*["“]/.test(line);
    else if (isSaid && readCredit(line, lines[index - 1]!)) credits++;
    if (size < LONG_PASSAGE && size + line.length >= LONG_PASSAGE) passages++;
    size += line.length;
  }
  isSure ||= credits > 0;
  if (!(isTitled && isSure && passages >= 2) && credits < 2) return DEFAULT_SETTINGS;
  return { ...PASSAGES, titled: isTitled };
}

/**
 * The paragraphs of a text. A line that a scan broke goes on in the next one, so a new paragraph needs an empty line, or
 * the end of a sentence and a beginning after it.
 */
export function paragraphsOf(text: string): string[] {
  const found: string[][] = [];
  let above = "";
  for (const line of text.split("\n")) {
    if (line.trim()) {
      const isNew =
        !above.trim() ||
        (/[.!?…]["”’')]*\s*$/.test(above.slice(-24)) && /^\s*["“‘'(…\p{Lu}\p{N}.]/u.test(line));
      if (isNew) found.push([line]);
      else found.at(-1)!.push(line);
    }
    above = line;
  }
  return found.map((lines) => lines.join("\n").trim());
}

/** Who said the words above, when those end with a quotation mark. “—Then stay, he said.” is talk and no name. */
function readCredit(line: string, above: string): string | null {
  const name = CREDIT.exec(line)?.[1]?.trim();
  if (!name || name.length > MAX_NAME || /\p{L}{3}[.!?]["”]?$/u.test(name)) return null;
  return /["”]\s?\d{0,3}\s*$/.test(above) ? name : null;
}

/**
 * Give each Note of a part the headings above it as its place, and note in `named` which were used. The nearest one
 * alone has to do when they are too long together. Null when even that does not fit, or there is none.
 */
function inPlace(
  { heading, blocks }: Section,
  path: Place[],
  named: Set<string>,
  problems: Set<string>,
): Block[] | null {
  const all = path.slice(path.findLastIndex((one) => !one.words) + 1);
  if (!all.length || !blocks.length) return null;
  // The first one is the place, also when a work above it made everything start anew.
  const tagged = all.filter((one, index) => index > 0 && one.tag);
  const topics = tagged.map((one) => one.tag!);
  const words = all.filter((one) => !tagged.includes(one)).map((one) => one.words);
  const placed: Block[] = [];
  const used = new Set<string>();
  for (const block of blocks) {
    const { chapter, isHeadingChapter } = block.context;
    const own = chapter && !isHeadingChapter && !words.includes(chapter) ? [chapter] : [];
    // Add up first, because joining a heading of many pages for each Note takes long.
    const parts = [[...own, ...words], heading ? [words.at(-1)!] : [], ...(topics.length ? [[]] : [])].find(
      (some) => some.reduce((total, one) => total + one.length + 2, -2) <= MAX_NAME,
    );
    if (!parts) return null;
    if (own.length && parts.length === 1) {
      problems.add(`chapter: ${chapter} is not used, because it is too long together with the heading.`);
    }
    for (const one of parts) used.add(one);
    const tags = [...block.context.tags];
    for (const topic of topics) {
      if (tags.some((tag) => same(tag, topic))) continue;
      if (tags.length < MAX_NOTE_TAGS) tags.push(topic);
      else problems.add(`Only the first ${MAX_NOTE_TAGS} tags are used, so ${topic} is not one.`);
    }
    placed.push({
      ...block,
      context: { ...block.context, tags, ...(parts.length && { chapter: parts.join(", ") }) },
    });
  }
  for (const one of used) named.add(one);
  for (const one of tagged) named.add(one.words);
  return placed;
}

/** Markdown often needs an empty line below a Quote. Across one, only what can belong to nothing else counts. */
function readBelowQuote(lines: string[], at: number) {
  const next = readOpen(lines, at, true);
  if (next || !isBlank(lines[at] ?? "x")) return next;
  const apart = readOpen(lines, at + 1, true);
  return apart?.entries.every(({ id }) => id && QUOTE_ONLY.has(id)) ? apart : null;
}
const QUOTE_ONLY = new Set<string>(["page", "speaker", "note", "url"]);

/** Enough to see what a file did wrong. */
const MOST_REMARKS = 200;

const isTitle = (line: string) =>
  line.trim().length <= MAX_TITLE && !QUOTE.test(line) && !codeMark(line) && !isRule(line);

const detailsOf = ({ work, also, tags, chapter, page, speaker, date }: Context) => ({
  work: isUsed(work) ? work : null,
  also,
  tags,
  chapter,
  page,
  speaker,
  date,
});

/** Add the heading unless the text already starts with it. */
const headed = (heading: string, text: string) =>
  same(text.split("\n")[0]!.replace(/^\s*#+\s*/, ""), heading) ? text : join(heading, text);

function notesOf({ heading, blocks, line }: Section, pending: Pending, lines: string[]): ReadNote[] {
  const kindOf = (block: Block) => (block.isQuote ? "quote" : (block.context.kind ?? "thought"));
  // The heading and address go to words of the reader's own, because a Quote holds only its source's.
  const lead = Math.max(
    0,
    blocks.findIndex((block) => kindOf(block) !== "quote"),
  );
  return blocks.map((block, index) => {
    const isLead = index === lead;
    const url = block.own.url ?? (isLead ? pending.url : null);
    const note = join(index === 0 ? pending.note : "", block.own.note);
    let kind: NoteKind = kindOf(block);
    // Words with an address and no other kind are a Link.
    if (url && !block.isQuote && block.context.kind === null) kind = "link";
    const from = isLead && index === 0 && heading ? line : block.from;
    return {
      ...detailsOf(block.context),
      // “by: Frank Herbert” right under a Quote says whose words they are.
      ...(block.isQuote && !block.context.speaker && !isUsed(block.context.work)
        ? { speaker: block.context.work.author.slice(0, 200) }
        : {}),
      kind,
      text: isLead && kind !== "quote" ? headed(heading, block.text) : block.text,
      commentary: isLead && kind === "quote" ? join(heading, note) : note,
      url,
      heading,
      line: from + 1,
      original: lines
        .slice(from, block.to + 1)
        .join("\n")
        .trim(),
    };
  });
}

/** A part with nothing but fields can still hold a Note: an address, or a comment. */
function leftover(
  { heading, line }: Section,
  pending: Pending,
  context: Context,
  lines: string[],
  end: number,
): ReadNote {
  const isLink = pending.url !== null;
  return {
    ...detailsOf(context),
    kind: isLink ? "link" : (context.kind ?? "thought"),
    text: isLink ? heading : headed(heading, pending.note),
    commentary: isLink ? pending.note : "",
    url: pending.url,
    heading,
    line: line + 1,
    original: lines.slice(line, end).join("\n").trim(),
  };
}

/** `Dune by Frank Herbert` as a title and an author. The last “by” counts, because a title can hold one too. */
export function splitBy(name: string): { title: string; author: string } | null {
  const parts = /^(.+)\s+by\s+(.+)$/i.exec(name);
  return parts ? { title: parts[1]!.trim(), author: parts[2]!.trim() } : null;
}
