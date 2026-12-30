import { z } from "zod";
import { cleanTag, MAX_TAG } from "@/features/library/shared/library";
import { MEDIA } from "@/features/library/shared/media";
import type { BookLabel } from "@/features/notes/shared/notes";
import type { ImportNote, Proposal } from "./import";
import { namedIn } from "./marks";

/** One slide holds one decision. More than this many at a time would be a chore. */
export const MOST_ASKED = 5;

/** What the app can ask about many Notes at once. The app words each of them, and a model only points to lines. */
export const ANSWERS = {
  /** Whether they are from the work that the app read above them. */
  work: ["yes", "other", "none"],
  /** Whether slanted or unclear words are a Quote. */
  kind: ["quote", "thought"],
  /** Whether a name says who said them. */
  speaker: ["yes", "no"],
  /** What a heading that could name a work is. */
  heading: ["chapter", "tag", "work"],
  /** Whether bigger bullets below a line are Notes of their own. */
  bullets: ["apart", "together"],
  /** Whether words that a line parted are put together. */
  words: ["yes", "no"],
  /** Whether passages copied from the Bible are left out. */
  copied: ["out", "keep"],
  /** Whether two spellings are one podcast. */
  show: ["yes", "no"],
  /** Whether two spellings are one person. */
  person: ["yes", "no"],
  /** Whether what stands under a heading are sources of their own. */
  part: ["each", "one"],
  /** What passages without a mark are. */
  unmarked: ["thought", "quote"],
} as const;
export type QuestionType = keyof typeof ANSWERS;
/** Answers about how the reader writes. They hold for the other sources of a long import as well. */
/** "quote" and "thought" are for what the app took for one of these. */
export const HABITS = ["quote", "thought", "words", "copied", "bullets"] as const;
type Habit = (typeof HABITS)[number];
export type Habits = Partial<Record<Habit, string>>;
export const habits = z
  .strictObject({
    quote: z.enum(ANSWERS.kind),
    thought: z.enum(ANSWERS.kind),
    bullets: z.enum(ANSWERS.bullets),
    words: z.enum(ANSWERS.words),
    copied: z.enum(ANSWERS.copied),
  })
  .partial() satisfies z.ZodType<Habits>;
const typeOf = (habit: Habit): QuestionType => (habit === "quote" || habit === "thought" ? "kind" : habit);
/** Which habit a question is about. */
const habitOf = ({ type, name }: Pick<Question, "type" | "name">): Habit | undefined =>
  HABITS.find((one) => one === (type === "kind" ? name : type));

const id = z.string().min(1).max(64);
export const question = z
  .strictObject({
    type: z.enum(Object.keys(ANSWERS) as [QuestionType, ...QuestionType[]]),
    /** The Notes it is about, in their order. Before the notes are sorted, the sources. */
    notes: z.array(id).min(1).max(2000),
    /** Notes that the reader took out of the answer. */
    except: z.array(id).max(2000),
    /** The best guess, until the reader chooses. */
    answer: z.string().max(20),
    /** The reader has seen the slide and went on. */
    isAnswered: z.boolean(),
    /** The place of the work, for a question about one. */
    work: z.int().nonnegative().nullable().default(null),
    /** The name or heading it is about. */
    name: z.string().max(500).default(""),
    /** The work that the reader chose instead. */
    book: z
      .strictObject({
        id,
        title: z.string(),
        author: z.string(),
        medium: z.enum(MEDIA),
        form: z.string().max(40).nullable().optional(),
      })
      .nullable()
      .default(null),
  })
  .refine(({ type, answer }) => (ANSWERS[type] as readonly string[]).includes(answer));
export type Question = z.output<typeof question> & { book: BookLabel | null };

export interface Asked {
  questions: Question[];
  /** The slide that is open. One past the last is the summary. */
  at: number;
}
export const asked = z.strictObject({
  questions: z.array(question).max(MOST_ASKED),
  at: z.int().nonnegative().max(MOST_ASKED),
});

