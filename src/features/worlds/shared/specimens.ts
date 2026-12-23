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
import {
  BLOOMS,
  describeGrowth,
  drawFlora,
  FLORA_PLANS,
  type FloraPlan,
  type Growth,
  growthOf,
  hasLeaves,
  hasPetals,
} from "./flora";
import { type Wonder, WONDERS } from "./landmarks";
import { KIN } from "./life";
import { MOTIF_KEYS, type MotifKey, motifOf } from "./motifs";
import { drawTier, random, type Random, type Tier, TIERS } from "./random";
import type { Raster } from "./raster";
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
  /** What it grew from. Names no words, so nothing of a deleted essay stays here. */
  roots: z
    .array(z.strictObject({ motif: z.enum(MOTIF_KEYS), from: z.enum(["essay", "book"]) }))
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

/**
 * One plant or creature, complete and saved once. Its words are stored with it, so editing a template later cannot
 * change what a reader already found.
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
    light: words,
    moisture: words,
  }),
  z.strictObject({
    ...shared,
    kind: z.literal("fauna"),
    outline: outlineShape,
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

const LIFE: Record<FaunaPlan, { nouns: string[]; moves: string[] }> = {
  walker: {
    nouns: ["Ambler", "Strutter", "Grazer", "Porter"],
    moves: [
      "Walks in straight lines and corners sharply.",
      "Trots, then pretends it was walking.",
      "Follows any slope downhill, then looks surprised.",
    ],
  },
  bird: {
    nouns: ["Wren", "Stilt", "Wader", "Clerk"],
    moves: [
      "Paces more than it flies.",
      "Glides short distances with great ceremony.",
      "Hops twice for every step it means to take.",
    ],
  },
  ray: {
    nouns: ["Ray", "Glider", "Drifter", "Mantle"],
    moves: [
      "Sails a hand’s width above the ground.",
      "Turns by folding one wing.",
      "Rests on warm air and lets it decide.",
    ],
  },
  fish: {
    nouns: ["Minnow", "Puffer", "Swimmer", "Finling"],
    moves: [
      "Swims through mist as if it were water.",
      "Darts, then hangs still to see who noticed.",
      "Circles the same rock until the rock seems different.",
    ],
  },
  snail: {
    nouns: ["Snail", "Coil", "Lodger", "Dawdler"],
    moves: [
      "Crosses a doorstep in an afternoon.",
      "Leaves a track that dries into a thin silver line.",
      "Arrives everywhere last and perfectly rested.",
    ],
  },
  serpent: {
    nouns: ["Serpent", "Ribbon", "Winder", "Eel"],
    moves: ["Pours itself over obstacles.", "Moves in question marks.", "Never takes the same bend twice."],
  },
  crab: {
    nouns: ["Crab", "Fastener", "Sidler", "Pincher"],
    moves: [
      "Sidles, and steers with the larger claw.",
      "Moves sideways unless it is being watched.",
      "Taps each stone before trusting it.",
    ],
  },
  hopper: {
    nouns: ["Hopper", "Croucher", "Listener", "Springer"],
    moves: [
      "Sits so long that moss considers it.",
      "Leaps once and spends an hour thinking about it.",
      "Bounds from shade to shade.",
    ],
  },
  moth: {
    nouns: ["Moth", "Fan", "Flutter", "Lacewing"],
    moves: [
      "Flies in small arguments with the wind.",
      "Opens its wings like a book, then loses its place.",
      "Circles lights at a respectful distance.",
    ],
  },
  strider: {
    nouns: ["Strider", "Heron", "Tallow", "Stalker"],
    moves: [
      "Steps over things it could have walked around.",
      "Crosses water without wetting its knees.",
      "Takes one step for everyone else’s five.",
    ],
  },
  crawler: {
    nouns: ["Crawler", "Inchling", "Train", "Looper"],
    moves: [
      "Moves in a wave that starts at the back.",
      "Its front half often waits for the rest.",
      "Marches in step with itself, mostly.",
    ],
  },
  house: {
    nouns: ["Lodge", "Cottage", "Walk-Up", "Shed"],
    moves: [
      "Lifts its doorstep and tiptoes.",
      "Moves house by being one.",
      "Walks at night and settles before anyone is up.",
    ],
  },
  chair: {
    nouns: ["Chair", "Armrest", "Seat", "Stool"],
    moves: [
      "Follows at exactly one room’s distance.",
      "Shuffles forward when nobody is sitting.",
      "Creaks before every step, to be polite.",
    ],
  },
  horn: {
    nouns: ["Horn", "Bugler", "Trumpet", "Herald"],
    moves: ["Walks toward echoes.", "Uncurls to turn around.", "Marches, though there is no parade."],
  },
  cloud: {
    nouns: ["Cloud", "Squall", "Drizzler", "Front"],
    moves: [
      "Grazes along the ground on legs of lightning.",
      "Drifts against the wind on principle.",
      "Stamps when it means to rain.",
    ],
  },
  loop: {
    nouns: ["Triangle", "Corollary", "Corner", "Paradox"],
    moves: [
      "Rolls from corner to corner.",
      "Turns without any part of it moving.",
      "Arrives before it sets out, by a moment.",
    ],
  },
  school: {
    nouns: ["School", "Committee", "Chorus", "Crowd"],
    moves: [
      "Every part turns at once, led by whichever is last.",
      "Swims as one and argues as many.",
      "Closes around a thing to think about it.",
    ],
  },
  stamps: {
    nouns: ["Scrapwing", "Collage", "Patchbird", "Assembly"],
    moves: [
      "Flies with gaps where most of it should be.",
      "Keeps its shape out of habit.",
      "Lands one piece at a time.",
    ],
  },
  beetle: {
    nouns: ["Beetle", "Scarab", "Weevil", "Carapace"],
    moves: [
      "Trundles in straight lines and climbs whatever is in the way.",
      "Opens its shell to fly, then thinks better of it.",
      "Rolls over to rest and back again to leave.",
    ],
  },
  jelly: {
    nouns: ["Jelly", "Bell", "Drifter", "Medusa"],
    moves: [
      "Pulses upward and sinks back slowly.",
      "Drifts with the air and steers with its threads.",
      "Rises when it is pleased and sinks when it is thinking.",
    ],
  },
  lizard: {
    nouns: ["Lizard", "Skink", "Basker", "Gecko"],
    moves: [
      "Darts from warm stone to warm stone.",
      "Freezes so long that it seems to have left.",
      "Runs on its back legs when it is in a hurry.",
    ],
  },
  owl: {
    nouns: ["Owl", "Hooter", "Watcher", "Nightjar"],
    moves: [
      "Turns its head instead of its body.",
      "Flies without a sound and lands with a small cough.",
      "Sits so still that branches grow around it.",
    ],
  },
  book: {
    nouns: ["Folio", "Volume", "Tome", "Quarto"],
    moves: [
      "Walks with its pages open and closes them to listen.",
      "Flaps its covers to cross a stream.",
      "Turns its own pages while it waits.",
    ],
  },
  lantern: {
    nouns: ["Lantern", "Lamplegs", "Wick", "Glimmer"],
    moves: [
      "Walks at dusk and sets itself down where it is needed.",
      "Sways as it goes, so its light swings with it.",
      "Dims to pass anything sleeping.",
    ],
  },
};
const TEMPERS = [
  "Punctual.",
  "Vain about its feet.",
  "Solemn, with lapses.",
  "Hospitable to a fault.",
  "Easily distracted.",
  "Patient with stones and nobody else.",
  "Conspicuously shy.",
  "Indignant before noon.",
  "Curious about hinges.",
  "Generous with its opinions.",
  "Calm in any weather it did not cause.",
  "Suspicious of round things.",
];
const DIETS = [
  "Drinks dew from the undersides of leaves.",
  "Eats crumbs of light off the ground.",
  "Sieves mist for something it will not describe.",
  "Nibbles moss, one side only.",
  "Lives on warm air and the odd beetle.",
  "Eats petals that have already fallen.",
  "Licks salt from old stones.",
  "Scoops up silt and returns the pebbles.",
  "Eats once a week and talks about it.",
  "Feeds on echoes, so it prefers canyons.",
];
const FAUNA_HABITS = [
  "It carries a {thing} and sets it down at each place it sleeps.",
  "It circles {landmark} once at dusk, always the same way round.",
  "It collects every {thing} it finds and returns them in pairs.",
  "It hides its {thing} from the rain and forgets where.",
  "It sleeps facing {landmark}.",
  "It polishes a {thing} until it can see itself, then looks away.",
  "It lines its nest with whatever blows past {landmark}.",
  "It visits {landmark} on clear mornings and leaves before anyone can ask why.",
];
const FAUNA_QUIRKS = [
  "It counts its steps aloud and starts again if interrupted.",
  "It apologizes to stones.",
  "It will not cross its own footprints.",
  "It bows to its reflection and waits for an answer.",
  "It naps standing up, then denies it.",
  "It keeps one eye on the horizon, in case the horizon moves.",
  "It mistakes every {thing} for a relative.",
  "It saves the last bite for someone who has never come.",
  "It hums when it is lost. It is often humming.",
  "It rehearses being startled.",
  "It has a favorite shadow and returns to it.",
  "It files its fallen hairs by length.",
  "It yawns at thunder.",
  "It greets the same {thing} every morning as if for the first time.",
  "It gets quieter the closer you are to being right.",
  "It turns around three times before any decision.",
  "It borrows a {thing} from its neighbors and returns a better one.",
  "It always lets the weather go first.",
];
const FLORA_HABITS = [
  "It leans toward {landmark}, even in still air.",
  "It opens at dawn and closes when someone walks past.",
  "Its roots have wrapped a {thing} so tightly that it has become part of the plant.",
  "It drops its leaves one at a time, in order of size.",
  "It grows only where {landmark} casts a shadow.",
  "It flowers for one night and spends the year preparing.",
  "Its stem remembers every footstep as a small bend.",
  "It stores rain in its leaves and shares it at noon.",
];
const FLORA_QUIRKS = [
  "It rattles before rain and is usually wrong.",
  "Its newest leaf always points to the nearest {thing}.",
  "It blushes when counted.",
  "Two of its petals never open at once.",
  "It smells faintly of somewhere else.",
  "It grows a little faster when nobody has visited.",
  "Its seeds roll uphill.",
  "It folds itself small when praised.",
  "It keeps the last light for an hour after sunset.",
  "It has never been seen to grow, only to have grown.",
  "It drops one seed for every {thing} that passes.",
  "It turns its back to the wind.",
  "Its leaves close in pairs, like hands.",
  "It waits for the second warm day.",
  "It taps on {landmark} when the wind allows.",
  "It splits its shade evenly among whoever asks.",
];
const LIGHT = [
  "Full sun, and some praise.",
  "Deep shade. It finds mornings loud.",
  "Reflected light only.",
  "Any light, as long as it comes from the side.",
  "Moonlight, and a little of the next day.",
  "Bright mornings and dim afternoons.",
];
const MOISTURE = [
  "Dry ground and the occasional flood.",
  "Damp roots, dry leaves.",
  "Drinks mist and refuses rain.",
  "A puddle of its own.",
  "Almost none. It remembers the last time.",
  "Steady damp, as in an old cellar.",
];
const PLANTS: Record<FloraPlan, string[]> = {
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

const RARE_TEXT: Record<Adaptation, readonly string[]> = {
  glow: [
    "It stores daylight and lets it out after dark, so the path to {landmark} is never lost.",
    "Small lights travel with it. They go out one by one when it is afraid.",
  ],
  mirror: [
    "The ground below it shows a second one, upside down and slightly late.",
    "Its reflection arrives first. The two have an understanding.",
  ],
  float: [
    "It hangs just above the ground, and whatever it passes over is a little lighter for a while.",
    "It weighs nothing on windless days and has to hold on to a {thing}.",
  ],
  trail: [
    "Wherever it goes, the ground keeps its shape and blooms along the edges.",
    "Its tracks stay warm. Others use them to find {landmark} in the fog.",
  ],
  carry: [
    "It carries a small copy of {landmark} and sets it down wherever home is missing.",
    "It has grown a place to keep {landmark} in miniature, in case the real one is lost.",
  ],
};
const MYTHICAL_TEXT: Record<Wonder, readonly string[]> = {
  uprain: [
    "When it breathes out, the rain around {landmark} rises and goes home.",
    "Rain falls upward in its wake. The clouds near {landmark} are full of old puddles.",
  ],
  hour: [
    "It keeps an hour that went missing. Near it, {landmark} is always in the late afternoon.",
    "It folds one hour out of every day. The hour hangs above it, sun and all.",
  ],
  door: [
    "Wherever it settles, a door stands open. Through it, {landmark} looks out on another horizon.",
    "It leads to a door that was not there. The weather on the other side has been asking after you.",
  ],
  night: [
    "It brings its own night. Under it the stars are close enough to rearrange, and {landmark} casts no shadow.",
    "Night follows it at noon. Flowers near {landmark} close, then open, then give up.",
  ],
  grove: [
    "A grove springs up behind it, full-grown before its shadow has passed. {Landmark} has moved twice to make room.",
    "Where it rests, a hundred years of trees arrive at once and stand about politely.",
  ],
  arc: [
    "It draws a path of light over open air. Anyone may cross to {landmark}, once.",
    "Its path bends over empty air and holds. Others walk where there is no ground at all.",
  ],
};
const PLACES = [
  "Found close to {landmark}. Home is {place}.",
  "Home is {place}, where {landmark} blocks the wind.",
  "Never leaves {place}, and stays within sight of {landmark}.",
  "Calls {place} home and keeps to the far side of {landmark}.",
];
const ALONE = [
  "Found in the dark between worlds, on ground of its own.",
  "Belongs to no world. It drifts where the maps run out.",
  "Keeps its own small weather, far from any planet.",
];

/** Every quirk in a fixed order. The general ones keep their old places, so earlier signatures still match. */
const ALL_FAUNA_QUIRKS = [...FAUNA_QUIRKS, ...MOTIF_KEYS.flatMap((key) => KIN[key].faunaQuirks)];
const ALL_FLORA_QUIRKS = [...FLORA_QUIRKS, ...MOTIF_KEYS.flatMap((key) => KIN[key].floraQuirks)];

