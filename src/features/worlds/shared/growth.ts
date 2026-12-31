import type { Stage } from "./planet";

export const WORKS_PER_PLANET = 5;
export const NOTES_PER_PLANT = 5;
export const PLANET_CAPACITY = 12;
export const MOST_PER_FIND = 20;
export const MOST_CAPACITY = 24;
/** How often things happen on planets. */
export const PACES = ["off", "quiet", "normal", "lively"] as const;
export type Pace = (typeof PACES)[number];
/** An import brings this many planets at most, however many works are in it. */
export const PLANETS_PER_IMPORT = 5;

const DAY = 24 * 60 * 60_000;
/** Days until a planet has its first scenery and all of it, when nobody moves in sooner. */
export const SCENERY_DAYS = [7, 30] as const;

/** The scenery a planet has reached by itself. */
export function stageByTime(growsFrom: string, now: Date): Stage {
  const days = (now.getTime() - Date.parse(growsFrom)) / DAY;
  return days >= SCENERY_DAYS[1] ? 2 : days >= SCENERY_DAYS[0] ? 1 : 0;
}
/** The scenery its residents bring: the first find, then half of what it can hold. */
export const stageByResidents = (residents: number, capacity: number): Stage =>
  residents >= Math.ceil(capacity / 2) && residents > 0 ? 2 : residents > 0 ? 1 : 0;

export const most = (...stages: number[]): Stage => Math.min(2, Math.max(0, ...stages)) as Stage;

/** How a plant looks before it is full grown. Seeds and sprouts share one shape each. */
export type Youth = "seed" | "sprout" | "young";
export const youthOf = (notes: number, goal: number): Youth =>
  notes <= 1 ? "seed" : notes * 2 < goal || (notes === 2 && goal > 3) ? "sprout" : "young";
