export interface Range {
  start: number;
  end: number;
}

const splitsPair = (text: string, at: number) =>
  /[\uD800-\uDBFF]/.test(text[at - 1] ?? "") && /[\uDC00-\uDFFF]/.test(text[at] ?? "");

/** A range must hold some words and must not cut an emoji in half. */
export const isRange = (text: string, { start, end }: Range) =>
  start >= 0 &&
  end <= text.length &&
  start < end &&
  text.slice(start, end).trim() !== "" &&
  !splitsPair(text, start) &&
  !splitsPair(text, end);

const isOnlyOnce = (text: string, part: string) => {
  const first = text.indexOf(part);
  return first !== -1 && text.indexOf(part, first + 1) === -1;
};

/**
 * Find the same words after a correction. Returns null when more than one answer is possible, so a highlight never
 * moves silently to a different occurrence.
 */
export function follow(before: string, after: string, range: Range): Range | null {
  const words = before.slice(range.start, range.end);
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < shorter && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  // Matching ends can overlap, for example when one "gate" leaves "gate gate". The edit could then be anywhere in the
  // overlap, so only words outside it are certain to be the same ones.
  // An edit that adds or removes a copy of the words leaves it unclear which copy the reader meant.
  const copies = (text: string) => text.split(words).length;
  if (copies(before) !== copies(after)) return null;
  const surelyBefore = Math.min(head, shorter - tail);
  const surelyAfter = Math.max(before.length - tail, before.length - shorter + head);
  if (range.end <= surelyBefore) return { start: range.start, end: range.end };
  const shift = after.length - before.length;
  if (range.start >= surelyAfter) return { start: range.start + shift, end: range.end + shift };
  if (!isOnlyOnce(before, words) || !isOnlyOnce(after, words)) return null;
  const start = after.indexOf(words);
  return { start, end: start + words.length };
}
