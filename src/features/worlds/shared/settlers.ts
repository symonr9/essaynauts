import type { FaunaPlan } from "./fauna";
import type { MarkMade } from "./marks";
import type { MotifKey } from "./motifs";
import { drawGlobe, GLOBE, type PlanetRecipe, planetColors, shellOf, type Stage } from "./planet";
import { random } from "./random";
import { Canvas, INK, type Raster } from "./raster";
import { drawSpecimen, type Picture, specimenColors } from "./specimens";
import { drawYoung } from "./youth";

export const HOMES = ["hut", "nest", "den", "tent"] as const;
export type HomeKind = (typeof HOMES)[number];

/** Who shows on a planet: the newest plants as themselves, and a home for each of the newest creatures. */
export interface Settlers {
  plants: { id: string; at: number; picture: Picture | null; isForming?: boolean }[];
  homes: { id: string; at: number; home: HomeKind; colors: string[] }[];
}
/** This many of each kind show at once, so a planet never gets crowded. */
export const SHOWN = 3;
export const NOBODY: Settlers = { plants: [], homes: [] };

const FLIERS: readonly FaunaPlan[] = ["bird", "owl", "moth", "stamps"];
const BURROWERS: readonly FaunaPlan[] = ["serpent", "lizard", "crawler", "crab", "beetle", "hopper", "snail"];
/** What a creature lives in. It suits the body, and otherwise stays the same for the same creature. */
export const homeOf = (id: string, plan: FaunaPlan): HomeKind =>
  FLIERS.includes(plan)
    ? "nest"
    : BURROWERS.includes(plan)
      ? "den"
      : random(id, "home").pick(["hut", "tent"] as const);

/* Digits are the creature's colors: 4 light, 2 base, 3 shade, 5 and 6 its accent. 7 is dark inside and 8 is lit. */
const ROWS: Record<HomeKind, readonly string[]> = {
  hut: [
    "......4......",
    ".....444.....",
    "....44422....",
    "...4442222...",
    "..444222222..",
    ".44422222223.",
    "4442222222333",
    "..788777887..",
    "..788777887..",
    "..777777777..",
    "..777777777..",
  ],
  nest: [
    "....55.55....",
    "...5555555...",
    "4..5555555..4",
    "44.5555555.42",
    "4442222222223",
    ".44222222223.",
    "..222222333..",
    "....33333....",
  ],
  den: [
    "....44444....",
    "..444422222..",
    ".44422222222.",
    "4442277772223",
    "4422777777223",
    "4422788877223",
    "4227788877723",
    "4227777777723",
  ],
  tent: [
    "......5......",
    ".....455.....",
    ".....442.....",
    "....44222....",
    "....44722....",
    "...4477222...",
    "...4477722...",
    "..444777222..",
    "..447777722..",
    ".44477777222.",
    ".44477777222.",
  ],
};
const HOME_WIDTH = 13;
/** Where homes stand on the face, by the middle of their base. They lie below the landmark, which stands on the rim. */
const HOME_SPOTS = [
  [27, 53],
  [55, 54],
  [41, 63],
] as const;
/** Places along the rim. The ones that stand clear of the landmark are used. */
const RIM_SPOTS = [20, 60, 29, 51, 25, 55] as const;
const CLEAR = 9;
const DARK = "#1a1622";
const LIT = "#ffd989";
/** A plant from a model is drawn larger than the built-in ones, so it is made smaller until it is about as tall. */
const TALLEST = 17;

/** Where the plants stand, clear of the landmark at `spot` and of each other. */
export function rimSpots(spot: number): number[] {
  const found: number[] = [];
  for (const x of [...RIM_SPOTS].sort((a, b) => Math.abs(b - spot) - Math.abs(a - spot))) {
    if (found.length < SHOWN && Math.abs(x - spot) >= CLEAR && found.every((at) => Math.abs(at - x) >= 8))
      found.push(x);
  }
  return found;
}

/** Small enough to stand on a planet, on the ground and in the middle. */
function smallPlant(picture: Picture, isForming: boolean): Raster {
  if (isForming || picture.kind !== "flora") return drawYoung("sprout");
  if (picture.drawn) return shrink(drawSpecimen(picture), TALLEST);
  const { growth } = picture;
  return drawSpecimen({
    ...picture,
    growth: { ...growth, height: 13 + (growth.height % 5), count: Math.min(3, growth.count), lean: 0 },
  });
}