export type Flag = NonNullable<ImportNote["flags"]>[number];
/** What the card says when nobody was asked. */
export const CHECKS: Partial<Record<Flag, string>> = {
  cut_off: "This may start or end mid-sentence.",
  check_speaker: "Check who said this.",
  check_kind: "Is this a quote or your own thought?",
  several_paragraphs: "This has several paragraphs. You can split it.",
  check_work: "Check where this is from.",
  check_parts: "This was a smaller bullet under another line.",
  parted: "Some words here look split in two.",
  copied: "This looks copied from the Bible.",
};
const FLAG_OF: Partial<Record<QuestionType, Flag>> = {
  work: "check_work",
  kind: "check_kind",
  speaker: "check_speaker",
  bullets: "check_parts",
  words: "parted",
  copied: "copied",
};

/** Gather what is unclear into a few questions, the ones about the most Notes first. The rest stays a best guess. */
export function questionsFor({ notes, works }: Proposal, known: Habits = {}): Question[] {
  const coming = notes.filter(({ out }) => out === "");
  const has = (flag: Flag) => coming.filter(({ flags }) => flags?.includes(flag));
  const all: Question[] = [];
  const ask = (type: QuestionType, about: ImportNote[], answer: string, more: Partial<Question> = {}) => {
    if (!about.length) return;
    all.push({
      type,
      notes: about.map((note) => note.id),
      except: [],
      answer,
      isAnswered: false,
      work: null,
      name: "",
      book: null,
      ...more,
    });
  };
  for (const [work, about] of Map.groupBy(has("check_work"), (note) => note.work))
    if (work !== null && works[work]) ask("work", about, "yes", { work });
  for (const [kind, about] of Map.groupBy(has("check_kind"), (note) => note.kind))
    ask("kind", about, kind, { name: kind });
  for (const [name, about] of Map.groupBy(has("check_speaker"), (note) => note.speaker))
    if (name) ask("speaker", about, "yes", { name });
  for (const [name, about] of Map.groupBy(has("heading"), (note) => note.chapter))
    if (name && namedIn(name)) ask("heading", about, "chapter", { name });
  ask("bullets", has("check_parts"), "apart");
  ask("words", has("parted"), "yes");
  ask("copied", has("copied"), "out");
  return all
    .filter((one) => known[habitOf(one)!] === undefined)
    .sort(
      (one, other) =>
        Number(other.type === "work") - Number(one.type === "work") || other.notes.length - one.notes.length,
    )
    .slice(0, MOST_ASKED);
}

const contextOf = (text: string) => `Context: ${text}`;
export const withContext = (comment: string, text: string) =>
  [contextOf(text), comment].filter(Boolean).join("\n");
const withoutContext = (comment: string, text: string) =>
  comment
    .split("\n")
    .filter((line) => line !== contextOf(text))
    .join("\n");

/** Put smaller bullets back below the line above them. When that line is no Note that comes in, it begins one. */
function together(notes: ImportNote[], targets: ReadonlySet<string>): ImportNote[] {
  const left = [...notes];
  const isIn = (note: ImportNote) => note.under && targets.has(note.id) && !note.out;
  // The deepest ones first, so that a bullet takes its own along.
  const lines = [...new Set(notes.flatMap((note) => (isIn(note) ? [note.under!.line] : [])))].sort(
    (a, b) => b - a,
  );
  for (const line of lines) {
    const below = left.filter((note) => isIn(note) && note.under!.line === line);
    /** What was said about it, and who said it, comes along. */
    const listed = (words: (note: ImportNote) => string) =>
      below
        .map((note) => {
          const { speaker, comment, under } = note;
          const said = speaker ? `${words(note)} - ${speaker}` : words(note);
          return `- ${[said, withoutContext(comment, under!.text)].filter(Boolean).join("\n").replaceAll("\n", "\n  ")}`;
        })
        .join("\n");
    /** As the reader wants it by now, and with every fix that is still only suggested. */
    const current = ({ text, repaired, isRepaired }: ImportNote) => (isRepaired && repaired) || text;
    const mended = ({ text, repaired }: ImportNote) => repaired ?? text;
    const joined = (above: [now: string, mended: string]) => {
      const [text, repaired] = [`${above[0]}\n${listed(current)}`, `${above[1]}\n${listed(mended)}`];
      return { text, repaired: repaired === text ? null : repaired, isRepaired: false };
    };
    const parent = left.findIndex((note) => note.line === line && !note.out);
    const all = parent >= 0 ? [left[parent]!, ...below] : below;
    const shared = {
      checks: [...new Set(all.flatMap(({ checks }) => checks))],
      tags: [...new Set(all.flatMap(({ tags }) => tags))],
      suggested: [...new Set(all.flatMap(({ suggested }) => suggested))],
    };
    if (parent >= 0) {
      const one = left[parent]!;
      left[parent] =
        one.kind === "quote"
          ? { ...one, ...shared, comment: [one.comment, listed(current)].filter(Boolean).join("\n") }
          : { ...one, ...shared, ...joined([current(one), mended(one)]) };
    } else {
      const { under, ...rest } = below[0]!;
      left[left.indexOf(below[0]!)] = {
        ...rest,
        ...shared,
        ...joined([under!.text, under!.text]),
        kind: "thought",
        speaker: "",
        comment: "",
        flags: rest.flags?.filter((flag) => flag !== "check_parts") ?? [],
        line,
      };
    }
    const gone = new Set((parent >= 0 ? below : below.slice(1)).map(({ id }) => id));
    for (let at = left.length - 1; at >= 0; at--) if (gone.has(left[at]!.id)) left.splice(at, 1);
  }
  return left;
}