const article = (noun: string) => noun.replace(/^(a|an|the|three) /, "");
function fill(text: string, motif: MotifKey): string {
  const { place, landmark, thing } = motifOf(motif);
  const named = landmark.startsWith("three ") ? "the stand of old pines" : `the ${article(landmark)}`;
  return text
    .replaceAll("a {thing}", /^[aeiou]/.test(thing) ? `an ${thing}` : `a ${thing}`)
    .replaceAll("{landmark}", named)
    .replaceAll("{Landmark}", `T${named.slice(1)}`)
    .replaceAll("{place}", place)
    .replaceAll("{thing}", thing);
}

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

/** What makes a species distinct: its shape and markings, what it does and what it offers. Never its name or color. */
export function signatureOf(recipe: SpecimenRecipe): string {
  const bare = recipe.kind === "fauna" ? drawFauna(recipe.outline) : drawFlora(recipe.growth);
  const marking = recipe.kind === "fauna" ? recipe.marking : "";
  const quirks: readonly string[] = recipe.kind === "fauna" ? ALL_FAUNA_QUIRKS : ALL_FLORA_QUIRKS;
  const quirk = quirks.findIndex((text) => fill(text, recipe.theme) === recipe.quirk);
  return [recipe.kind, shapeKey(bare), marking, recipe.offers, quirk].join(":");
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
}
export type Roots = NonNullable<SpecimenRecipe["roots"]>;

