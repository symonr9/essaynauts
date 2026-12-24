import { z } from "zod";
import { cleanTag, MAX_TAG, tagKey } from "@/features/library/shared/library";
import { MEDIA } from "@/features/library/shared/media";

/** How the reader writes, and how much a model may suggest. */
export const sortRules = z.strictObject({
  /** What a heading below another one is. */
  lowerHeading: z.enum(["tag", "chapter"]).default("tag"),
  /** What a short line above a passage is, such as “To her”. */
  label: z.enum(["comment", "thought"]).default("comment"),
  /** Tags the model may suggest for one Note, from what the Note says. */
  topics: z.number().int().min(0).max(5).default(2),
  /** Suggest only tags that the library has already. */
  knownTagsOnly: z.boolean().default(false),
  /** Suggest corrections of scanning mistakes. */
  repairs: z.boolean().default(true),
  /** Suggest leaving out lines that belong to nothing else. */
  leaveOut: z.boolean().default(true),
});
export type SortRules = z.infer<typeof sortRules>;
export const DEFAULT_RULES: SortRules = sortRules.parse({});

export interface SortInput {
  file: string;
  known: { works: { title: string; author: string; medium: string }[]; tags: string[] };
  rules: SortRules;
  lines: string[];
}

/** Lines count from 1, as in the request. */
const line = z.number().int().min(1).max(1_000_000);
const words = (most: number) => z.string().min(1).max(most);
const named = z.strictObject({ line, text: words(300) });

/**
 * What a model must send back. It holds places and names, never the words of a Note, so the app copies those from the
 * file. The shape is in docs/ai.
 */
export const sorting = z.strictObject({
  version: z.literal(1),
  works: z.array(z.strictObject({ title: named, author: named.nullable(), medium: z.enum(MEDIA) })).max(50),
  headings: z.array(z.strictObject({ line, role: z.enum(["work", "chapter", "tag", "ignored"]) })).max(2000),
  notes: z
    .array(
      z.strictObject({
        kind: z.enum(["quote", "thought"]),
        start: line,
        end: line,
        /** The line that names its work. */
        work: line.nullable(),
        chapter: line.nullable(),
        /** Headings that are tags. */
        headingTags: z.array(line).max(5),
        /** Tags that no line names. */
        topics: z.array(words(MAX_TAG)).max(5),
        /** Lines that say something about a Quote and are not in it. */
        comment: z.array(line).max(5),
        /** Whoever said it, unless that is the author. */
        speaker: named.nullable(),
        flags: z.array(z.enum(["several_paragraphs", "cut_off", "check_speaker", "check_kind"])).max(4),
        why: z.string().max(300),
      }),
    )
    .max(2000),
  leftOut: z
    .array(z.strictObject({ start: line, end: line, reason: z.enum(["divider", "repeated", "unrelated"]) }))
    .max(500),
  /** Lines that a scan broke, where the sentence goes on in the next one. */
  joins: z.array(line).max(5000),
  repairs: z
    .array(z.strictObject({ line, from: words(60), to: z.string().max(60), sure: z.boolean() }))
    .max(2000),
});
export type Sorting = z.infer<typeof sorting>;
export type SortedNote = Sorting["notes"][number];

