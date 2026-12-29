import { bulletOf } from "./bullets";
import { labelOf } from "./labels";
import { creditOf, isPerson, namedIn, passageOf } from "./marks";
import { type Asked, MOST_ASKED, type Question, type QuestionType } from "./questions";
import { distance } from "./repairs";
import { nameFrom, type PastedSource } from "./sources";

const plain = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
/** "TitR" for "This is the Road". Capital letters have to be in it, so that no word is taken for one. */
function isShort(short: string, long: string): boolean {
  const words = plain(long).split(" ");
  return (
    /^\p{L}{2,8}$/u.test(short) &&
    (short.match(/\p{Lu}/gu)?.length ?? 0) >= 2 &&
    words.length === short.length &&
    words.map((word) => word[0]).join("") === short.toLowerCase()
  );
}
/** One letter in a short name and two in a long one can be a slip. */
const isSlip = (one: string, other: string) => {
  const [a, b] = [plain(one), plain(other)];
  return a.length >= 5 && b.length >= 5 && distance(a, b) <= (Math.min(a.length, b.length) >= 10 ? 2 : 1);
};
/** "Caitlyn Example" and "Kaitlyn Example". Two short names that are close, such as "Ann Lee" and "Dan Lee", are two people. */
const isSamePerson = (one: string, other: string) => {
  const [a, b] = [plain(one).split(" "), plain(other).split(" ")];
  return (
    a.length > 1 && a.length === b.length && a.at(-1) === b.at(-1) && a[0] !== b[0] && isSlip(a[0]!, b[0]!)
  );
};

/** Each name with how often it is there, and the longer one first where that is the same. */
function counted(names: string[]): string[] {
  const counts = new Map<string, number>();
  for (const name of names) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].sort(([one, a], [other, b]) => b - a || other.length - one.length).map(([name]) => name);
}

