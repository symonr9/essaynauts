import type { MarkMade } from "./marks";
import { z } from "zod";
import {
  drawMarkings,
  drawnWorld,
  type DrawnWorld,
  drawnWorldColors,
  drawThing,
  SHELLS,
  THING,
} from "./drawn-world";
import { CLOUD, drawWonder, GLOW, GROUND, LAND, LANDMARK, landmark, MARK, SEA, WONDERS } from "./landmarks";
import {
  type BookDetails,
  type Change,
  CHANGES,
  type Climate,
  CLIMATES,
  CUE_PLACES,
  isPlain,
  MOTIF_KEYS,
  type MotifKey,
  motifOf,
  readCues,
  readPlot,
  TERRAINS,
} from "./motifs";
import { drawTier, random, type Tier, TIERS } from "./random";
import { Canvas, type Raster } from "./raster";
import { BALANCED, follow, lean, tint, type Tuning } from "./tuning";

export const GLOBE = 80;
export { SHELLS };
const NATURAL_SHELLS = ["round", "wide"] as const;
const STRANGE_SHELLS = ["lobes", "broken", "stepped", "tilted"] as const;
const COMMON = ["mist", "peaks", "lakes", "dust", "craters", "aurora", "reefs", "canyon", "storm"] as const;
const RARE = ["ring", "twin", "hollow", "stripes", "shards", "veins", "halo"] as const;
export const FEATURES = [...COMMON, ...RARE, ...WONDERS] as const;
type Feature = (typeof FEATURES)[number];

/** What each kind of place tends to show, by tier. The work's own place comes first. */
const TRAITS: Record<
  MotifKey,
  {
    common: readonly (typeof COMMON)[number][];
    rare: readonly (typeof RARE)[number][];
    mythical: readonly (typeof WONDERS)[number][];
  }
> = {
  tide: { common: ["reefs", "mist", "storm"], rare: ["ring", "twin"], mythical: ["uprain", "arc"] },
  beacon: { common: ["storm", "mist", "reefs"], rare: ["halo", "stripes"], mythical: ["arc", "night"] },
  orchard: { common: ["lakes", "mist"], rare: ["veins", "hollow"], mythical: ["grove", "hour"] },
  forest: { common: ["mist", "lakes", "peaks"], rare: ["hollow", "veins"], mythical: ["grove", "night"] },
  desert: { common: ["dust", "canyon", "craters"], rare: ["ring", "stripes"], mythical: ["uprain", "hour"] },
  mountain: { common: ["peaks", "canyon", "craters"], rare: ["shards", "twin"], mythical: ["arc", "door"] },
  winter: { common: ["aurora", "peaks", "mist"], rare: ["shards", "halo"], mythical: ["night", "uprain"] },
  city: { common: ["lakes", "canyon", "dust"], rare: ["stripes", "veins"], mythical: ["door", "hour"] },
  house: { common: ["lakes", "mist"], rare: ["hollow", "halo"], mythical: ["door", "hour"] },
  library: { common: ["dust", "canyon", "mist"], rare: ["stripes", "hollow"], mythical: ["door", "hour"] },
  bell: { common: ["aurora", "mist", "peaks"], rare: ["halo", "ring"], mythical: ["arc", "night"] },
  clock: { common: ["craters", "dust", "canyon"], rare: ["ring", "stripes"], mythical: ["hour", "door"] },
  road: { common: ["canyon", "dust", "lakes"], rare: ["stripes", "twin"], mythical: ["arc", "door"] },
  letter: { common: ["mist", "reefs", "lakes"], rare: ["twin", "stripes"], mythical: ["arc", "door"] },
  ember: { common: ["craters", "dust", "canyon"], rare: ["veins", "hollow"], mythical: ["night", "grove"] },
  star: {
    common: ["craters", "aurora", "dust"],
    rare: ["halo", "ring", "shards"],
    mythical: ["night", "arc"],
  },
  river: { common: ["lakes", "mist", "reefs"], rare: ["veins", "ring"], mythical: ["uprain", "grove"] },
  mirror: { common: ["mist", "aurora", "lakes"], rare: ["shards", "twin"], mythical: ["door", "night"] },
};

/** How often a world has a landmark that can be seen from space. Common worlds never do. */
export const STRUCTURE_CHANCE: Record<Tier, number> = { common: 0, rare: 0.35, mythical: 0.6 };
/** Worlds saved before this rule keep their landmark unless they are Common. */
export const hasStructure = ({ tier, structure }: Pick<PlanetRecipe, "tier" | "structure">): boolean =>
  tier !== "common" && (structure ?? true);

/** How rare a world is always follows from what is special about it. */
export const tierOfFeature = (feature: PlanetRecipe["feature"]): Tier =>
  COMMON.some((one) => one === feature)
    ? "common"
    : RARE.some((one) => one === feature)
      ? "rare"
      : "mythical";

/** Everything a world looks like. Saved once, so a better generator never changes a world that exists. */
export const planetRecipe = z.strictObject({
  v: z.literal(1),
  motif: z.enum(MOTIF_KEYS),
  /** The word that shaped the world. Without one, the world is imagined. */
  cue: z.strictObject({ word: z.string().max(60), from: z.enum(CUE_PLACES) }).nullable(),
  /** A second place or object from the book, far off. Worlds made before this, or with only one cue, have none. */
  far: z
    .strictObject({ motif: z.enum(MOTIF_KEYS), word: z.string().max(60), from: z.enum(CUE_PLACES) })
    .optional(),
  /** More places and objects from the book, small and near. Worlds made before this have none. */
  echoes: z
    .array(z.strictObject({ motif: z.enum(MOTIF_KEYS), word: z.string().max(60), from: z.enum(CUE_PLACES) }))
    .max(4)
    .optional(),
  /** Whether a landmark stands on it. Only some Rare and Mythical worlds have one. */
  structure: z.boolean().optional(),
  /** Who shaped it, when the reader changed it. Left out for a world made from its book alone. */
  by: z.enum(["chance", "reader"]).optional(),
  /** How vivid its colors are. Left out at the middle, which is how every earlier world looks. */
  color: z.int().min(0).max(100).optional(),
  shell: z.enum(SHELLS),
  terrain: z.enum(TERRAINS),
  climate: z.enum(CLIMATES),
  change: z.enum(CHANGES),
  feature: z.enum(FEATURES),
  tier: z.enum(TIERS),
  /** Where the landmark stands, and which way it faces. */
  lean: z.int().min(-6).max(6),
  mirrored: z.boolean(),
  grain: z.string().max(40),
  /** Its picture and words, when a model designed it. The rest stays, for its rarity and what the reader adds. */
  drawn: drawnWorld.optional(),
});
export type PlanetRecipe = z.infer<typeof planetRecipe>;

