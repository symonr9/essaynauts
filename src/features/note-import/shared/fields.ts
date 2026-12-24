import { calendarDate, cleanIsbn, cleanTag, isIsbn, MAX_TAG } from "@/features/library/shared/library";
import type { Medium } from "@/features/library/shared/media";
import { isWebAddress, KINDS, type NoteKind } from "@/features/notes/shared/notes";

/** What a file says about a work. The library decides later which work it is. */
export interface WorkRef {
  /** Null when the file did not say what kind of work it is. */
  medium: Medium | null;
  name: string;
  author: string;
  isbn: string | null;
  year: number | null;
}

export type FieldId =
  | "work"
  | "author"
  | "isbn"
  | "year"
  | "also"
  | "type"
  | "tags"
  | "chapter"
  | "page"
  | "speaker"
  | "note"
  | "url"
  | "date"
  | "title";

const NAMES: Record<string, { id: FieldId; medium?: Medium }> = {
  book: { id: "work", medium: "book" },
  movie: { id: "work", medium: "film" },
  film: { id: "work", medium: "film" },
  show: { id: "work", medium: "show" },
  tvshow: { id: "work", medium: "show" },
  game: { id: "work", medium: "game" },
  article: { id: "work", medium: "article" },
  source: { id: "work" },
  author: { id: "author" },
  by: { id: "author" },
  director: { id: "author" },
  creator: { id: "author" },
  developer: { id: "author" },
  writer: { id: "author" },
  isbn: { id: "isbn" },
  year: { id: "year" },
  also: { id: "also" },
  related: { id: "also" },
  type: { id: "type" },
  kind: { id: "type" },
  tags: { id: "tags" },
  tag: { id: "tags" },
  chapter: { id: "chapter" },
  page: { id: "page" },
  speaker: { id: "speaker" },
  attribution: { id: "speaker" },
  note: { id: "note" },
  commentary: { id: "note" },
  url: { id: "url" },
  link: { id: "url" },
  date: { id: "date" },
  happened: { id: "date" },
  title: { id: "title" },
};

/** Names ignore case, spaces, hyphens and underscores. */
const findName = (name: string) => {
  const key = name.toLowerCase().replace(/[\s_-]/g, "");
  return Object.hasOwn(NAMES, key) ? NAMES[key]! : null;
};

/** One field as it was written. An unknown name has no ID. */
export interface Entry {
  id: FieldId | null;
  medium: Medium | null;
  label: string;
  values: string[];
  isList: boolean;
  /** Nothing followed the colon, so a list may come on the next lines. */
  isOpen: boolean;
  /** It is a heading such as “Chapter 3”, and not a line with a field. */
  isHeading?: boolean;
}

/** `**Book:** Dune` and `**Book**: Dune` are fields too, because notes apps like bold labels. */
const plainLabel = (line: string) => line.replace(/^(\*\*|__)([^*_:]+)(?::\1|\1:)\s*/, "$2: ");
const FIELD = /^([\p{L}][\p{L}\p{N} _-]{0,39}?)\s*:(?:\s+(.*))?$/u;
/** A known field may leave out the space, as in `book:Dune`. Anything else could be an address or a time. */
const TIGHT = /^([\p{L}][\p{L} _-]{0,39}?)\s*:(.*)$/u;
const ITEM = /^\s*[-*•–]\s+(.*)$/;
const COMMENT = /^\s*#(?:\s|$)/;
/** iPhone Notes can turn three hyphens into one long dash. */
export const isFence = (line: string) => /^\s*(?:-{3,}|-*[—–][-—–]*)\s*$/.test(line);

const unquote = (value: string) => {
  const text = value.trim();
  return /^(?:"[^"]*"|'[^']*'|“[^”]*”)$/.test(text) ? text.slice(1, -1).trim() : text;
};

