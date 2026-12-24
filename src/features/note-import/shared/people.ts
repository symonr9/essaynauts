/** Small words inside a name. */
const PARTICLES = "von|van|der|den|de|del|della|di|da|la|le|bin|ibn|of|the";
const PERSON = new RegExp(
  `(?:^|[\\s,])(?:[Ff]rom|[Bb]y)\\s+(\\p{Lu}[\\p{L}.'’-]*(?:\\s+(?:${PARTICLES}|\\p{Lu}[\\p{L}.'’-]*)){0,5}\\s+\\p{Lu}[\\p{L}.'’-]*)$`,
  "u",
);
/** The person that a heading such as “from Ada Example” names. */
export const personIn = (heading: string): string | null => PERSON.exec(heading)?.[1] ?? null;

const PARTICLE = new RegExp(`^(?:${PARTICLES})$`, "i");
/** Words that begin or join a sentence and are in no name. */
const SENTENCE =
  /^(?:i|we|he|she|it|they|you|my|our|his|her|their|your|a|an|this|that|these|those|is|was|are|were|am|had|have|has|went|at|in|on|to|for|with|and|but|not|about|after|before|today|yesterday|last|next|spring|summer|autumn|winter|january|february|march|april|june|july|august|september|october|november|december|(?:mon|tues|wednes|thurs|fri|satur|sun)day)$/i;

/** Whether every word but “von” and the like starts with a capital. */
export const hasCapitals = (name: string) =>
  name
    .trim()
    .replace(/^by\s+/i, "")
    .split(/\s+/)
    .every((word) => PARTICLE.test(word) || /^\P{Ll}/u.test(word));

/** Whether a line can be somebody's name: up to four words, and nothing that belongs to a sentence or a date. */
export function isName(line: string): boolean {
  const name = line.trim().replace(/^by\s+/i, "");
  if (name.length > 80 || !/^\p{L}[\p{L}\s.'’,-]*$/u.test(name) || /\p{L}{3}[.,]$/u.test(name)) return false;
  const words = name.split(/[\s,]+/).filter((word) => !PARTICLE.test(word));
  return words.length > 0 && words.length <= 4 && !words.some((word) => SENTENCE.test(word));
}
