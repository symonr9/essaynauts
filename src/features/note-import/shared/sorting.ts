import { z } from "zod";
import { cleanTag, MAX_TAG, tagKey } from "@/features/library/shared/library";
import { MEDIA } from "@/features/library/shared/media";
import { bulletOf } from "./bullets";
import { creditOf, isPerson, onlyWords, passageOf, withoutMarks } from "./marks";
import { labelOf, withoutQuoteLabel } from "./labels";
import { isSmall } from "./repairs";

/** The most tags a model may suggest for one Note. */
export const MOST_TOPICS = 10;

/** How the reader writes, and how much a model may suggest. */
export const sortRules = z.strictObject({
  /** What a heading below another one is. */
  lowerHeading: z.enum(["tag", "chapter", "context"]).default("tag"),
  /** What a short line above a passage is, such as “To her”. */
  label: z.enum(["comment", "thought"]).default("comment"),
  /** What a list is: a Note for each bullet with the ones below it, or one Note. */
  bullets: z.enum(["each", "together"]).default("each"),
  /** What a passage is when nothing marks whose words it holds. */
  unclear: z.enum(["sound", "quote", "thought"]).default("sound"),
  /** Tags the model may suggest for one Note, from what the Note says. */
  topics: z.number().int().min(0).max(MOST_TOPICS).default(5),
  /** Suggest only tags that the library has already. */
  knownTagsOnly: z.boolean().default(false),
  /** Suggest corrections of scanning mistakes. */
  repairs: z.boolean().default(true),
  /** Suggest leaving out lines that belong to nothing else. */
  leaveOut: z.boolean().default(true),
  /** Up to this many smaller bullets stay with the one above them, as long as they have few words together. */
  nested: z.number().int().min(0).max(20).default(3),
  nestedWords: z.number().int().min(10).max(1000).default(60),
  /** What else the reader says about how they write, in their own words. */
  wishes: z.string().trim().max(500).default(""),
});
export type SortRules = z.infer<typeof sortRules>;
export const DEFAULT_RULES: SortRules = sortRules.parse({});

export interface SortInput {
  known: { works: { title: string; author: string; medium: string }[]; tags: string[] };
  rules: SortRules;
  lines: string[];
  /** Where each source begins, when the lines are from several. The app knows their names already. */
  sources?: {
    from: number;
    title: string;
    person: string;
    show: string;
    /** What the reader said that passages without a mark are. */
    unmarked?: "quote" | "thought";
  }[];
}

/** Lines count from 1, as in the request. */
const line = z.number().int().min(1).max(1_000_000);
const words = (most: number) => z.string().min(1).max(most);
const named = z.strictObject({ line, text: words(300) });

/** What the reader should look at, or is asked about. */
export const NOTE_FLAGS = [
  "several_paragraphs",
  "cut_off",
  "check_speaker",
  "check_kind",
  "check_work",
  "check_parts",
] as const;

/**
 * What a model must send back. It holds places and names, never the words of a Note, so the app copies those from the
 * file. The shape is in docs/ai.
 */
