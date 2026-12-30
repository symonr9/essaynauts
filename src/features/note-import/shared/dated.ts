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
/** A longer line is no heading. This also bounds the work on one. */
const LONGEST = 80;
const short = (line: string) =>
  line.length <= 4 * LONGEST && line.trim().length <= LONGEST ? line.trim() : "";
const HEAD =
  /^(?:#{1,6}\s*)?\**(thought|idea|reflection|entry|note)\s*#?\s?(\d{1,6})(?!\d)\**\s*[:.,–—-]?\s*(.*)$/i;
const NUMBERS = /^(\d{1,2})([/.-])(\d{1,2})[/.-](\d{4}|\d{2})$/;
const YEAR_FIRST = /^(\d{4})([/.-])(\d{1,2})\2(\d{1,2})$/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const MONTH_FIRST = new RegExp(String.raw`^${MONTH}\s*(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$`, "i");
const DAY_FIRST = new RegExp(
  String.raw`^(\d{1,2})(?:st|nd|rd|th)?\.?\s*(?:of\s+)?${MONTH},?\s+(\d{4})$`,
  "i",
);
const WEEKDAY = String.raw`\(?(?:mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\.?\)?`;
const TIME = String.raw`(?:\d{1,2}(?::\d{2}){1,2}(?:\s?[ap]\.?m\.?)?|\d{1,2}\s?[ap]\.?m\.?)`;
const BEFORE = new RegExp(String.raw`^(?:${WEEKDAY}|${TIME})(?:\s*[,–—-]\s*|\s+)`, "i");
const AFTER = new RegExp(
  String.raw`(?:\s*[,–—-]\s*|\s+(?:at\s+)?|(?<=\d)T(?=\d))(?:${WEEKDAY}|${TIME})$`,
  "i",
);
/** Whoever writes about older days, such as those of a war, has notes on history. */
const FIRST_YEAR = 1980;

/** Two numbers can be either way round. In any other form it is clear which one is the month. */
type Written = [first: string, sign: string, second: string, year: string];
type Day = { isClear: true; iso: string } | { isClear: false; written: Written };
const isoOf = (year: string, month: string | number, day: string) =>
  `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
const monthOf = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** The day that is all of these words, with a weekday or a time beside it. */
function readDay(words: string): Day | null {
  let text = words.replace(/^[\s*(]+|[\s*]+$/g, "");
  // One weekday and one time at most, on either side.
  for (let part = 0; part < 2; part++) text = text.replace(BEFORE, "").replace(AFTER, "");
  text = text.replace(/\)$/, "");
  const numbers = NUMBERS.exec(text);
  if (numbers) return { isClear: false, written: numbers.slice(1) as Written };
  const year = YEAR_FIRST.exec(text);
  if (year) return { isClear: true, iso: isoOf(year[1]!, year[3]!, year[4]!) };
  const month = MONTH_FIRST.exec(text);
  if (month) return { isClear: true, iso: isoOf(month[3]!, monthOf(month[1]!), month[2]!) };
  const day = DAY_FIRST.exec(text);
  if (day) return { isClear: true, iso: isoOf(day[3]!, monthOf(day[2]!), day[1]!) };
  return null;
}
/** Whether the day comes before the month. One day after the twelfth settles it for the whole file. */
function isDayFirst(days: Written[]): boolean {
  if (days.some(([first]) => Number(first) > 12)) return true;
  if (days.some(([, , second]) => Number(second) > 12)) return false;
  return days.length > 0 && days.every(([, sign]) => sign === ".");
}
const yearOf = (day: Day) => Number(day.isClear ? day.iso.slice(0, 4) : day.written[3].padStart(4, "20"));
/** Days to come are no days it was written. */
function dayIn(day: Day, isFirst: boolean, today: string): string | null {
  let iso = day.isClear ? day.iso : "";
  if (!day.isClear) {
    const [first, , second, year] = day.written;
    iso = isoOf(year.length === 2 ? `20${year}` : year, isFirst ? second : first, isFirst ? first : second);
  }
  const time = new Date(`${iso}T00:00:00Z`);
  const isReal = !Number.isNaN(time.getTime()) && time.toISOString().startsWith(iso);
  return isReal && iso <= today && iso >= "1900" ? iso : null;
}
/** Tomorrow in the time zone of the app is today somewhere else. */
export const latestDay = (now: string) => new Date(Date.parse(now) + 86_400_000).toISOString().slice(0, 10);

/** "Thought 12", alone or with its day after it. */
function headIn(line: string) {
  const [, word, number, rest] = HEAD.exec(short(line)) ?? [];
  if (word === undefined) return null;
  const day = readDay(rest!);
  return day || !/[^\s*]/.test(rest!) ? { word: word.toLowerCase(), number: Number(number), day } : null;
}

/** Find them. Each one goes on, with its empty lines, until the next one, a heading or the name of a work. */
export function datedIn(lines: string[], today: string): Dated[] {
  const heads = lines.flatMap((line, index) => {
    const found = headIn(line);
    if (!found) return [];
    let { day } = found;
    for (let next = index + 1; !day && next <= index + 2 && next < lines.length; next++) {
      day = readDay(short(lines[next]!));
      if (lines[next]!.trim()) break;
    }
    return [{ ...found, index, day }];
  });
  // Numbers alone can be "Note 1" and "Note 2" about a book. One that lacks its day is still one of them when another
  // with the same word has one.
  const words = new Set(heads.flatMap(({ word, day }) => (day && yearOf(day) >= FIRST_YEAR ? [word] : [])));
  const kept = heads.filter(({ word }) => words.has(word));
  const isFirst = isDayFirst(kept.flatMap(({ day }) => (day && !day.isClear ? [day.written] : [])));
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
  return headIn(lines[0]!) !== null && datedIn(lines, today)[0]?.start === 1;
};

/** The lines without them. The places of the others stay the same. */
export function withoutDated(lines: string[], dated: Dated[]): string[] {
  const rest = [...lines];
  for (const { start, end } of dated) rest.fill("", start - 1, end);
  return rest;
}
