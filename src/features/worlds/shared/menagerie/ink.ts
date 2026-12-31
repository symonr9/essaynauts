import { ACCENT, BODY, type Canvas, INK, type Point, type Raster, type Tone } from "../raster";

/** Every creature here is drawn on a square this wide, standing on the ground near its bottom edge. */
export const SIDE = 48;

/** Inks after the shared ones. `paletteOf` in `creatures.ts` lists their colors in this order. */
export const ITEM: Tone = [10, 11, 12];
export const ITEM_TWO: Tone = [13, 14, 15];
export const RED: Tone = [17, 18, 19];
export const BEAK: Tone = [20, 21, 22];
export const DARK: Tone = [23, 24, 25];
export const WHITE: Tone = [26, 27, 28];
export const PATTERN: Tone = [29, 30, 31];
export const LEAF: Tone = [32, 33, 34];
/** A second animal's head keeps its own colors, this many inks after a body's. */
export const HEAD_INKS = 33;
/** Limbs on the far side, one step darker. */
export const FAR: Tone = [INK.shade, INK.shade, INK.base];
export const FAR_ACCENT: Tone = [INK.accentShade, INK.accentShade, INK.accent];
export { ACCENT, BODY };

/** Where a drawing can hold something, and where its head is when another part needs to join it. */
export interface Anchor {
  x: number;
  y: number;
  /** It holds things below it, on strings that start at this height. */
  hang?: number;
  hx?: number;
  hy?: number;
  hr?: number;
}

export const oval = (art: Canvas, x: number, y: number, rx: number, ry: number, tone: Tone) =>
  art.part(art.mask().ellipse(x, y, rx, ry), tone);
export const stroke = (
  art: Canvas,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  from: number,
  to: number,
  tone: Tone,
) => art.part(art.mask().line(x0, y0, x1, y1, from, to), tone);
export const limb = (
  art: Canvas,
  ends: readonly [number, number, number, number],
  from: number,
  to: number,
  tone: Tone,
) => stroke(art, ...ends, from, to, tone);
export const bend = (art: Canvas, a: Point, b: Point, c: Point, from: number, to: number, tone: Tone) =>
  art.part(art.mask().curve(a, b, c, from, to), tone);
export const shape = (art: Canvas, points: readonly Point[], tone: Tone) =>
  art.part(art.mask().polygon(points), tone);
export const box = (art: Canvas, x0: number, y0: number, x1: number, y1: number, tone: Tone) =>
  art.part(art.mask().rect(x0, y0, x1, y1), tone);
export const fillBox = (art: Canvas, x0: number, y0: number, x1: number, y1: number, ink: number) =>
  art.flat(art.mask().rect(x0, y0, x1, y1), ink);
export const thin = (art: Canvas, x0: number, y0: number, x1: number, y1: number, ink: number) =>
  art.flat(art.mask().line(x0, y0, x1, y1, 1), ink);

export function eye(art: Canvas, left: number, top: number): void {
  const [x, y] = [Math.round(left), Math.round(top)];
  art.put(x, y, INK.glint);
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const)
    art.put(x + dx, y + dy, INK.eye);
}

const toward = (hex: string, to: number, by: number) =>
  "#" +
  [1, 3, 5]
    .map((at) =>
      Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - by) + to * by)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
/** Two colors such as "9b5f3c 3f2c28" with a shade and a light of each. */
export const colorsOf = (pair: string): string[] =>
  pair.split(" ").flatMap((hex) => [`#${hex}`, toward(`#${hex}`, 30, 0.34), toward(`#${hex}`, 255, 0.36)]);

/** The body colors, then the accent colors, for a drawing made by hand. */
export const slug = (name: string) => name.toLowerCase().replaceAll(" ", "-");

/** Everything above its feet, one pixel higher. A top row that is in use stays, so nothing is cut off. */
export function raised({ width, height, data }: Raster): Raster {
  const feet = height - 9;
  if (data.subarray(0, width).some((ink) => ink > 0)) return { width, height, data };
  const moved = data.slice();
  moved.copyWithin(0, width, feet * width);
  return { width, height, data: moved };
}