/** Put a model's planet in place of a built-in one. Its rarity and what is remarkable stay as they were drawn. */
export function withWorldDesign(base: PlanetRecipe, drawn: DrawnWorld): PlanetRecipe {
  const { shell, terrain, change } = drawn;
  return { ...base, shell, terrain, change, drawn };
}

/** 0 when added, 1 once started, 2 once finished. */
export type Stage = 0 | 1 | 2;

function shuffle<T>(seed: string, items: T[]): T[] {
  const choose = random(seed, "cues");
  return items
    .map((item) => ({ item, at: choose.next() }))
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

/** Put another landmark in a world. One the book already gave keeps its word and trades places. */
export function withLandmark(recipe: PlanetRecipe, motif: MotifKey): PlanetRecipe {
  if (recipe.motif === motif) return recipe;
  const { cue, far, echoes = [], ...rest } = recipe;
  const known = [...(far ? [far] : []), ...echoes];
  const found = known.find((one) => one.motif === motif);
  // The old landmark takes the place of the one that came forward, so nothing from the book is lost.
  const swap = (one: NonNullable<typeof far>) =>
    one === found && cue ? { motif: recipe.motif, ...cue } : one;
  const moved = known.filter((one) => one !== found || cue).map(swap);
  const [next, ...others] = moved;
  return {
    ...rest,
    by: "reader",
    structure: true,
    motif,
    cue: found ? { word: found.word, from: found.from } : null,
    ...(next && { far: next }),
    ...(others.length && { echoes: others }),
  };
}

export const SHELL_LABEL: Record<PlanetRecipe["shell"], string> = {
  round: "Round",
  wide: "Wide",
  lobes: "Lobed",
  broken: "Broken",
  stepped: "Stepped",
  tilted: "Tilted",
};
export const TERRAIN_LABEL: Record<PlanetRecipe["terrain"], string> = {
  atolls: "Islands",
  continent: "One continent",
  belts: "Belts of land",
  terraces: "Terraces",
  split: "Split by a rift",
  cap: "Polar caps",
};

interface Wishes {
  /** Already stands in this world because the reader chose it. */
  avoid?: MotifKey | null;
  /** Let any word from the book come first, so another try can look different. */
  shuffled?: boolean;
}

export function makePlanet(
  seed: string,
  details: BookDetails,
  tuning: Tuning = BALANCED,
  { avoid = null, shuffled = false }: Wishes = {},
): PlanetRecipe {
  const cues = readCues(details).filter((cue) => cue.motif !== avoid);
  const [cue, far, ...more] = shuffled ? shuffle(seed, cues) : cues;
  const { fantasy, color, detail, planetLuck } = tuning;
  const taste = random(seed, "taste");
  const echoes = more
    .filter(({ word }) => !isPlain(word))
    .slice(0, detail)
    .map(({ motif, word, from }) => ({ motif, word: word.slice(0, 60), from }));
  // The book sets the weather, the land and what changes. Where it says nothing, the landmark suggests them.
  const plot = readPlot(details);
  const key = cue?.motif ?? random(seed, "motif").pick(MOTIF_KEYS.filter((one) => one !== avoid));
  const motif = motifOf(key);
  const tier = drawTier(seed, planetLuck);
  const features: readonly Feature[] = { common: COMMON, rare: RARE, mythical: WONDERS }[tier];
  const place = random(seed, "place");
  const source = tuning.source;
  return {
    v: 1,
    motif: key,
    cue: cue ? { word: cue.word.slice(0, 60), from: cue.from } : null,
    ...(far && { far: { motif: far.motif, word: far.word.slice(0, 60), from: far.from } }),
    ...(echoes.length && { echoes }),
    ...(color !== 50 && { color }),
    shell: lean(
      taste,
      fantasy,
      random(seed, "shell").pick<(typeof SHELLS)[number]>(SHELLS),
      NATURAL_SHELLS,
      STRANGE_SHELLS,
    ),
    terrain: plot.terrain ?? follow(random(seed, "terrain"), source, motif.terrains, TERRAINS),
    // A dreamlike sky need not match the weather in the book.
    climate: lean(
      taste,
      fantasy > 50 ? 50 + (fantasy - 50) * 0.4 : 50,
      plot.climate ?? follow<Climate>(random(seed, "climate"), source, motif.climates, CLIMATES),
      [],
      CLIMATES,
    ),
    change: plot.change ?? follow(random(seed, "change"), source, motif.changes, CHANGES),
    feature: follow<Feature>(random(seed, "feature"), source, TRAITS[key][tier], features),
    tier,
    structure: random(seed, "structure").chance(STRUCTURE_CHANCE[tier]),
    lean: place.int(-6, 6),
    mirrored: place.chance(0.5),
    grain: random(seed, "grain")
      .int(0, 2 ** 31)
      .toString(36),
  };
}

type Triple = [string, string, string];
const COLORS: Record<
  Climate,
  { sea: Triple; land: Triple; mark: Triple; glow: [string, string]; cloud: string; sky: Triple }
> = {
  lagoon: {
    sea: ["#2f8f9d", "#1f6478", "#74c9c4"],
    land: ["#c9b27a", "#96804f", "#ead9a8"],
    mark: ["#64748f", "#45536d", "#93a3bf"],
    glow: ["#ffd98a", "#d99a4e"],
    cloud: "#e9f7f4",
    sky: ["#173a52", "#24607a", "#5fa9ad"],
  },
  dusk: {
    sea: ["#5b4a94", "#3c3069", "#8f7cc9"],
    land: ["#b2749a", "#7d4c74", "#dca3bd"],
    mark: ["#7d6fb3", "#54488a", "#a99bdb"],
    glow: ["#ffcf7a", "#d18b46"],
    cloud: "#f1e4f5",
    sky: ["#1f1a3d", "#43336e", "#8a5688"],
  },
  ember: {
    sea: ["#7a3340", "#50212e", "#b15a55"],
    land: ["#c9794a", "#8f4d32", "#eeaa70"],
    mark: ["#8a5f6c", "#5e3f4b", "#b98d99"],
    glow: ["#ffe08a", "#e8913f"],
    cloud: "#f6e1cf",
    sky: ["#2c1622", "#6b2c35", "#c2663f"],
  },
  moss: {
    sea: ["#356b63", "#234a48", "#68a48b"],
    land: ["#7fa657", "#557a3d", "#b4cf7c"],
    mark: ["#8a6b54", "#614835", "#b8957a"],
    glow: ["#f4a6a0", "#c46c70"],
    cloud: "#eef4de",
    sky: ["#17302f", "#2f5e52", "#8bae78"],
  },
  frost: {
    sea: ["#4a7ab3", "#31568a", "#86b5dd"],
    land: ["#c2d8e6", "#8fabc2", "#eef7fb"],
    mark: ["#55638f", "#3a4569", "#8b9ac4"],
    glow: ["#ffd5e0", "#d492ae"],
    cloud: "#ffffff",
    sky: ["#1c2b4a", "#3a5c8c", "#9dc0d8"],
  },
  dune: {
    sea: ["#5f8a8b", "#416466", "#98bdb3"],
    land: ["#dba765", "#a97640", "#f3cf93"],
    mark: ["#a5624a", "#73432f", "#cf8f6c"],
    glow: ["#8fe3d0", "#4fa796"],
    cloud: "#fbf1dd",
    sky: ["#3d2a3a", "#8d5a4b", "#e0a56c"],
  },
  storm: {
    sea: ["#3d5570", "#283a51", "#6d8aa6"],
    land: ["#7d8f86", "#566660", "#adbdb0"],
    mark: ["#b9c2cf", "#848fa1", "#e3e8ee"],
    glow: ["#f7e07a", "#c9a53f"],
    cloud: "#d5dde6",
    sky: ["#161d2b", "#2f3f55", "#66798c"],
  },
  rose: {
    sea: ["#8a6fb5", "#624c88", "#b9a1dc"],
    land: ["#eaa3a5", "#b87179", "#fbd0c8"],
    mark: ["#7d6fa6", "#54497a", "#ada0d0"],
    glow: ["#fff0a8", "#dbb95c"],
    cloud: "#fff3f0",
    sky: ["#3a2a4d", "#80587f", "#e59c9d"],
  },
  abyss: {
    sea: ["#1d4f6e", "#123650", "#3f88a0"],
    land: ["#3f7f7a", "#285a58", "#6fb3a4"],
    mark: ["#5a6fa0", "#3d4c75", "#8ea3d1"],
    glow: ["#8affe0", "#3fbfa3"],
    cloud: "#cfeef0",
    sky: ["#071522", "#0f2e45", "#25607a"],
  },
  jungle: {
    sea: ["#2f7d6b", "#1f5a4c", "#5fb59a"],
    land: ["#4f9a3c", "#336d28", "#8ccf5a"],
    mark: ["#8a5a3c", "#5f3d28", "#b98a62"],
    glow: ["#ff9fd0", "#d0609a"],
    cloud: "#e8f7e0",
    sky: ["#10281c", "#21503a", "#5c9a5e"],
  },
  ash: {
    sea: ["#55555f", "#3a3a43", "#80808c"],
    land: ["#8a8379", "#615b53", "#b5ada0"],
    mark: ["#6c6470", "#4a444d", "#9a919c"],
    glow: ["#ff8a5a", "#c4552f"],
    cloud: "#dcd8d2",
    sky: ["#1a1819", "#3a3536", "#6e6560"],
  },
  amber: {
    sea: ["#4f6f8a", "#354e66", "#86a6bd"],
    land: ["#c98a3e", "#94602a", "#eebd73"],
    mark: ["#8a4f3c", "#61362a", "#b97c62"],
    glow: ["#ffe2a0", "#d4a04e"],
    cloud: "#fbeedd",
    sky: ["#2a1c1a", "#6b3f2c", "#c98a52"],
  },
};

const CLIMATE_LABEL: Record<Climate, string> = {
  lagoon: "Warm and bright",
  dusk: "Always early evening",
  ember: "Dry and glowing",
  moss: "Mild and damp",
  frost: "Cold and clear",
  dune: "Hot and wide open",
  storm: "Windy, with rain on the way",
  rose: "Soft light, all day",
  abyss: "Deep, and dark blue",
  jungle: "Hot, wet and green",
  ash: "Gray, with embers in the dust",
  amber: "Autumn, all year",
};
export const climateLabel = (climate: Climate): string => CLIMATE_LABEL[climate];
export const weatherOf = ({ climate, drawn }: Pick<PlanetRecipe, "climate" | "drawn">): string =>
  drawn?.weather ?? CLIMATE_LABEL[climate];
/** What stands on it, for the text beside a picture. */
export const landmarkOf = ({ motif, drawn }: Pick<PlanetRecipe, "motif" | "drawn">): string =>
  drawn?.things[0]?.name ?? motifOf(motif).landmark;
/** The words for what makes it remarkable, which a model rewrites for its work. */
export const featureText = (feature: PlanetRecipe["feature"]): string => FEATURE_TEXT[feature];

/** Colors in ink order, for globes and scenes alike. */
export function planetColors({
  climate,
  color = 50,
  drawn,
}: Pick<PlanetRecipe, "climate" | "color" | "drawn">): string[] {
  if (drawn) return drawnWorldColors(drawn).map((hex) => tint(hex, color));
  const { sea, land, mark, glow, cloud, sky } = COLORS[climate];
  return ["#14121f", ...sea, ...land, ...mark, ...glow, cloud, "#d9d4e6", "#9a93b0", ...sky].map((hex) =>
    tint(hex, color),
  );
}

/** Smooth hills and hollows between 0 and 1 that always come out the same. */
function field(grain: string, size: number): (x: number, y: number) => number {
  const points = new Map<string, number>();
  const at = (x: number, y: number) => {
    const key = `${x},${y}`;
    let value = points.get(key);
    if (value === undefined) points.set(key, (value = random(grain, key).next()));
    return value;
  };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t * t * (3 - 2 * t);
  return (x, y) => {
    const [gx, gy] = [x / size, y / size];
    const [left, top] = [Math.floor(gx), Math.floor(gy)];
    return mix(
      mix(at(left, top), at(left + 1, top), gx - left),
      mix(at(left, top + 1), at(left + 1, top + 1), gx - left),
      gy - top,
    );
  };
}

const CX = 40;
const CY = 47;

/** Copy a landmark, facing either way. It can be half size for something far off, or a whole number of times larger. */
export function placeLandmark(
  art: Canvas,
  recipe: Pick<PlanetRecipe, "motif" | "mirrored">,
  x: number,
  ground: number,
  by = 1,
) {
  const source = landmark(recipe.motif);
  for (let row = 0; row < LANDMARK * by; row++) {
    for (let column = 0; column < LANDMARK * by; column++) {
      const from = Math.floor(column / by);
      const ink = source.at(recipe.mirrored ? LANDMARK - 1 - from : from, Math.floor(row / by));
      if (ink) art.put(x - (LANDMARK * by) / 2 + column, ground - LANDMARK * by + 1 + row, ink);
    }
  }
}

/** Place one of a design's own things. Whole steps only, so every pixel stays square. */
export function placeThing(
  art: Canvas,
  drawn: DrawnWorld,
  at: number,
  x: number,
  ground: number,
  by = 1,
  mirrored = false,
) {
  const source = drawThing(drawn, at);
  for (let row = 0; row < THING * by; row++) {
    for (let column = 0; column < THING * by; column++) {
      const from = Math.floor(column / by);
      const ink = source.data[Math.floor(row / by) * THING + (mirrored ? THING - 1 - from : from)]!;
      if (ink) art.put(x - (THING * by) / 2 + column, ground - THING * by + 1 + row, ink);
    }
  }
}

/** The shape of the land on the horizon of a world with no landmark. Nothing on it was built. */
type Horizon = "pines" | "groves" | "peaks" | "dunes" | "waves" | "crystals" | "smoke" | "hills" | "reeds";
const HORIZON: Record<MotifKey, Horizon> = {
  tide: "waves",
  beacon: "waves",
  orchard: "groves",
  forest: "pines",
  desert: "dunes",
  mountain: "peaks",
  winter: "peaks",
  city: "hills",
  house: "groves",
  library: "hills",
  bell: "hills",
  clock: "dunes",
  road: "hills",
  letter: "waves",
  ember: "smoke",
  star: "crystals",
  river: "reeds",
  mirror: "crystals",
};

/** Natural ground that breaks the rim, so a world with no landmark still shows what shaped it. */
function drawHorizon(art: Canvas, motif: MotifKey, x: number, ground: number, by = 1, mirrored = false) {
  const flip = mirrored ? -1 : 1;
  const at = (dx: number) => x + dx * by * flip;
  const kind = HORIZON[motif];
  if (kind === "pines" || kind === "peaks") {
    const [wide, heights] = kind === "pines" ? [3, [6, 9, 7]] : [5, [7, 11, 6]];
    for (const [index, dx] of [-5, 0, 5].entries()) {
      const high = heights[index]! * by;
      art.part(
        art.mask().polygon([
          [at(dx) - wide * by, ground + 1],
          [at(dx), ground - high],
          [at(dx) + wide * by, ground + 1],
        ]),
        kind === "pines" ? GROUND : MARK,
      );
      if (kind === "peaks") art.put(at(dx), ground - high + 1, LAND.cloud);
    }
  } else if (kind === "groves") {
    for (const [dx, high] of [
      [-5, 4],
      [1, 6],
      [6, 3],
    ] as const) {
      art.part(art.mask().line(at(dx), ground + 1, at(dx), ground - high * by, Math.max(1, by)), MARK);
      art.part(art.mask().ellipse(at(dx), ground - high * by - 1, 3 * by, 2.6 * by), GROUND);
    }
  } else if (kind === "dunes" || kind === "hills") {
    const [first, second] =
      kind === "dunes"
        ? [
            [6, 3],
            [5, 2.4],
          ]
        : [
            [7, 5],
            [5, 4],
          ];
    art.part(art.mask().ellipse(at(-3), ground + 1, first[0]! * by, first[1]! * by), GROUND);
    art.part(art.mask().ellipse(at(5), ground + 1, second[0]! * by, second[1]! * by), GROUND);
  } else if (kind === "waves") {
    for (const [dx, high] of [
      [-6, 6],
      [3, 4],
    ] as const) {
      art.part(
        art
          .mask()
          .curve(
            [at(dx), ground + 1],
            [at(dx + 4), ground - high * by],
            [at(dx + 6), ground - (high - 3) * by],
            Math.max(1, 2 * by),
            1,
          ),
        SEA,
      );
    }
  } else if (kind === "crystals") {
    for (const [dx, high] of [
      [-4, 6],
      [0, 10],
      [4, 7],
    ] as const) {
      art.part(
        art.mask().polygon([
          [at(dx) - 2 * by, ground + 1],
          [at(dx) - by, ground - high * by + 2],
          [at(dx), ground - high * by],
          [at(dx) + by, ground - high * by + 2],
          [at(dx) + 2 * by, ground + 1],
        ]),
        MARK,
      );
    }
    art.put(at(0), ground - 8 * by, LAND.glow);
  } else if (kind === "smoke") {
    art.part(art.mask().ellipse(at(-3), ground + 1, 5 * by, 3 * by), GROUND);
    for (const [dx, dy, size] of [
      [0, 3, 2.4],
      [2, 7, 2],
      [1, 11, 1.6],
    ] as const) {
      art.part(art.mask().ellipse(at(dx), ground - dy * by, size * by, size * by), MARK);
    }
    art.put(at(-3), ground - 2 * by, LAND.glow);
  } else {
    for (const dx of [-6, -3, 0, 3, 6]) {
      const high = (6 + (Math.abs(dx) % 3)) * by;
      art.part(art.mask().line(at(dx), ground + 1, at(dx) + by, ground - high, 1), GROUND);
      art.part(art.mask().ellipse(at(dx) + by, ground - high, by, 2 * by), MARK);
    }
  }
}

const ECHO_SPOTS = [
  [-9, 9],
  [9, 13],
  [-1, 17],
  [14, 3],
] as const;

/** Where the things of a design stand on the ground in front. */
const THING_SPOTS = [
  [-9, 11],
  [8, 17],
] as const;

/** The ground of a planet, without anything that stands on it. */
export function shellOf(art: Canvas, recipe: Pick<PlanetRecipe, "shell">): ReturnType<Canvas["mask"]> {
  const shell = art.mask();
  if (recipe.shell === "wide") shell.ellipse(CX, CY, 26, 19);
  else if (recipe.shell === "lobes") shell.ellipse(CX - 9, CY + 2, 17, 17).ellipse(CX + 10, CY, 16, 19);
  else if (recipe.shell === "stepped") {
    shell
      .rect(CX - 14, CY - 21, CX + 14, CY + 21)
      .rect(CX - 19, CY - 15, CX + 19, CY + 15)
      .rect(CX - 23, CY - 8, CX + 23, CY + 8);
  } else if (recipe.shell === "tilted") {
    shell.fill(8, 20, 72, 76, (x, y) => {
      const [dx, dy] = [(x - CX) * 0.94 + (y - CY) * 0.34, (y - CY) * 0.94 - (x - CX) * 0.34];
      return (dx / 26) ** 2 + (dy / 19) ** 2 <= 1;
    });
  } else shell.ellipse(CX, CY, 22, 22);
  if (recipe.shell === "broken")
    shell.polygon(
      [
        [CX + 11, CY - 2],
        [CX + 30, CY + 4],
        [CX + 18, CY + 20],
      ],
      0,
    );
  return shell;
}

/** The planet as seen from the map. The landmark always breaks the rim, so it shows at any size. */
export function drawGlobe(
  recipe: PlanetRecipe,
  stage: Stage,
  moons = 0,
  influence: MotifKey | null = null,
  marks: readonly MarkMade[] = [],
): Raster {
  const art = new Canvas(GLOBE, GLOBE);
  const shell = shellOf(art, recipe);

  const [broad, fine] = [field(`${recipe.grain}a`, 11), field(`${recipe.grain}b`, 5)];
  const land = art.mask();
  land.fill(0, 0, GLOBE - 1, GLOBE - 1, (x, y) => {
    if (!shell.has(x, y)) return false;
    const [a, b] = [broad(x, y), fine(x, y)];
    if (recipe.terrain === "atolls") return b > 0.62;
    if (recipe.terrain === "continent")
      return a * 0.8 + b * 0.2 + (1 - Math.hypot(x - CX, y - CY + 8) / 26) * 0.35 > 0.6;
    if (recipe.terrain === "belts") return Math.sin((y + a * 12) * 0.62) > 0.1;
    if (recipe.terrain === "terraces") return Math.floor((y + a * 10) / 5) % 2 === 0 && b > 0.2;
    if (recipe.terrain === "split") return Math.abs(x - CX - (a - 0.5) * 18 + (y - CY) * 0.3) > 6;
    return y < CY - 8 + a * 10 || y > CY + 12 - b * 8;
  });
  art.part(shell, SEA);
  art.flat(land, LAND.land);
  const isDark = (x: number, y: number) => ((x - CX + 5) / 23) ** 2 + ((y - CY + 5) / 21) ** 2 > 1;
  // Coasts, then the side that faces away from the light.
  for (let y = 0; y < GLOBE; y++) {
    for (let x = 0; x < GLOBE; x++) {
      if (!shell.has(x, y)) continue;
      const isLand = land.has(x, y);
      if (isDark(x, y)) art.put(x, y, isLand ? LAND.landShade : LAND.seaShade);
      else if (isLand && !land.has(x, y - 1)) art.put(x, y, LAND.landLight);
      else if (!isLand && fine(x + 40, y) > 0.8) art.put(x, y, LAND.seaLight);
    }
  }
  const { drawn } = recipe;
  if (drawn) drawMarkings(art, drawn, shell, [CX, CY], isDark);
  const spot = CX + recipe.lean;
  let top = 0;
  while (top < CY && !shell.has(spot, top)) top++;
  const ground = top + 4;

  // Common worlds show only land, weather and what reading changes. Built things stand on some rarer ones.
  const built = hasStructure(recipe);
  const edgeAt = (x: number) => {
    let edge = 0;
    while (edge < CY && !shell.has(x, edge)) edge++;
    return edge;
  };
  // Without a landmark, the land itself breaks the rim, and what else the work names shows as smaller ground.
  if (!built && !drawn) {
    drawHorizon(art, recipe.motif, spot, top + 2, 1, recipe.mirrored);
    if (recipe.far) {
      const side = CX + (recipe.lean > 0 ? -18 : 18);
      drawHorizon(art, recipe.far.motif, side, edgeAt(side) + 1, 0.5, !recipe.mirrored);
    }
  }
  // Smaller things from the book stand on the face. What reading earned and what is remarkable go in front of them.
  const drawEchoes = () => {
    if (drawn) {
      for (let at = 2; at < drawn.things.length; at++) {
        const [dx, dy] = THING_SPOTS[at - 2]!;
        placeThing(art, drawn, at, CX + (recipe.lean > 0 ? -dx : dx), CY + dy);
      }
      return;
    }
    for (const [at, { motif }] of (recipe.echoes ?? []).entries()) {
      const [dx, dy] = ECHO_SPOTS[at]!;
      const x = CX + (recipe.lean > 0 ? -dx : dx);
      if (built) placeLandmark(art, { motif, mirrored: at % 2 === 1 }, x, CY + dy, 0.5);
      else drawHorizon(art, motif, x, CY + dy, 0.5, at % 2 === 1);
    }
  };
  // Ice covers everything below it, so anything remarkable is drawn on top of it.
  if (recipe.change !== "thaw") {
    drawEchoes();
    drawFeature(art, recipe, shell);
  }
  drawChange(art, recipe.change, stage, spot, ground, shell);
  if (recipe.change === "thaw") {
    drawEchoes();
    drawFeature(art, recipe, shell);
  }
  if (influence) {
    const side = CX + (recipe.lean > 0 ? 18 : -18);
    let edge = 0;
    while (edge < CY && !shell.has(side, edge)) edge++;
    // An essay's mark is a small landmark of its own, or on a Common world a patch of land that fits it.
    if (built) placeLandmark(art, { motif: influence, mirrored: false }, side, edge + 2, 0.5);
    else drawHorizon(art, influence, side, edge + 2, 0.5, false);
  }
  if (drawn) {
    const side = CX + (recipe.lean > 0 ? -18 : 18);
    placeThing(art, drawn, 1, side, edgeAt(side) + 3, 1, true);
    placeThing(art, drawn, 0, spot, ground, 1, recipe.mirrored);
  } else if (recipe.far && built) {
    const side = CX + (recipe.lean > 0 ? -18 : 18);
    let edge = 0;
    while (edge < CY && !shell.has(side, edge)) edge++;
    placeLandmark(art, { motif: recipe.far.motif, mirrored: true }, side, edge + 2, 0.5);
  }
  if (built && !drawn) placeLandmark(art, recipe, spot, ground);
  drawMarks(art, marks, shell);
  for (let moon = 0; moon < Math.min(6, moons); moon++) {
    const angle = 2.5 + moon * 0.62 + (moon > 2 ? 1 : 0);
    art.part(art.mask().ellipse(CX + Math.cos(angle) * 34, CY - 4 + Math.sin(angle) * 33, 2, 2), [
      LAND.moon,
      LAND.moonShade,
      LAND.moon,
    ]);
  }
  return art;
}

/** Places on the face for what events leave behind, below the landmark and mostly clear of the homes. */
const MARK_SPOTS = [
  [-11, -4],
  [12, -3],
  [0, 5],
] as const;
/** What events left on this planet. The newest stays where it was first drawn, because the order never changes. */
function drawMarks(art: Canvas, marks: readonly MarkMade[], shell: ReturnType<Canvas["mask"]>) {
  for (const [index, { kind, at }] of marks.entries()) {
    const [dx, dy] = MARK_SPOTS[index % MARK_SPOTS.length]!;
    const [x, y] = [CX + dx + (at % 4) - 1, CY + dy + (Math.floor(at / 10) % 3) - 1];
    if (kind === "ring") {
      for (let step = 0; step <= 72; step++) {
        const along = (step / 72) * 2 - 1;
        const low = CY - 1 + along * 6 + Math.sqrt(1 - along * along) * 9;
        art.put(CX + along * 37, low, step % 7 === at % 7 ? LAND.glow : LAND.moon);
        art.put(CX + along * 37, low + 1, LAND.moonShade);
      }
    } else if (kind === "crater") {
      art.part(art.mask().ellipse(x, y, 5, 3), GROUND);
      art.flat(art.mask().ellipse(x, y + 0.4, 3.4, 1.6), LAND.outline);
    } else if (kind === "lake") {
      art.flat(
        art
          .mask()
          .ellipse(x, y, 6, 2.8)
          .ellipse(x + 3, y + 1.4, 3.4, 2),
        LAND.landShade,
      );
      art.flat(
        art
          .mask()
          .ellipse(x, y, 5, 2)
          .ellipse(x + 3, y + 1.2, 2.4, 1.2),
        LAND.seaLight,
      );
    } else if (kind === "canyon") {
      const crack = art.mask();
      crack
        .line(x - 6, y - 3, x - 2, y, 1.4)
        .line(x - 2, y, x + 1, y - 1, 1.4)
        .line(x + 1, y - 1, x + 6, y + 3, 1.4);
      for (let spot = 0; spot < crack.on.length; spot++) if (!shell.on[spot]) crack.on[spot] = 0;
      art.flat(crack, LAND.outline);
    } else {
      art.part(
        art.mask().polygon([
          [x - 6, y + 4],
          [x - 1.5, y - 4],
          [x + 1.5, y - 4],
          [x + 6, y + 4],
        ]),
        GROUND,
      );
      art.part(art.mask().line(x, y - 4, x + (at % 2 ? 1 : -1), y + 1, 1.4), GLOW, null);
    }
  }
}

function drawFeature(art: Canvas, { feature, lean }: PlanetRecipe, shell: ReturnType<Canvas["mask"]>) {
  // Keep clear of the landmark.
  const side = lean > 0 ? -1 : 1;
  const on = (mask: ReturnType<Canvas["mask"]>) => {
    for (let at = 0; at < mask.on.length; at++) if (!shell.on[at]) mask.on[at] = 0;
    return mask;
  };
  if (feature === "mist") {
    art.flat(
      on(
        art
          .mask()
          .ellipse(CX - 8, CY + 4, 13, 1.4)
          .ellipse(CX + 9, CY + 9, 11, 1.4),
      ),
      LAND.cloud,
    );
  } else if (feature === "peaks") {
    for (const [dx, high] of [
      [15, 8],
      [19, 6],
      [22, 4],
    ] as const) {
      const x = CX + side * dx;
      let y = 0;
      while (y < CY && !shell.has(x, y)) y++;
      art.part(
        art.mask().polygon([
          [x - 3, y + 3],
          [x, y - high],
          [x + 3, y + 3],
        ]),
        GROUND,
      );
    }
  } else if (feature === "lakes") {
    for (const [dx, dy] of [
      [-12, 4],
      [-3, 10],
      [8, 5],
      [13, 12],
      [-9, 15],
    ] as const) {
      art.flat(on(art.mask().ellipse(CX + dx, CY + dy, 2.6, 1.4)), LAND.seaLight);
    }
  } else if (feature === "dust") {
    for (let dot = 0; dot < 9; dot++) {
      const angle = -0.3 - dot * 0.13;
      art.put(CX + side * Math.cos(angle) * 29, CY + Math.sin(angle) * 29, dot % 3 ? LAND.glow : LAND.cloud);
    }
  } else if (feature === "ring") {
    for (let isle = 0; isle < 13; isle++) {
      const along = (isle / 12) * 2 - 1;
      const [x, y] = [CX + along * 36, CY + 5 + Math.sqrt(1 - along * along) * 8];
      art.part(art.mask().ellipse(x, y, isle % 3 ? 1.4 : 2.4, 1), GROUND);
    }
  } else if (feature === "twin") {
    const [x, y] = [CX + side * 28, CY - 13];
    art.part(art.mask().line(CX + side * 16, CY - 8, x, y, 2), MARK);
    art.part(art.mask().ellipse(x, y, 6, 6), GROUND);
    art.flat(art.mask().ellipse(x - 1, y + 1, 3, 1.4), LAND.seaLight);
  } else if (feature === "hollow") {
    art.part(art.mask().ellipse(CX + side * 4, CY + 8, 10, 6), MARK);
    art.flat(art.mask().ellipse(CX + side * 4, CY + 8, 8, 4.4), LAND.outline);
    art.part(art.mask().ellipse(CX + side * 4, CY + 8, 2.4, 2.4), GLOW, null);
  } else if (feature === "stripes") {
    for (const drop of [1, 7, 13]) {
      const band = on(
        art.mask().curve([CX - 30, CY + drop], [CX, CY + drop + 8], [CX + 30, CY + drop], 2, 2),
      );
      art.flat(band, LAND.glow);
    }
  } else if (feature === "craters") {
    for (const [dx, dy, size] of [
      [-11, 5, 3.4],
      [5, 12, 2.6],
      [12, 1, 2],
      [-4, 16, 1.8],
      [-14, 13, 1.6],
    ] as const) {
      const [x, y] = [CX + side * dx, CY + dy];
      art.flat(on(art.mask().ellipse(x, y, size, size * 0.75)), LAND.markShade);
      art.flat(on(art.mask().ellipse(x + 0.5, y + 0.5, size - 1, (size - 1) * 0.75)), LAND.landShade);
    }
  } else if (feature === "aurora") {
    for (const [drop, ink] of [
      [0, LAND.seaLight],
      [3, LAND.glow],
    ] as const) {
      const curtain = art
        .mask()
        .curve([CX - 21, CY - 4 + drop], [CX, CY - 19 + drop], [CX + 21, CY - 4 + drop], 1.4, 1.4);
      art.flat(on(curtain), ink);
    }
  } else if (feature === "reefs") {
    for (let at = 0; at < 9; at++) {
      const [x, y] = [CX - 16 + at * 4, CY + 13 + Math.round(Math.sin(at * 1.3) * 3)];
      art.flat(on(art.mask().ellipse(x, y, 1.6, 1)), at % 2 ? LAND.glow : LAND.landLight);
    }
  } else if (feature === "canyon") {
    const [from, by, to] = [
      [CX - side * 18, CY - 3],
      [CX + side * 2, CY + 10],
      [CX + side * 14, CY + 20],
    ] as const;
    art.flat(on(art.mask().curve(from, by, to, 2.4, 1)), LAND.outline);
    art.flat(
      on(art.mask().curve([from[0], from[1] - 2], [by[0], by[1] - 2], [to[0], to[1] - 2], 1, 1)),
      LAND.landLight,
    );
  } else if (feature === "storm") {
    const [x, y] = [CX + side * 9, CY + 7];
    for (let turn = 0; turn < 34; turn++) {
      const [angle, radius] = [turn * 0.45, 1 + turn * 0.2];
      art.put(
        x + Math.cos(angle) * radius,
        y + Math.sin(angle) * radius * 0.7,
        turn % 3 ? LAND.markLight : LAND.cloud,
      );
    }
  } else if (feature === "shards") {
    for (const [dx, dy, high] of [
      [22, -16, 5],
      [28, -8, 4],
      [16, -23, 3],
    ] as const) {
      const [x, y] = [CX + side * dx, CY + dy];
      art.part(
        art.mask().polygon([
          [x, y - high],
          [x + 2, y],
          [x, y + high],
          [x - 2, y],
        ]),
        MARK,
      );
      art.put(x, y - 1, LAND.glow);
    }
  } else if (feature === "veins") {
    for (const [a, b, c] of [
      [
        [-17, 2],
        [-5, 9],
        [1, 19],
      ],
      [
        [3, -3],
        [10, 6],
        [17, 3],
      ],
      [
        [-9, 14],
        [3, 11],
        [11, 18],
      ],
    ] as const) {
      const at = (point: readonly [number, number]) => [CX + side * point[0], CY + point[1]] as const;
      art.flat(on(art.mask().curve(at(a), at(b), at(c), 1, 1)), LAND.glow);
    }
  } else if (feature === "halo") {
    for (let at = 0; at < 44; at++) {
      const angle = Math.PI * (1 + at / 43);
      art.put(CX + Math.cos(angle) * 31, CY + Math.sin(angle) * 30, at % 3 ? LAND.glow : LAND.cloud);
    }
  } else {
    drawWonder(art, feature, CX + side * 20, CY - 8);
  }
}

/** Show what reading has changed so far. The last step reaches the rim, where the smallest view can see it. */
function drawChange(
  art: Canvas,
  change: Change,
  stage: Stage,
  x: number,
  ground: number,
  shell: ReturnType<Canvas["mask"]>,
) {
  const on = (mask: ReturnType<Canvas["mask"]>) => {
    for (let at = 0; at < mask.on.length; at++) if (!shell.on[at]) mask.on[at] = 0;
    return mask;
  };
  if (change === "bridge") {
    const far = [
      [CX - 18, CY + 8],
      [CX + 18, CY + 8],
    ] as const;
    for (const [at, [left, y]] of far.entries()) {
      const whole = stage === 2 || (stage === 1 && at === 0);
      const end = whole ? ([x, ground] as const) : ([left + (x - left) * 0.35, y - 4] as const);
      art.part(art.mask().curve([left, y], [left, ground + 4], end, 2, 2), MARK);
    }
    if (stage === 2) art.part(art.mask().ellipse(CX, CY + 10, 6, 2), GLOW);
  } else if (change === "lights") {
    const spots = [
      [-12, 2],
      [-7, 8],
      [3, 6],
      [9, 1],
      [12, 9],
      [-2, 13],
      [-14, 10],
      [6, 14],
      [0, 1],
      [15, 4],
      [-9, 16],
      [10, 17],
    ] as const;
    for (const [dx, dy] of spots.slice(0, [1, 5, 12][stage])) {
      art.flat(on(art.mask().rect(CX + dx, CY + dy, CX + dx + 1, CY + dy + 1)), LAND.glow);
    }
    if (stage === 2) {
      for (const side of [-1, 1])
        art.part(art.mask().line(x + side * 9, ground - 14, x + side * 20, ground - 20, 1, 3), GLOW, null);
    }
  } else if (change === "bloom") {
    const beds = [
      [-11, 4],
      [8, 8],
      [-3, 12],
      [13, 1],
      [-14, 11],
      [4, 17],
    ] as const;
    for (const [dx, dy] of beds.slice(0, [1, 3, 6][stage])) {
      art.part(on(art.mask().ellipse(CX + dx, CY + dy, 3.6, 2)), GLOW, null);
    }
    if (stage === 2) {
      for (const angle of [-0.4, -0.75, -2.4, -2.75]) {
        art.part(art.mask().ellipse(CX + Math.cos(angle) * 24, CY + Math.sin(angle) * 22, 3, 3), GLOW);
      }
    }
  } else if (change === "thaw") {
    const line = [CY - 3, CY + 7, CY + 16][stage]!;
    art.flat(
      on(art.mask().fill(0, line, 79, 79, (px, y) => y > line + Math.sin(px * 0.7) * 1.5)),
      LAND.cloud,
    );
    if (stage > 0) art.part(on(art.mask().ellipse(CX - 4, line - 5, stage * 5, 2)), SEA, null);
    if (stage === 2) art.part(on(art.mask().ellipse(CX + 9, CY + 2, 5, 3)), GLOW, null);
  } else {
    const path = [8, 16, 28][stage]!;
    art.part(
      on(art.mask().curve([x, ground], [CX + 12, ground + path * 0.5], [CX - 4, ground + path], 2, 4)),
      [LAND.seaLight, LAND.sea, LAND.cloud],
      null,
    );
    art.flat(
      on(art.mask().curve([x, ground], [CX + 12, ground + path * 0.5], [CX - 4, ground + path], 1, 1)),
      LAND.seaLight,
    );
    if (stage === 2) {
      art.part(on(art.mask().ellipse(CX - 5, CY + 15, 13, 4)), [LAND.seaLight, LAND.sea, LAND.cloud], null);
      art.part(art.mask().line(CX - 8, CY + 20, CX - 10, CY + 31, 3, 2), CLOUD);
    }
  }
}

const CHANGE_TEXT: Record<Change, readonly [string, string, string]> = {
  bridge: [
    "Two spurs of rock reach toward it and stop short.",
    "One spur has reached it. The other is still missing a span.",
    "The spurs meet, and the crossing holds in any weather.",
  ],
  lights: [
    "A single lamp burns where you can just see it.",
    "More lamps are lit, each within sight of the next.",
    "Every lamp is lit, and two long beams sweep the sky.",
  ],
  bloom: [
    "One patch of ground is in flower.",
    "The flowers have spread along the low ground.",
    "The flowers have climbed over the edge and crown the whole rim.",
  ],
  thaw: [
    "Ice covers everything below it.",
    "The ice has drawn back and left open water.",
    "Only the far south is still frozen, and the new shore is warm.",
  ],
  flood: [
    "A thin stream starts beside it and sinks into the ground.",
    "The stream has found its way to the lowlands.",
    "The stream fills a wide lake and falls over the edge of the world.",
  ],
};
const FEATURE_TEXT: Record<(typeof FEATURES)[number], string> = {
  mist: "Two bands of mist never quite meet.",
  peaks: "Three sharp peaks stand in order of height.",
  lakes: "Small lakes lie scattered like dropped coins.",
  dust: "An arc of bright dust hangs above one shoulder.",
  ring: "What looks like a ring is a chain of small islands, each with its own weather.",
  twin: "A second, smaller world is moored to it by a causeway.",
  hollow: "The middle is hollow, and something in there is lit.",
  stripes: "Bright roads circle it without ever crossing.",
  craters: "Old craters have softened into shallow bowls.",
  aurora: "Curtains of colored light hang over the north.",
  reefs: "A broken line of reefs shows through the shallows.",
  canyon: "One long canyon cuts across it, deep enough to have its own weather.",
  storm: "A storm has turned in the same place for longer than anyone has watched.",
  shards: "Pieces of bright stone drift beside it, as if it left them there.",
  veins: "Lines of light run under the ground and meet in no particular place.",
  halo: "A faint ring of light circles it, even at noon.",
  uprain: "Rain leaves the ground here and goes home to the clouds.",
  hour: "A slice of some other afternoon hangs above the horizon, with its own small sun.",
  door: "A door stands open on the rim. The horizon inside it belongs to somewhere else.",
  night: "Part of it keeps the night, even at noon. The stars in there are its own.",
  grove: "Trees arrive all at once here, the newest always the smallest.",
  arc: "A path of light bends over open air and comes down where it began.",
};
const FROM: Record<(typeof CUE_PLACES)[number], string> = {
  description: "the description",
  research: "the research",
  tags: "its tags",
  genre: "its genre",
  quotes: "your saved Quotes",
  series: "its series",
  contents: "its contents",
  title: "the title",
};

const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export interface PlanetText {
  landscape: string;
  change: string;
  feature: string;
  why: string;
  /** What the reader's own choice added. */
  influence: string | null;
}

type Cued = NonNullable<PlanetRecipe["cue"]>;
export const listed = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");
/** Name the words that shaped a world and where the reader can find them. */
function source(cues: Cued[]): string {
  if (!cues.length) return "the works that led to it";
  const places = CUE_PLACES.flatMap((from) => {
    const words = cues.filter((cue) => cue.from === from).map(({ word }) => `“${word}”`);
    return words.length ? [`${listed(words)} in ${FROM[from]}`] : [];
  });
  return `the ${cues.length > 1 ? "words" : "word"} ${listed(places)}`;
}

/** Say what the picture shows, and how much of it came from the book. */
export function describePlanet(
  recipe: PlanetRecipe,
  stage: Stage,
  influence: MotifKey | null = null,
): PlanetText {
  const stayed = influence
    ? `${upper(motifOf(influence).landmark)} stands in the distance, because something like it stayed with you.`
    : null;
  if (recipe.drawn) {
    const { about, stages, feature } = recipe.drawn;
    return {
      landscape: about,
      change: [stages.added, stages.started, stages.finished][stage]!,
      feature,
      why: "Imagined from the works that led to it.",
      influence: stayed,
    };
  }
  const { place, landmark: name } = motifOf(recipe.motif);
  const { cue, far, echoes = [] } = recipe;
  const nearby = echoes.length
    ? ` Closer in: ${listed(echoes.map(({ motif }) => motifOf(motif).landmark))}.`
    : "";
  const beyond = far ? `, with ${motifOf(far.motif).landmark} far off` : "";
  return {
    landscape: hasStructure(recipe)
      ? `${upper(name)} rises over ${place}${beyond}.${nearby}`
      : `Most of it is ${place}.`,
    change: CHANGE_TEXT[recipe.change][stage],
    feature: FEATURE_TEXT[recipe.feature],
    why: [
      recipe.by === "reader" && "Shaped by you.",
      cue
        ? `Imagined from ${source([cue, ...(far ? [far] : []), ...echoes].filter(({ word }) => word))}.`
        : recipe.by === "chance"
          ? "Imagined by chance, apart from its details."
          : !recipe.by && "Imagined freely, because nothing in its details named a place or an object.",
    ]
      .filter(Boolean)
      .join(" "),
    influence: stayed,
  };
}