/** What one answer makes of the Notes. Those that the reader took out of it get the other answer where there are two. */
function settle(
  proposal: Proposal,
  { type, notes: about, except, answer, isAnswered, name, book }: Question,
) {
  const { works, notes } = proposal;
  const isOut = new Set(except);
  const isAbout = new Set(about);
  const both = ANSWERS[type] as readonly string[];
  const answerFor = (id: string) =>
    !isOut.has(id) ? answer : both.length === 2 ? both.find((one) => one !== answer)! : null;
  const flag = FLAG_OF[type];
  // The reader has looked at these now. Without an answer the card still says what to check.
  const cleared = (note: ImportNote): ImportNote =>
    isAnswered && isAbout.has(note.id) && flag
      ? { ...note, checks: note.checks.filter((check) => check !== CHECKS[flag]) }
      : note;
  const change = (make: (note: ImportNote, answer: string | null) => Partial<ImportNote>): ImportNote[] =>
    notes.map((note) =>
      isAbout.has(note.id) ? cleared({ ...note, ...make(note, answerFor(note.id)) }) : note,
    );
  switch (type) {
    case "work": {
      if (answer === "yes") return { works, notes: change((_, own) => (own === null ? { work: null } : {})) };
      if (answer === "none" || !book)
        return {
          works,
          notes: change((_, own) => (own === null || answer === "other" ? {} : { work: null })),
        };
      const found = works.findIndex((one) => one.book?.id === book.id);
      const at = found < 0 ? works.length : found;
      const { title, author, medium } = book;
      return {
        works: found < 0 ? [...works, { title, author, medium, book }] : works,
        notes: change((_, own) => (own === null ? {} : { work: at })),
      };
    }
    case "kind":
      return { works, notes: change((_, own) => ({ kind: own as ImportNote["kind"] })) };
    case "speaker":
      return {
        works,
        notes: change(({ speaker, comment }, own) =>
          // What was taken for a name is still a part of what was pasted.
          own === "yes" ? {} : { speaker: "", comment: [comment, speaker].filter(Boolean).join("\n") },
        ),
      };
    case "heading": {
      if (answer === "chapter") return { works, notes };
      if (answer === "tag") {
        const tag = cleanTag(name).slice(0, MAX_TAG);
        return {
          works,
          notes: change((note, own) =>
            own === null
              ? {}
              : {
                  ...{ chapter: "", tags: [...note.tags, tag] },
                  // A tag has no room for all of a long heading.
                  ...(cleanTag(name).length > MAX_TAG &&
                    !note.comment.includes(name) && {
                      comment: [name, note.comment].filter(Boolean).join("\n"),
                    }),
                },
          ),
        };
      }
      const { title, person } = namedIn(name) ?? { title: name, person: "" };
      return {
        works: [...works, { title, author: person, medium: "book" as const, book: null }],
        notes: change((_, own) => (own === null ? {} : { chapter: "", work: works.length })),
      };
    }
    case "bullets": {
      const joined = new Set(about.filter((id) => answerFor(id) === "together"));
      const kept = notes.map(cleared);
      return { works, notes: joined.size ? together(kept, joined) : kept };
    }
    case "words":
      return { works, notes: change((_, own) => ({ isRepaired: own === "yes" })) };
    case "copied":
      return { works, notes: change((_, own) => (own === "out" ? { out: "copied" as const } : {})) };
    default:
      return { works, notes };
  }
}

