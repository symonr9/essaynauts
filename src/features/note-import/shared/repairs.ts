/** Letters that a scan takes for others. */
const LOOKALIKES: [seen: string, meant: string][] = [
  ["li", "h"],
  ["di", "th"],
  ["rn", "m"],
  ["cl", "d"],
  ["vv", "w"],
];
/** Letters that a scan takes for a digit. */
const DIGITS: Record<string, string> = { "0": "o", "1": "il", "5": "s" };
/** A word with a letter in it, or a number with its sign, its decimal point and what it counts in. */
const TOKEN = /[\p{L}\p{M}\p{N}]*\p{L}[\p{L}\p{M}\p{N}]*|(?:[€$£¥+−-]\s?)?\d+(?:[.,:/]\d+)*\s?[%°€$£¥]?/gu;
const isNumber = (token: string) => !/\p{L}/u.test(token);
/** Where a printed footnote number stands: after a sentence or a part of one. */
const AFTER_WORDS = /[.,;:!?)\]"'”’»]\s*$/;

interface Token {
  text: string;
  at: number;
}
const tokensOf = (text: string): Token[] =>
  [...text.matchAll(TOKEN)].map((match) => ({
    text: match[0].toLowerCase().replace(/\s/g, ""),
    at: match.index,
  }));

/**
 * Whether a change only mends how words were scanned. Words may be joined, parted or mended by a letter or two. No word
 * may come or go and no number may change, except a footnote number after a comma or the end of a sentence. This cannot
 * see that “now” should not become “not”, or that a mark such as “?” should stay, so the reader decides on each repair.
 */
export function isSmall(from: string, to: string, before = ""): boolean {
  if (from === to) return false;
  // Each of these is one way a scan goes wrong. Only one of them has to explain the change.
  const ways = [
    from,
    from.replace(/(\p{L})-(?=\p{L})/gu, "$1"),
    from
      .replace(/(?<=\d[.,:]?)[Il|]|\b[Il|]+(?=[.,:]?\d)/g, (letters) => "1".repeat(letters.length))
      .replace(/(?<=\d)[Oo]|[Oo](?=\d)/g, "0"),
    from.replace(/(?<![\d.,])[1|](?![\d.,]*\d)/g, "I"),
    // “I'11” is a scanned “I'll”.
    from.replace(/(?<=\p{L}['’])1+(?!\d)/gu, (digits) => "l".repeat(digits.length)),
  ];
  return ways.some((way) => explains(way.replace(/(?<=\d)[•·](?=\d)/g, "."), to, before));
}

function explains(from: string, to: string, before: string): boolean {
  const [old, next] = [tokensOf(from), tokensOf(to)];
  const numbers = next.map(({ text }) => text).filter(isNumber);
  let place = 0;
  for (const { text, at } of old) {
    if (!isNumber(text)) continue;
    const wanted = numbers[place];
    if (text === wanted || (wanted && isStuck(text, wanted))) place++;
    else if (!/^\d{1,3}$/.test(text) || !AFTER_WORDS.test(before + from.slice(0, at))) return false;
  }
  if (place < numbers.length) return false;
  const words = old.map(({ text }) => text).filter((text) => !isNumber(text));
  const mended = next.map(({ text }) => text).filter((text) => !isNumber(text));
  if (words.join("") === mended.join("")) return true;
  return words.length === mended.length && words.every((word, index) => isNear(word, mended[index]!));
}
/** A footnote number can stick to a number such as 5.21. */
const isStuck = (text: string, wanted: string) =>
  /[.,:]\d+$/.test(wanted) && text.startsWith(wanted) && /^\d{1,3}$/.test(text.slice(wanted.length));

function isNear(word: string, wanted: string): boolean {
  if (word === wanted) return true;
  if (/\p{N}/u.test(wanted)) return false;
  // “1s” is a scanned “is”. Beside a digit nothing else may change, because “5am” is not “am”.
  if (/\p{N}/u.test(word)) {
    return (
      word.length === wanted.length &&
      [...word].every((letter, index) => {
        const meant = wanted[index]!;
        return letter === meant || (DIGITS[letter] ?? "").includes(meant);
      })
    );
  }
  if (LOOKALIKES.some(([seen, meant]) => word.replace(seen, meant) === wanted)) return true;
  return distance(word, wanted) <= (word.length > 3 ? 2 : 1);
}

/** How many letters differ. It stops counting once that is more than anybody asks about. */
export function distance(one: string, other: string, most = Infinity): number {
  let row = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let i = 1; i <= one.length; i++) {
    const next = [i];
    for (let j = 1; j <= other.length; j++) {
      next.push(Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (one[i - 1] === other[j - 1] ? 0 : 1)));
    }
    row = next;
    if (Math.min(...row) > most) return most + 1;
  }
  return row[other.length]!;
}
