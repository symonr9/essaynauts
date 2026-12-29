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
export const HABITS = ["kind", "bullets", "words", "copied"] as const satisfies QuestionType[];
export type Habits = Partial<Record<(typeof HABITS)[number], string>>;
export const habits = z.partialRecord(z.enum(HABITS), z.string().max(20)) satisfies z.ZodType<Habits>;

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
      .strictObject({ id, title: z.string(), author: z.string(), medium: z.enum(MEDIA) })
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
  for (const [kind, about] of Map.groupBy(has("check_kind"), (note) => note.kind)) ask("kind", about, kind);
  for (const [name, about] of Map.groupBy(has("check_speaker"), (note) => note.speaker))
    if (name) ask("speaker", about, "yes", { name });
  for (const [name, about] of Map.groupBy(coming, (note) => note.chapter))
    if (name && namedIn(name)) ask("heading", about, "chapter", { name });
  ask("bullets", has("check_parts"), "apart");
  ask("words", has("parted"), "yes");
  ask("copied", has("copied"), "out");
  const isHabit = (type: QuestionType): type is (typeof HABITS)[number] =>
    (HABITS as readonly string[]).includes(type);
  return all
    .filter(({ type }) => !(isHabit(type) && known[type] !== undefined))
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

/** Put smaller bullets back below the line above them. When that line is no Note, it begins one. */
function together(notes: ImportNote[], targets: ReadonlySet<string>): ImportNote[] {
  const left = [...notes];
  // The deepest ones first, so that a bullet takes its own along.
  const lines = [
    ...new Set(notes.flatMap(({ id, under }) => (under && targets.has(id) ? [under.line] : []))),
  ].sort((a, b) => b - a);
  for (const line of lines) {
    const below = left.filter((note) => note.under?.line === line && targets.has(note.id));
    const text = below.map((note) => `- ${note.text.replaceAll("\n", "\n  ")}`).join("\n");
    const parent = left.findIndex((note) => note.line === line);
    const first = left.indexOf(below[0]!);
    const flags = below[0]!.flags?.filter((flag) => flag !== "check_parts") ?? [];
    if (parent >= 0) {
      const one = left[parent]!;
      left[parent] =
        one.kind === "quote"
          ? { ...one, comment: [one.comment, text].filter(Boolean).join("\n") }
          : { ...one, text: `${one.text}\n${text}`, repaired: null, isRepaired: false };
    } else {
      const { under, comment, ...rest } = below[0]!;
      left[first] = {
        ...rest,
        text: `${under!.text}\n${text}`,
        comment: withoutContext(comment, under!.text),
        repaired: null,
        isRepaired: false,
        flags,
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
      return { works, notes: change((_, own) => (own === "yes" ? {} : { speaker: "" })) };
    case "heading": {
      if (answer === "chapter") return { works, notes };
      if (answer === "tag") {
        const tag = cleanTag(name).slice(0, MAX_TAG);
        return {
          works,
          notes: change((note, own) => (own === null ? {} : { chapter: "", tags: [...note.tags, tag] })),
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

/** Every answer on the Notes, and nothing left to ask. What a longer import already said goes along. */
export function applyAnswers(proposal: Proposal): Proposal {
  const { asked: now, ...rest } = proposal;
  if (!now) return proposal;
  return now.questions.reduce<Proposal>((made, one) => ({ ...made, ...settle(made, one) }), rest);
}

/** The answers about how the reader writes, for the sources that come after. */
export const habitsOf = ({ questions }: Asked): Habits =>
  Object.fromEntries(
    questions.flatMap(({ type, answer, isAnswered }) =>
      isAnswered && (HABITS as readonly string[]).includes(type) ? [[type, answer]] : [],
    ),
  );

/** Use what the reader answered for an earlier source, without asking again. */
export function withHabits(proposal: Proposal, known: Habits): Proposal {
  const about = (flag: Flag) =>
    proposal.notes.filter(({ out, flags }) => out === "" && flags?.includes(flag)).map(({ id }) => id);
  return HABITS.reduce<Proposal>((made, type) => {
    const answer = known[type];
    const notes = about(FLAG_OF[type]!);
    if (answer === undefined || !notes.length) return made;
    const one: Question = {
      ...{ type, notes, except: [], answer, isAnswered: true, work: null, name: "", book: null },
    };
    return { ...made, ...settle(made, one) };
  }, proposal);
}

/** A saved review whose reader has answered nothing yet, with what they said about another source since. */
export function withKnown(proposal: Proposal, known: Habits): Proposal {
  const { asked: now, ...rest } = proposal;
  if (!now || now.at > 0 || now.questions.some(({ isAnswered }) => isAnswered)) return proposal;
  if (!now.questions.some(({ type }) => type in known)) return proposal;
  const made = withHabits(rest, known);
  const questions = questionsFor(made, known);
  return questions.length ? { ...made, asked: { questions, at: 0 } } : made;
}