export const sorting = z.strictObject({
  version: z.literal(2),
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
        /** Its chapter headings, from the outermost one. */
        chapters: z.array(line).max(3),
        /** Headings that are tags. */
        headingTags: z.array(line).max(5),
        /** Tags that no line names. */
        topics: z.array(words(MAX_TAG)).max(MOST_TOPICS),
        /** Lines that say something about a Quote and are not in it. */
        comment: z.array(line).max(5),
        /** Whoever said it, unless that is the author. */
        speaker: named.nullable(),
        /** The line above that this one belongs under, when it is a smaller bullet with a Note of its own. */
        under: line.nullable(),
        flags: z.array(z.enum(NOTE_FLAGS)).max(NOTE_FLAGS.length),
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
export const isDivider = (text: string) => !/[\p{L}\p{N}]/u.test(text);
/** The words of a heading, without its marks. Closing marks are counted by hand, so that a long line stays quick. */
export function headingWords(text: string): string {
  const inner = text.trim().replace(/^#{1,6}\s*/, "");
  let end = inner.length;
  while (inner[end - 1] === "#") end--;
  const words = (end === 0 || /\s/.test(inner[end - 1]!) ? inner.slice(0, end) : inner).trim();
  return withoutMarks(words).trim();
}
/** Without the empty lines around it. Counted by hand, so that many empty lines inside stay quick. */
function withoutEdges(text: string): string {
  let [start, end] = [0, text.length];
  while (text[start] === "\n") start++;
  while (end > start && text[end - 1] === "\n") end--;
  return text.slice(start, end);
}
/** Enough to act on. After these, looking further is wasted. */
const MOST_FAULTS = 20;
/** How many lines apart two lines can be and still belong together. */
const NEAR = 10;

/**
 * Everything that is wrong with a reply, for the model to act on. Empty when it can be used. It names lines and repeats
 * nothing from the reply, because words in the file could have shaped that. A reply that passes can still be a bad
 * reading, so the reader reviews it.
 */
export function faultsOf(
  lines: string[],
  reply: Sorting,
  { rules, known, sources = [] }: Pick<SortInput, "rules" | "known" | "sources">,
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
  /** Whether all of these lines are from one source. */
  const isOne = (...numbers: (number | null | undefined)[]) => {
    const real = numbers.filter((number) => number != null);
    const [first, last] = [Math.min(...real), Math.max(...real)];
    return !sources.some(({ from }) => from > first && from <= last);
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
  /** Titles and authors that stand inside the Quote they belong to. */
  const credits = new Set<number>();
  const names = ({ line: number, text }: { line: number; text: string }, what: string) => {
    if (exists(number, what) && !holds(at(number), text)) {
      say(`${what} for line ${number} does not stand on that line.`);
    }
    if (isDivider(text) || /^#/.test(text)) say(`${what} for line ${number} is no name.`);
    texts.set(number, [...(texts.get(number) ?? []), text]);
  };
  /** The names used from each line. */
  const texts = new Map<number, string[]>();

  const works = new Set<number>();
  /** The line of the author, by the line of the title. */
  const authors = new Map<number, number>();
  for (const { title, author } of reply.works) {
    names(title, "The title");
    if (works.has(title.line)) say(`Line ${title.line} is the title of two works.`);
    naming.add(title.line);
    works.add(title.line);
    if (!author) continue;
    names(author, "The author");
    authors.set(title.line, author.line);
    naming.add(author.line);
    if (!isOne(title.line, author.line)) say(`Lines ${title.line} and ${author.line} are from two sources.`);
  }
  const roles = new Map<number, string>();
  for (const { line: number, role } of reply.headings) {
    if (isFull()) return faults;
    if (roles.has(number)) say(`Line ${number} is a heading twice.`);
    if (exists(number, "A heading")) naming.add(number);
    const { length } = headingWords(at(number));
    if (length > 300) say(`Line ${number} is too long for a heading.`);
    if (role === "tag" && length > MAX_TAG) say(`Line ${number} is too long for a tag. Make it a chapter.`);
    if (role === "tag" && rules.lowerHeading === "chapter") {
      say(`Line ${number} has to be a chapter, because the reader wants no tags from headings.`);
    }
    if (role === "work" && !works.has(number)) say(`Line ${number} is a work heading and names no work.`);
    if (role === "ignored") {
      const isMarked = /^\s*#/.test(at(number));
      const isShort =
        length <= (isMarked ? 120 : 60) && (isMarked || !/[.!?]["”’]?$/.test(at(number).trim()));
      if (!isShort || !(isMarked || rules.leaveOut))
        say(`Line ${number} says something, so it cannot be ignored.`);
    }
    roles.set(number, role);
  }

  const dropped = new Set<number>();
  const repeated: number[] = [];
  if (reply.leftOut.reduce((sum, { start, end }) => sum + Math.max(0, end - start + 1), 0) > lines.length) {
    say("The lines in leftOut overlap or do not exist.");
    return faults;
  }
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
      if (reason === "repeated") repeated.push(number);
      if (reason === "unrelated" && !rules.leaveOut) {
        say(`Line ${number} has to stay, because the reader does not want lines left out.`);
      }
    }
  }

  for (const number of repeated) {
    const isTwin = (step: number) => {
      let other = number + step;
      for (let far = 0; far < NEAR && (isBlank(at(other)) || dropped.has(other)); far++) other += step;
      return isOne(number, other) && !dropped.has(other) && holds(at(other), at(number).trim());
    };
    if (!isTwin(-1) && !isTwin(1)) {
      say(`Line ${number} is not repeated in a line above or below it that stays.`);
    }
  }

  /** Lines that some Note belongs under. */
  const unders = new Set<number>();
  /** Works and headings that some Note uses. */
  const used = new Set<number>();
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
    for (const [index, number] of note.comment.entries()) {
      if (!exists(number, "A comment")) continue;
      take(number, `a comment on ${what}`);
      if (index > 0 && number <= note.comment[index - 1]!) say(`The comments on ${what} are not in order.`);
      const [from, to] = number < start ? [number + 1, start] : [end + 1, number];
      const isBeside = (other: number) =>
        isBlank(at(other)) ||
        dropped.has(other) ||
        note.comment.includes(other) ||
        note.speaker?.line === other ||
        (texts.has(other) && !roles.has(other));
      let other = from;
      while (other < to && to - from <= NEAR && isBeside(other)) other++;
      if (other < to) say(`Line ${number} is not beside ${what}, so it is no comment on it.`);
    }
    const uses = [
      ...[note.work, ...note.chapters, ...note.headingTags, ...note.comment],
      ...[note.speaker?.line, note.under],
    ];
    // The line above can be a Note of its own, and several can belong under it.
    if (note.under !== null && exists(note.under, `The line above ${what}`)) {
      if (note.under >= start) say(`${what} has to stand below line ${note.under}.`);
      if (roles.has(note.under)) say(`Line ${note.under} is a heading, so ${what} is not under it.`);
      unders.add(note.under);
    }
    if (!isOne(start, end, ...uses)) say(`${what} uses lines of more than one source.`);
    if (note.comment.length && note.kind !== "quote") say(`${what} is a thought, so it has no comment.`);
    if (rules.label === "thought" && note.comment.some((number) => number < start)) {
      say(`A line above ${what} has to be a thought and no comment, because the reader wants that.`);
    }
    if (note.speaker) {
      if (note.kind !== "quote") say(`${what} is a thought, so it has no speaker.`);
      names(note.speaker, "The speaker");
      if (PRONOUN.test(note.speaker.text)) say(`The speaker of ${what} is no name.`);
    }
    if (note.work !== null && !works.has(note.work)) say(`Line ${note.work} names no work for ${what}.`);
    // A credit below a Quote can name the work too.
    if (note.work !== null) {
      if (note.work > end + 2) say(`${what} is above its work.`);
      used.add(note.work);
      if (note.work >= start && note.work <= end) {
        for (const number of [note.work, authors.get(note.work) ?? note.work]) {
          if (number >= start && number <= end) credits.add(number);
        }
      }
    }
    if (note.chapters.some((number, index) => index > 0 && number <= note.chapters[index - 1]!)) {
      say(`The chapters of ${what} are not in order.`);
    }
    for (const [number, role] of [
      ...note.chapters.map((chapter) => [chapter, "chapter"] as const),
      ...note.headingTags.map((tag) => [tag, "tag"] as const),
    ]) {
      if (roles.get(number) !== role) say(`Line ${number} is not a heading with the role ${role}.`);
      if (number > start) say(`${what} is above its heading on line ${number}.`);
      used.add(number);
    }
    const topics = note.topics.map(tagKey);
    if (topics.length > rules.topics) say(`${what} has more than ${rules.topics} topics.`);
    if (new Set(topics).size < topics.length || topics.some((topic) => !topic)) {
      say(`${what} has an empty topic or the same one twice.`);
    }
    for (const topic of topics) {
      if (rules.knownTagsOnly && !tagNames.has(topic))
        say(`${what} has a topic that is not one of the known tags.`);
      if (note.headingTags.some((number) => tagKey(headingWords(at(number))) === topic)) {
        say(`${what} has a topic that is one of its heading tags already.`);
      }
    }
  }
  // A line such as “-Ada Example” only names the speaker. One inside a Note can do both.
  for (const { speaker } of reply.notes) if (speaker && !taken.has(speaker.line)) naming.add(speaker.line);
  for (const number of unders) {
    if (dropped.has(number)) say(`Line ${number} has Notes under it, so it cannot be left out.`);
    if (!taken.has(number)) naming.add(number);
  }
  for (const { title } of reply.works) {
    if (!used.has(title.line)) say(`Line ${title.line} names a work that no Note uses.`);
  }
  for (const [number, role] of roles) {
    if ((role === "chapter" || role === "tag") && !used.has(number)) {
      say(`Line ${number} is a heading that no Note uses. If it is right, give it the role ignored.`);
    }
  }
  for (const [number, some] of texts) {
    // The rest of the line has to be somewhere, unless it only says what the name is.
    const role = roles.get(number);
    if (taken.has(number) || role === "chapter" || role === "tag") continue;
    if (!isOnlyNames(at(number), some)) say(`Line ${number} says more than the name used from it.`);
  }
  for (const number of naming) {
    if (credits.has(number) && !roles.has(number)) continue;
    if (taken.has(number)) say(`Line ${number} names something, so it cannot be ${taken.get(number)}.`);
  }
  for (let index = 0; index < lines.length && !isFull(); index++) {
    if (isBlank(lines[index]!) || taken.has(index + 1) || naming.has(index + 1)) continue;
    say(`Line ${index + 1} is in no Note, comment or heading and is not left out.`);
  }

  for (const number of reply.joins) {
    const end = inside.get(number);
    if (end === undefined || number >= end || isBlank(at(number + 1)))
      say(`Line ${number} cannot be joined to a next line of its Note.`);
  }
  if (reply.repairs.length && !rules.repairs) say("The reader does not want repairs.");
  const spots = new Map<number, [number, number][]>();
  for (const { line: number, from, to } of reply.repairs) {
    if (isFull()) return faults;
    const found = at(number).indexOf(from);
    if (found < 0 || at(number).indexOf(from, found + 1) >= 0) {
      say(`The words of a repair have to be on line ${number} exactly once.`);
      continue;
    }
    if (!inside.has(number)) say(`Line ${number} is in no Note, so it needs no repair.`);
    if (!isSmall(from, to, at(number).slice(0, found))) {
      say(`A change on line ${number} is more than a repair. Leave it out.`);
    }
    const [before, after] = [at(number).slice(0, found), at(number).slice(found + from.length)];
    if (
      (/^\d/.test(from) && /\d[.,:/]?$/.test(before.slice(-2))) ||
      (/\d$/.test(from) && /^[.,:/]?\d/.test(after))
    ) {
      say(`A repair on line ${number} takes only a part of a number.`);
    }
    const others = spots.get(number) ?? [];
    if (others.some(([start, end]) => found < end && start < found + from.length)) {
      say(`Two repairs on line ${number} touch the same words.`);
    }
    spots.set(number, [...others, [found, found + from.length]]);
  }
  return faults;
}

/** Words that only say what a name on the line is. Any other word could be a part of the name. */
const LABELS =
  /^(?:my|notes?|quotes?|highlights?|passages?|reading|on|and|by|from|in|book|novel|movie|film|show|tv|series|game|article|podcast|sermon|lecture|interview|episode|title|author|director|directed|written|created|edited|p|pp|page|chapter|libro|livre|livro|buch|autora?|auteur|autor|película|filme|notas|citas|zitate|por|de|von|par|di)$/iu;
/** Whether a line says no more than the names on it, so that nothing is lost when only those are used. */
export function isOnlyNames(line: string, names: string[]): boolean {
  let rest = headingWords(line);
  for (const name of [...names].sort((a, b) => b.length - a.length)) rest = rest.replace(name, " ");
  rest = rest.replace(/\bthe (?=(?:book|novel|movie|film|show|series|game|article)\b)/gi, "");
  // A page, a chapter or a year in brackets. Any other number could be a part of the title.
  rest = rest.replace(/\b(?:pp?|page|chapter)\b\.? ?\d+(?: ?[-–] ?\d+)?|\(\d{4}\)/gi, " ");
  return (rest.match(/[\p{L}\p{N}]+/gu) ?? []).every((word) => LABELS.test(word));
}
const PRONOUN = /^(?:i|he|she|it|we|you|they|him|her|them|me|us|someone)$/i;
/** Whether the words stand there whole, and not inside a longer word. */
const holds = (line: string, text: string) => {
  for (let at = line.indexOf(text); at >= 0; at = line.indexOf(text, at + 1)) {
    // Two units hold any letter. More would make a long line slow.
    const end = at + text.length;
    const [before, after] = [line.slice(Math.max(0, at - 2), at), line.slice(end, end + 2)];
    if (!/[\p{L}\p{N}]$/u.test(before) && !/^[\p{L}\p{N}]/u.test(after)) return true;
  }
  return false;
};

/**
 * The part of a reply that is about some of the lines, counted from the first of them. A reply without faults has no
 * Note that reaches out of them.
 */
export function cut(reply: Sorting, from: number, to: number): Sorting {
  const isIn = (number: number) => number >= from && number <= to;
  const at = (number: number) => number - from + 1;
  const place = <T extends { line: number }>(one: T): T => ({ ...one, line: at(one.line) });
  return {
    version: 2,
    works: reply.works
      .filter(({ title }) => isIn(title.line))
      .map((work) => ({ ...work, title: place(work.title), author: work.author && place(work.author) })),
    headings: reply.headings.filter(({ line }) => isIn(line)).map(place),
    notes: reply.notes
      .filter(({ start }) => isIn(start))
      .map((note) => ({
        ...note,
        start: at(note.start),
        end: at(note.end),
        work: note.work === null ? null : at(note.work),
        chapters: note.chapters.map(at),
        headingTags: note.headingTags.map(at),
        comment: note.comment.map(at),
        under: note.under === null ? null : at(note.under),
        speaker: note.speaker && place(note.speaker),
      })),
    // What is left out can go on from one source into the next.
    leftOut: reply.leftOut
      .map((gone) => ({ ...gone, start: Math.max(gone.start, from), end: Math.min(gone.end, to) }))
      .filter(({ start, end }) => start <= end)
      .map((gone) => ({ ...gone, start: at(gone.start), end: at(gone.end) })),
    joins: reply.joins.filter(isIn).map(at),
    repairs: reply.repairs.filter(({ line }) => isIn(line)).map(place),
  };
}

export interface Made {
  kind: "quote" | "thought";
  /** Word for word from the file. */
  text: string;
  /** With every suggested repair. */
  repaired: string;
  comment: string;
  chapter: string;
  /** From headings. */
  tags: string[];
  /** Suggested by the model. */
  topics: string[];
  speaker: string;
  /** The line above that it belongs under. */
  under: { line: number; text: string } | null;
  flags: SortedNote["flags"];
  lines: [number, number];
}

/** What a line says, without the mark of its bullet. */
const wordsAt = (line: string) => withoutMarks(bulletOf(line)?.words ?? line).trim();

/** Make the Notes that a reply without faults describes. Every word of them is copied from the file. */
export function makeNotes(lines: string[], reply: Sorting): Made[] {
  const at = (number: number) => lines[number - 1]!;
  const joins = new Set(reply.joins);
  const titles = new Set(reply.works.map(({ title }) => title.line));
  const dropped = new Set<number>();
  for (const { start, end } of reply.leftOut)
    for (let number = start; number <= end; number++) dropped.add(number);
  const repairs = Map.groupBy(reply.repairs, (repair) => repair.line);
  const mend = (number: number) =>
    // From the end, so that the places of the others stay right.
    (repairs.get(number) ?? [])
      .map((repair) => ({ ...repair, place: at(number).indexOf(repair.from) }))
      .sort((a, b) => b.place - a.place)
      .reduce((text, { from, to, place }) => {
        const [before, after] = [text.slice(0, place), text.slice(place + from.length)];
        // Taking a footnote number out leaves one space and not two.
        return before + to + (!to && before.endsWith(" ") ? after.trimStart() : after);
      }, at(number));
  return reply.notes.map((note) => {
    /** The first two lines that hold words of the Note itself. */
    const firsts: number[] = [];
    for (let number = note.start; number <= note.end && firsts.length < 2; number++)
      if (!isBlank(at(number)) && !dropped.has(number) && labelOf(at(number))?.label !== "context")
        firsts.push(number);
    const label = firsts.length ? labelOf(at(firsts[0]!)) : null;
    const isLabeled = label?.label === "quote" && (label.words !== "" || firsts.length > 1);
    // Nothing would be left of a Quote that is only context or an empty label.
    const isEmpty = !firsts.length || (label?.label === "quote" && !isLabeled);
    const kind = isLabeled ? "quote" : isEmpty ? "thought" : note.kind;
    /** Context that stands inside a Quote is no part of its words. */
    const context: number[] = [];
    for (let number = note.start; kind === "quote" && number <= note.end; number++)
      if (!dropped.has(number) && labelOf(at(number))?.label === "context") context.push(number);
    /** What stands around the words on their own lines: names, places in the Bible and labels. */
    const around: string[] = [];
    let speaker = note.speaker?.text ?? "";
    const flags = [...note.flags];
    for (let number = note.start; kind === "quote" && number <= note.end; number++) {
      const passage = dropped.has(number) || context.includes(number) ? null : passageOf(at(number));
      // The line can name the work as well, and then it stays whole.
      if (!passage || titles.has(number)) continue;
      const { before, credit } = passage;
      const names = [isPerson(before) ? before : "", credit?.person ?? ""].filter(Boolean);
      if (!speaker && names[0]) {
        speaker = names[0];
        // One word, or what stands before a colon, can also be a label.
        if ((isPerson(before) || !speaker.includes(" ")) && !flags.includes("check_speaker"))
          flags.push("check_speaker");
      }
      // Nobody who said a part of it gets lost.
      around.push(...names.filter((name) => name !== speaker));
      if (before && !isPerson(before)) around.push(before);
      if (credit?.verse) around.push(`Context: ${credit.verse}`);
      if (credit?.hasMore) around.push(credit.words);
    }
    if (kind === "quote") speaker ||= (firsts.length && labelOf(at(firsts[0]!))?.person) || "";
    // The mark of a bullet goes when the Note is that bullet. The ones below it keep theirs.
    const own = bulletOf(at(note.start));
    const below: number[] = [];
    for (let number = note.start + 1; number <= note.end; number++) {
      const bullet = dropped.has(number) ? null : bulletOf(at(number));
      if (bullet) below.push(bullet.indent);
    }
    const isBullet = own !== null && below.every((indent) => indent > own.indent);
    const edge = below.reduce(
      (least, indent) => Math.min(least, indent),
      own && !isBullet ? own.indent : Infinity,
    );
    const write = (read: (number: number) => string) => {
      let text = "";
      let before = 0;
      let isJoined = false;
      for (let number = note.start; number <= note.end; number++) {
        if (dropped.has(number) || context.includes(number)) {
          isJoined ||= joins.has(before);
          continue;
        }
        const line =
          kind === "quote" && !titles.has(number)
            ? onlyWords(read(number).replace(/^ {0,3}> ?/, ""))
            : withoutMarks(read(number));
        const bullet = bulletOf(line);
        const words =
          bullet && isBullet && number === note.start
            ? bullet.words.trim()
            : " ".repeat(bullet && edge < bullet.indent ? bullet.indent - edge : 0) + line.trim();
        // A word that was parted at the end of a line goes on without a space.
        const isParted = before > 0 && /\p{L}-\s*$/u.test(at(before));
        const isOne = isJoined || joins.has(before);
        text += (before === 0 ? "" : !isOne ? "\n" : isParted ? "" : " ") + (isOne ? words.trim() : words);
        before = number;
        isJoined = false;
      }
      const trimmed = context.length ? withoutEdges(text) : text;
      return isLabeled ? withoutQuoteLabel(trimmed) : trimmed;
    };
    return {
      kind,
      text: write(at),
      repaired: write(mend),
      comment: [
        ...around,
        ...[...context, ...note.comment].map((number) => {
          const verse = creditOf(at(number))?.verse;
          return verse ? `Context: ${verse}` : withoutMarks(at(number)).trim();
        }),
      ].join("\n"),
      chapter: note.chapters.map((number) => headingWords(at(number))).join(", "),
      tags: note.headingTags.map((number) => cleanTag(headingWords(at(number)))),
      topics: note.topics.map(cleanTag),
      speaker,
      under: note.under === null ? null : { line: note.under, text: wordsAt(at(note.under)) },
      flags,
      lines: [note.start, note.end],
    };
  });
}
