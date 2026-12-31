import { z } from "zod";
import type { Pace } from "./growth";
import type { EventKind } from "./log-words";
import { type MarkMade, MARKS } from "./marks";
import { FORM_PATHS, type FormPath } from "./menagerie/forms";
import type { FaunaPlan } from "./fauna";
import type { MotifKey } from "./motifs";
import { random } from "./random";
import type { Offer, SpecimenRecipe } from "./specimens";

/*
 * What decides when something happens on a planet and to whom. The same planet and day always give the same moments, so
 * a reload, a second tab or a clock that was set back never makes anything happen twice.
 */

export const DAY = 24 * 60 * 60_000;
/** After a longer absence only the last days are filled in. */
export const MOST_DAYS = 7;
/** Good meetings that make two finds friends. */
export const FRIENDLY = 5;
/** Meetings behind a pair that the journal already showed together. */
export const ACQUAINTED = 3;
/** Days on a planet before the first change, and between two changes. */
const READY_DAYS = [7, 14] as const;
export const MOST_MARKS = 3;

/** Entries a day on an empty planet and on a busy one. */
const RATES: Readonly<Record<Pace, readonly [empty: number, busy: number]>> = {
  off: [0, 0],
  quiet: [1, 2],
  normal: [2, 4],
  lively: [4, 8],
};
/** Residents that make a planet busy. */
const BUSY = 4;
/** More than any rate asks for, so a day has room to change its mind when someone moves in. */
const SLOTS = 12;

export interface Moment {
  at: number;
  /** The day and the place in it. It becomes part of an ID, so it holds nothing an ID may not. */
  key: string;
}
/** Moments that could hold an entry, first to last, after `from` and up to `to`. */
export function momentsBetween(seed: string, from: number, to: number): Moment[] {
  const found: Moment[] = [];
  for (let day = Math.floor(from / DAY); day * DAY <= to; day++) {
    const date = new Date(day * DAY).toISOString().slice(0, 10);
    const choose = random(seed, `day/${date}`);
    for (let slot = 0; slot < SLOTS; slot++) {
      const at = day * DAY + choose.int(0, DAY - 1);
      if (at > from && at <= to) found.push({ at, key: `${date}:${slot}` });
    }
  }
  return found.sort((one, other) => one.at - other.at);
}
/** Whether something happens at this moment, for so many residents then. The first places in a day come first. */
export function isActive(seed: string, { key }: Moment, pace: Pace, residents: number): boolean {
  const [date, slot] = key.split(":");
  const [empty, busy] = RATES[pace];
  const rate = empty + (busy - empty) * Math.min(1, residents / BUSY);
  // Some days are livelier than others, and over a week they even out.
  return Number(slot) < Math.round(rate * (0.5 + random(seed, `rate/${date}`).next()));
}

export interface Resident {
  id: string;
  kind: SpecimenRecipe["kind"];
  placedAt: string;
  offers: Offer;
  needs: Offer;
  temperament: string;
  /** What it grew from, the strongest first. */
  motifs: MotifKey[];
  plan: FaunaPlan | null;
}
export interface Bond {
  meetings: number;
  friendsAt: string | null;
}
/** The two in a fixed order, so a pair is one pair. */
export const pairOf = (one: string, other: string): [string, string] =>
  one < other ? [one, other] : [other, one];
export const pairKey = (one: string, other: string): string => pairOf(one, other).join(" ");

const gives = (one: Resident, other: Resident) => one.offers === other.needs;
/** How likely two are to meet. Those who know each other meet again, so friendships form on a full planet too. */
export function pull(one: Resident, other: Resident, bond: Bond | undefined): number {
  const shared = one.motifs.filter((motif) => other.motifs.includes(motif)).length;
  return (
    1 +
    (gives(one, other) ? 3 : 0) +
    (gives(other, one) ? 3 : 0) +
    Math.min(2, shared) * 2 +
    (bond ? (bond.friendsAt ? 4 : 2 + bond.meetings * 3) : 0)
  );
}
const TOUCHY = /grumpy|proud|stubborn|nosy/i;
const EASY = /friendly|generous|patient|calm|gentle/i;
/** The chance that a meeting goes badly. */
export function friction(one: Resident, other: Resident, bond: Bond | undefined): number {
  const mood = [one, other].filter(({ kind }) => kind === "fauna").map(({ temperament }) => temperament);
  const chance =
    0.12 +
    mood.filter((words) => TOUCHY.test(words)).length * 0.1 -
    mood.filter((words) => EASY.test(words)).length * 0.04;
  return Math.max(0.03, bond?.friendsAt ? chance / 3 : chance);
}

