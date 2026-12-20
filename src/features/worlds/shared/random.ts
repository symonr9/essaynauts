/** A number from text, spread evenly over 32 bits. Not for secrets. */
function hash(text: string): number {
  let value = 2166136261;
  for (let at = 0; at < text.length; at++) value = Math.imul(value ^ text.charCodeAt(at), 16777619);
  value ^= value >>> 16;
  value = Math.imul(value, 2246822507);
  value ^= value >>> 13;
  value = Math.imul(value, 3266489909);
  return (value ^ (value >>> 16)) >>> 0;
}

export interface Random {
  /** From 0 up to 1. */
  next: () => number;
  /** A whole number from low to high, both included. */
  int: (low: number, high: number) => number;
  pick: <T>(from: readonly T[]) => T;
  chance: (of: number) => boolean;
}

/**
 * Repeatable choices for one purpose. Each purpose has its own name, so a new rule about clouds cannot move a
 * mountain.
 */
export function random(seed: string, purpose: string): Random {
  let state = hash(`${seed}:${purpose}`);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: (from) => from[Math.floor(next() * from.length)]!,
    chance: (of) => next() < of,
  };
}

export const TIERS = ["common", "rare", "mythical"] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_LABEL: Record<Tier, string> = { common: "Common", rare: "Rare", mythical: "Mythical" };

/** 78 in 100 are Common, 20 Rare and 2 Mythical. */
export const tierOf = (draw: number): Tier => (draw < 78 ? "common" : draw < 98 ? "rare" : "mythical");
/** Drawn once from the event's own seed, so no retry, relink or redraw can change it. */
export const drawTier = (seed: string): Tier => tierOf(random(seed, "tier").int(0, 99));
