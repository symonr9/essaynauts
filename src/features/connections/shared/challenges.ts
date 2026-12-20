/**
 * Questions for testing a claim the reader already holds. They ask about the reasoning and never say what a book
 * contains. None of them assumes that the claim is wrong.
 */
export const CHALLENGES: readonly string[] = [
  "What evidence would change your mind?",
  "Which of your saved passages makes this hardest to believe?",
  "If you had to give up the strongest word in the claim, what could you still defend?",
  "Who would disagree with this, and what would they point to first?",
  "Is there a case where this is true for one person and false for another?",
  "What are you taking for granted that the claim does not say?",
  "Does the passage show this, or did you bring it with you?",
  "What else could explain the same words?",
  "Would you still say this if you liked the person less?",
  "What would have to be true for the opposite to hold?",
  "Have you seen one clear example, or many weak ones?",
  "What does this claim leave out because it would be awkward to mention?",
];

/** Another question, in an order that visits each one before any comes back. */
export const nextChallenge = (current: string): string =>
  CHALLENGES[(CHALLENGES.indexOf(current) + 1) % CHALLENGES.length]!;
