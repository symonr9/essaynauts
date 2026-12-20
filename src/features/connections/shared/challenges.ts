/**
 * Questions for testing a claim the reader already holds. They ask about the reasoning and never say what a book
 * contains. None of them assumes that the claim is wrong.
 */
export const CHALLENGES: readonly string[] = [
  "What evidence would change your mind?",
  "Which of your saved passages bears on this most, and which way does it point?",
  "If you had to give up the strongest word in the claim, what could you still defend?",
  "Who would disagree with this, and what would they point to first?",
  "Is there a case where this is true for one person and false for another?",
  "What are you taking for granted that the claim does not say?",
  "If a passage led you here, which of its words matter most?",
  "What else could explain the same words?",
  "If this is about a person, would you say the same of someone else who did it?",
  "What would have to be true for the opposite to hold?",
  "Which examples do you have in mind, and how clear is each one?",
  "Is there anything the claim leaves out that a reader should know?",
  "What is the best reason to keep this claim as it is?",
];

/** Another question, in an order that visits each one before any comes back. A new challenge begins anywhere in it. */
export const nextChallenge = (current?: string): string => {
  const at = current ? CHALLENGES.indexOf(current) + 1 : Math.floor(Math.random() * CHALLENGES.length);
  return CHALLENGES[at % CHALLENGES.length]!;
};