const SIZES: Record<Tier, readonly SpecimenRecipe["size"][]> = {
  common: ["small", "small", "medium", "medium", "large"],
  rare: ["tiny", "small", "medium", "large"],
  mythical: ["tiny", "vast", "vast"],
};

/** Only what this plant could do with the parts it is drawn with. */
const fitting = (texts: readonly string[], growth: Growth) =>
  texts.filter(
    (text) =>
      (hasLeaves(growth) || !/\bleaf|\bleaves/i.test(text)) &&
      (hasPetals(growth) || !/\bpetals|\bflowers/i.test(text)),
  );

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
  const tier = drawTier(seed, plant ? tuning.floraLuck : tuning.faunaLuck);
  const choose = random(seed, `life/${attempt}`);
  const theme = themeOf(seed, attempt, home);
  const kin = KIN[theme];
  const offers = choose.pick(OFFERS);
  const adaptation = tier === "rare" ? choose.pick(ADAPTATIONS) : null;
  const wonder = tier === "mythical" ? choose.pick(WONDERS) : null;
  const power = adaptation
    ? choose.pick(RARE_TEXT[adaptation])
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
    moisture: choose.pick(fitting(MOISTURE, growth)),
  };
}

export function makeFauna(seed: string, attempt: number, home: Neighborhood, outline: Outline): FaunaRecipe {
  const choose = random(seed, `manner/${attempt}`);
  const life = LIFE[outline.plan];
  const kin = KIN[themeOf(seed, attempt, home)];
  const source = (home.tuning ?? BALANCED).source;
  return {
    ...common(seed, attempt, home, life.nouns, null),
    kind: "fauna",
    outline,
    shape: describeOutline(outline),
    marking: follow<Marking>(choose, source, kin.markings, MARKINGS),
    movement: choose.pick(life.moves),
    temperament: choose.pick(TEMPERS),
    diet: follow(choose, source, kin.diets, DIETS),
  };
}

