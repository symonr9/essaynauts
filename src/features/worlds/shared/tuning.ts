import { z } from "zod";
import type { Random, Tier } from "./random";

const percent = z.int().min(0).max(100);
const luck = z.number().min(0).max(10).multipleOf(0.5);

/** How the reader likes new discoveries made. It guides what comes next and never changes what was found. */
export const tuning = z.strictObject({
  /** 0 keeps to what nature could make. 100 rarely does. */
  fantasy: percent,
  /** 0 is muted and 100 is vivid. */
  color: percent,
  /** How closely shapes, colors and habits follow the work or essay a discovery came from. 0 leaves them to chance. */
  source: percent.default(85),
  /** How many more places and objects from the book a planet shows, beyond its first two. */
  detail: z.int().min(0).max(4),
  /** Multiplies the chance of Rare and Mythical. */
  planetLuck: luck,
  floraLuck: luck,
  faunaLuck: luck,
  /** How many keywords an essay gives for every 100 words. They decide what its Fauna is. */
  keywordRate: z.int().min(4).max(16).default(8),
  /** How much more a word in the title counts, and one that names an idea such as grief. */
  titleWeight: z.int().min(0).max(6).default(2),
  ideaWeight: z.int().min(1).max(6).default(3),
  /** The largest share of keywords that can be verbs, out of 100. */
  verbShare: z.int().min(0).max(60).default(33),
});
export type Tuning = z.infer<typeof tuning>;

export const BALANCED: Tuning = {
  fantasy: 50,
  color: 50,
  source: 85,
  detail: 3,
  planetLuck: 1,
  floraLuck: 1,
  faunaLuck: 1,
  keywordRate: 8,
  titleWeight: 2,
  ideaWeight: 3,
  verbShare: 33,
};
export const PRESETS = [
  { value: "natural", label: "Naturalist", tuning: { ...BALANCED, fantasy: 5, color: 30 } },
  { value: "balanced", label: "Balanced", tuning: BALANCED },
  { value: "dream", label: "Dreamlike", tuning: { ...BALANCED, fantasy: 90, color: 80 } },
] as const;

/** Saved choices from another version fall back one by one, so a new control never discards the others. */
export function readTuning(stored: unknown): Tuning {
  const from = typeof stored === "object" && stored !== null ? (stored as Record<string, unknown>) : {};
  const kept = Object.entries(tuning.shape).flatMap(([key, shape]) => {
    const value = shape.safeParse(from[key]);
    return value.success ? [[key, value.data]] : [];
  });
  return { ...BALANCED, ...Object.fromEntries(kept) };
}

/** The chance of each tier out of 100. With no added luck this is 78, 20 and 2. */
export function oddsOf(luck: number): Record<Tier, number> {
  const total = 78 + 22 * luck;
  return { common: 7800 / total, rare: (2000 * luck) / total, mythical: (200 * luck) / total };
}

/** Keep to what the source suggests, as often as the reader asked. Always one draw, so later choices never move. */
export function follow<T>(choose: Random, source: number, suited: readonly T[], all: readonly T[]): T {
  const [chance, at] = [choose.next(), choose.next()];
  const pool = suited.length && chance < source / 100 ? suited : all;
  return pool[Math.floor(at * pool.length)]!;
}

/** How far a choice leans from the middle: negative toward nature, positive toward fantasy. From -1 to 1. */
export const leanOf = (fantasy: number) => (fantasy - 50) / 50;

/** Swap a choice for one that suits the reader's taste, more often the further the taste is from the middle. */
export function lean<T>(
  choose: Random,
  fantasy: number,
  value: T,
  natural: readonly T[],
  strange: readonly T[],
): T {
  const by = leanOf(fantasy);
  // Both draws always happen, so later choices never move.
  const [chance, at] = [choose.next(), choose.next()];
  const pool = by < 0 ? natural : strange;
  if (!pool.length || pool.includes(value) || chance >= Math.abs(by)) return value;
  return pool[Math.floor(at * pool.length)]!;
}

/** Move a color toward gray or away from it. The middle leaves it exactly as it was. */
export function tint(hex: string, color: number): string {
  if (color === 50) return hex;
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const gray = channels[0]! * 0.3 + channels[1]! * 0.59 + channels[2]! * 0.11;
  const by = color < 50 ? 0.35 + (color / 50) * 0.65 : 1 + ((color - 50) / 50) * 0.7;
  return `#${channels
    .map((channel) => Math.round(Math.min(255, Math.max(0, gray + (channel - gray) * by))))
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}
