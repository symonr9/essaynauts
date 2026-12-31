import { z } from "zod";
import {
  CRESTS,
  describeOutline,
  drawFauna,
  FAUNA_PLANS,
  type FaunaPlan,
  type Marking,
  MARKINGS,
  type Outline,
  SPRITE,
  TAILS,
} from "./fauna";
import { drawDrawn, type Drawn, drawnColors, type DrawnPlant, drawnPlant, drawnShape } from "./drawn";
import {
  BLOOMS,
  describeGrowth,
  drawFlora,
  FLORA_PLANS,
  type FloraPlan,
  type Growth,
  growthOf,
} from "./flora";
import { type Keyword } from "./keywords";
import { WONDERS } from "./landmarks";
import { KIN } from "./life";
import { chooseLook } from "./menagerie/choose";
import {
  CREATURE_KEYS,
  describeLook,
  drawLook,
  type Look,
  nameOf,
  outlineFor,
  paletteOf,
} from "./menagerie/creatures";
import { drawGrown, FORM_PATHS, grownColors } from "./menagerie/forms";
import { IDEAS, ITEM_KEYS, PATTERNS, PLACE_KEYS } from "./menagerie/words";
import { MOTIF_KEYS, type MotifKey, motifOf } from "./motifs";
import { drawTier, random, type Random, type Tier, TIERS } from "./random";
import type { Raster } from "./raster";
import {
  ALONE,
  DIETS,
  FAUNA_HABITS,
  FAUNA_QUIRKS,
  fill,
  fitting,
  FLORA_HABITS,
  FLORA_QUIRKS,
  LIGHT,
  MOVES,
  MYTHICAL_TEXT,
  PLACES,
  quirkNumber,
  RARE_TEXT,
  TEMPERS,
  watersOf,
} from "./specimen-words";
import { BALANCED, follow, tint, type Tuning } from "./tuning";

/** What one resident can give another. A pair meets when an offer fits a need. */
export const OFFERS = ["shelter", "light", "seed", "water", "sound", "perch"] as const;
export type Offer = (typeof OFFERS)[number];
const ADAPTATIONS = ["glow", "mirror", "float", "trail", "carry"] as const;
export type Adaptation = (typeof ADAPTATIONS)[number];

