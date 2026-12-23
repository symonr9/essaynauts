/**
 * Questions for testing something the reader wrote or holds. They ask about the reasoning and never say what a book
 * contains. None of them assumes that the claim is wrong.
 */
export const CHALLENGES: readonly string[] = [
  "Is this true in every circumstance?",
  "What is the nuance here, and did you leave it out?",
  "Which exception or edge case might you be missing?",
  "What evidence would change your mind?",
  "Which passage you have read bears on this most, and which way does it point?",
  "If you had to give up the strongest word here, what could you still defend?",
  "Who would disagree with this, and what would they point to first?",
  "Is there a case where this is true for one person and false for another?",
  "What are you taking for granted that this does not say?",
  "If a passage led you here, which of its words matter most?",
  "What else could explain the same thing?",
  "If this is about a person, would you say the same of someone else who did it?",
  "What would have to be true for the opposite to hold?",
  "Which examples do you have in mind, and how clear is each one?",
  "Is there anything this leaves out that a reader should know?",
  "What is the best reason to keep this as it is?",
];

/** For a page with no sentence on it yet. */
const OPENERS: readonly string[] = [
  "What do you believe about your topic that someone else could dispute?",
  "What would you most like a reader to believe by the end?",
  "What did you expect to think, and what do you think instead?",
];

/**
 * Words that often carry a claim, each with a question about that word. Plain matching, in English only. Writing in
 * another language still gets the general questions.
 */
const CUES: readonly [words: RegExp, question: (word: string) => string][] = [
  [
    /\b(always|never|all|every|everyone|everybody|everything|nobody|no one|nothing|none|only|must|impossible)\b/i,
    (word) => `Look at “${word}”. Is it true in every circumstance, or can you name an exception?`,
  ],
  [
    /\b(because|therefore|thus|proves?|means|causes?|leads? to)\b/i,
    (word) =>
      `Look at “${word}”. Does one thing really follow from the other, or do they only appear together?`,
  ],
  [
    /\b(should|ought|better|best|worse|worst|right|wrong|good|bad|important)\b/i,
    (word) => `Look at “${word}”. By whose measure, and who would measure it differently?`,
  ],
  [
    /\b(clearly|obviously|of course|certainly|undoubtedly|naturally|surely)\b/i,
    (word) => `Look at “${word}”. Who would not find it so clear, and why?`,
  ],
  [
    /\b(people|society|humans|humanity|readers|we)\b/i,
    (word) => `Look at “${word}”. Who exactly is that, and who is left out?`,
  ],
];

const cuesIn = (text: string) =>
  CUES.flatMap(([words, ask]) => {
    const found = words.exec(text)?.[0];
    return found ? [ask(found.toLowerCase())] : [];
  });

const after = (list: readonly string[], current: string | undefined, start: number) =>
  list[(current !== undefined && list.includes(current) ? list.indexOf(current) + 1 : start) % list.length]!;

const anywhere = (list: readonly string[]) => Math.floor(Math.random() * list.length);

/** Another general question, in an order that visits each one before any comes back. */
export const nextChallenge = (current?: string): string => after(CHALLENGES, current, anywhere(CHALLENGES));

/** A question about one passage. The passage is empty when there was nothing to ask about yet. */
export interface Challenge {
  passage: string;
  /** The reader chose these words. They may be somebody else's. */
  chosen?: boolean;
  question: string;
}

/** Another question about the same passage. What its own words suggest comes first. */
export function askAgain({ question, ...rest }: Challenge): Challenge {
  const { passage } = rest;
  if (!passage) return { passage, question: after(OPENERS, question, 0) };
  return { ...rest, question: after([...cuesIn(passage), ...CHALLENGES], question, 0) };
}

const askAbout = (passage: string): Challenge => ({
  passage,
  question: cuesIn(passage)[0] ?? nextChallenge(),
});

/** Shorter sentences seldom claim anything. */
const MIN_LENGTH = 20;
/** Enough of any essay to choose from, however long it is. */
const MAX_SENTENCES = 1000;

/** The sentences most worth testing, those with telling words first. Questions and headings are left out. */
export function claimsIn(texts: string[], longest: number): string[] {
  const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });
  const found = new Set<string>();
  for (const text of texts) {
    if (/^\s*#/.test(text)) continue;
    for (const { segment } of sentences.segment(text)) {
      const sentence = segment.trim();
      if (sentence.length < MIN_LENGTH || sentence.length > longest || sentence.endsWith("?")) continue;
      found.add(sentence);
      if (found.size === MAX_SENTENCES) break;
    }
    if (found.size === MAX_SENTENCES) break;
  }
  const score = (text: string) => cuesIn(text).length * 2 + (/[.!…。]["'”’)]*$/u.test(text) ? 1 : 0);
  return [...found]
    .map((text) => ({ text, score: score(text) }))
    .sort((one, two) => two.score - one.score)
    .map(({ text }) => text);
}

/** What can be challenged on a page. */
export interface Material {
  /** Words the reader selected. They are always the ones asked about. */
  selected?: string;
  texts: string[];
}

/** Pick a passage and ask about it. After an earlier one, move on to the next. */
export function challenge(
  { selected, texts }: Material,
  longest: number,
  last?: Challenge | null,
): Challenge {
  if (selected) return last?.passage === selected ? askAgain(last) : { ...askAbout(selected), chosen: true };
  const claims = claimsIn(texts, longest);
  if (!claims.length) return last?.passage === "" ? askAgain(last) : { passage: "", question: OPENERS[0]! };
  const at = last ? claims.indexOf(last.passage) + 1 : 0;
  // With a single sentence, moving on means another question.
  if (last && claims.length === 1 && claims[0] === last.passage) return askAgain(last);
  return askAbout(claims[at % claims.length]!);
}