/** A title that no Note is from any more stands in the list, left out, like any other line of the paste. */
function withTitles(before: Proposal, after: Proposal): Proposal {
  const gone = before.works.flatMap((work, index) => {
    const first = before.notes.find((note) => note.work === index);
    if (!first || after.notes.some((note) => note.work === index)) return [];
    return [
      {
        first,
        text: [[work.title, work.author].filter(Boolean).join(", "), work.url].filter(Boolean).join("\n"),
      },
    ];
  });
  if (!gone.length) return after;
  const notes = [...after.notes];
  for (const { first, text } of gone) {
    const title: ImportNote = {
      ...{ id: crypto.randomUUID(), kind: "thought", text, repaired: null, isRepaired: false },
      ...{ comment: "", speaker: "", work: null, chapter: "", page: "" },
      ...{ tags: [], suggested: [], checks: [], out: "heading" },
      ...(first.line !== undefined && { line: first.line }),
    };
    notes.splice(
      Math.max(
        0,
        notes.findIndex(({ id }) => id === first.id),
      ),
      0,
      title,
    );
  }
  return { ...after, notes };
}

/** Every answer on the Notes, and nothing left to ask. What a longer import already said goes along. */
export function applyAnswers(proposal: Proposal): Proposal {
  const { asked: now, ...rest } = proposal;
  if (!now) return proposal;
  // Bullets come last, because the other answers are about each of them.
  const last = ({ type }: Question) => Number(type === "bullets");
  const made = now.questions
    .toSorted((one, other) => last(one) - last(other))
    .reduce<Proposal>((so, one) => ({ ...so, ...settle(so, one) }), rest);
  return withTitles(rest, made);
}

/** The answers about how the reader writes, for the sources that come after. */
export const habitsOf = ({ questions }: Asked): Habits =>
  Object.fromEntries(
    questions.flatMap((one) => {
      const habit = one.isAnswered && habitOf(one);
      return habit ? [[habit, one.answer]] : [];
    }),
  );

/** Use what the reader answered for an earlier source, without asking again. */
export function withHabits(proposal: Proposal, known: Habits): Proposal {
  const sorted = HABITS.reduce<Proposal>((made, habit) => {
    const answer = known[habit];
    const type = typeOf(habit);
    // What the app took each for, before any answer changed it.
    const notes = proposal.notes.filter(
      ({ out, flags, kind }) =>
        out === "" && flags?.includes(FLAG_OF[type]!) && (type !== "kind" || kind === habit),
    );
    if (answer === undefined || !notes.length) return made;
    const one: Question = {
      ...{ type, notes: notes.map(({ id }) => id), except: [], answer, isAnswered: true },
      ...{ work: null, name: "", book: null },
    };
    return { ...made, ...settle(made, one) };
  }, proposal);
  return withTitles(proposal, sorted);
}

/** Whether a question still shows what the app guessed. */
const isUntouched = ({ type, name, answer, except, book, isAnswered }: Question) =>
  !isAnswered &&
  !except.length &&
  !book &&
  answer ===
    (type === "kind"
      ? name
      : (({ bullets: "apart", copied: "out", heading: "chapter" } as Record<string, string>)[type] ?? "yes"));

/** A saved review whose reader has answered nothing yet, with what they said about another source since. */
export function withKnown(proposal: Proposal, known: Habits): Proposal {
  const { asked: now, ...rest } = proposal;
  if (!now || now.at > 0 || !now.questions.every(isUntouched)) return proposal;
  if (!now.questions.some((one) => known[habitOf(one)!] !== undefined)) return proposal;
  const made = withHabits(rest, known);
  const questions = questionsFor(made, known);
  return questions.length ? { ...made, asked: { questions, at: 0 } } : made;
}