/** What a place makes of whoever changes there. */
const PLACE_PATH: Readonly<Record<MotifKey, FormPath>> = {
  tide: "tide",
  beacon: "tide",
  river: "tide",
  orchard: "bloom",
  forest: "bloom",
  desert: "ember",
  ember: "ember",
  mountain: "wind",
  road: "wind",
  letter: "wind",
  bell: "wind",
  winter: "frost",
  star: "star",
  clock: "moon",
  mirror: "moon",
  city: "hearth",
  house: "hearth",
  library: "hearth",
};
export const placePath = (motif: MotifKey): FormPath => PLACE_PATH[motif];
const FLIERS: readonly FaunaPlan[] = ["bird", "moth", "owl", "cloud"];
const SWIMMERS: readonly FaunaPlan[] = ["fish", "ray", "crab", "jelly", "serpent"];
const HOMELY: readonly FaunaPlan[] = ["house", "chair", "book", "lantern"];
/** What a friend passes on: a plant its garden, one that flies its wings, and anyone else something of its own place. */
export function friendPath({ kind, plan, motifs }: Resident): FormPath {
  if (kind === "flora") return "bloom";
  if (plan && FLIERS.includes(plan)) return "wind";
  if (plan && SWIMMERS.includes(plan)) return "tide";
  if (plan && HOMELY.includes(plan)) return "hearth";
  return motifs[0] ? placePath(motifs[0]) : "hearth";
}

/** Whether enough time has passed for its next form. */
export const isReady = (
  { placedAt, evolvedAt }: { placedAt: string; evolvedAt: string | null },
  at: number,
): boolean =>
  at - Date.parse(placedAt) >= READY_DAYS[0] * DAY &&
  (evolvedAt === null || at - Date.parse(evolvedAt) >= READY_DAYS[1] * DAY);

/** What waits for a model while a creature changes. */
export const evolving = z.strictObject({
  path: z.enum(FORM_PATHS),
  event: z.string().max(300),
  why: z.string().max(200),
  seed: z.string().max(300),
});
export type Evolving = z.infer<typeof evolving>;

const marks: z.ZodType<MarkMade[]> = z
  .array(z.strictObject({ kind: z.enum(MARKS), at: z.int().min(0).max(99) }))
  .max(MOST_MARKS);
export function readMarks(stored: string): MarkMade[] {
  try {
    return marks.safeParse(JSON.parse(stored)).data ?? [];
  } catch {
    return [];
  }
}

/** One piece of a line. A find or a work can be followed to its own page. */
export type LogPart = string | { name: string; find: string } | { name: string; work: string };
export interface LogEntry {
  id: string;
  at: string;
  kind: EventKind;
  isBig: boolean;
  parts: LogPart[];
}
export interface LogPage {
  entries: LogEntry[];
  next: string | null;
}
/** The latest big moment on any planet. */
export interface PlanetNews extends LogEntry {
  planet: { id: string; name: string };
}
interface Visited {
  /** Something happened, so what the page shows may be out of date. */
  changed: boolean;
  /** A next form or a line about a friendship waits for a model. */
  isWaiting: boolean;
}
export interface PlanetsNews extends Visited {
  news: PlanetNews | null;
}
export interface Lived extends Visited {
  /** Since the reader last looked: how much happened, and the newest big moments. */
  away: { total: number; big: PlanetNews[] } | null;
}
export const liveInput = z.strictObject({
  ids: z.array(z.string().min(1).max(100)).max(100),
  /** When the reader last looked at Planets. */
  since: z.iso.datetime().nullable().optional(),
});

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Fill in the names of a line. A name that starts a sentence starts with a capital. */
export function partsOf(line: string, names: Readonly<Record<string, LogPart>>): LogPart[] {
  let isStart = true;
  return line
    .split(/(\{[a-z]+\})/)
    .filter(Boolean)
    .map((piece) => {
      const part = piece.startsWith("{") ? (names[piece.slice(1, -1)] ?? "something") : piece;
      const starts = isStart;
      isStart = part === piece && /[.!?] $/.test(piece);
      if (!starts) return part;
      return typeof part === "string" ? capital(part) : { ...part, name: capital(part.name) };
    });
}
