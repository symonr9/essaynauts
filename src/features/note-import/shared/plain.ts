import { bulletOf } from "./bullets";
import { creditIn, type Labeled, labelOf } from "./labels";
import { creditOf, isItalic, isPerson, linkIn, namedIn, passageOf } from "./marks";
import { headingWords, isDivider, type Sorting, type SortRules } from "./sorting";
import { isPlace } from "./sources";

const HEADING = /^\s*(#{1,6})\s*\S/;
/** Two of these fit into the chapter of a Note. A longer line is a paragraph. */
const LONGEST_HEADING = 90;
const LONGEST_TAG = 60;
const MARKED = /^\s*>/;
const isQuoted = (text: string) => /^\s*["“„«].+["”“»][.,]?\s*$/.test(text);
/** A few words without the end of a sentence only name what stands below them. */
const isTopic = (words: string) =>
  words.trim().split(/\s+/).length <= 8 && !/[.!?…][”"’)]?$/.test(words.trim());
const wordCount = (text: string) => text.match(/\S+/g)?.length ?? 0;
/** A comment holds this many lines. */
const MOST_COMMENTS = 5;
/** The author on the line below a title. */
const BY = /^\s*by\s+(\p{Lu}.{0,80})$/u;

/** A title that no label marks. The reader is asked about it. */
interface Guess extends Labeled {
  person?: string;
  isGuess?: boolean;
}
/** Find a title and a person that stand alone, on one line at the start or on two lines of their own. */
function guessTitles(lines: string[], labels: (Guess | null)[]): { links: Set<number> } {
  const links = new Set<number>();
  const first = lines.findIndex((line) => line.trim());
  const hasMore = (index: number) => lines.slice(index).some((line) => /[\p{L}\p{N}]/u.test(line));
  const isFree = (index: number) => !labels[index] && !passageOf(lines[index] ?? "");
  lines.forEach((line, index) => {
    if (!line.trim() || lines[index - 1]?.trim() || !isFree(index)) return;
    const level = HEADING.exec(line)?.[1]!.length ?? 0;
    const words = headingWords(line);
    if (words.length > LONGEST_HEADING || bulletOf(line) || MARKED.test(line)) return;
    const work = (title: string, medium: Labeled["medium"], person = ""): Guess => ({
      ...{ label: "work", words: title, medium, person, isGuess: true },
    });
    const next = lines[index + 1] ?? "";
    if (linkIn(next) === next.trim() && next.trim() && hasMore(index + 2)) {
      const named = namedIn(words);
      labels[index] = work(named?.title ?? words, "article", named?.person);
      links.add(index + 1);
      return;
    }
    const isBlock = !lines[index + 2]?.trim() || HEADING.test(lines[index + 2]!);
    const isName = !/[.!”"]$/.test(words) && /\p{L}/u.test(words);
    if (isName && isBlock && isFree(index + 1) && isPerson(next, true) && hasMore(index + 2)) {
      labels[index] = work(words, "book");
      labels[index + 1] = { label: "author", words: next.trim(), medium: "book" };
      return;
    }
    if (index !== first && level !== 1) return;
    const named = namedIn(words);
    if (named && hasMore(index + 1)) labels[index] = work(named.title, "book", named.person);
  });
  // Beside a heading that names a work, the others like it name one too. The notes below them are not from the first.
  const isTop = (line: string) => HEADING.exec(line)?.[1]!.length === 1;
  if (lines.some((line, index) => isTop(line) && labels[index]?.isGuess))
    lines.forEach((line, index) => {
      const words = headingWords(line);
      if (isTop(line) && isFree(index) && words && !isPlace(words) && hasMore(index + 1))
        labels[index] = { label: "work", words, medium: "book", isGuess: true };
    });
  return { links };
}

type SortedNote = Sorting["notes"][number];
type SortedWork = Sorting["works"][number];

interface PlainInput {
  rules: Pick<SortRules, "lowerHeading" | "bullets"> & Partial<Pick<SortRules, "nested" | "nestedWords">>;
  /** A heading with the name of the work stood above these lines, so "##" can be a chapter. */
  isUnderTitle?: boolean;
  /** The app knows what these lines are from. */
  isNamed?: boolean;
  /** What a passage without a mark is, when the reader said so for all of them. */
  unmarked?: SortedNote["kind"];
}

/**
 * Sort without a model, for a reader who chose none. An empty line starts a new Note, "#" is a heading, and lines with
 * ">", "Quote:", slanted letters or quotation marks around them are Quotes. "Book:" and "Author:" name a work, and "Context:" stays with
 * the Note beside it. Each bullet is a Note with the ones below it. Everything else is a Thought, and the reader decides
 * the rest.
 */
export function sortPlainly(
  lines: string[],
  { rules, isUnderTitle = false, isNamed = false, unmarked = "thought" }: PlainInput,
): Sorting {
  const reply: Sorting = {
    version: 2,
    works: [],
    headings: [],
    notes: [],
    leftOut: [],
    joins: [],
    repairs: [],
  };
  const labels: (Guess | null)[] = lines.map(labelOf);
  const { links } = isNamed ? { links: new Set<number>() } : guessTitles(lines, labels);
  const isTitle = (index: number) => labels[index]?.label === "work";
  const levelOf = (text: string) =>
    headingWords(text).length > LONGEST_HEADING ? 0 : (HEADING.exec(text)?.[1]!.length ?? 0);
  const levels = lines.map(levelOf);
  const top = Math.min(...levels.filter((level, index) => level && !isTitle(index)));
  /** "##" stands below a chapter, even one that the notes do not name. */
  const isBelow = top === 2 && !isUnderTitle && !levels.some((level, index) => level === 1 && isTitle(index));
  const isMark = (index: number) =>
    labels[index]?.label === "quote" ||
    MARKED.test(lines[index]!) ||
    isQuoted(lines[index]!) ||
    passageOf(lines[index]!) !== null;

  let chapters: { line: number; level: number }[] = [];
  let tag: number | null = null;
  let open: {
    note: SortedNote;
    by: "mark" | "label" | null;
    /** A line in it says whose words they are. */
    hasName: boolean;
    /** Its last line ended in a name. */
    isSaid: boolean;
  } | null = null;
  const used = new Set<number>();
  /** Whether the bullets here are Notes of their own. */
  let isEach = false;
  /** The indent of the bullet that the open Note began with. */
  let started: number | null = null;

  /** The work that the next Notes are from. */
  let work: SortedWork | null = null;
  /** A work whose author can still follow. */
  let unnamed: SortedWork | null = null;
  /** An author that stands above the title. */
  let author: SortedWork["author"] = null;
  /** The last Note, until a heading, a divider or another work. */
  let last: SortedNote | null = null;
  /** The last Note of these lines without an empty one between them. */
  let beside: SortedNote | null = null;
  let hasTitle = false;
  /** Context for the next Note. */
  let waiting: number[] = [];
  /** Where a line that goes on with the context belongs. */
  let context: ((line: number) => void) | null = null;

  /** A list belongs to the line above it when that ends in a colon. One dash can also be a credit or an aside. */
  const isList = (from: number) => {
    if (rules.bullets === "together") return false;
    let above = "";
    let hasBullet = false;
    for (let index = from; index < lines.length && lines[index]!.trim(); index++) {
      const text = lines[index]!;
      if (levels[index]) break;
      if (bulletOf(text)) {
        if (!above || hasBullet) return !above.trim().endsWith(":");
        hasBullet = true;
      } else if (!hasBullet || /^\S/.test(text)) {
        // An indented line goes on with the bullet above it.
        above = text;
        hasBullet = false;
      }
    }
    return false;
  };
  /** Whether nothing but these lines and empty ones stand between the two. */
  const isNext = (from: number, to: number, some: number[]) => {
    for (let line = from + 1; line < to; line++)
      if (lines[line - 1]!.trim() && !some.includes(line)) return false;
    return true;
  };
  /** Whether the lines after this one, up to an empty line, hold words and a passage with a mark. */
  const restOf = (index: number) => {
    let at = index + 1;
    while (at < lines.length && lines[at]!.trim() && !levels[at] && !labels[at] && !isMark(at)) at++;
    const isInside = at < lines.length && lines[at]!.trim() !== "" && !levels[at];
    return { hasWords: at > index + 1 || isInside, hasMark: isInside && isMark(at) };
  };
  const isEnd = (index: number) => {
    let at = index + 1;
    while (["author", "context"].includes(labels[at]?.label ?? "") || BY.test(lines[at] ?? "")) at++;
    return !lines[at]?.trim();
  };
  const hasMarks = lines.some((_, index) => isMark(index));
  /** Whether a passage is here. Where some have a mark, a line without one says nothing about the order. */
  const isPassage = (index: number) =>
    hasMarks
      ? isMark(index)
      : !!lines[index]!.trim() &&
        !levels[index] &&
        !labels[index] &&
        !isDivider(lines[index]!) &&
        !(BY.test(lines[index]!) && isTitle(index - 1));
  /** Where context stands on its own, it goes with the passage below when the first one in these notes does. */
  const isAbove = (() => {
    const first = labels.findIndex((one) => one?.label === "context");
    let isInBlock = true;
    for (let index = first - 1; index >= 0; index--) {
      if (!lines[index]!.trim()) isInBlock = false;
      else if (isPassage(index)) return !isInBlock && restOf(first)[hasMarks ? "hasMark" : "hasWords"];
    }
    return true;
  })();
  /** "Quote:" can stand alone above its passage. */
  const isBare = () =>
    open?.by === "label" && open.note.start === open.note.end && !labels[open.note.start - 1]!.words;
  /** Titles that the reader is asked about. */
  const guessed = new Set<number>();
  const nameWork = (index: number) => {
    const { words, medium, person: known = "", isGuess } = labels[index]!;
    const line = index + 1;
    const next = lines[index + 1] ?? "";
    const isNamed = author !== null || labels[index + 1]?.label === "author" || BY.test(next);
    const { title, person } = isGuess
      ? { title: words, person: known }
      : isNamed
        ? { title: words, person: "" }
        : creditIn(words);
    const named: SortedWork = {
      title: { line, text: title || words },
      author: author ?? (person && title ? { line, text: person } : null),
      medium,
    };
    reply.works.push(named);
    if (isGuess) guessed.add(line);
    unnamed = named.author ? null : named;
    author = null;
    // A title can also be the credit below a Quote.
    if (beside?.kind === "quote" && !hasTitle && !levels[index] && (!work || isEnd(index)))
      beside.work = line;
    else [work, chapters, tag, last, beside, hasTitle] = [named, [], null, null, null, true];
  };
  const addContext = (index: number) => {
    const { hasWords, hasMark } = restOf(index);
    const before = last;
    const isForLast = before !== null && (beside ? !hasMark || !isAbove : !hasWords && !isAbove);
    const add = isForLast
      ? (line: number) => {
          if (before.kind === "thought" && isNext(before.end, line, [])) before.end = line;
          else before.comment.push(line);
        }
      : (line: number) => void waiting.push(line);
    add(index + 1);
    context = isForLast || hasMark ? add : null;
  };

  lines.forEach((text, index) => {
    const line = index + 1;
    const level = levels[index]!;
    const label = labels[index]?.label;
    const before = lines[index - 1] ?? "";
    if (text.trim() && (!before.trim() || levels[index - 1])) isEach = isList(index);
    const bullet = bulletOf(text);
    // A line at the edge after a list is no part of it, unless it goes on in the middle of a sentence.
    const isOver = bullet
      ? started === null || bullet.indent <= started
      : started !== null && /^(?!\p{Ll})\S/u.test(text);
    if (isEach && isOver) open = null;
    if (!text.trim()) {
      if (!isBare()) open = null;
      [beside, hasTitle, context] = [null, false, null];
      return;
    }
    if (links.has(index)) return;
    if (label === "work") {
      nameWork(index);
      if (level) reply.headings.push({ line, role: "work" });
      [open, context] = [null, null];
      return;
    }
    const person = unnamed && lines[index - 1] && isTitle(index - 1) ? BY.exec(text)?.[1]?.trim() : undefined;
    const isForNext = label === "author" && isTitle(index + 1) && !isTitle(index - 1);
    if (unnamed && !isForNext && (person || label === "author")) {
      unnamed.author = { line, text: person ?? labels[index]!.words };
      [unnamed, open, context] = [null, null, null];
      return;
    }
    if (label === "author" && isTitle(index + 1)) {
      author = { line, text: labels[index]!.words };
      [open, context] = [null, null];
      return;
    }
    // The passage of a bare "Quote:" can still follow. The context is inside that Note then.
    if (label === "context" && isBare()) return;
    if (label === "context") {
      addContext(index);
      open = null;
      return;
    }
    if (label === "author") {
      [open, context] = [null, null];
      // Below a Quote it says whose words they are.
      if (beside?.kind === "quote" && !beside.speaker) {
        beside.speaker = { line, text: labels[index]!.words };
        return;
      }
    }
    if (level && !label && !isDivider(text)) {
      [open, last, beside, context] = [null, null, null, null];
      const isLower = isBelow ? !isPlace(text) : level > top;
      const isTag: boolean =
        isLower &&
        rules.lowerHeading !== "chapter" &&
        (rules.lowerHeading === "context" || headingWords(text).length <= LONGEST_TAG);
      reply.headings.push({ line, role: isTag ? "tag" : "chapter" });
      if (isTag) tag = line;
      else {
        // Only a heading above this one belongs to it. One on the same level ended.
        const above = chapters.filter((one) => one.level < level).slice(0, 1);
        [chapters, tag] = [[...above, { line, level }], null];
      }
      return;
    }
    // A name or a place in the Bible right below a Quote says who or what that is.
    const isListed = bullet !== null && bulletOf(lines[index + 1] ?? "") !== null;
    const credit =
      beside?.kind === "quote" &&
      !isListed &&
      beside.end === line - 1 &&
      !isMark(index) &&
      (!isEach || started === null)
        ? creditOf(text)
        : null;
    if (credit && (credit.verse || !beside!.speaker)) {
      if (credit.person) beside!.speaker = { line, text: credit.person };
      if (credit.verse || credit.hasMore) beside!.comment.push(line);
      [open, context] = [null, null];
      return;
    }
    const by = label === "quote" ? "label" : MARKED.test(text) || isItalic(text) ? "mark" : null;
    if (isDivider(text) && !label && !(open?.by === "mark" && by === "mark")) {
      [open, last, beside, context] = [null, null, null, null];
      reply.leftOut.push({ start: line, end: line, reason: "divider" });
      return;
    }
    if (context && !isMark(index) && !(isEach && isOver)) return context(line);
    context = null;
    const said = passageOf(text);
    const isFrom = said !== null && (isPerson(said.before) || Boolean(said.credit?.person));
    // Each person's words are a Quote of their own. A name at the end can still be for the lines before it.
    const isNew = open !== null && (open.isSaid || (isFrom && (open.hasName || isPerson(said.before))));
    const isSame = !isNew && (open?.by === by || (open?.by === "label" && (by === null || isBare())));
    if (isEach && open && bullet && started !== null && bullet.indent > started) {
      open.note.end = line;
      beside = open.note;
      return;
    }
    if (open && isSame && label !== "quote") {
      open.note.end = line;
      open.hasName ||= isFrom;
      open.isSaid = Boolean(said?.credit?.person);
      beside = open.note;
      // The marks go on from here.
      if (by === "mark") open.by = by;
      if (open.by === null && open.note.kind === "quote") {
        open.note.kind = "thought";
        open.note.speaker = null;
      }
      return;
    }
    const kind = by || isQuoted(bullet?.words ?? text) || said ? "quote" : "thought";
    // A Thought holds its context in its text, in the order of the lines.
    const isWhole = kind === "thought" && waiting.length > 0 && isNext(waiting[0]!, line, waiting);
    const note: SortedNote = {
      kind,
      start: isWhole ? waiting[0]! : line,
      end: line,
      work: work?.title.line ?? null,
      chapters: chapters.map((one) => one.line),
      headingTags: tag === null ? [] : [tag],
      topics: [],
      comment: isWhole ? [] : waiting,
      speaker: labels[index]?.person ? { line, text: labels[index]!.person! } : null,
      under: null,
      flags: [],
    };
    for (const heading of [...note.chapters, ...note.headingTags]) used.add(heading);
    reply.notes.push(note);
    waiting = [];
    unnamed = null;
    open = {
      note,
      by: by === "label" && MARKED.test(text) ? "mark" : by,
      hasName: isFrom,
      isSaid: Boolean(said?.credit?.person),
    };
    last = beside = note;
    started = bullet?.indent ?? null;
  });
  // A bare "Quote:" that got no words is a Thought, with the context that waited in it.
  for (const note of reply.notes) {
    const label = labels[note.start - 1];
    if (note.end > note.start || label?.label !== "quote" || label.words) continue;
    note.kind = "thought";
    for (let line = note.start + 1; line <= lines.length; line++) {
      if (labels[line - 1]?.label === "context") note.end = line;
      else if (lines[line - 1]!.trim()) break;
    }
  }
  // Context that nothing stands below is a Thought.
  for (const line of waiting) {
    reply.notes.push({
      ...{ kind: "thought", start: line, end: line, work: work ? (work as SortedWork).title.line : null },
      chapters: chapters.map((one) => one.line),
      headingTags: tag === null ? [] : [tag],
      ...{ topics: [], comment: [], speaker: null, under: null, flags: [] },
    });
    for (const { line: heading } of chapters) used.add(heading);
    if (tag !== null) used.add(tag);
  }
  if (rules.bullets === "each")
    reply.notes = reply.notes.flatMap((note) =>
      partBullets(lines, note, rules.nested ?? 3, rules.nestedWords ?? 60),
    );
  for (const note of reply.notes) {
    if (note.work !== null && guessed.has(note.work)) note.flags.push("check_work");
    if (note.kind === "thought" && unmarked === "quote") note.kind = unmarked;
    const passage = note.kind === "quote" ? passageOf(lines[note.start - 1]!) : null;
    // A few slanted words can also be a title or a word the reader leaned on.
    if (passage?.isItalic && note.start === note.end && isTopic(passage.words)) note.flags.push("check_kind");
    const { speaker } = note;
    if (speaker && !speaker.text.includes(" ")) note.flags.push("check_speaker");
  }
  // A heading or a title that nothing stands below is only a heading.
  for (const heading of reply.headings)
    if (heading.role !== "work" && !used.has(heading.line)) heading.role = "ignored";
  const named = new Set(reply.notes.map((note) => note.work));
  const unused = new Set(
    reply.works
      .filter(({ title }) => !named.has(title.line))
      .flatMap((one) => [one.title.line, one.author?.line ?? one.title.line]),
  );
  reply.headings = [
    ...reply.headings.filter(({ line }) => !unused.has(line)),
    ...[...unused].map((line) => ({ line, role: "ignored" as const })),
  ];
  reply.works = reply.works.filter(({ title }) => named.has(title.line));
  for (const index of links) reply.headings.push({ line: index + 1, role: "ignored" });
  return reply;
}

/**
 * A bullet keeps a few small ones below it. When they are many or long, each is a Note of its own under the line above.
 * A slanted one below the reader's own words is always a Quote of its own.
 */
function partBullets(lines: string[], note: SortedNote, most: number, mostWords: number): SortedNote[] {
  const own = bulletOf(lines[note.start - 1]!);
  if (!own || note.start === note.end) return [note];
  const all: { line: number; indent: number }[] = [];
  for (let line = note.start + 1; line <= note.end; line++) {
    const bullet = bulletOf(lines[line - 1]!);
    if (bullet) all.push({ line, indent: bullet.indent });
  }
  if (!all.length) return [note];
  const least = Math.min(...all.map(({ indent }) => indent));
  const starts = all.filter(({ indent }) => indent === least).map(({ line }) => line);
  const parts = starts.map((start, at) => ({ start, end: (starts[at + 1] ?? note.end + 1) - 1 }));
  const isQuote = ({ start }: { start: number }) => passageOf(lines[start - 1]!)?.isItalic ?? false;
  const wordsIn = (start: number, end: number) => wordCount(lines.slice(start - 1, end).join(" "));
  const isSmall = all.length <= most && wordsIn(starts[0]!, note.end) <= mostWords;
  const head = { ...note, end: starts[0]! - 1 };
  if (note.kind === "quote" && !parts.some(isQuote)) {
    const count = note.end - starts[0]! + 1;
    if (isSmall && note.comment.length + count <= MOST_COMMENTS)
      return [
        { ...head, comment: [...note.comment, ...Array.from({ length: count }, (_, at) => starts[0]! + at)] },
      ];
  }
  // Another person's words are never a part of this Quote.
  const isSaid = ({ start }: { start: number }) => {
    const passage = passageOf(lines[start - 1]!);
    return Boolean(passage?.credit?.person) || (passage !== null && isPerson(passage.before));
  };
  const firstQuote = parts.findIndex((part) => isQuote(part) && (note.kind === "thought" || isSaid(part)));
  if (isSmall && firstQuote < 0) return [note];
  // The small ones before the first Quote can stay where they are.
  const kept = isSmall && firstQuote > 0 ? firstQuote : 0;
  const below = parts.slice(kept).flatMap((part): SortedNote[] =>
    partBullets(
      lines,
      {
        ...note,
        ...part,
        kind: isQuote(part) ? "quote" : "thought",
        comment: [],
        speaker: null,
        under: note.start,
        flags: isQuote(part) || isSmall ? [] : ["check_parts"],
      },
      most,
      mostWords,
    ),
  );
  if (kept) return [{ ...note, end: parts[kept]!.start - 1 }, ...below];
  const words = lines
    .slice(note.start - 1, head.end)
    .join(" ")
    .trim();
  // A few words such as "Endings" say what the others are about and are no Note themselves.
  const isOnlyTopic =
    note.kind === "thought" && isTopic(own.words) && head.start === head.end && words.length <= 200;
  // It stays when a smaller one that only names others stands between them.
  return isOnlyTopic && below.some(({ under }) => under === note.start) ? below : [head, ...below];
}
