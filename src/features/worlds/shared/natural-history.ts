import { random, type Random } from "./random";
import type { FaunaRecipe, FloraRecipe, SpecimenRecipe } from "./specimens";

/*
 * Measurements and habits a field guide would list. They are worked out from the saved recipe every time, so they
 * never change and need nothing new stored. Each size class has its own range, so a Tiny creature is never heavier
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
const SLOW = new Set(["snail", "jelly", "house", "chair", "book", "stamps"]);
/** Things that are not quite animals. A naturalist can measure them, but not say how long they live. */
const STRANGE = new Set(["house", "chair", "horn", "cloud", "loop", "stamps", "book", "lantern"]);

const ACTIVE = ["At dawn", "By day", "In the late afternoon", "At dusk", "By night", "In any weather"];
const ACTIVE_STRANGE = [
  "During storms",
  "When it is watched",
  "When nobody is looking",
  "Only on the first frost",
];
const SOCIAL = [
  "Alone",
  "In pairs that stay together for life",
  "In small families",
  "In loose herds",
  "Alone, but gathers once a year",
  "In noisy colonies",
];
const VOICE = [
  "Silent",
  "A low hum",
  "A two-note whistle",
  "Clicks, like a cooling stove",
  "A soft chime",
  "A rasping cough",
  "A song that changes each season",
  "A purr felt more than heard",
];
const SENSES = [
  "Sees well in near darkness",
  "Smells rain a day before it falls",
  "Hears footsteps through stone",
  "Feels the tide turn from far inland",
  "Tastes the air with its feet",
  "Knows north without looking",
];
const SIGN = [
  "Neat rows of prints",
  "Shed scales left in a spiral",
  "Small cairns of pebbles",
  "Scratches on bark at shoulder height",
  "A clean, warm smell",
  "Feathers tucked into cracks",
];

const LIFE_CYCLE = [
  "Lives one season",
  "Returns every spring",
  "Lives a few years",
  "Lives for decades",
  "Outlives the trees around it",
];
const BLOOMS = [
  "Early spring",
  "Late spring",
  "Midsummer",
  "Late summer",
  "Autumn",
  "Midwinter",
  "After rain",
  "Once in seven years",
];
const SCENT = ["None", "Honey", "Cut grass", "Pepper", "Rain on stone", "Old paper", "Cloves", "Sea air"];
const SEEDS = [
  "Carried by the wind",
  "Dropped and rolled",
  "Carried off by birds",
  "Floated away on water",
  "Flung out when touched",
  "Buried by foragers and forgotten",
];
const ROOTS = [
  "Shallow and wide",
  "One deep taproot",
  "Clings to rock",
  "Floats free",
  "Shares roots with its neighbors",
];
const VISITORS = ["Bees", "Moths at night", "Small birds", "Beetles", "Nothing that anyone has seen", "Bats"];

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
  const odd = strange || recipe.tier === "mythical";
  const span = lengthText(within(choose("span"), SPAN[recipe.size]));
  const dimension = WINGED.has(plan)
    ? "Wingspan"
    : LONG.has(plan)
      ? "Length"
      : plan === "jelly" || plan === "cloud" || plan === "school"
        ? "Across"
        : "Height";
  const measure: Record<string, string> = { [dimension]: span };
  const [low, high, unit] = LIFESPAN[recipe.size];
  const age = choose("age").int(low, high);
  const fastest = SLOW.has(plan) ? 0.5 : within(choose("speed"), SPEED[recipe.size]);
  return {
    ...measure,
    Weight:
      plan === "cloud"
        ? "Less than the air around it"
        : weightText(within(choose("weight"), WEIGHT[recipe.size])),
    Lifespan: strange ? "Unknown. Some are older than the stories about them." : `About ${age} ${unit}`,
    "Top speed": plan === "school" ? "As fast as the slowest of them" : `${fastest} km/h`,
    Active: choose("active").pick(odd ? [...ACTIVE, ...ACTIVE_STRANGE] : ACTIVE),
    Lives: plan === "school" ? "In shoals of hundreds" : choose("social").pick(SOCIAL),
    Voice: choose("voice").pick(VOICE),
    Senses: choose("senses").pick(SENSES),
    "Signs it was here": choose("sign").pick(SIGN),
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
    "Life cycle": LIFE_CYCLE[Math.max(0, cycle)]!,
    Flowers: recipe.growth.bloom === "none" ? "Never seen in flower" : choose("blooms").pick(BLOOMS),
    Scent: choose("scent").pick(SCENT),
    Visitors: choose("visitors").pick(VISITORS),
    Seeds: choose("seeds").pick(SEEDS),
    Roots: recipe.growth.plan === "kelp" ? "Holds fast to the seabed" : choose("roots").pick(ROOTS),
  };
}

/** Measurements first, then habits, in the order a field guide gives them. */
export function naturalHistoryOf(recipe: SpecimenRecipe): Record<string, string> {
  return recipe.kind === "fauna" ? faunaHistory(recipe) : floraHistory(recipe);
}