const words = z.string().min(1).max(400);
const shared = {
  v: z.literal(1),
  motif: z.enum(MOTIF_KEYS),
  /** Where its name and quirk come from. A reader's own choice can stand in for the book's. */
  theme: z.enum(MOTIF_KEYS),
  tier: z.enum(TIERS),
  name: z.string().min(1).max(80),
  offers: z.enum(OFFERS),
  needs: z.enum(OFFERS),
  /** Body, accent and detail colors, in ink order. */
  colors: z.array(z.string().regex(/^#[0-9a-f]{6}$/)).length(11),
  shape: words,
  size: z.enum(["tiny", "small", "medium", "large", "vast"]),
  habitat: words,
  habit: words,
  quirk: words,
  adaptation: z.enum(ADAPTATIONS).nullable(),
  wonder: z.enum(WONDERS).nullable(),
  /** What its adaptation or wonder does, for Rare and Mythical. */
  power: words.nullable(),
  /** What it grew from. It names themes and never the words of an essay. */
  roots: z
    .array(z.strictObject({ motif: z.enum(MOTIF_KEYS), from: z.enum(["essay", "notes", "book"]) }))
    .max(4)
    .optional(),
};
export const outlineShape = z.strictObject({
  v: z.literal(1),
  plan: z.enum(FAUNA_PLANS),
  wide: z.int().min(1).max(12),
  tall: z.int().min(1).max(12),
  legs: z.int().min(1).max(6),
  reach: z.int().min(1).max(12),
  tail: z.enum(TAILS),
  crest: z.enum(CRESTS),
  lift: z.int().min(0).max(6),
});

const creatureKey = z.enum(CREATURE_KEYS as [string, ...string[]]);
/** What a creature from keywords was made from. Holds the names of drawings, and none of the writer's words. */
export const lookShape = z.strictObject({
  v: z.literal(1),
  body: creatureKey,
  head: creatureKey.nullable(),
  item: z.enum(ITEM_KEYS).nullable(),
  beside: z.enum(ITEM_KEYS).nullable(),
  place: z.enum(PLACE_KEYS).nullable(),
  pattern: z.enum(PATTERNS).nullable(),
  ideas: z.array(z.enum(IDEAS)).min(1).max(2),
  color: z.int().min(0).max(100),
});

export const grownShape = z.strictObject({
  /** The last two things it took after, the latest one last. */
  paths: z.array(z.enum(FORM_PATHS)).min(1).max(2),
  stage: z.union([z.literal(2), z.literal(3)]),
  /** What changed, in one line. */
  text: words,
});
export type Grown = z.infer<typeof grownShape>;

/**
 * One plant or creature, complete and saved once. Its words are stored with it. When a line is rewritten later,
 * `reworded` shows a new one in its place and leaves what is saved alone.
 */
export const specimenRecipe = z.discriminatedUnion("kind", [
  z.strictObject({
    ...shared,
    kind: z.literal("flora"),
    growth: z.strictObject({
      v: z.literal(1),
      plan: z.enum(FLORA_PLANS),
      bloom: z.enum(BLOOMS),
      count: z.int().min(1).max(8),
      height: z.int().min(8).max(28),
      lean: z.int().min(-4).max(4),
    }),
    /** Its picture and words, when a model designed it. The rest stays, as it does for a creature. */
    drawn: drawnPlant.optional(),
    light: words,
    moisture: words,
  }),
  z.strictObject({
    ...shared,
    kind: z.literal("fauna"),
    outline: outlineShape,
    /** Its picture, when it came from an essay's keywords. One found before those has only an outline. */
    look: lookShape.optional(),
    /** Its picture and words, when a model designed it. The rest of the recipe stays, for its rarity and its neighbors. */
    drawn: drawnShape.optional(),
    /** How it evolved from its picture. A form that a model drew has a picture of its own instead. */
    grown: grownShape.optional(),
    marking: z.enum(MARKINGS),
    movement: words,
    temperament: words,
    diet: words,
  }),
]);
export type SpecimenRecipe = z.infer<typeof specimenRecipe>;
export type FaunaRecipe = Extract<SpecimenRecipe, { kind: "fauna" }>;
export type FloraRecipe = Extract<SpecimenRecipe, { kind: "flora" }>;

const TONES = [
  ["#8f7fd1", "#6656a8", "#c3b6f2"],
  ["#5fa777", "#3d7a5a", "#a4d8a0"],
  ["#4d9fb8", "#32718c", "#9ad7de"],
  ["#d9795d", "#a84f43", "#f5b393"],
  ["#d9a24e", "#a67333", "#f6d592"],
  ["#c96f9b", "#934a74", "#f0adc7"],
  ["#6d87c9", "#48609c", "#aec1f0"],
  ["#a9b76a", "#76863f", "#d9e3a0"],
  ["#b8a08a", "#85705f", "#e3d2bf"],
  ["#5fb5a5", "#3a8378", "#a9e3d2"],
  ["#9c6b4f", "#6e4636", "#cf9f7c"],
  ["#c4c7d6", "#8d92a8", "#eef0f7"],
] as const;
const DETAILS = [
  ["#f2d06b", "#b88f3c"],
  ["#6fc2b4", "#3f8d84"],
  ["#f0a0a8", "#b86674"],
  ["#e6e0f5", "#a79fc4"],
] as const;

/** The body color takes after the theme, as often as the reader asked. */
function colorsFor(choose: Random, plant: boolean, theme: MotifKey, source: number): string[] {
  const body = follow(
    choose,
    source,
    KIN[theme].tones,
    plant ? [1, 1, 7, 7, 9, 10, 5, 0] : TONES.map((_, at) => at),
  );
  const accent = choose.pick(TONES.map((_, at) => at).filter((at) => at !== body));
  return ["#1a1724", ...TONES[body]!, ...TONES[accent]!, "#12121a", "#ffffff", ...choose.pick(DETAILS)];
}

/** The names each body can end with. */
const CREATURES: Record<FaunaPlan, readonly string[]> = {
  walker: ["Ambler", "Strutter", "Grazer", "Porter"],
  bird: ["Wren", "Stilt", "Wader", "Clerk"],
  ray: ["Ray", "Glider", "Drifter", "Mantle"],
  fish: ["Minnow", "Puffer", "Swimmer", "Finling"],
  snail: ["Snail", "Coil", "Lodger", "Dawdler"],
  serpent: ["Serpent", "Ribbon", "Winder", "Eel"],
  crab: ["Crab", "Fastener", "Sidler", "Pincher"],
  hopper: ["Hopper", "Croucher", "Listener", "Springer"],
  moth: ["Moth", "Fan", "Flutter", "Lacewing"],
  strider: ["Strider", "Heron", "Tallow", "Stalker"],
  crawler: ["Crawler", "Inchling", "Train", "Looper"],
  house: ["Lodge", "Cottage", "Walk-Up", "Shed"],
  chair: ["Chair", "Armrest", "Seat", "Stool"],
  horn: ["Horn", "Bugler", "Trumpet", "Herald"],
  cloud: ["Cloud", "Squall", "Drizzler", "Front"],
  loop: ["Triangle", "Corollary", "Corner", "Paradox"],
  school: ["School", "Committee", "Chorus", "Crowd"],
  stamps: ["Scrapwing", "Collage", "Patchbird", "Assembly"],
  beetle: ["Beetle", "Scarab", "Weevil", "Carapace"],
  jelly: ["Jelly", "Bell", "Drifter", "Medusa"],
  lizard: ["Lizard", "Skink", "Basker", "Gecko"],
  owl: ["Owl", "Hooter", "Watcher", "Nightjar"],
  book: ["Folio", "Volume", "Tome", "Quarto"],
  lantern: ["Lantern", "Lamplegs", "Wick", "Glimmer"],
};
/** The names each plant shape can end with. */
const PLANTS: Record<FloraPlan, readonly string[]> = {
  fan: ["Fan", "Plume", "Spread"],
  reeds: ["Reed", "Pennant", "Rush"],
  rosette: ["Rosette", "Cushion", "Nest"],
  bell: ["Bellflower", "Nodder", "Hood"],
  caps: ["Cap", "Parasol", "Toadstool"],
  tree: ["Tree", "Canopy", "Sapling"],
  column: ["Column", "Pillar", "Cactus"],
  spiral: ["Fiddlehead", "Curl", "Spool"],
  raft: ["Lily", "Raft", "Pad"],
  arch: ["Vine", "Archway", "Trellis"],
  lantern: ["Lantern", "Lampstalk", "Glowpod"],
  spire: ["Spire", "Steeple", "Cone"],
  kelp: ["Kelp", "Wrack", "Streamer"],
  crystal: ["Crystal", "Prism", "Geode"],
  thistle: ["Thistle", "Burr", "Teasel"],
  willow: ["Willow", "Weeper", "Curtain"],
  pitcher: ["Pitcher", "Ewer", "Urn"],
};
const EPITHETS = [
  "Lesser",
  "Northern",
  "Quiet",
  "Crooked",
  "Early",
  "Late",
  "Second",
  "Hollow",
  "Patient",
  "Wandering",
  "Borrowed",
  "Uncertain",
  "Blue-Hour",
  "Left-Handed",
  "Understudy",
  "Sunday",
];

/** A repeated shape under another color or name is still a repeat, and so is its mirror image. */
export function shapeKey(raster: Raster): string {
  const hash = (mirrored: boolean) => {
    let [a, b] = [2166136261, 5381];
    for (let y = 0; y < raster.height; y++) {
      for (let x = 0; x < raster.width; x++) {
        const on = raster.data[y * raster.width + (mirrored ? raster.width - 1 - x : x)] ? 1 : 0;
        a = Math.imul(a ^ on, 16777619);
        b = (Math.imul(b, 33) + on + x) | 0;
      }
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  };
  return [hash(false), hash(true)].sort()[0]!;
}

/** A creature from keywords is named by its parts, which say as much as its pixels and cost nothing to compare. */
const lookKey = ({ body, head, item, pattern }: Look) =>
  ["look", body, head ?? "", item ?? "", pattern ?? ""].join("/");

/** What makes a species distinct: its shape and markings, what it does and what it offers. Never its name or color. */
export function signatureOf(recipe: SpecimenRecipe): string {
  if (recipe.kind === "fauna" && recipe.grown) {
    const { grown, ...before } = recipe;
    return [signatureOf(before), grown.stage, ...grown.paths].join(":");
  }
  if (recipe.drawn) return [recipe.kind, "drawn", shapeKey(drawDrawn(recipe.drawn))].join(":");
  if (recipe.kind === "fauna" && recipe.look)
    return [recipe.kind, lookKey(recipe.look), recipe.offers, quirkNumber(recipe)].join(":");
  const bare = recipe.kind === "fauna" ? drawFauna(recipe.outline) : drawFlora(recipe.growth);
  const marking = recipe.kind === "fauna" ? recipe.marking : "";
  return [recipe.kind, shapeKey(bare), marking, recipe.offers, quirkNumber(recipe)].join(":");
}

export interface Neighborhood {
  motif: MotifKey;
  influence: MotifKey | null;
  /** False for a creature from an essay with no books. */
  settled: boolean;
  /** Plant shapes this world already has. */
  plants: readonly FloraPlan[];
  /** What the essay dwells on, then what its book is about. */
  roots?: Roots;
  tuning?: Tuning;
  /** Set for one that was found before, so another look never changes how rare it is. */
  tier?: Tier;
}
export type Roots = NonNullable<SpecimenRecipe["roots"]>;

const SIZES: Record<Tier, readonly SpecimenRecipe["size"][]> = {
  common: ["small", "small", "medium", "medium", "large"],
  rare: ["tiny", "small", "medium", "large"],
  mythical: ["tiny", "vast", "vast"],
};

/** Lines that name something from the place, so they read as belonging to it. */
const isPlaced = (text: string) => text.includes("{");

/**
 * What a discovery takes after: sometimes what stayed with the reader, otherwise what its essay dwells on most, or
 * its book. The reader's `source` sets how often the first root wins over any other.
 */
export function themeOf(seed: string, attempt: number, home: Neighborhood): MotifKey {
  const { roots = [], tuning = BALANCED } = home;
  const choose = random(seed, `theme/${attempt}`);
  const [chosen, first] = [choose.chance(0.5), choose.next() < tuning.source / 100];
  if (home.influence && chosen) return home.influence;
  if (!roots.length) return home.motif;
  return first ? roots[0]!.motif : choose.pick(roots).motif;
}

/** The parts that a plant and a creature share. A later attempt differs in what it does, never in tier. */
function common(
  seed: string,
  attempt: number,
  home: Neighborhood,
  nouns: readonly string[],
  growth: Growth | null,
) {
  const plant = growth !== null;
  const { motif, roots = [], tuning = BALANCED } = home;
  const source = tuning.source;
  const tier = home.tier ?? drawTier(seed, plant ? tuning.floraLuck : tuning.faunaLuck);
  const choose = random(seed, `life/${attempt}`);
  const theme = themeOf(seed, attempt, home);
  const kin = KIN[theme];
  const offers = choose.pick(OFFERS);
  const adaptation = tier === "rare" ? choose.pick(ADAPTATIONS) : null;
  const wonder = tier === "mythical" ? choose.pick(WONDERS) : null;
  const power = adaptation
    ? choose.pick(RARE_TEXT[adaptation][plant ? "flora" : "fauna"])
    : wonder
      ? choose.pick(MYTHICAL_TEXT[wonder])
      : null;
  const first = choose.pick(motifOf(theme).names);
  const noun = choose.pick(nouns);
  const epithet = attempt > 2 ? `${choose.pick(EPITHETS)} ` : "";
  return {
    v: 1 as const,
    motif,
    theme,
    tier,
    name: `${epithet}${first} ${noun}`,
    offers,
    needs: choose.pick(OFFERS.filter((offer) => offer !== offers)),
    colors: colorsFor(choose, plant, theme, source).map((hex) => tint(hex, tuning.color)),
    size: choose.pick(SIZES[tier]),
    habitat: home.settled ? fill(choose.pick(PLACES), motif) : choose.pick(ALONE),
    habit: fill(choose.pick(growth ? fitting(FLORA_HABITS, growth) : FAUNA_HABITS), motif),
    quirk: fill(
      follow(
        choose,
        source,
        growth
          ? fitting([...kin.floraQuirks, ...FLORA_QUIRKS.filter(isPlaced)], growth)
          : [...kin.faunaQuirks, ...FAUNA_QUIRKS.filter(isPlaced)],
        growth ? fitting(FLORA_QUIRKS, growth) : FAUNA_QUIRKS,
      ),
      theme,
    ),
    adaptation,
    wonder,
    power: power && fill(power, motif),
    ...(roots.length && { roots }),
  };
}

export function makeFlora(seed: string, attempt: number, home: Neighborhood): FloraRecipe {
  const { plants, blooms } = KIN[themeOf(seed, attempt, home)];
  const source = (home.tuning ?? BALANCED).source;
  const growth = growthOf(random(seed, `growth/${attempt}`), home.plants, { plans: plants, blooms, source });
  const choose = random(seed, `ground/${attempt}`);
  return {
    ...common(seed, attempt, home, PLANTS[growth.plan], growth),
    kind: "flora",
    growth,
    shape: describeGrowth(growth),
    light: choose.pick(LIGHT),
    moisture: choose.pick(watersOf(growth)),
  };
}

export function makeFauna(seed: string, attempt: number, home: Neighborhood, outline: Outline): FaunaRecipe {
  const choose = random(seed, `manner/${attempt}`);
  const kin = KIN[themeOf(seed, attempt, home)];
  const source = (home.tuning ?? BALANCED).source;
  return {
    ...common(seed, attempt, home, CREATURES[outline.plan], null),
    kind: "fauna",
    outline,
    shape: describeOutline(outline),
    marking: follow<Marking>(choose, source, kin.markings, MARKINGS),
    movement: choose.pick(MOVES[outline.plan]),
    temperament: choose.pick(TEMPERS),
    diet: follow(choose, source, kin.diets, DIETS),
  };
}

/**
 * A creature made from an essay's keywords. Its picture comes from them, and its habits from the same themes as any
 * other. The second value says whether the essay names this animal.
 */
export function makeKeywordFauna(
  seed: string,
  attempt: number,
  home: Neighborhood,
  words: readonly Keyword[],
): { recipe: FaunaRecipe; isNamed: boolean } {
  const { look, isNamed } = chooseLook(seed, attempt, words, home.tuning ?? BALANCED);
  const made = makeFauna(seed, attempt, home, outlineFor(look.body));
  const { name } = common(seed, attempt, home, [nameOf(look)], null);
  const recipe = {
    ...made,
    name,
    look,
    // Kept beside the look, so whatever reads a creature's colors finds its own.
    colors: paletteOf(look, tint).slice(0, made.colors.length),
    shape: describeLook(look),
  };
  return { recipe, isNamed };
}

/** Put a model's picture and words on a creature. Its rarity and what it offers its neighbors stay as they were drawn. */
export function withDesign(base: FaunaRecipe, drawn: Drawn): FaunaRecipe {
  const recipe: FaunaRecipe = {
    ...base,
    drawn,
    name: drawn.name,
    shape: drawn.about,
    power: drawn.power,
    colors: drawnColors(drawn).slice(0, base.colors.length),
  };
  delete recipe.look;
  delete recipe.grown;
  return recipe;
}
/** The same for a plant. */
export const withPlantDesign = (base: FloraRecipe, drawn: DrawnPlant): FloraRecipe => ({
  ...base,
  drawn,
  name: drawn.name,
  shape: drawn.about,
  power: drawn.power,
  colors: drawnColors(drawn).slice(0, base.colors.length),
});

/** Only what its picture needs, so a list never sends the words of every find. */
export type Picture =
  | (Pick<FloraRecipe, "kind" | "growth" | "colors"> & { drawn?: Pick<DrawnPlant, "colors" | "parts"> })
  | (Pick<FaunaRecipe, "kind" | "outline" | "marking" | "look" | "colors"> & {
      grown?: Pick<Grown, "paths" | "stage">;
      drawn?: Pick<Drawn, "colors" | "parts" | "eyes">;
    });
export function pictureOf(recipe: SpecimenRecipe): Picture {
  if (recipe.kind === "flora") {
    const { kind, growth, colors, drawn } = recipe;
    return { kind, growth, colors, ...(drawn && { drawn: { colors: drawn.colors, parts: drawn.parts } }) };
  }
  const { kind, outline, marking, look, colors, drawn, grown } = recipe;
  return {
    kind,
    outline,
    marking,
    colors,
    ...(look && { look }),
    ...(drawn && { drawn: { colors: drawn.colors, parts: drawn.parts, eyes: drawn.eyes } }),
    ...(grown && { grown: { paths: grown.paths, stage: grown.stage } }),
  };
}

/** The picture it was found with, before it evolved. */
const drawFound = (recipe: Picture, pose: 0 | 1): Raster =>
  recipe.drawn
    ? drawDrawn(recipe.drawn, pose)
    : recipe.kind === "flora"
      ? drawFlora(recipe.growth, pose)
      : recipe.look
        ? drawLook(recipe.look, pose)
        : drawFauna(recipe.outline, recipe.marking, pose);
const foundColors = (recipe: Picture): string[] =>
  recipe.drawn
    ? drawnColors(recipe.drawn)
    : recipe.kind === "flora"
      ? recipe.colors
      : recipe.look
        ? paletteOf(recipe.look, tint)
        : recipe.colors;
const grownOf = (recipe: Picture) => (recipe.kind === "fauna" ? recipe.grown : undefined);

export function drawSpecimen(recipe: Picture, pose: 0 | 1 = 0): Raster {
  const grown = grownOf(recipe);
  return grown
    ? drawGrown(drawFound(recipe, 0), foundColors(recipe).length, grown, pose)
    : drawFound(recipe, pose);
}
/** The colors of its picture, in ink order. */
export function specimenColors(recipe: Picture): string[] {
  const grown = grownOf(recipe);
  return grown ? grownColors(foundColors(recipe), grown) : foundColors(recipe);
}

export { SPRITE };
