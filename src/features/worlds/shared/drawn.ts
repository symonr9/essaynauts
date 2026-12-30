import { z } from "zod";
import { colorsOf } from "./menagerie/ink";
import { Canvas, INK, type Mask, type Raster, type Tone } from "./raster";

/*
 * A creature or a plant that a model designed. The model sends a short list of shapes and words. The app draws them on the same
 * grid, with the same outline and three tones as every built-in one, so no design can leave the style.
 */

/** The same square as every creature from keywords. */
const SIDE = 48;
/** The lowest row of its feet. The outline goes one row below. */
const FLOOR = 45;
const MOST_COLORS = 8;
const MOST_PARTS = 48;
/** Fewer pixels than this would be a speck, and more a solid block. */
const LEAST_PIXELS = 140;
const MOST_PIXELS = 1900;

export const SHAPES = ["oval", "box", "line", "curve", "poly"] as const;
type Shape = (typeof SHAPES)[number];
/** How many numbers each shape needs. A polygon takes any even number from six. */
const NUMBERS: Record<Exclude<Shape, "poly">, number> = { oval: 4, box: 4, line: 6, curve: 8 };

/** A link, markup or a line break has no place in a field guide, and would only come from words that were not meant. */
export const says = (most: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(most)
    .regex(/^[^<>{}[\]\\\p{C}\p{Zl}\p{Zp}]+$/u)
    .refine((text) => !/https?:|www\.|\w@\w/i.test(text) && !/\p{Default_Ignorable_Code_Point}/u.test(text));

export const part = z
  .strictObject({
    shape: z.enum(SHAPES),
    /** The place of its color in the list, from 0. */
    color: z
      .int()
      .min(0)
      .max(MOST_COLORS - 1),
    at: z.array(z.number().min(-8).max(56)).min(4).max(24),
    /** Flat parts have no outline or shading. They are for small details. */
    flat: z.boolean(),
  })
  .refine(({ shape, at }) =>
    shape === "poly" ? at.length >= 6 && at.length % 2 === 0 : at.length === NUMBERS[shape],
  );

export const HISTORY = ["height", "weight", "lifespan", "awake", "voice", "senses", "signs"] as const;
export const HISTORY_LABEL: Record<(typeof HISTORY)[number], string> = {
  height: "Height",
  weight: "Weight",
  lifespan: "Lifespan",
  awake: "Awake",
  voice: "Voice",
  senses: "Senses",
  signs: "Signs to look for",
};
const trait = says(110);

/** One design as a model sends it. `docs/ai/schemas/fauna-design.v1.schema.json` says the same. */
export const faunaDesign = z.strictObject({
  name: says(40),
  about: says(400),
  power: says(200).nullable(),
  size: trait,
  personality: trait,
  moves: trait,
  eats: trait,
  history: z.strictObject({
    height: trait,
    weight: trait,
    lifespan: trait,
    awake: trait,
    voice: trait,
    senses: trait,
    signs: trait,
  }),
  colors: z
    .array(z.string().regex(/^#?[0-9a-f]{6}$/i))
    .min(3)
    .max(MOST_COLORS),
  parts: z.array(part).min(3).max(MOST_PARTS),
  eyes: z.array(z.strictObject({ x: z.int().min(0).max(46), y: z.int().min(0).max(46) })).max(6),
});
export type FaunaDesign = z.infer<typeof faunaDesign>;

/** The design as it is kept. */
export const drawnShape = z
  .strictObject({ v: z.literal(1), ...faunaDesign.shape })
  .refine(({ colors, parts }) => parts.every(({ color }) => color < colors.length));
export type Drawn = z.infer<typeof drawnShape>;

/** The words a plant's entry has under Natural history. */
export const PLANT_HISTORY = [
  "height",
  "spread",
  "lifespan",
  "flowers",
  "scent",
  "visitors",
  "seeds",
  "roots",
] as const;
export const PLANT_HISTORY_LABEL: Record<(typeof PLANT_HISTORY)[number], string> = {
  height: "Height",
  spread: "Spread",
  lifespan: "Lifespan",
  flowers: "Flowers",
  scent: "Scent",
  visitors: "Visitors",
  seeds: "Spreads by",
  roots: "Roots",
};

/** One plant as a model sends it. `docs/ai/schemas/flora-design.v1.schema.json` says the same. */
export const floraDesign = z.strictObject({
  name: says(40),
  about: says(400),
  power: says(200).nullable(),
  size: trait,
  light: trait,
  water: trait,
  history: z.strictObject({
    height: trait,
    spread: trait,
    lifespan: trait,
    flowers: trait,
    scent: trait,
    visitors: trait,
    seeds: trait,
    roots: trait,
  }),
  colors: faunaDesign.shape.colors,
  parts: faunaDesign.shape.parts,
});
export const drawnPlant = z
  .strictObject({ v: z.literal(1), ...floraDesign.shape })
  .refine(({ colors, parts }) => parts.every(({ color }) => color < colors.length));
export type DrawnPlant = z.infer<typeof drawnPlant>;

/** What a picture needs, from a creature or a plant. */
type Shown = Pick<Drawn, "colors" | "parts"> & Partial<Pick<Drawn, "eyes">>;

/** The first two colors are the body and its accent, where every other creature has them. Eyes come between. */
const toneOf = (color: number): Tone => {
  const base = color < 2 ? INK.base + color * 3 : INK.extra + (color - 2) * 3;
  return [base, base + 1, base + 2];
};

export function drawnColors({ colors }: Shown): string[] {
  const tones = colors.flatMap((hex) => colorsOf(hex.replace("#", "").toLowerCase()));
  return ["#171423", ...tones.slice(0, 6), "#12101c", "#ffffff", ...tones.slice(6)];
}

function maskOf(
  art: Canvas,
  { shape, at: points }: Drawn["parts"][number],
  [left, top]: readonly [number, number],
): Mask {
  const mask = art.mask();
  // Where a shape stands moves with the picture. How large it is does not.
  const places =
    shape === "oval" ? 2 : shape === "line" || shape === "box" ? 4 : shape === "curve" ? 6 : Infinity;
  const at = points.map((value, index) => (index < places ? value + (index % 2 ? top : left) : value));
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = at;
  // A stroke wider than this would cover the picture.
  const wide = (width: number) => Math.min(20, Math.max(1, width));
  switch (shape) {
    case "oval":
      return mask.ellipse(a, b, Math.max(0.5, c), Math.max(0.5, d));
    case "box":
      return mask.rect(Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d));
    case "line":
      return mask.line(a, b, c, d, wide(e), wide(f));
    case "curve":
      return mask.curve([a, b], [c, d], [e, f], wide(g), wide(h));
    case "poly":
      return mask.polygon(
        Array.from({ length: at.length / 2 }, (_, point) => [at[point * 2]!, at[point * 2 + 1]!] as const),
      );
  }
}

/** Paint shapes in order, far ones first. `from` is where the corner of the model's square is on the canvas. */
export function drawParts(
  art: Canvas,
  parts: Drawn["parts"],
  tones: (color: number) => Tone,
  from: readonly [x: number, y: number] = [0, 0],
): void {
  for (const one of parts) {
    const mask = maskOf(art, one, from);
    if (one.flat) art.flat(mask, tones(one.color)[0]);
    else art.part(mask, tones(one.color));
  }
}

/** Draw it standing on the ground in the middle, wherever the model put it. The second pose lifts it one pixel. */
export function drawDrawn({ parts, eyes = [] }: Shown, pose: 0 | 1 = 0): Raster {
  const art = new Canvas(SIDE, SIDE);
  drawParts(art, parts, toneOf);
  for (const { x, y } of eyes) {
    art.put(x, y, INK.glint);
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const)
      art.put(x + dx, y + dy, INK.eye);
  }
  const { left, right, bottom, count } = extent(art);
  if (!count) return art;
  const placed = new Canvas(SIDE, SIDE);
  return placed.stamp(art, Math.round((SIDE - 1 - left - right) / 2), FLOOR + 1 - bottom - pose);
}

function extent({ data, width }: Raster) {
  let [left, right, bottom, count] = [width, -1, -1, 0];
  data.forEach((ink, at) => {
    if (!ink) return;
    count++;
    left = Math.min(left, at % width);
    right = Math.max(right, at % width);
    bottom = Math.max(bottom, Math.floor(at / width));
  });
  return { left, right, bottom, count };
}

/** Whether there is a picture to look at: neither a speck nor a block, and in more than one color. */
export function isPicture(drawn: Shown): boolean {
  const { data } = drawDrawn(drawn);
  const pixels = data.filter((ink) => ink > 0);
  const colors = new Set(
    [...pixels]
      .filter((ink) => ink !== INK.outline && ink !== INK.eye && ink !== INK.glint)
      .map((ink) =>
        ink < INK.eye ? Math.floor((ink - INK.base) / 3) : Math.floor((ink - INK.extra) / 3) + 2,
      ),
  );
  return pixels.length >= LEAST_PIXELS && pixels.length <= MOST_PIXELS && colors.size > 1;
}
