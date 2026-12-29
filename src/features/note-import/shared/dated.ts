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
const DAY = String.raw`(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})`;
const HEAD = new RegExp(
  String.raw`^\s*(?:#{1,6}\s*)?\**(?:thought|idea|reflection|entry|note)\s*#?\s?(\d{1,6})\**\s*[:.,–—-]?\s*(?:\(?${DAY}\)?)?\**\s*$`,
  "i",
);
const ONLY_DAY = new RegExp(String.raw`^\s*\**\(?${DAY}\)?\**\s*$`);

/** A day as it is written in the United States, unless only the other order can be right. Days to come are no days it was written. */
function dayIn(first: string, second: string, year: string, today: string): string | null {
  const [a, b] = [Number(first), Number(second)];
  const [month, day] = a > 12 ? [b, a] : [a, b];
  const pad = (part: number) => String(part).padStart(2, "0");
  const iso = `${year.length === 2 ? `20${year}` : year}-${pad(month)}-${pad(day)}`;
  const time = new Date(`${iso}T00:00:00Z`);
  const isReal = !Number.isNaN(time.getTime()) && time.toISOString().startsWith(iso);
  return isReal && iso <= today && iso >= "1900" ? iso : null;
}
/** Tomorrow in the time zone of the app is today somewhere else. */
export const latestDay = (now: string) => new Date(Date.parse(now) + 86_400_000).toISOString().slice(0, 10);

/** This many without a day still make a file of numbered thoughts. */
const LEAST = 3;

/** Find them. Each one goes on, with its empty lines, until the next one, a heading or the name of a work. */
export function datedIn(lines: string[], today: string): Dated[] {
  const heads = lines.flatMap((line, index) => {
    const found = HEAD.exec(line);
    if (!found) return [];
    const [, number, ...own] = found;
    let day = own[0] === undefined ? null : own;
    for (let next = index + 1; !day && next <= index + 2 && next < lines.length; next++) {
      const below = ONLY_DAY.exec(lines[next]!);
      if (below) day = below.slice(1);
      else if (lines[next]!.trim()) break;
    }
    return [{ index, number: Number(number), day }];
  });
  const isFile = heads.length >= LEAST;
  const kept = heads.filter(({ day }) => day !== null || isFile);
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
      day: day && dayIn(day[0]!, day[1]!, day[2]!, today),
    };
  });
}

/** The lines without them. The places of the others stay the same. */
export function withoutDated(lines: string[], dated: Dated[]): string[] {
  const rest = [...lines];
  for (const { start, end } of dated) rest.fill("", start - 1, end);
  return rest;
}
