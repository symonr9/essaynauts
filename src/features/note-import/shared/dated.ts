import { labelOf } from "./labels";

/** A thought with a number and a day, as some readers keep them in one long file. */
export interface Dated {
  /** Its first and last line, counted from 1. */
  start: number;
  end: number;
  number: number;
  /** The day it was written, or null when the text names none that can be right. */
  day: string | null;
}
const DAY = String.raw`(\d{1,2})([/.-])(\d{1,2})[/.-](\d{4}|\d{2})`;
/** A longer line is no heading. This also bounds the work on one. */
const LONGEST = 80;
const short = (line: string) =>
  line.length <= 4 * LONGEST && line.trim().length <= LONGEST ? line.trim() : "";
const HEAD = new RegExp(
  String.raw`^\s*(?:#{1,6}\s*)?\**(thought|idea|reflection|entry|note)\s*#?\s?(\d{1,6})\**\s*[:.,–—-]?\s*(?:\(?${DAY}\)?)?\**\s*$`,
  "i",
);
const ONLY_DAY = new RegExp(String.raw`^\s*\**\(?${DAY}\)?\**\s*$`);

type Written = [first: string, sign: string, second: string, year: string];
/** Whether the day comes before the month. One day after the twelfth settles it for the whole file. */
function isDayFirst(days: Written[]): boolean {
  if (days.some(([first]) => Number(first) > 12)) return true;
  if (days.some(([, , second]) => Number(second) > 12)) return false;
  return days.length > 0 && days.every(([, sign]) => sign === ".");
}
/** Days to come are no days it was written. */
function dayIn([first, , second, year]: Written, isFirst: boolean, today: string): string | null {
  const [day, month] = isFirst ? [first, second] : [second, first];
  const full = year.length === 2 ? `20${year}` : year;
  const iso = `${full}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const time = new Date(`${iso}T00:00:00Z`);
  const isReal = !Number.isNaN(time.getTime()) && time.toISOString().startsWith(iso);
  return isReal && iso <= today && iso >= "1900" ? iso : null;
}
/** Tomorrow in the time zone of the app is today somewhere else. */
export const latestDay = (now: string) => new Date(Date.parse(now) + 86_400_000).toISOString().slice(0, 10);

/** Find them. Each one goes on, with its empty lines, until the next one, a heading or the name of a work. */
export function datedIn(lines: string[], today: string): Dated[] {
  const heads = lines.flatMap((line, index) => {
    const found = HEAD.exec(short(line));
    if (!found) return [];
    const [, word, number, ...own] = found;
    let day = own[0] === undefined ? null : (own as Written);
    for (let next = index + 1; !day && next <= index + 2 && next < lines.length; next++) {
      const below = ONLY_DAY.exec(short(lines[next]!));
      if (below) day = below.slice(1) as Written;
      else if (lines[next]!.trim()) break;
    }
    return [{ index, word: word!.toLowerCase(), number: Number(number), day }];
  });
  // Numbers alone can be "Note 1" and "Note 2" about a book. One that lacks its day is still one of them when another
  // with the same word has one.
  const words = new Set(heads.flatMap(({ word, day }) => (day ? [word] : [])));
  const kept = heads.filter(({ word }) => words.has(word));
  const isFirst = isDayFirst(kept.flatMap(({ day }) => (day ? [day] : [])));
  return kept.map(({ index, number, day }, at) => {
    let end = index + 1;
    const until = kept[at + 1]?.index ?? lines.length;
    while (end < until && !/^\s*#{1,6}\s*\S/.test(lines[end]!) && labelOf(lines[end]!)?.label !== "work")
      end++;
    while (end > index + 1 && !/[\p{L}\p{N}]/u.test(lines[end - 1]!)) end--;
    return {
      start: index + 1,
      end,
      number,
      day: day && dayIn(day, isFirst, today),
    };
  });
}

/** Whether a text begins with one. */
export const beginsDated = (text: string, today: string): boolean => {
  const lines = text.split("\n");
  return HEAD.test(short(lines[0]!)) && datedIn(lines, today)[0]?.start === 1;
};

/** The lines without them. The places of the others stay the same. */
export function withoutDated(lines: string[], dated: Dated[]): string[] {
  const rest = [...lines];
  for (const { start, end } of dated) rest.fill("", start - 1, end);
  return rest;
}
