import { bulletOf } from "./bullets";
import { headingWords, isDivider, type Sorting, type SortRules } from "./sorting";

const HEADING = /^\s*(#{1,6})\s*\S/;
/** Two of these fit into the chapter of a Note. A longer line is a paragraph. */
const LONGEST_HEADING = 90;
const MARKED = /^\s*>/;
const isQuoted = (text: string) => /^\s*["“„«].+["”“»][.,]?\s*$/.test(text);

/**
 * Sort without a model, for a reader who chose none. An empty line starts a new Note, "#" is a heading, and lines with
 * ">" or quotation marks around them are Quotes. Each bullet is a Note with the ones below it. Everything else is a Thought, and the reader decides the rest.
 */
export function sortPlainly(lines: string[], rules: Pick<SortRules, "lowerHeading" | "bullets">): Sorting {
  const reply: Sorting = {
    version: 1,
    works: [],
    headings: [],
    notes: [],
    leftOut: [],
    joins: [],
    repairs: [],
  };
  const levelOf = (text: string) =>
    headingWords(text).length > LONGEST_HEADING ? 0 : (HEADING.exec(text)?.[1]!.length ?? 0);
  const top = Math.min(...lines.map(levelOf).filter(Boolean));
  let chapters: { line: number; level: number }[] = [];
  let tag: number | null = null;
  let open: { note: Sorting["notes"][number]; isMarked: boolean } | null = null;
  const used = new Set<number>();
  /** Whether the bullets here are Notes of their own. */
  let isEach = false;
  /** The indent of the bullet that the open Note began with. */
  let started: number | null = null;
  /** A list belongs to the line above it when that ends in a colon. One dash can also be a credit or an aside. */
  const isList = (from: number) => {
    if (rules.bullets === "together") return false;
    let above = "";
    let hasBullet = false;
    for (let index = from; index < lines.length && lines[index]!.trim(); index++) {
      const text = lines[index]!;
      if (levelOf(text)) break;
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
  lines.forEach((text, index) => {
    const line = index + 1;
    const level = levelOf(text);
    const before = lines[index - 1] ?? "";
    if (text.trim() && (!before.trim() || levelOf(before))) isEach = isList(index);
    const bullet = bulletOf(text);
    // A line at the edge after a list is no part of it, unless it goes on in the middle of a sentence.
    const isOver = bullet
      ? started === null || bullet.indent <= started
      : started !== null && /^(?!\p{Ll})\S/u.test(text);
    if (isEach && isOver) open = null;
    if (!text.trim()) open = null;
    else if (level && !isDivider(text)) {
      open = null;
      const isTag: boolean = level > top && rules.lowerHeading === "tag" && headingWords(text).length <= 60;
      reply.headings.push({ line, role: isTag ? "tag" : "chapter" });
      if (isTag) tag = line;
      else {
        // Only a heading above this one belongs to it. One on the same level ended.
        const above = chapters.filter((one) => one.level < level).slice(0, 1);
        [chapters, tag] = [[...above, { line, level }], null];
      }
    } else if (isDivider(text) && !(open?.isMarked && MARKED.test(text))) {
      open = null;
      reply.leftOut.push({ start: line, end: line, reason: "divider" });
    } else {
      const isMarked = MARKED.test(text);
      if (open?.isMarked === isMarked) {
        open.note.end = line;
        if (!isMarked && open.note.kind === "quote") open.note.kind = "thought";
        return;
      }
      const note: Sorting["notes"][number] = {
        kind: isMarked || isQuoted(bullet?.words ?? text) ? "quote" : "thought",
        start: line,
        end: line,
        work: null,
        chapters: chapters.map((one) => one.line),
        headingTags: tag === null ? [] : [tag],
        topics: [],
        comment: [],
        speaker: null,
        flags: [],
        why: "",
      };
      for (const heading of [...note.chapters, ...note.headingTags]) used.add(heading);
      reply.notes.push(note);
      open = { note, isMarked };
      started = bullet?.indent ?? null;
    }
  });
  // A heading that nothing stands below is only a heading.
  for (const heading of reply.headings) if (!used.has(heading.line)) heading.role = "ignored";
  return reply;
}
