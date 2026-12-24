import { tagKey } from "@/features/library/shared/library";
import {
  DEFAULT_RULES,
  headingWords,
  type SortInput,
  type Sorting,
} from "@/features/note-import/shared/sorting";
import type { EvalNote } from "./notes";

export interface Key {
  input: SortInput;
  /** What a perfect model replies. */
  best: Sorting;
  /** Quotes whose speaker nobody can know. */
  unclear: Set<number>;
  /** Tags that fit, by the first line of a Note. */
  topics: Map<number, Set<string>>;
}

/** Turn a marked note into what a model sees and what it should reply. */
export function keyOf(note: EvalNote): Key {
  const rows = note.text.split("\n").map((row) => {
    const at = row.indexOf("|");
    return { code: row.slice(0, at).trim(), text: row.slice(at + 1) };
  });
  const best: Sorting = {
    version: 1,
    works: [],
    headings: [],
    notes: [],
    leftOut: [],
    joins: [],
    repairs: [],
  };
  const key: Key = {
    input: {
      file: `${note.id}.txt`,
      known: { works: note.known?.works ?? [], tags: note.known?.tags ?? [] },
      rules: DEFAULT_RULES,
      lines: rows.map(({ text }) => text),
    },
    best,
    unclear: new Set(),
    topics: new Map(),
  };
  let work: number | null = null;
  let chapter: number | null = null;
  let tag: number | null = null;
  const made = new Map<number, Sorting["notes"][number]>();
  /** Comments and speakers can stand above or below their Quote. */
  const beside: { note: number; line: number; code: string }[] = [];
  rows.forEach(({ code, text }, index) => {
    const line = index + 1;
    const [, number, sort = ""] = /^(\d+)([a-z]?)$/.exec(code) ?? [];
    if (number) {
      if (sort === "c" || sort === "s") {
        beside.push({ note: Number(number), line, code: sort });
        return;
      }
      if (sort === "r") best.leftOut.push({ start: line, end: line, reason: "repeated" });
      if (sort === "j") best.joins.push(line);
      const known = made.get(Number(number));
      if (known) known.end = line;
      else {
        const next: Sorting["notes"][number] = {
          kind: sort === "t" ? "thought" : "quote",
          start: line,
          end: line,
          work,
          chapter,
          headingTags: tag === null ? [] : [tag],
          topics: [],
          comment: [],
          speaker: null,
          flags: [],
          why: "",
        };
        made.set(Number(number), next);
        best.notes.push(next);
      }
      return;
    }
    switch (code) {
      case "T":
        best.works.push({
          title: { line, text: headingWords(text).replace(/^(?:Book|Movie): /, "") },
          author: null,
          medium: note.medium ?? "book",
        });
        if (/^#/.test(text)) best.headings.push({ line, role: "work" });
        [work, chapter, tag] = [line, null, null];
        break;
      case "A":
        best.works.at(-1)!.author = { line, text: text.replace(/^(?:directed )?by /, "") };
        break;
      case "C":
        best.headings.push({ line, role: "chapter" });
        [chapter, tag] = [line, null];
        break;
      case "G":
        best.headings.push({ line, role: "tag" });
        tag = line;
        break;
      case "I":
        best.headings.push({ line, role: "ignored" });
        break;
      case "x":
        best.leftOut.push({ start: line, end: line, reason: "unrelated" });
        break;
      case "-":
        best.leftOut.push({ start: line, end: line, reason: "divider" });
        break;
      case "":
        break;
      default:
        throw new Error(`${note.id} has the unknown mark ${code}.`);
    }
  });
  for (const { note: number, line, code } of beside) if (code === "c") made.get(number)!.comment.push(line);
  for (const [number, name] of Object.entries(note.speakers ?? {})) {
    const quote = made.get(Number(number))!;
    if (name === "?") {
      key.unclear.add(quote.start);
      quote.flags.push("check_speaker");
      continue;
    }
    const own = beside.find((one) => one.note === Number(number) && one.code === "s")?.line;
    quote.speaker = { line: own ?? rows.findIndex(({ text }) => text.includes(name)) + 1, text: name };
  }
  for (const [number, names] of Object.entries(note.topics ?? {})) {
    const { start } = made.get(Number(number))!;
    key.topics.set(start, new Set(names.map(tagKey)));
    made.get(Number(number))!.topics = names.slice(0, 1);
  }
  for (const [from, to] of note.repairs ?? []) {
    best.repairs.push({ line: rows.findIndex(({ text }) => text.includes(from)) + 1, from, to, sure: true });
  }
  return key;
}

export const MEASURES = {
  kept: { label: "Files sorted without a fault", bar: 1 },
  cuts: { label: "Notes that start and end in the right place", bar: 0.95 },
  own: { label: "Thoughts not taken for a Quote", bar: 1 },
  kinds: { label: "Quotes seen as Quotes", bar: 0.95 },
  works: { label: "Right work and author", bar: 0.95 },
  places: { label: "Right chapter and heading tags", bar: 0.95 },
  comments: { label: "Right comment", bar: 0.9 },
  speakers: { label: "Right speaker, or flagged", bar: 0.95 },
  topics: { label: "Suggested tags that fit", bar: 0.9 },
  tagged: { label: "Passages with a clear subject that got a tag", bar: 0.8 },
  bare: { label: "No tag where none fits", bar: 0.8 },
  stray: { label: "Stray lines left out", bar: 0.9 },
  whole: { label: "Real lines not left out", bar: 1 },
  mended: { label: "Scan mistakes found", bar: 0.8 },
  repairs: { label: "Repairs that are right", bar: 0.98 },
} as const;
export type Measure = keyof typeof MEASURES;
export type Score = Record<Measure, { hit: number; of: number }>;
export const emptyScore = () =>
  Object.fromEntries(Object.keys(MEASURES).map((name) => [name, { hit: 0, of: 0 }])) as Score;

/** Compare a reply that passed the checks with the answers. Null means that no usable reply came. */
export function score({ input, best, unclear, topics }: Key, reply: Sorting | null): Score {
  const result = emptyScore();
  const count = (name: Measure, isRight: boolean) => {
    result[name].of++;
    if (isRight) result[name].hit++;
  };
  count("kept", reply !== null);
  const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
  const at = (line: number | null) => (line === null ? "" : headingWords(input.lines[line - 1]!));
  const workOf = (from: Sorting, line: number | null) => {
    const work = from.works.find(({ title }) => title.line === line);
    return work && [work.title.text, work.author?.text ?? ""];
  };
  for (const right of best.notes) {
    const found = reply?.notes.find((note) => note.start === right.start);
    count("cuts", found?.end === right.end);
    // A Note that is cut in another place still says what kind its lines are.
    const around = reply?.notes.filter((note) => note.start <= right.end && note.end >= right.start) ?? [];
    if (right.kind === "thought")
      count("own", around.length > 0 && around.every((note) => note.kind === "thought"));
    else count("kinds", around.length > 0 && around.every((note) => note.kind === "quote"));
    count("works", found !== undefined && same(workOf(reply!, found.work), workOf(best, right.work)));
    count(
      "places",
      found !== undefined &&
        at(found.chapter) === at(right.chapter) &&
        same(found.headingTags.map(at).sort(), right.headingTags.map(at).sort()),
    );
    if (right.comment.length || found?.comment.length) count("comments", same(found?.comment, right.comment));
    if (right.kind === "quote") {
      const isFlagged = found?.flags.includes("check_speaker") ?? false;
      const isRight = found !== undefined && (found.speaker?.text ?? "") === (right.speaker?.text ?? "");
      count(
        "speakers",
        unclear.has(right.start) ? isFlagged : isRight || (isFlagged && found?.speaker === null),
      );
    }
    const fitting = topics.get(right.start);
    if (!fitting) continue;
    const given = found?.topics.map(tagKey) ?? [];
    if (fitting.size) {
      count("tagged", given.length > 0);
      for (const topic of given) count("topics", fitting.has(topic));
    } else count("bare", found !== undefined && given.length === 0);
  }
  const leftOut = (from: Sorting | null) =>
    new Set(
      from?.leftOut.flatMap(({ start, end }) =>
        Array.from({ length: end - start + 1 }, (_, i) => start + i),
      ) ?? [],
    );
  const [mine, wanted] = [leftOut(reply), leftOut(best)];
  for (const line of wanted) count("stray", mine.has(line));
  const real = best.notes.flatMap(({ start, end }) =>
    Array.from({ length: end - start + 1 }, (_, i) => start + i).filter((line) => !wanted.has(line)),
  );
  for (const line of real) count("whole", reply !== null && !mine.has(line));
  // Compare the mended lines, because the same repair can be written with more or fewer words around it.
  const mended = (from: Sorting, line: number) =>
    from.repairs
      .filter((repair) => repair.line === line)
      .reduce((text, { from: old, to }) => text.replace(old, () => to), input.lines[line - 1]!);
  for (const repair of best.repairs)
    count("mended", reply !== null && mended(reply, repair.line).includes(repair.to));
  for (const { line, from, to } of reply?.repairs ?? []) {
    const alone = input.lines[line - 1]!.replace(from, () => to);
    const right = mended(best, line);
    // Right when it brings the line nearer to the right one: every new word is in it.
    const wordsIn = (text: string) => text.match(/\S+/g) ?? [];
    const old = new Set(wordsIn(input.lines[line - 1]!));
    const good = new Set(wordsIn(right));
    count(
      "repairs",
      right !== input.lines[line - 1] &&
        wordsIn(alone).every((word) => (old.has(word) ? true : good.has(word))),
    );
  }
  return result;
}

export function add(total: Score, more: Score) {
  for (const name of Object.keys(MEASURES) as Measure[]) {
    total[name].hit += more[name].hit;
    total[name].of += more[name].of;
  }
}
