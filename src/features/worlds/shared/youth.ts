import { drawFlora, type Growth } from "./flora";
import type { Youth } from "./growth";
import { SPRITE } from "./fauna";
import { Canvas, type Raster } from "./raster";

/* Every plant starts as the same seed and sprout, in its own colors. Digits are inks, as in any other plant. */
const SEED = [
  "......3..",
  ".....3...",
  "....33...",
  "..44442..",
  ".4444222.",
  ".4442222.",
  "444222223",
  "442222233",
  ".22222233",
  ".22222333",
  "..223333.",
  "....33...",
];
const SPROUT = [
  ".....222.........",
  ".4442222.....444.",
  "4442223332.444222",
  "44222233322422222",
  ".222233332222223.",
  "...33332222233...",
  ".......222.......",
  "........23.......",
  "........23.......",
  ".......223.......",
  ".......23........",
  ".......23........",
  ".......223.......",
  "......32223......",
];
const BOTTOM = { seed: 29, sprout: 30 } as const;

/** A plant before it is full grown. `share` is how much of it is there, from 0 to 1. */
export function drawYoung(youth: Youth, growth?: Growth, share = 0): Raster {
  if (youth === "young" && growth) {
    const isTaller = share >= 0.7;
    // Shorter, with fewer leaves and no flower. The full plant is always larger.
    return drawFlora({
      ...growth,
      bloom: "none",
      height: isTaller ? Math.min(growth.height - 3, 19) : Math.min(growth.height - 6, 13),
      count: isTaller ? Math.min(growth.count, 4) : Math.min(growth.count, 3),
    });
  }
  const kind = youth === "seed" ? "seed" : "sprout";
  const rows = kind === "seed" ? SEED : SPROUT;
  const art = new Canvas(SPRITE, SPRITE);
  const left = Math.floor((SPRITE - rows[0]!.length) / 2);
  rows.forEach((row, y) =>
    [...row].forEach((digit, x) => {
      if (digit !== ".") art.put(left + x, BOTTOM[kind] - rows.length + 1 + y, Number(digit));
    }),
  );
  return art;
}
