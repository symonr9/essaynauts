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
  /** Asks the writer to make something up, and says so. */
  invented?: true;
}

const p = (
  key: string,
  move: Move,
  form: CatalogPrompt["form"],
  needs: Needs,
  text: string,
  invented?: true,
): CatalogPrompt => ({ key, move, form, needs, text, ...(invented && { invented }) });

/**
 * Written by hand. No prompt claims to know what happens in a book, so each works from titles, the reader's memory or
 * the exact words shown beside it. Before adding one, hide the titles and check that its answer would not also answer a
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
    true,
  ),
  p(
    "last-reader",
    "imagine",
    "exercise",
    "nothing",
    "Write the note you would leave inside a library book for its next reader.",
    true,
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
    "Pick a book whose title you would change. What would you call it now?",
  ),
  p(
    "where-you-sat",
    "remember",
    "question",
    "book",
    "Where were you when you read a book you still remember, and what did the place do to it?",
  ),
  p("skipped", "notice", "question", "book", "Return to a page you read quickly. What do you notice now?"),
  p(
    "to-a-friend",
    "defend",
    "exercise",
    "book",
    "Persuade one friend to read a book you know well. Then persuade another not to.",
  ),
  p(
    "without-plot",
    "constrain",
    "constraint",
    "book",
    "Describe a book you know without saying what happens in it.",
  ),
  p(
    "missing-person",
    "imagine",
    "exercise",
    "book",
    "Take someone a novel or story barely mentions. Give them one page of their own.",
    true,
  ),
  p(
    "first-page-promise",
    "judge",
    "question",
    "book",
    "Reread the first page of a book you have finished. What did it promise, and was the promise kept?",
  ),
  p(
    "argue-with-self",
    "doubt",
    "exercise",
    "book",
    "Write down your opinion of a book. Then answer it as someone who loved what you disliked.",
  ),
  p(
    "ten-years",
    "imagine",
    "question",
    "book",
    "If you reread a book in ten years, what might you find you had wrong?",
    true,
  ),
  p(
    "one-object",
    "notice",
    "exercise",
    "book",
    "Choose one object from a book and follow it from start to finish.",
  ),
  p(
    "reverse-villain",
    "reverse",
    "exercise",
    "book",
    "Take a disagreement in a book you know. Give the side you find weaker its best honest argument.",
  ),
  p(
    "cut-a-chapter",
    "arrange",
    "question",
    "book",
    "Which part of a book would you cut, and what would be lost without it?",
  ),
  p(
    "not-for-me",
    "judge",
    "question",
    "book",
    "Who was a book you know written for? Say how you can tell, and whether that includes you.",
  ),
  p(
    "weather",
    "notice",
    "constraint",
    "book",
    "Rebuild one scene using only what can be seen, heard or touched in it.",
  ),
  p(
    "unkind-question",
    "doubt",
    "question",
    "book",
    "What question would embarrass an author you admire? Try to answer it fairly.",
  ),
  p(
    "changed-mind",
    "remember",
    "question",
    "book",
    "Find a page where you changed your mind about somebody. What caused it?",
  ),
  p(
    "fifty-words",
    "constrain",
    "constraint",
    "book",
    "Say what a book is about in exactly fifty words. Then say what that left out.",
  ),
  p(
    "defend-the-dull",
    "defend",
    "exercise",
    "book",
    "Defend a choice an author made that other readers complain about.",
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
    "Choose two books that feel far apart. Write the sentence that gets you from one to the other.",
  ),
  p(
    "swap-narrators",
    "imagine",
    "exercise",
    "books",
    "Let the teller of one book describe the opening of another.",
    true,
  ),
  p(
    "same-room",
    "compare",
    "exercise",
    "books",
    "Two people from different books are stuck in a lift. What do they disagree about first?",
    true,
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
    "Where do two of these books seem alike, and where exactly do they part?",
  ),
  p(
    "one-corrects",
    "reverse",
    "question",
    "books",
    "If one of these books could correct another, which would speak up, and about what?",
  ),
  p("shared-silence", "notice", "question", "books", "What do all of these books avoid talking about?"),

  // The words of one saved Quote.
  p("missed-word", "notice", "question", "quote", "Which word here would you miss most if it disappeared?"),
  p(
    "next-sentence-twice",
    "imagine",
    "exercise",
    "quote",
    "Write the next sentence twice. In one version, the speaker means well.",
    true,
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
    true,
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
