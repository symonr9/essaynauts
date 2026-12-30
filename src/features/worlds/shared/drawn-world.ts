import { z } from "zod";
import { drawParts, part, says } from "./drawn";
import { LAND } from "./landmarks";
import { colorsOf } from "./menagerie/ink";
import { CHANGES, TERRAINS } from "./motifs";
import { Canvas, INK, type Mask, type Raster } from "./raster";

/*
 * A planet that a model designed. The model chooses the land, the colors, a few small things that stand on it and the
 * words. The app draws them on the same globe as every other planet, so no design can leave the style.
 */

export const SHELLS = ["round", "wide", "lobes", "broken", "stepped", "tilted"] as const;

/** The square each thing is drawn in. It is smaller than a built-in landmark, so several fit on one globe. */
export const THING = 16;
/** Its last row, where it stands. */
const FLOOR = THING - 1;
/** Fewer pixels than this would be a speck. */
const LEAST_PIXELS = 14;
/** The square over the globe that a marking on the ground is drawn in. */
const FACE = 48;
/** A marking that covers more than this would hide the land. */
const MOST_FACE = 800;
/** Land and sea closer than this look like one color. */
const LEAST_CONTRAST = 60;

const hex = z.string().regex(/^#?[0-9a-f]{6}$/i);
const line = says(200);

/** One planet as a model sends it. `docs/ai/schemas/world-design.v1.schema.json` says the same. */
export const worldDesign = z.strictObject({
  name: says(40),
  about: says(400),
  weather: says(60),
  /** Its own words for what makes it remarkable. The rarity chose that before the model was asked. */
  feature: line,
  change: z.enum(CHANGES),
  /** What reading changes: when the work was added, started and finished. */
  stages: z.strictObject({ added: line, started: line, finished: line }),
  shell: z.enum(SHELLS),
  terrain: z.enum(TERRAINS),
  surface: z.strictObject({ sea: hex, land: hex, stone: hex, glow: hex, cloud: hex, sky: hex }),
  /** For the things and the markings. */
  colors: z.array(hex).min(2).max(8),
  /** The first stands on top, the second farther along the edge, and the others on the ground in front. */
  things: z
    .array(z.strictObject({ name: says(60), parts: z.array(part).min(1).max(16) }))
    .min(2)
    .max(4),
  /** Flat markings on the ground, such as fields, tracks or the squares of a board. */
  markings: z.array(part).max(16),
});
export type WorldDesign = z.infer<typeof worldDesign>;

/** The design as it is kept. */
export const drawnWorld = z
  .strictObject({ v: z.literal(1), ...worldDesign.shape })
  .refine(({ colors, things, markings }) =>
    [...things.flatMap(({ parts }) => parts), ...markings].every(({ color }) => color < colors.length),
  );
export type DrawnWorld = z.infer<typeof drawnWorld>;

const tonesOf = (color: string) => colorsOf(color.replace("#", "").toLowerCase());
/** The colors of a design come after the ones every planet has. */
const OWN = LAND.skyLow + 1;
const toneOf = (color: number) => [OWN + color * 3, OWN + color * 3 + 1, OWN + color * 3 + 2] as const;

/** Every color it uses, in ink order. */
export function drawnWorldColors({ surface, colors }: DrawnWorld): string[] {
  const { sea, land, stone, glow, cloud, sky } = surface;
  const [bright, deep] = tonesOf(glow);
  const [cloudy] = tonesOf(cloud);
  const [middle, high, low] = tonesOf(sky);
  return [
    "#14121f",
    ...tonesOf(sea),
    ...tonesOf(land),
    ...tonesOf(stone),
    bright!,
    deep!,
    cloudy!,
    "#d9d4e6",
    "#9a93b0",
    high!,
    middle!,
    low!,
    ...colors.flatMap(tonesOf),
  ];
}

/** One of its things, standing on the last row in the middle, wherever the model put it. */
export function drawThing({ things }: DrawnWorld, at: number): Raster {
  const placed = new Canvas(THING, THING);
  const thing = things[at];
  if (!thing) return placed;
  // Room around it, so a part that hangs over the edge is moved in and not cut off.
  const room = 8;
  const art = new Canvas(THING + room * 2, THING + room * 2);
  drawParts(art, thing.parts, toneOf, [room, room]);
  let [left, right, bottom] = [art.width, -1, -1];
  art.data.forEach((ink, index) => {
    if (!ink) return;
    left = Math.min(left, index % art.width);
    right = Math.max(right, index % art.width);
    bottom = Math.max(bottom, Math.floor(index / art.width));
  });
  if (right < 0) return placed;
  return placed.stamp(art, Math.round((THING - 1 - left - right) / 2), FLOOR - bottom);
}

/** Paint its markings on a globe. They follow the edge of the ground and its dark side. */
export function drawMarkings(
  art: Canvas,
  { markings }: DrawnWorld,
  ground: Mask,
  center: readonly [x: number, y: number],
  isDark: (x: number, y: number) => boolean,
): void {
  const shift = [center[0] - FACE / 2, center[1] - FACE / 2] as const;
  const face = new Canvas(art.width, art.height);
  drawParts(
    face,
    markings.map((one) => ({ ...one, flat: true })),
    toneOf,
    shift,
  );
  for (let y = 0; y < art.height; y++) {
    for (let x = 0; x < art.width; x++) {
      const ink = face.at(x, y);
      if (ink && ground.has(x, y)) art.put(x, y, isDark(x, y) ? ink + 1 : ink);
    }
  }
}

function apart(one: string, other: string): number {
  const channels = (color: string) =>
    [0, 2, 4].map((at) => parseInt(color.replace("#", "").slice(at, at + 2), 16));
  const to = channels(other);
  return channels(one).reduce((sum, channel, at) => sum + Math.abs(channel - to[at]!), 0);
}

/** Whether there is a planet to look at: land that shows against the sea, and things that can be made out. */
export function isWorldPicture(drawn: DrawnWorld): boolean {
  const { surface, things, markings } = drawn;
  if (apart(surface.sea, surface.land) < LEAST_CONTRAST) return false;
  const isSpeck = things.some(
    (_, at) => drawThing(drawn, at).data.filter((ink) => ink > INK.outline).length < LEAST_PIXELS,
  );
  if (isSpeck) return false;
  const face = new Canvas(FACE, FACE);
  drawParts(
    face,
    markings.map((one) => ({ ...one, flat: true })),
    toneOf,
  );
  return face.data.filter(Boolean).length <= MOST_FACE;
}
