import { type Medium, wordsFor } from "@/features/library/shared/media";

/** The kind of thinking a prompt asks for. Neighbours in a sequence should differ. */
export const MOVES = [
  "notice",
  "remember",
  "imagine",
  "reverse",
  "doubt",
  "compare",
  "defend",
  "judge",
  "constrain",
  "arrange",
] as const;
export type Move = (typeof MOVES)[number];

export const FORMS = { question: "Question", exercise: "Exercise", constraint: "Constraint" } as const;

/**
 * What must be in the selection before a prompt makes sense. "sentences" is a saved Quote with more than one sentence,
 * because the prompt asks the writer to choose between them.
 */
export type Needs = "nothing" | "book" | "books" | "quote" | "sentences";

export interface CatalogPrompt {
  /** Kept in saved prompts and essays. Never reuse or rename one. */
  key: string;
  text: string;
  move: Move;
  form: keyof typeof FORMS;
  needs: Needs;
}

const p = (
  key: string,
  move: Move,
  form: CatalogPrompt["form"],
  needs: Needs,
  text: string,
): CatalogPrompt => ({ key, move, form, needs, text });

/**
 * Written by hand. No prompt claims to know what happens in a book, so each works from titles, the reader's memory or
 * the exact words shown beside it. A prompt about a book stands beside that book, and one that compares has two. Before adding one, hide the titles and check that its answer would not also answer a
 * neighbour.
 */
export const CATALOG: readonly CatalogPrompt[] = [
  // Nothing needed.
  p("lost-object", "remember", "exercise", "nothing", "Describe something you lost and never looked for."),
  p("wrong-ending", "judge", "question", "nothing", "Which story did you want to end badly?"),
  p(
    "no-because",
    "constrain",
    "constraint",
    "nothing",
    "Explain a belief you hold without writing “because”.",
  ),
  p("advice-kept", "doubt", "question", "nothing", "What advice do you give that you have never followed?"),
  p("one-room", "constrain", "constraint", "nothing", "Write about a whole year without leaving one room."),
  p(
    "stranger-shelf",
    "imagine",
    "exercise",
    "nothing",
    "A stranger has read only what you have read. Describe their worst habit.",
  ),
  p(
    "last-reader",
    "imagine",
    "exercise",
    "nothing",
    "Write the note you would leave inside a library book for its next reader.",
  ),
  p(
    "small-rule",
    "defend",
    "question",
    "nothing",
    "Which small rule would you keep even if nobody else did?",
  ),

  // A title and the reader's memory.
  p(
    "rename",
    "judge",
    "question",
    "book",
    "Would you change the title of this book? Say what you would call it now, and why.",
  ),
  p(
    "where-you-sat",
    "remember",
    "question",
    "book",
    "Where were you when you read this book, and what did the place do to it?",
  ),
  p(
    "skipped",
    "notice",
    "question",
    "book",
    "Return to a page of this book that you read quickly. What do you notice now?",
  ),
  p(
    "to-a-friend",
    "defend",
    "exercise",
    "book",
    "Persuade one friend to read this book. Then persuade another not to.",
  ),
  p(
    "without-plot",
    "constrain",
    "constraint",
    "book",
    "Describe this book without saying what happens in it.",
  ),
  p(
    "missing-person",
    "imagine",
    "exercise",
    "book",
    "Take someone this book barely mentions. Give them one page of their own.",
  ),
  p(
    "first-page-promise",
    "judge",
    "question",
    "book",
    "Reread the first page of this book. What did it promise, and was the promise kept?",
  ),
  p(
    "argue-with-self",
    "doubt",
    "exercise",
    "book",
    "Write down your opinion of this book. Then answer it as someone who loved what you disliked.",
  ),
  p(
    "ten-years",
    "imagine",
    "question",
    "book",
    "If you reread this book in ten years, what might you find you had wrong?",
  ),
  p(
    "one-object",
    "notice",
    "exercise",
    "book",
    "Choose one object from this book and follow it from start to finish.",
  ),
  p(
    "reverse-villain",
    "reverse",
    "exercise",
    "book",
    "Take a disagreement in this book. Give the side you find weaker its best honest argument.",
  ),
  p(
    "cut-a-chapter",
    "arrange",
    "question",
    "book",
    "Which part of this book would you cut, and what would be lost without it?",
  ),
  p(
    "not-for-me",
    "judge",
    "question",
    "book",
    "Who was this book written for? Say how you can tell, and whether that includes you.",
  ),
  p(
    "weather",
    "notice",
    "constraint",
    "book",
    "Rebuild one scene of this book using only what can be seen, heard or touched in it.",
  ),
  p(
    "unkind-question",
    "doubt",
    "question",
    "book",
    "What question would embarrass the author of this book? Try to answer it fairly.",
  ),
  p(
    "changed-mind",
    "remember",
    "question",
    "book",
    "Find a page where this book changed your mind about somebody. What caused it?",
  ),
  p(
    "fifty-words",
    "constrain",
    "constraint",
    "book",
    "Say what this book is about in exactly fifty words. Then say what that left out.",
  ),
  p(
    "defend-the-dull",
    "defend",
    "exercise",
    "book",
    "Defend a choice in this book that other readers complain about.",
  ),

  // Two or more books.
  p(
    "reading-order",
    "arrange",
    "question",
    "books",
    "Which book would you put first on a reading list, and what would the other gain by coming second?",
  ),
  p(
    "bridge-sentence",
    "arrange",
    "exercise",
    "books",
    "Write the sentence that gets you from one of these books to the other.",
  ),
  p(
    "swap-narrators",
    "imagine",
    "exercise",
    "books",
    "Let the teller of one of these books describe the opening of the other.",
  ),
  p(
    "same-room",
    "compare",
    "exercise",
    "books",
    "Two people, one from each of these books, are stuck in a lift. What do they disagree about first?",
  ),
  p(
    "doing-nothing",
    "compare",
    "question",
    "books",
    "Does anyone in these books make a choice by doing nothing? Compare them with someone who acts.",
  ),
  p(
    "kinder-book",
    "compare",
    "question",
    "books",
    "Which of these books is more generous to the people it criticizes? Look again before you decide.",
  ),
  p(
    "save-one",
    "judge",
    "question",
    "books",
    "You may keep only one of these. Which do you give away, and what will you miss?",
  ),
  p(
    "false-twins",
    "doubt",
    "question",
    "books",
    "Where do these two books seem alike, and where exactly do they part?",
  ),
  p(
    "one-corrects",
    "reverse",
    "question",
    "books",
    "If one of these books could correct the other, which would speak up, and about what?",
  ),
  p("shared-silence", "notice", "question", "books", "What do both of these books avoid talking about?"),

  // The words of one saved Quote.
  p("missed-word", "notice", "question", "quote", "Which word here would you miss most if it disappeared?"),
  p(
    "next-sentence-twice",
    "imagine",
    "exercise",
    "quote",
    "Write the next sentence twice. In one version, the speaker means well.",
  ),
  p(
    "before-blame",
    "doubt",
    "question",
    "quote",
    "What would you have to learn before you judged the person who said this?",
  ),
  p(
    "opposite-case",
    "reverse",
    "question",
    "quote",
    "Is there a situation where the opposite of this would also be true?",
  ),
  p(
    "plain-words",
    "constrain",
    "constraint",
    "quote",
    "Say this again in words of one syllable. What did the longer words carry?",
  ),
  p(
    "who-overhears",
    "imagine",
    "question",
    "quote",
    "Who should never have heard this, and what would they do next?",
  ),
  p("why-saved", "remember", "question", "quote", "You saved these words. What was happening that day?"),
  p(
    "out-of-place",
    "compare",
    "exercise",
    "quote",
    "Put these words in the mouth of someone you know. What changes?",
  ),
  p("quiet-claim", "notice", "question", "quote", "What does this take for granted without saying so?"),
  p("price-of-it", "judge", "question", "quote", "If someone lived by this, what would it cost them?"),
  p(
    "keep-the-dull-line",
    "defend",
    "exercise",
    "sentences",
    "Make the strongest case you can for keeping the least interesting sentence.",
  ),
  p(
    "new-order",
    "arrange",
    "exercise",
    "sentences",
    "Put these sentences in a different order. What does the new last one do?",
  ),
];

