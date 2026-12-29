import type { FaunaPlan } from "./fauna";
import { type FloraPlan, hasFlowers } from "./flora";
import { random, type Random } from "./random";
import type { FaunaRecipe, FloraRecipe, SpecimenRecipe } from "./specimens";

/*
 * Measurements and habits a field guide would list. They are worked out from the saved recipe every time, so they
 * stay the same and need nothing new stored. Each size class has its own range, so a Tiny creature is never heavier
 * than a Large one.
 */

type Size = SpecimenRecipe["size"];

/** Centimetres, from the smallest to the largest of each size class. */
const SPAN: Record<Size, readonly [number, number]> = {
  tiny: [1, 6],
  small: [8, 35],
  medium: [40, 110],
  large: [120, 400],
  vast: [500, 3000],
};
/** Grams. */
const WEIGHT: Record<Size, readonly [number, number]> = {
  tiny: [1, 30],
  small: [50, 4000],
  medium: [5000, 90_000],
  large: [100_000, 1_500_000],
  vast: [2_000_000, 60_000_000],
};
/** Months for the smallest, years for the rest. */
const LIFESPAN: Record<Size, readonly [number, number, "months" | "years"]> = {
  tiny: [2, 18, "months"],
  small: [2, 15, "years"],
  medium: [8, 45, "years"],
  large: [30, 160, "years"],
  vast: [120, 900, "years"],
};
/** Kilometres an hour, for the walkers and fliers of each size. */
const SPEED: Record<Size, readonly [number, number]> = {
  tiny: [1, 8],
  small: [5, 30],
  medium: [15, 55],
  large: [20, 70],
  vast: [10, 45],
};

const LONG = new Set(["fish", "ray", "serpent", "lizard", "crawler", "snail"]);
const WINGED = new Set(["bird", "moth", "owl"]);
const SLOW = new Set(["snail", "jelly", "house", "chair", "book"]);
/** Things that are not quite animals. A naturalist can measure them, but not say how long they live. */
const STRANGE = new Set(["house", "chair", "horn", "cloud", "loop", "stamps", "book", "lantern"]);

const ACTIVE = ["At dawn", "By day", "Late afternoon", "At dusk", "By night", "In any weather"];
const ACTIVE_STRANGE = [
  "During storms",
  "Only when it’s being watched",
  "Only when no one is looking",
  "On the first day of frost",
];
const SOCIAL = [
  "Alone",
  "In pairs that stay together for life",
  "In small families",
  "In loose groups",
  "Alone, except for one big gathering a year",
  "In noisy colonies",
];
const VOICE = [
  "Silent",
  "A low hum",
  "A two-note whistle",
  "Quick clicks",
  "A soft chime",
  "A raspy cough",
  "A song that changes with the season",
  "A deep purr",
];
const SENSES = [
  "Sees well in the dark",
  "Can smell rain a day away",
  "Hears footsteps from far off",
  "Feels a change in the weather early",
  "Notices the smallest movement",
  "Always knows which way is north",
];
const SIGNS = [
  "Small piles of pebbles",
  "Small things moved slightly out of place",
  "A faint, clean smell",
  "A neat trail through the dust",
];
/** What only some bodies could leave behind. */
const SIGNS_OF: Partial<Record<FaunaPlan, readonly string[]>> = {
  bird: ["A few dropped feathers", "Three-toed prints"],
  owl: ["A few dropped feathers", "Small pellets under a branch"],
  lizard: ["Shed skin on a warm stone", "A thin line where its tail dragged"],
  serpent: ["Shed skin", "Long curves in the dust"],
  fish: ["A few shed scales"],
  snail: ["A thin, silvery trail"],
  crab: ["Rows of tiny, sideways prints"],
  walker: ["Scratches on low bark", "Neat rows of prints"],
  hopper: ["Pairs of prints, far apart"],
  strider: ["Deep prints, very far apart"],
  book: ["A loose page"],
  stamps: ["A stray scrap of paper"],
};

const LIFE_CYCLE = [
  "One season",
  "A year or two",
  "A few years",
  "Decades",
  "Longer than the trees around it",
];
const BLOOMS = [
  "Early spring",
  "Late spring",
  "Midsummer",
  "Late summer",
  "Autumn",
  "Midwinter",
  "After rain",
  "After a long warm spell",
];
const SCENT = ["None", "Honey", "Cut grass", "Pepper", "Rain on stone", "Old paper", "Cloves", "Sea air"];
const SEEDS = [
  "Seeds that blow away on the wind",
  "Seeds that drop and roll",
  "Seeds that birds carry off",
  "Seeds that float away on water",
  "Seeds that shoot out when touched",
  "Seeds that animals bury and forget",
];
/** How plants without seeds spread. */
const SEEDLESS: Partial<Record<FloraPlan, string>> = {
  caps: "Spores on the wind",
  spiral: "Spores on the wind",
  kelp: "Loose pieces that drift somewhere new",
  crystal: "Broken pieces that grow again",
};
/** Plants whose roots follow from their shape. */
const ROOTS_OF: Partial<Record<FloraPlan, string>> = {
  kelp: "Gripping solid rock",
  raft: "Hanging free in the water",
  caps: "Fine threads under the soil",
  crystal: "None",
};
const ROOTS = ["Shallow and wide", "One deep taproot", "Gripping solid rock", "Fine, like threads"];
/** What an entry has already said is left out here, so nothing is said twice or said differently. */
const SAYS_WHEN = /morning|noon|evening|sunset|sun goes down|dusk|night|all day|when it rains|watching it/i;
const SAYS_SOUND = /hum|quiet|calls out|chime|creak|ticking|tune/i;
const SAYS_SMELL = /smell/i;
const VISITORS = ["Bees", "Moths, at night", "Small birds", "Beetles", "Nothing anyone has seen", "Bats"];