/** Keep every second or third pixel until it is no taller than asked. */
function shrink(raster: Raster, tallest: number): Raster {
  const { top, bottom } = extent(raster);
  const by = Math.max(1, Math.ceil((bottom - top + 1) / tallest));
  const [width, height] = [Math.floor(raster.width / by), Math.floor(raster.height / by)];
  const small = new Canvas(width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // The bottom row stays, so a plant never loses the part it stands on.
      const ink = raster.data[(raster.height - 1 - (height - 1 - y) * by) * raster.width + x * by]!;
      if (ink) small.put(x, y, ink);
    }
  return small;
}
function extent({ data, width, height }: Raster) {
  let [top, bottom, left, right] = [height, 0, width, 0];
  data.forEach((ink, at) => {
    if (!ink) return;
    const [x, y] = [at % width, Math.floor(at / width)];
    [top, bottom, left, right] = [
      Math.min(top, y),
      Math.max(bottom, y),
      Math.min(left, x),
      Math.max(right, x),
    ];
  });
  return { top, bottom, left, right };
}

/** A planet with everyone who shows on it. */
export function drawPlanet(
  recipe: PlanetRecipe,
  stage: Stage,
  moons = 0,
  influence: MotifKey | null = null,
  settlers: Settlers = NOBODY,
  marks: readonly MarkMade[] = [],
): { raster: Raster; palette: string[] } {
  const globe = drawGlobe(recipe, stage, moons, influence, marks);
  const palette = planetColors(recipe);
  if (!settlers.plants.length && !settlers.homes.length) return { raster: globe, palette };
  const art = new Canvas(GLOBE, GLOBE);
  art.stamp(globe, 0, 0);
  const shell = shellOf(art, recipe);
  /** Give a settler's colors their own inks. Inks count from 1. */
  const inks = (colors: readonly string[]) => palette.push(...colors) - colors.length;
  const spots = rimSpots(40 + recipe.lean);
  const plants = settlers.plants.flatMap(({ at, picture, isForming = false }) => {
    const x = spots[at % SHOWN];
    if (!picture || x === undefined) return [];
    let edge = 0;
    // Past the thin line of the rim itself, so the plant has ground under it.
    while (edge < GLOBE - 1 && !(shell.has(x, edge) && shell.has(x, edge + 4))) edge++;
    return [
      {
        x,
        ground: edge + 3,
        raster: smallPlant(picture, isForming),
        first: inks(specimenColors(picture)),
        picture,
      },
    ];
  });
  // All the ground comes first, so no patch covers a neighbor.
  for (const { x, ground, first } of plants) {
    for (let dy = -4; dy <= 9; dy++)
      for (let dx = -13; dx <= 13; dx++) {
        const [px, py] = [x + dx, ground + dy];
        const isRough = ((px * 7 + py * 13) % 5) / 12;
        if ((dx / 12) ** 2 + ((dy - 2) / 8) ** 2 > 1 + isRough || !shell.has(px, py)) continue;
        art.put(px, py, first + (dy < 1 + ((px * 3) % 4) ? INK.light : INK.base));
      }
  }
  for (const { x, ground, raster, first } of plants) {
    const { bottom, left, right } = extent(raster);
    art.stamp(raster, x - Math.round((left + right) / 2), ground - bottom, (ink) => first + ink);
  }
  for (const { at, home, colors } of settlers.homes) {
    const [x, from] = HOME_SPOTS[at % SHOWN]!;
    const first = inks([...colors.slice(0, 7), DARK, LIT]);
    const rows = ROWS[home];
    let base: number = from;
    // The planets differ in shape. A home moves up until all of its base is on the ground.
    while (base > 40 && !(shell.has(x - 6, base) && shell.has(x + 6, base))) base--;
    const inkAt = (column: number, row: number): number => {
      const digit = rows[row]?.[column];
      if (!digit || digit === ".") return 0;
      return digit === "7" ? 8 : digit === "8" ? 9 : Number(digit);
    };
    for (let row = -1; row <= rows.length; row++)
      for (let column = -1; column <= HOME_WIDTH; column++) {
        const ink = inkAt(column, row);
        const isEdge =
          !ink &&
          (inkAt(column - 1, row) ||
            inkAt(column + 1, row) ||
            inkAt(column, row - 1) ||
            inkAt(column, row + 1));
        if (ink || isEdge)
          art.put(x - 6 + column, base - rows.length + 1 + row, isEdge ? INK.outline : first + ink);
      }
  }
  return { raster: art, palette };
}