const isBlank = (text: string) => !text.trim();
/** A line with letters or numbers says something. Any other one only divides. */
const isDivider = (text: string) => !/[\p{L}\p{N}]/u.test(text);
export const headingWords = (text: string) =>
  text
    .replace(/^\s*#{1,6}\s*/, "")
    .replace(/\s+#+\s*$/, "")
    .trim();
/** Enough to act on. After these, looking further is wasted. */
const MOST_FAULTS = 20;

/**
 * Everything that is wrong with a reply, in words a model can act on. Empty when it can be used. A reply that passes
 * can still be a bad reading, so the reader reviews it.
 */
export function faultsOf(
  lines: string[],
  reply: Sorting,
  { rules, known }: Pick<SortInput, "rules" | "known">,
) {
  const faults: string[] = [];
  const say = (fault: string) => {
    if (faults.length < MOST_FAULTS) faults.push(fault);
  };
  const isFull = () => faults.length >= MOST_FAULTS;
  const at = (number: number) => lines[number - 1] ?? "";
  const exists = (number: number, what: string) => {
    if (!isBlank(at(number))) return true;
    say(`${what} is line ${number}, which is empty or does not exist.`);
    return false;
  };
  /** A line that is in a Note, a comment or nothing. It has one use. */
  const taken = new Map<number, string>();
  const take = (number: number, what: string) => {
    const before = taken.get(number);
    if (before) say(`Line ${number} is ${before} and also ${what}.`);
    else taken.set(number, what);
  };
  /** A line that names something can name it for many Notes. */
  const naming = new Set<number>();
  const names = ({ line: number, text }: { line: number; text: string }, what: string) => {
    if (exists(number, what) && !at(number).includes(text))
      say(`${what} “${text}” is not on line ${number}.`);
    if (isDivider(text)) say(`${what} on line ${number} has no words.`);
  };

  const works = new Set<number>();
  for (const { title, author } of reply.works) {
    names(title, "The title");
    naming.add(title.line);
    works.add(title.line);
    if (!author) continue;
    names(author, "The author");
    naming.add(author.line);
  }
  const roles = new Map<number, string>();
  for (const { line: number, role } of reply.headings) {
    if (roles.has(number)) say(`Line ${number} is a heading twice.`);
    if (exists(number, "A heading")) naming.add(number);
    if (headingWords(at(number)).length > 300) say(`Line ${number} is too long for a heading.`);
    roles.set(number, role);
  }

  const dropped = new Set<number>();
  for (const { start, end, reason } of reply.leftOut) {
    if (isFull()) return faults;
    if (end < start || end > lines.length) {
      say(`Lines ${start} to ${end} cannot be left out, because there are no such lines.`);
      continue;
    }
    for (let number = start; number <= end; number++) {
      if (isBlank(at(number))) continue;
      take(number, "left out");
      dropped.add(number);
      const text = at(number).trim();
      if (reason === "divider" && !isDivider(text)) say(`Line ${number} has words, so it is no divider.`);
      if (reason === "repeated" && !near(lines, number).some((other) => other.includes(text))) {
        say(`Line ${number} is not repeated in the line above or below it.`);
      }
      if (reason === "unrelated" && !rules.leaveOut) {
        say(`Line ${number} has to stay, because the reader does not want lines left out.`);
      }
    }
  }

  const inside = new Map<number, number>();
  const tagNames = new Set(known.tags.map(tagKey));
  let last = 0;
  for (const note of reply.notes) {
    if (isFull()) return faults;
    const { start, end } = note;
    const what = `the Note on lines ${start} to ${end}`;
    if (end < start || end > lines.length) {
      say(`There is no Note on lines ${start} to ${end}.`);
      continue;
    }
    if (start <= last) say(`Notes have to be in the order of the file, and ${what} is not.`);
    last = Math.max(last, end);
    if (isBlank(at(start)) || isBlank(at(end)) || dropped.has(start) || dropped.has(end)) {
      say(`${what} has to start and end with a line of its own.`);
    }
    for (let number = start; number <= end; number++) {
      if (isBlank(at(number)) || dropped.has(number)) continue;
      take(number, `in ${what}`);
      inside.set(number, end);
    }
    for (const number of note.comment) if (exists(number, "A comment")) take(number, `a comment on ${what}`);
    if (note.comment.length && note.kind !== "quote") say(`${what} is a thought, so it has no comment.`);
    if (note.speaker) {
      if (note.kind !== "quote") say(`${what} is a thought, so it has no speaker.`);
      names(note.speaker, "The speaker");
    }
    if (note.work !== null && !works.has(note.work)) say(`Line ${note.work} names no work for ${what}.`);
    if (note.work !== null && note.work > start) say(`${what} is above its work.`);
    for (const [number, role] of [
      ...(note.chapter === null ? [] : [[note.chapter, "chapter"] as const]),
      ...note.headingTags.map((tag) => [tag, "tag"] as const),
    ]) {
      if (roles.get(number) !== role) say(`Line ${number} is not a heading with the role ${role}.`);
      if (number > start) say(`${what} is above its heading on line ${number}.`);
    }
    const topics = note.topics.map(tagKey);
    if (topics.length > rules.topics) say(`${what} has more than ${rules.topics} topics.`);
    if (new Set(topics).size < topics.length || topics.some((topic) => !topic)) {
      say(`${what} has an empty topic or the same one twice.`);
    }
    for (const topic of topics) {
      if (rules.knownTagsOnly && !tagNames.has(topic))
        say(`The topic “${topic}” is not one of the known tags.`);
      if (note.headingTags.some((number) => tagKey(headingWords(at(number))) === topic)) {
        say(`The topic “${topic}” is a heading tag of ${what} already.`);
      }
    }
  }
  // A line such as “-Ada Example” only names the speaker. One inside a Note can do both.
  for (const { speaker } of reply.notes) if (speaker && !taken.has(speaker.line)) naming.add(speaker.line);
  for (const number of naming) {
    if (taken.has(number)) say(`Line ${number} names something, so it cannot be ${taken.get(number)}.`);
  }
  for (let index = 0; index < lines.length && !isFull(); index++) {
    if (isBlank(lines[index]!) || taken.has(index + 1) || naming.has(index + 1)) continue;
    say(`Line ${index + 1} is in no Note, comment or heading and is not left out.`);
  }

  for (const number of reply.joins) {
    const end = inside.get(number);
    if (end === undefined || number >= end)
      say(`Line ${number} cannot be joined to a next line of its Note.`);
  }
  if (reply.repairs.length && !rules.repairs) say("The reader does not want repairs.");
  const spots = new Map<number, [number, number][]>();
  for (const { line: number, from, to } of reply.repairs) {
    if (isFull()) return faults;
    const found = at(number).indexOf(from);
    if (found < 0 || at(number).indexOf(from, found + 1) >= 0) {
      say(`“${from}” has to be on line ${number} exactly once.`);
      continue;
    }
    if (!inside.has(number)) say(`Line ${number} is in no Note, so it needs no repair.`);
    if (!isSmall(from, to)) say(`Changing “${from}” to “${to}” on line ${number} is more than a repair.`);
    const others = spots.get(number) ?? [];
    if (others.some(([start, end]) => found < end && start < found + from.length)) {
      say(`Two repairs on line ${number} touch the same words.`);
    }
    spots.set(number, [...others, [found, found + from.length]]);
  }
  return faults;
}
const near = (lines: string[], number: number) => [lines[number - 2] ?? "", lines[number] ?? ""];

/**
 * Whether a change only mends how words were scanned. Words may be joined, parted or mended by a letter or two. None may
 * come or go, except a number that was printed as a footnote. This cannot see that “now” should not become “not”, so
 * the reader decides on each repair.
 */
export function isSmall(from: string, to: string): boolean {
  if (from === to) return false;
  const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const after = wordsIn(to);
  // A hyphen from the end of a line can stand in a word that has a wrong letter too.
  const whole = wordsIn(from.replace(/(\p{L})-(?=\p{L})/gu, "$1"));
  const before = whole.length === after.length ? whole : wordsIn(from);
  if (before.join("") === after.join("")) return true;
  const kept = before.filter(
    (word, index) => !(/^\d{1,3}$/.test(word) && !after.includes(word) && index > 0),
  );
  const old = after.length === before.length ? before : kept;
  if (old.length !== after.length) return false;
  return old.every((word, index) => {
    const next = after[index]!;
    if (word === next) return true;
    // A footnote number can stick to another number. A different number is another fact.
    if (/^\d+$/.test(word) && /^\d+$/.test(next)) return word.startsWith(next);
    // “I0” is a scanned “10”.
    if (/^\d+$/.test(next)) return word.replace(/[il]/g, "1").replace(/o/g, "0") === next;
    return distance(word, next) <= (word.length > 3 ? 2 : 1);
  });
}
/** How many letters differ. Both words are short. */
function distance(one: string, other: string): number {
  let row = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let i = 1; i <= one.length; i++) {
    const next = [i];
    for (let j = 1; j <= other.length; j++) {
      next.push(Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (one[i - 1] === other[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[other.length]!;
}

export interface Made {
  kind: "quote" | "thought";
  /** Word for word from the file. */
  text: string;
  /** With every suggested repair. */
  repaired: string;
  comment: string;
  work: { title: string; author: string; medium: string } | null;
  chapter: string;
  /** From headings. */
  tags: string[];
  /** Suggested by the model. */
  topics: string[];
  speaker: string;
  flags: SortedNote["flags"];
  why: string;
  lines: [number, number];
}

/** Make the Notes that a reply without faults describes. Every word of them is copied from the file. */
export function makeNotes(lines: string[], reply: Sorting): Made[] {
  const at = (number: number) => lines[number - 1]!;
  const works = new Map(reply.works.map((work) => [work.title.line, work]));
  const joins = new Set(reply.joins);
  const dropped = new Set<number>();
  for (const { start, end } of reply.leftOut)
    for (let number = start; number <= end; number++) dropped.add(number);
  const repairs = Map.groupBy(reply.repairs, (repair) => repair.line);
  const mend = (number: number) =>
    // From the end, so that the places of the others stay right.
    (repairs.get(number) ?? [])
      .map((repair) => ({ ...repair, place: at(number).indexOf(repair.from) }))
      .sort((a, b) => b.place - a.place)
      .reduce(
        (text, { from, to, place }) => text.slice(0, place) + to + text.slice(place + from.length),
        at(number),
      );
  return reply.notes.map((note) => {
    const write = (read: (number: number) => string) => {
      let text = "";
      let before = 0;
      let isJoined = false;
      for (let number = note.start; number <= note.end; number++) {
        if (dropped.has(number)) {
          isJoined ||= joins.has(before);
          continue;
        }
        const words = note.kind === "quote" ? read(number).replace(/^ {0,3}> ?/, "") : read(number);
        text += (before === 0 ? "" : isJoined || joins.has(before) ? " " : "\n") + words.trim();
        before = number;
        isJoined = false;
      }
      return text;
    };
    const work = note.work === null ? undefined : works.get(note.work);
    return {
      kind: note.kind,
      text: write(at),
      repaired: write(mend),
      comment: note.comment.map((number) => at(number).trim()).join("\n"),
      work: work ? { title: work.title.text, author: work.author?.text ?? "", medium: work.medium } : null,
      chapter: note.chapter === null ? "" : headingWords(at(note.chapter)),
      tags: note.headingTags.map((number) => cleanTag(headingWords(at(number)))),
      topics: note.topics.map(cleanTag),
      speaker: note.speaker?.text ?? "",
      flags: note.flags,
      why: note.why,
      lines: [note.start, note.end],
    };
  });
}