/** Split at commas that are outside quotation marks. */
const splitCommas = (value: string) =>
  (value.match(/(?:"[^"]*"|'[^']*'(?=\s*(?:,|$))|[^,])+/g) ?? []).map(unquote).filter(Boolean);

const WIKI = /^\[\[([^[\]]+)\]\]$/;
/** `[[Folder/Dune|the novel]]` links to a page called Dune. */
export const unlink = (value: string) => {
  const link = WIKI.exec(value.trim());
  return link ? link[1]!.split("|")[0]!.split("#")[0]!.split("/").at(-1)!.trim() : value.trim();
};

function readValue(raw: string): { values: string[]; isList: boolean } {
  const text = raw.trim();
  const links = text.match(/\[\[[^[\]]+\]\]/g);
  // Several links side by side are a list, even without brackets around them.
  if (links && links.length > 1 && !text.replace(/\[\[[^[\]]+\]\]/g, "").replace(/[\s,[\]]/g, "")) {
    return { values: links.map(unlink), isList: true };
  }
  if (/^\[(?!\[).*\]$/.test(text)) {
    return { values: splitCommas(text.slice(1, -1)).map(unlink), isList: true };
  }
  const value = unlink(unquote(text));
  return { values: value ? [value] : [], isList: false };
}

function readLine(line: string, knownOnly: boolean): Entry | null {
  const text = plainLabel(line.trimEnd());
  const parts = FIELD.exec(text) ?? TIGHT.exec(text);
  if (!parts) return null;
  const label = parts[1]!;
  const known = findName(label);
  if (!known && (knownOnly || !FIELD.test(text))) return null;
  const value = parts[2] ?? "";
  return {
    id: known?.id ?? null,
    medium: known?.medium ?? null,
    label,
    ...readValue(value),
    isOpen: !value.trim(),
  };
}

/** Add `- item` to the list above it. False when the line is not part of one. */
function addItem(line: string, last: Entry | undefined): boolean {
  const item = ITEM.exec(line);
  if (!item || !last?.isOpen) return false;
  last.isList = true;
  const value = unlink(unquote(item[1]!));
  if (value) last.values.push(value);
  return true;
}

interface Group {
  entries: Entry[];
  /** The first line after the fields. */
  next: number;
}

/** Longer than any real header, so a dash in a long file is not taken for the start of one. */
const MAX_HEADER = 300;

/** Fields between two dashes. Null when the lines between them are not fields. */
export function readFenced(lines: string[], at: number, needsKnown: boolean): Group | null {
  if (at >= lines.length || !isFence(lines[at]!)) return null;
  const entries: Entry[] = [];
  for (let index = at + 1; index < lines.length && index <= at + MAX_HEADER; index++) {
    const line = lines[index]!;
    if (isFence(line)) {
      const isHeader = needsKnown ? entries.some((entry) => entry.id) : entries.length > 0;
      return isHeader ? { entries, next: index + 1 } : null;
    }
    // Below a title, two dash lines can be rules around a heading. Only a real header has comments.
    if (needsKnown && /^ {0,3}#{1,6}[ \t]/.test(line)) return null;
    if (!line.trim() || COMMENT.test(line)) continue;
    const last = entries.at(-1);
    const entry = /^\s/.test(line) ? null : readLine(line, false);
    if (entry) {
      // `note: |` and `note: >` say that the text follows on the next lines.
      if (/^[|>][+-]?$/.test(entry.values[0] ?? "")) entry.values = [];
      entries.push(entry);
      continue;
    }
    if (addItem(line, last)) continue;
    if (last && /^\s/.test(line)) {
      last.values = [[...last.values, line.trim()].join(" ")];
    } else return null;
  }
  return null;
}

/** Whether a field can be used as it was written. */
const isUsable = (entry: Entry) => {
  if (!entry.id || !entry.values.length) return false;
  // Not a kind of Note, but the reader of the file has to know.
  if (isEssay([entry])) return true;
  const problems: string[] = [];
  applyFields(EMPTY_CONTEXT, [entry], problems);
  return !problems.length;
};

/**
 * Fields without dashes. They end at the first empty line, or after the last field that can be used, because a line
 * such as “Jessica: You must go.” may belong to the text. A name nobody knows counts only between fields that do.
 */
export function readOpen(lines: string[], at: number, knownOnly = false): Group | null {
  if (at >= lines.length || !readLine(lines[at]!, true)) return null;
  const entries: Entry[] = [];
  let kept = 0;
  let next = at;
  for (let index = at; index < lines.length && index < at + MAX_HEADER; index++) {
    const line = lines[index]!;
    if (!line.trim()) break;
    if (!addItem(line, entries.at(-1))) {
      const entry = readLine(line, knownOnly);
      if (!entry) break;
      entries.push(entry);
    }
    const last = entries.at(-1)!;
    // An empty field at the end of a filled-in template says nothing.
    const isBlank = last.id && last.isOpen && kept > 0 && !lines[index + 1]?.trim();
    // The end of a list is enough, because each item before it was looked at already.
    if (isBlank || isUsable({ ...last, values: last.values.slice(-2) })) {
      kept = entries.length;
      next = index + 1;
    } else if (!kept && !(last.id && last.isOpen)) break;
  }
  return kept ? { entries: entries.slice(0, kept), next } : null;
}

const NUMBER_WORD =
  "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?)";
/** “Chapter 3”, “Chapter 3 The test” and “Chapter IV: Sand”. “Chapter I loved most” names a Note. */
const CHAPTER = new RegExp(
  `^(chapter)\\s+(\\d+(?:$|[\\s\\-–—:.,].*)|(?:[ivxlc]+|${NUMBER_WORD})(?:$|\\s*[-–—:.,].*))$`,
  "i",
);
const PAGE = /^(page)\s+(\d+(?:\s*[-–]\s*\d+)?)$/i;

/** A heading that sets a field instead of starting a Note, such as `Book: Emma` or `Chapter 3`. */
export function readHeadingField(heading: string): Entry | null {
  const numbered = CHAPTER.exec(heading) ?? PAGE.exec(heading);
  if (numbered) {
    const { id } = findName(numbered[1]!)!;
    const values = [numbered[2]!.trim()];
    return { id, medium: null, label: numbered[1]!, values, isList: false, isOpen: false, isHeading: true };
  }
  const entry = readLine(heading, true);
  // “Note: buy milk”, “Title: ideas” and “By: the river” read like the name of a Note.
  if (!entry || entry.id === "note" || entry.id === "title" || /^by$/i.test(entry.label)) return null;
  // So does “Date: at the lake”, because it holds no date.
  return isUsable(entry) ? { ...entry, isHeading: true } : null;
}

/** What the fields say at one place in a file. */
export interface Context {
  work: WorkRef;
  also: WorkRef[];
  kind: NoteKind | null;
  tags: string[];
  chapter: string;
  /** Whether a heading gave the chapter. */
  isHeadingChapter: boolean;
  page: string;
  speaker: string;
  date: string | null;
  /** These belong to the next Note only. */
  note: string;
  url: string | null;
  title: string;
}

const NO_WORK: WorkRef = { medium: null, name: "", author: "", isbn: null, year: null };
export const EMPTY_CONTEXT: Context = {
  work: NO_WORK,
  also: [],
  kind: null,
  tags: [],
  chapter: "",
  isHeadingChapter: false,
  page: "",
  speaker: "",
  date: null,
  note: "",
  url: null,
  title: "",
};

const MAX_SHORT = 200;
const MAX_NAME = 500;
const MAX_AUTHOR = 300;
const MAX_ADDRESS = 2000;
export const MAX_ALSO = 50;
export const MAX_NOTE_TAGS = 50;

export const unusedAddress = (url: string) => `url: ${url} is not used, because a Note has one address.`;

/**
 * Put a group of fields on top of what is already known. The closest value wins, and tags add up. A new work clears
 * what described the one before it, and a new chapter clears the page.
 */
export function applyFields(before: Context, entries: Entry[], problems: string[]): Context {
  const next: Context = { ...before };
  const usable = entries.filter((entry) => entry.values.length);
  const works = usable.filter(({ id }) => id === "work");
  const refuse = (entry: Entry, why: string) =>
    void problems.push(`${entry.label}: ${entry.values.join(", ")} ${why}`);
  const short = (entry: Entry, max = MAX_SHORT) => {
    const value = entry.values.join(", ");
    if (value.length <= max) return value;
    refuse(entry, "is too long.");
    return null;
  };
  const setAddress = (entry: Entry, value: string) => {
    if (!isWebAddress(value)) refuse(entry, "is not a web address.");
    else if (value.length > MAX_ADDRESS) refuse(entry, "is too long.");
    else {
      if (next.url && next.url !== value) problems.push(unusedAddress(next.url));
      next.url = value;
    }
  };
  let isFull = false;
  const addAlso = (refs: WorkRef[], fromNone = false) => {
    const known = fromNone ? [] : next.also;
    if (known.length + refs.length > MAX_ALSO && !isFull) {
      problems.push(`Only the first ${MAX_ALSO} related works are used.`);
      isFull = true;
    }
    next.also = [...known, ...refs.slice(0, MAX_ALSO - known.length)];
  };
  let isWorkSet = false;
  let hasManyTags = false;
  let isAlsoSet = false;
  for (const entry of works) {
    const [name, ...others] = entry.values as [string, ...string[]];
    // Web clippings keep their address in `source`.
    if (!entry.medium && isWebAddress(name)) {
      setAddress(entry, name);
      continue;
    }
    const good = [name, ...others].filter((one) => one.length <= MAX_NAME);
    if (good.length < entry.values.length) refuse(entry, "is too long.");
    const refs = good.map((one) => ({ ...NO_WORK, medium: entry.medium, name: one }));
    if (!refs.length) continue;
    if (!isWorkSet) {
      next.work = refs.shift()!;
      next.chapter = "";
      next.page = "";
      // Other works named beside the old one do not follow the new one.
      next.also = [];
      isWorkSet = true;
    }
    addAlso(refs);
  }
  // A chapter comes before its page, whichever order the file has them in.
  const rest = usable.filter(({ id }) => id !== "work");
  for (const entry of rest.filter(({ id }) => id === "chapter")) {
    const value = short(entry);
    if (value === null) continue;
    next.chapter = value;
    next.isHeadingChapter = entry.isHeading === true;
    next.page = "";
  }
  for (const entry of rest) {
    const [value] = entry.values as [string];
    switch (entry.id) {
      case "author": {
        const author = short(entry, MAX_AUTHOR);
        if (author !== null) next.work = { ...next.work, author };
        break;
      }
      case "isbn": {
        const isbn = cleanIsbn(value);
        if (isIsbn(isbn)) next.work = { ...next.work, isbn };
        else refuse(entry, "is not an ISBN with 10 or 13 digits.");
        break;
      }
      case "year":
        if (/^\d{1,4}$/.test(value)) next.work = { ...next.work, year: Number(value) };
        else refuse(entry, "is not a year.");
        break;
      case "also": {
        const refs = entry.values
          .filter((name) => name.length <= MAX_NAME)
          .map((name) => ({ ...NO_WORK, name }));
        if (refs.length < entry.values.length) refuse(entry, "is too long.");
        // The closest list wins, and one place can fill it with several lines.
        addAlso(refs, !isAlsoSet && !isWorkSet);
        isAlsoSet = true;
        break;
      }
      case "type": {
        const kind = value.toLowerCase();
        const found = KINDS.find((one) => one.value === kind);
        if (found) next.kind = found.value;
        else refuse(entry, "is not a kind of Note.");
        break;
      }
      case "tags": {
        const known = new Set(next.tags.map((name) => name.toLowerCase()));
        const added: string[] = [];
        for (const written of entry.isList ? entry.values : splitCommas(value)) {
          const name = cleanTag(written.replace(/^#/, ""));
          if (!name || known.has(name.toLowerCase())) continue;
          if (name.length > MAX_TAG) {
            problems.push(`The tag ${name} is longer than ${MAX_TAG} characters.`);
            continue;
          }
          if (known.size >= MAX_NOTE_TAGS) {
            if (!hasManyTags) problems.push(`Only the first ${MAX_NOTE_TAGS} tags are used.`);
            hasManyTags = true;
            break;
          }
          known.add(name.toLowerCase());
          added.push(name);
        }
        next.tags = [...next.tags, ...added];
        break;
      }
      case "page":
        next.page = short(entry) ?? next.page;
        break;
      case "speaker":
        next.speaker = short(entry) ?? next.speaker;
        break;
      case "note":
        next.note = [next.note, ...entry.values].filter(Boolean).join("\n");
        break;
      case "url":
        setAddress(entry, value);
        break;
      case "date":
        if (calendarDate.safeParse(value).success) next.date = value;
        else refuse(entry, "is not a date such as 2026-12-23.");
        break;
      case "title":
        next.title = entry.values.join(", ");
        break;
    }
  }
  return next;
}

/** Whether the whole file asks to be an essay. */
export const isEssay = (entries: Entry[]) =>
  entries.some(({ id, values }) => id === "type" && values[0]?.toLowerCase() === "essay");