const BY_KEY = new Map(CATALOG.map((prompt) => [prompt.key, prompt]));
export const findPrompt = (key: string): CatalogPrompt | undefined => BY_KEY.get(key);

/** Words for prompts whose usual ones are only true of a book. {noun} is what the work is. */
const OTHER_WORDS: Record<string, string> = {
  "where-you-sat": "Where were you when you {did} this {noun}, and what did the place do to it?",
  skipped: "Return to a part of this {noun} that you hurried through. What do you notice now?",
  "to-a-friend": "Persuade one friend to {do} this {noun}. Then persuade another not to.",
  "missing-person": "Take someone this {noun} barely shows. Give them one page of their own.",
  "first-page-promise":
    "Go back to the opening of this {noun}. What did it promise, and was the promise kept?",
  "ten-years": "If you {did} this {noun} again in ten years, what might you find you had wrong?",
  "not-for-me": "Who was this {noun} made for? Say how you can tell, and whether that includes you.",
  "unkind-question":
    "What question would embarrass the people who made this {noun}? Try to answer it fairly.",
  "changed-mind": "Find a moment where this {noun} changed your mind about somebody. What caused it?",
  "defend-the-dull": "Defend a choice in this {noun} that other people complain about.",
  "reading-order":
    "Which of these {plural} would you put first, and what would the other gain by coming second?",
  "bridge-sentence": "Write the sentence that gets you from one of these {plural} to the other.",
  "swap-narrators": "Let someone from one of these {plural} describe the opening of the other.",
};
const VERBS: Record<Medium, { do: string; did: string }> = {
  book: { do: "read", did: "read" },
  film: { do: "watch", did: "watched" },
  show: { do: "watch", did: "watched" },
  game: { do: "play", did: "played" },
  article: { do: "read", did: "read" },
  talk: { do: "listen to", did: "listened to" },
};

/** The prompt in words that fit what it stands beside. Beside books it reads as it was written. */
export function promptText({ key, text, needs }: CatalogPrompt, media: readonly Medium[]): string {
  const [first] = media;
  if (needs === "nothing" || !first || media.every((one) => one === "book")) return text;
  // The first work is the one a prompt about a single work names.
  const isMixed = needs === "books" && media.some((one) => one !== first);
  if (needs === "book" && first === "book") return text;
  const { noun, plural } = isMixed ? { noun: "work", plural: "works" } : wordsFor(first);
  return (OTHER_WORDS[key] ?? text.replace(/\bbooks\b/g, "{plural}").replace(/\bbook\b/g, "{noun}"))
    .replaceAll("{noun}", noun)
    .replaceAll("{plural}", plural)
    .replaceAll("{did}", VERBS[first].did)
    .replaceAll("{do}", VERBS[first].do);
}