const headingLevel = (text: string) => /^\s*(#{1,6})\s*\S/.exec(text)?.[1]!.length ?? 0;
const titleOf = (line: string) => line.replace(/^\s*#+\s*/, "").trim();

/** A few words without quotation marks. */
const IS_SHOW = /^[\p{L}\p{N}][^“”"():.!?]{1,60}$/u;

/**
 * What ends several first lines is a podcast and no person: "The Long Watch - TLS" and "Storm Signals, The Long Shore".
 * The reader sees every name before anything is linked.
 */
export function withShows(sources: PastedSource[]): PastedSource[] {
  const tails = sources.map(({ text, title, person, show, medium }) => {
    if (show || medium === null || labelOf(text.split("\n")[0] ?? "")) return null;
    if (person) return isPerson(person, true) || !IS_SHOW.test(person) ? null : { title, tail: person };
    const comma = /^(.{2,}),\s+([^,]+)$/.exec(title);
    return comma && IS_SHOW.test(comma[2]!) ? { title: comma[1]!, tail: comma[2]! } : null;
  });
  const known = [...sources.map(({ show }) => show).filter(Boolean)];
  const all = [...known, ...tails.flatMap((one) => one?.tail ?? [])];
  const isShow = (tail: string) =>
    all.filter((other) => plain(other) === plain(tail)).length > 1 ||
    all.some((other) => isShort(tail, other) || isShort(other, tail));
  return sources.map((source, index) => {
    const found = tails[index];
    if (!found || !isShow(found.tail)) return source;
    return {
      ...source,
      title: found.title,
      person: "",
      show: found.tail,
      medium: "talk" as const,
      kind: source.kind ?? "podcast",
    };
  });
}

const ask = (type: QuestionType, notes: string[], answer: string, name = ""): Question => ({
  ...{ type, notes, answer, name, except: [], isAnswered: false, work: null, book: null },
});

/** A passage that nothing marks as a Quote or as the reader's own. */
const isUnmarked = (line: string) =>
  line.trim().split(/\s+/).length >= 6 &&
  !labelOf(line) &&
  !passageOf(line) &&
  !creditOf(line) &&
  !namedIn(line) &&
  !bulletOf(line) &&
  !/^\s*[>#]/.test(line);
const LEAST_UNMARKED = 2;

/** What to ask before the sources are sorted, the questions about the most of them first. */
export function questionsAbout(sources: PastedSource[]): Asked | null {
  const found: Question[] = [];
  const coming = sources.filter(({ isOut }) => !isOut);
  const spellings = (
    type: "show" | "person",
    of: (source: PastedSource) => string,
    isSame: (one: string, other: string) => boolean,
  ) => {
    const names = counted(coming.map(of));
    const used = new Set<string>();
    for (const name of names) {
      if (used.has(name)) continue;
      const same = names.filter(
        (other) => other === name || (!used.has(other) && plain(other) !== "" && isSame(name, other)),
      );
      if (same.length < 2) continue;
      for (const one of same) used.add(one);
      // "The Long Shore" says more than "TLS", however often each is there.
      const best = same.find((one) => same.some((other) => isShort(other, one))) ?? name;
      const about = coming.filter((source) => same.includes(of(source)));
      found.push(
        ask(
          type,
          about.map(({ id }) => id),
          "yes",
          best,
        ),
      );
    }
  };
  spellings(
    "show",
    ({ show }) => show,
    (one, other) =>
      plain(one) === plain(other) || isShort(one, other) || isShort(other, one) || isSlip(one, other),
  );
  spellings(
    "person",
    ({ person }) => person,
    (one, other) => plain(one) === plain(other) || isSamePerson(one, other),
  );
  coming.forEach((source, index) => {
    const lines = source.text.split("\n").filter((line) => line.trim());
    const [level, below] = [headingLevel(lines[0] ?? ""), headingLevel(lines[1] ?? "")];
    // A name with an author is a work, and what stands below are its chapters.
    if (!level || below <= level || namedIn(titleOf(lines[0]!)) || source.person) return;
    const group = [source.id];
    for (const next of coming.slice(index + 1)) {
      if (headingLevel(next.text) !== below) break;
      group.push(next.id);
    }
    if (group.length > 1) found.push(ask("part", group, "each", titleOf(lines[0]!)));
  });
  const unmarked = coming.filter(
    ({ text, unmarked: known }) =>
      !known && text.split("\n").slice(1).filter(isUnmarked).length >= LEAST_UNMARKED,
  );
  if (unmarked.length)
    found.push(
      ask(
        "unmarked",
        unmarked.map(({ id }) => id),
        "thought",
      ),
    );
  if (!found.length) return null;
  const questions = found.sort((one, other) => other.notes.length - one.notes.length).slice(0, MOST_ASKED);
  return { questions, at: 0 };
}

/** The sources with every answer. */
export function settleSources(sources: PastedSource[], { questions }: Asked): PastedSource[] {
  return questions.reduce((now, { type, notes, except, answer, name }) => {
    const isIn = new Set(notes.filter((id) => !except.includes(id)));
    const isAbout = new Set(notes);
    if (type === "show" || type === "person")
      return answer === "yes" ? now.map((one) => (isIn.has(one.id) ? { ...one, [type]: name } : one)) : now;
    if (type === "unmarked") {
      const other = answer === "quote" ? "thought" : "quote";
      return now.map((one) =>
        isAbout.has(one.id)
          ? { ...one, unmarked: (isIn.has(one.id) ? answer : other) as "quote" | "thought" }
          : one,
      );
    }
    if (type !== "part") return now;
    const group = now.filter(({ id }) => isIn.has(id));
    const [first] = group;
    if (!first) return now;
    if (answer === "one")
      return now.flatMap((one) => {
        if (one.id === first.id)
          return [{ ...one, title: name, text: group.map(({ text }) => text).join("\n\n") }];
        return isIn.has(one.id) ? [] : [one];
      });
    // The heading above them names none of them.
    return now.map((one) => {
      if (one.id !== first.id || titleOf(one.text.split("\n")[0]!) !== name) return one;
      const text = one.text.split("\n").slice(1).join("\n").trimStart();
      const { title, person } = nameFrom(text);
      return { ...one, text, title, person };
    });
  }, sources);
}