const within = (choose: Random, [low, high]: readonly [number, number]) =>
  Math.round(low * (high / low) ** choose.next());

/** A length a reader can picture, in centimetres or metres. */
export function lengthText(centimetres: number): string {
  if (centimetres < 100) return `${centimetres} cm`;
  const metres = centimetres / 100;
  return `${metres < 10 ? metres.toFixed(1) : Math.round(metres)} m`;
}

/** A weight in grams, kilograms or tonnes. */
export function weightText(grams: number): string {
  if (grams < 1000) return `${grams} g`;
  if (grams < 1_000_000) {
    const kilograms = grams / 1000;
    return `${kilograms < 10 ? kilograms.toFixed(1) : Math.round(kilograms)} kg`;
  }
  const tonnes = grams / 1_000_000;
  return `${tonnes < 10 ? tonnes.toFixed(1) : Math.round(tonnes)} tonnes`;
}

const seedOf = (recipe: SpecimenRecipe) => `${recipe.name}/${recipe.colors.join("")}`;

function faunaHistory(recipe: FaunaRecipe): Record<string, string> {
  const seed = seedOf(recipe);
  const choose = (purpose: string) => random(seed, `history/${purpose}`);
  const { plan } = recipe.outline;
  const strange = STRANGE.has(plan);
  const said = [recipe.habit, recipe.quirk, recipe.movement, recipe.temperament, recipe.diet].join(" ");
  const odd = strange || recipe.tier === "mythical";
  const span = lengthText(within(choose("span"), SPAN[recipe.size]));
  const dimension = WINGED.has(plan)
    ? "Wingspan"
    : LONG.has(plan)
      ? "Length"
      : plan === "jelly" || plan === "cloud" || plan === "school"
        ? "Width"
        : "Height";
  const measure: Record<string, string> = { [dimension]: span };
  const [low, high, unit] = LIFESPAN[recipe.size];
  const age = choose("age").int(low, high);
  const fastest = SLOW.has(plan) ? 0.5 : within(choose("speed"), SPEED[recipe.size]);
  return {
    ...measure,
    Weight: plan === "cloud" ? "Almost nothing" : weightText(within(choose("weight"), WEIGHT[recipe.size])),
    Lifespan: strange ? "No one knows yet" : `About ${age} ${unit}`,
    "Top speed": plan === "school" ? "As fast as its slowest fish" : `${fastest} km/h`,
    ...(!SAYS_WHEN.test(said) && {
      Active: choose("active").pick(odd ? [...ACTIVE, ...ACTIVE_STRANGE] : ACTIVE),
    }),
    Lives: plan === "school" ? "In groups of hundreds" : choose("social").pick(SOCIAL),
    ...(!SAYS_SOUND.test(said) && { Voice: choose("voice").pick(VOICE) }),
    Senses: choose("senses").pick(SENSES),
    "Signs to look for": choose("sign").pick([...SIGNS, ...(SIGNS_OF[plan] ?? [])]),
  };
}

function floraHistory(recipe: FloraRecipe): Record<string, string> {
  const seed = seedOf(recipe);
  const choose = (purpose: string) => random(seed, `history/${purpose}`);
  const height = within(choose("height"), SPAN[recipe.size]);
  const spread = Math.max(1, Math.round(height * (0.3 + choose("spread").next() * 0.9)));
  const cycle = Math.min(
    LIFE_CYCLE.length - 1,
    ["tiny", "small", "medium", "large", "vast"].indexOf(recipe.size) + choose("cycle").int(-1, 1),
  );
  return {
    Height: lengthText(height),
    Spread: lengthText(spread),
    Lifespan: LIFE_CYCLE[Math.max(0, cycle)]!,
    Flowers: hasFlowers(recipe.growth) ? choose("blooms").pick(BLOOMS) : "None",
    ...(!SAYS_SMELL.test(recipe.quirk) && { Scent: choose("scent").pick(SCENT) }),
    Visitors: choose("visitors").pick(VISITORS),
    "Spreads by": SEEDLESS[recipe.growth.plan] ?? choose("seeds").pick(SEEDS),
    Roots: ROOTS_OF[recipe.growth.plan] ?? choose("roots").pick(ROOTS),
  };
}

/** Measurements first, then habits, in the order a field guide gives them. */
export function naturalHistoryOf(recipe: SpecimenRecipe): Record<string, string> {
  return recipe.kind === "fauna" ? faunaHistory(recipe) : floraHistory(recipe);
}
