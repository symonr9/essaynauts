/** What an event can leave on a planet for good. */
export const MARKS = ["crater", "lake", "ring", "canyon", "volcano"] as const;
export type Mark = (typeof MARKS)[number];
/** One of them, with a number from 0 to 99 that settles how it looks. */
export interface MarkMade {
  kind: Mark;
  at: number;
}
