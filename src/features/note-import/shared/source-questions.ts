import { bulletOf } from "./bullets";
import { labelOf } from "./labels";
import { creditOf, isPerson, namedIn, passageOf } from "./marks";
import { type Asked, MOST_ASKED, type Question, type QuestionType } from "./questions";
import { distance } from "./repairs";
import { MOST_SOURCES, nameFrom, type PastedSource } from "./sources";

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
  let [a, b] = [plain(one), plain(other)];
  const most = Math.min(a.length, b.length) >= 10 ? 2 : 1;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > most) return false;
  // Only what is between the same beginning and the same end is compared, because many titles can be there.
  let same = 0;
  while (same < a.length && a[same] === b[same]) same++;
  [a, b] = [a.slice(same), b.slice(same)];
  same = 0;
  while (same < Math.min(a.length, b.length) && a.at(-1 - same) === b.at(-1 - same)) same++;
  [a, b] = [a.slice(0, a.length - same), b.slice(0, b.length - same)];
  return distance(a, b, most) <= most;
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

/** What says so clearly. "The Long Shore" and "The Good Doctor" can be either, so the reader is asked. */
const isClearShow = (words: string) =>
  /^\p{Lu}{2,}$/u.test(words) || /\b(?:podcast|show|radio|talks|sermons)\b/i.test(words);
const isMaybeShow = (words: string) => /^(?:the|a|an|this)\s/i.test(words);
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
  const counts = new Map<string, number>();
  for (const name of all) counts.set(plain(name), (counts.get(plain(name)) ?? 0) + 1);
  const unique = [...new Set(all)];
  // Several works of one author end the same way, so a name that could be a person's stays one.
  const isSure = (tail: string) => unique.some((other) => isShort(tail, other) || isShort(other, tail));
  const isTwice = (tail: string) =>
    counts.get(plain(tail))! > 1 ||
    [...counts.keys()].some((other) => other !== plain(tail) && isSlip(other, tail));
  const seen = new Map<string, boolean>();
  const isShow = (tail: string) => {
    if (!seen.has(tail))
      seen.set(tail, ((isClearShow(tail) || isMaybeShow(tail)) && isTwice(tail)) || isSure(tail));
    return seen.get(tail)!;
  };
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
      ...(!isClearShow(found.tail) && !isSure(found.tail) && { isShowGuess: true }),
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
/** Some of those passages, so the reader sees what a question about them means. */
export const unmarkedIn = (text: string): string[] =>
  text
    .split("\n")
    .slice(1)
    .filter(isUnmarked)
    .slice(0, 2)
    .map((line) => line.trim().slice(0, 200));

/** The name of a question has room for this much. */
const headingOf = (text: string) => titleOf(text.split("\n").find((line) => line.trim()) ?? "").slice(0, 300);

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
      if (same.length < 2 && !(type === "show" && coming.some((one) => one.show === name && one.isShowGuess)))
        continue;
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
    if (group.length > 1) found.push(ask("part", group, "each", headingOf(source.text)));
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
  // Joining some comes last, so that what was said about each is known by then.
  const last = ({ type }: Question) => Number(type === "part");
  const ordered = questions.toSorted((one, other) => last(one) - last(other));
  return ordered.reduce((now, { type, notes, except, answer, name }) => {
    const isIn = new Set(notes.filter((id) => !except.includes(id)));
    const isAbout = new Set(notes);
    if (type === "show" && now.every((one) => !isAbout.has(one.id) || one.show === name))
      // Only one name, which can be the author's as well.
      return now.map((one) =>
        isAbout.has(one.id) && one.isShowGuess && !(answer === "yes" && isIn.has(one.id))
          ? { ...one, person: one.show, show: "", medium: "book" as const, kind: null }
          : one,
      );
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
          return [
            {
              ...one,
              title: name,
              text: group.map(({ text }) => text).join("\n\n"),
              unmarked: group.find(({ unmarked }) => unmarked)?.unmarked,
            },
          ];
        return isIn.has(one.id) ? [] : [one];
      });
    // The heading above them names none of them. It stays in the list, left out.
    return now.flatMap((one) => {
      if (one.id !== first.id || headingOf(one.text) !== name) return [one];
      const [heading, ...rest] = one.text.trimStart().split("\n");
      const text = rest.join("\n").trimStart();
      const { title, person } = nameFrom(text);
      const own = { ...one, text, ...(one.title.slice(0, 300) === name && { title, person }) };
      if (now.length >= MOST_SOURCES) return [one];
      const above: PastedSource = {
        ...{ id: crypto.randomUUID(), text: heading!, title: name, person: "", show: "" },
        ...{ medium: null, kind: null, isOut: true },
      };
      return [above, own];
    });
  }, sources);
}