export const drawSpecimen = (recipe: SpecimenRecipe, pose: 0 | 1 = 0): Raster =>
  recipe.kind === "fauna" ? drawFauna(recipe.outline, recipe.marking, pose) : drawFlora(recipe.growth, pose);

const GIFT: Record<Offer, readonly [flora: string, fauna: string]> = {
  shelter: [
    "{taker} sleeps under {giver}. The leaves close over it, and only a rounded shape shows.",
    "{taker} rests against the side of {giver} and borrows its warmth. Two hollows stay in the ground.",
  ],
  light: [
    "{giver} glows a little longer in the evening, and {taker} uses the time.",
    "{giver} leaves a glimmer wherever it has been. {taker} keeps to the bright places.",
  ],
  seed: [
    "{giver} drops one seed at a time, and {taker} carries each of them somewhere better.",
    "{giver} buries seeds and forgets them. {taker} has come up beside every one.",
  ],
  water: [
    "Dew gathers on {giver} before dawn. {taker} is always there first.",
    "{giver} shakes itself dry beside {taker}, which has come to count on it.",
  ],
  sound: [
    "{giver} hums in a crosswind, and {taker} leans in to hear.",
    "{giver} repeats one low note at dusk. {taker} answers by going very still.",
  ],
  perch: [
    "{taker} has claimed the highest part of {giver} and looks out from it all day.",
    "{giver} stands still so that {taker} can lean on it. Neither has mentioned it.",
  ],
};
/** One shared consequence, told the same way from both entries. */
export const encounter = (
  giver: { name: string; kind: SpecimenRecipe["kind"]; offers: Offer },
  taker: { name: string },
): string =>
  GIFT[giver.offers][giver.kind === "flora" ? 0 : 1]
    .replaceAll("{giver}", `the ${giver.name}`)
    .replaceAll("{taker}", `the ${taker.name}`)
    .replace(/^the /, "The ")
    .replace(/([.] )the /g, "$1The ");

export { SPRITE };
