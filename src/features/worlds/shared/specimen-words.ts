import { describeOutline, type FaunaPlan } from "./fauna";
import { describeLook } from "./menagerie/creatures";
import { describeGrowth, type Growth, hasFlowers, hasLeaves, hasSeeds } from "./flora";
import type { Wonder } from "./landmarks";
import { KIN } from "./life";
import { MOTIF_KEYS, type MotifKey, motifOf } from "./motifs";
import { random } from "./random";
import type { Adaptation, FaunaRecipe, FloraRecipe, Offer, SpecimenRecipe } from "./specimens";

/*
 * What the Field Journal says about plants and creatures, written like a friendly nature guide. Every line has to be
 * true of every shape it can be given to. Lines about leaves, flowers or seeds are only given to plants with them.
 *
 * {thing}, {landmark} and {where} name parts of the place it comes from.
 */

/** How each body gets around, read after the label Moves. */
export const MOVES: Record<FaunaPlan, readonly string[]> = {
  walker: ["At an easy walk, with sudden trots", "In slow, careful steps", "At a brisk trot"],
  bird: ["Mostly on foot, with short flights", "In quick hops", "In long, low glides"],
  ray: ["In slow glides just above the ground", "In wide, sweeping turns", "By riding warm air"],
  fish: [
    "In quick darts with long pauses",
    "In slow, lazy circles",
    "By swimming through the air as if it were water",
  ],
  snail: [
    "Very slowly, leaving a silvery trail",
    "At its own pace, stopping to look around",
    "Slowly, with plenty of rests",
  ],
  serpent: [
    "In smooth, winding curves",
    "By sliding over whatever is in the way",
    "In loose coils and sudden slides",
  ],
  crab: [
    "Sideways, in short bursts",
    "Sideways, unless it’s being watched",
    "Slowly, tapping each stone first",
  ],
  hopper: [
    "In one big leap, then a long rest",
    "In short hops from shade to shade",
    "By staying still, then bounding away",
  ],
  moth: ["In fluttering zigzags", "In slow circles around any light", "In short flights from leaf to leaf"],
  strider: [
    "In very long strides",
    "By stepping over things instead of around them",
    "Through shallow water, with barely a ripple",
  ],
  crawler: ["In a wave that starts at the back", "In a slow march, many feet at a time", "Front half first"],
  house: ["On tiptoe", "In slow, creaking steps", "By lifting its doorstep and shuffling along"],
  chair: ["In short shuffles", "With a creak before every step", "By following you from one room away"],
  horn: ["At a marching pace", "Toward any echo it hears", "In small, springy steps"],
  cloud: [
    "On flickering legs of lightning",
    "In a slow drift, even against the wind",
    "With a stamp just before it rains",
  ],
  loop: ["By rolling from corner to corner", "By turning slowly in place", "In a slow tumble"],
  school: [
    "All at once, like a single animal",
    "In a swirl that never quite stops",
    "By closing in around anything interesting",
  ],
  stamps: [
    "In fluttering bursts",
    "In a loose glide, all its pieces together",
    "By landing one piece at a time",
  ],
  beetle: [
    "In straight lines, over whatever is in the way",
    "Mostly on foot, though it can fly",
    "At a slow, steady trundle",
  ],
  jelly: ["By pulsing up and sinking back down", "On the breeze, trailing its threads", "In a slow drift"],
  lizard: [
    "In quick dashes between warm stones",
    "By freezing, then darting off",
    "On its back legs when it’s in a hurry",
  ],
  owl: ["In silent, gliding flight", "As little as possible", "In short, soundless swoops"],
  book: [
    "On two legs, with its pages flapping",
    "In short hops, using its covers for balance",
    "At a slow walk, stopping often",
  ],
  lantern: [
    "With a gentle sway",
    "In small, careful steps that keep its light steady",
    "Slowly, stopping wherever it’s dark",
  ],
};

export const TEMPERS = [
  "Shy at first, then curious",
  "Friendly to everyone",
  "Calm and hard to surprise",
  "Easily distracted",
  "Proud, especially when someone is looking",
  "Patient",
  "Grumpy when it’s hungry",
  "Nosy",
  "Generous with food and space",
  "Cautious around anything new",
  "Playful, even at mealtimes",
  "Stubborn about its favorite spot",
  "Gentle, but slow to trust",
];

export const DIETS = [
  "Dew and soft leaves",
  "Moss",
  "Fallen petals",
  "Beetles and other small insects",
  "Salt from old stones",
  "Seeds and nuts",
  "Tiny things that live in mud",
  "One big meal a week",
  "Patches of sunlight",
  "Echoes, which is why it likes canyons",
];

export const FAUNA_HABITS = [
  "It has a small territory and knows every corner of it.",
  "It spends a few hours a day looking for food and the rest relaxing.",
  "It collects small, shiny things and keeps them in a neat pile.",
  "It lines its nest with whatever the wind brings in.",
  "It sometimes follows other animals around to see what they’re doing.",
  "It watches from a distance before it comes any closer.",
  "It’s easiest to find after rain, when the ground is still wet.",
  "It makes a new nest every season, usually a little better than the last.",
];

/** A species is told apart by where its quirk stands in this list, so keep the order and the length. */
export const FAUNA_QUIRKS = [
  "It follows the same loop every day and starts over if something interrupts it.",
  "It goes around every stone, even the tiny ones.",
  "It never goes back the way it came.",
  "It stops at every puddle to look at its reflection.",
  "It takes short naps, often in the middle of doing something else.",
  "It watches the horizon and is usually the first to notice a storm.",
  "It greets every {thing} like an old friend.",
  "It always leaves the last bite of a meal for someone else.",
  "It hums when it’s lost, so you’ll often hear it before you see it.",
  "It goes to look whenever it hears an odd noise, then wanders off again.",
  "It has one favorite shady spot and goes back to it whenever it can.",
  "It keeps a very tidy nest and fusses over it constantly.",
  "It sleeps deeply and takes a while to wake up.",
  "It checks on the same {thing} every morning.",
  "It goes quiet when you get close, then starts up again once you’ve passed.",
  "It turns in a circle three times before it settles down.",
  "It borrows a {thing} from its neighbors and always brings it back.",
  "It steps aside to let everyone else go first.",
];

export const FLORA_HABITS = [
  "It grows in small, scattered patches, so where there’s one there are usually more.",
  "It rarely grows near others of its kind, so finding two together is a treat.",
  "It’s easiest to spot early in the morning, when the light is low.",
  "It drops its oldest leaves first and grows new ones within a week.",
  "Its colors change a little with the seasons, so it’s worth visiting more than once.",
  "It does most of its growing at night.",
  "Its flowers close when it rains and open again once it’s dry.",
  "It can rest for weeks without growing, then carry on as if nothing happened.",
  "It stays small for a long time, then doubles in height in a single warm week.",
];

/** A species is told apart by where its quirk stands in this list, so keep the order and the length. */
export const FLORA_QUIRKS = [
  "It rattles just before it rains.",
  "You’ll often find a {thing} tucked underneath it.",
  "It turns slightly pink when you get close.",
  "It flowers for weeks at a time.",
  "The air around it always feels fresh.",
  "It grows faster when no one is watching.",
  "Small animals like to shelter beside it.",
  "It droops when it’s ignored and perks up when it has company.",
  "It stays warm for about an hour after sunset.",
  "It looks as if it has always been there.",
  "It seems to grow best next to a {thing}.",
  "It always leans away from the wind.",
  "Its leaves fold together at night, like hands.",
  "It looks a little different from every side.",
  "It taps gently against its neighbors on windy days.",
  "It gives more shade than you’d expect for its size.",
];

export const LIGHT = [
  "Full sun",
  "Deep shade",
  "Dappled shade",
  "Morning sun and afternoon shade",
  "Bright light, but not direct sun",
  "Moonlight, plus a little sun",
];
const ON_LAND = [
  "Dry soil, with a good soak now and then",
  "Damp soil, but never soggy",
  "Mist more than rain",
  "A puddle of its own",
  "Very little",
  "Steady rain",
];
const IN_WATER = ["Shallow, slow-moving water", "Clear, cool water"];
export const watersOf = ({ plan }: Growth) => (plan === "raft" || plan === "kelp" ? IN_WATER : ON_LAND);

export const RARE_TEXT: Record<Adaptation, Record<"flora" | "fauna", readonly string[]>> = {
  glow: {
    flora: [
      "It glows softly after sunset, bright enough to light the way to {landmark}.",
      "It soaks up sunlight all day and shines for most of the night.",
    ],
    fauna: [
      "It glows softly after sunset, bright enough to light the way to {landmark}.",
      "Small lights drift around it and go out one by one when it’s frightened.",
    ],
  },
  mirror: {
    flora: [
      "The ground beneath it shines like a mirror, even on dusty days.",
      "It has a perfect reflection in the ground below, even where there’s no water.",
    ],
    fauna: [
      "The ground beneath it shines like a mirror, even on dusty days.",
      "Its reflection follows it everywhere, always a moment late.",
    ],
  },
  float: {
    flora: [
      "It’s lighter than air and looks ready to float away at any moment.",
      "It weighs almost nothing and drifts a little on windy days.",
    ],
    fauna: [
      "It floats just above the ground, and so does anything small that gets too close.",
      "It drifts upward when it falls asleep and wakes up a little higher.",
    ],
  },
  trail: {
    flora: [
      "The ground around it stays warm, and small plants sprout there all year.",
      "A line of small plants grows from it all the way to {landmark}.",
    ],
    fauna: [
      "Small plants sprout along its path and stay for days.",
      "The path behind it stays warm, so others follow it to {landmark} in the fog.",
    ],
  },
  carry: {
    flora: [
      "It has grown a tiny copy of {landmark}, correct in every detail.",
      "A tiny copy of {landmark} sits safely at its center.",
    ],
    fauna: [
      "It carries a tiny copy of {landmark} wherever it goes.",
      "It looks after a tiny copy of {landmark} and sets it down before it sleeps.",
    ],
  },
};
export const MYTHICAL_TEXT: Record<Wonder, readonly string[]> = {
  uprain: [
    "Rain falls upward around it and goes back to the clouds.",
    "When it rains near {landmark}, the drops around it rise instead of fall.",
  ],
  hour: [
    "It’s always late afternoon around it, whatever the time is anywhere else.",
    "A small sun hangs above it and never sets.",
  ],
  door: [
    "A door stands open beside it, with a different sky on the other side.",
    "There’s a door beside it that opens somewhere new every time.",
  ],
  night: [
    "It brings its own night sky, full of stars, even at noon.",
    "The sky above it is always dark and starry, and {landmark} casts no shadow there.",
  ],
  grove: [
    "A whole grove of trees springs up around it within minutes.",
    "Hundred-year-old trees appear around it overnight.",
  ],
  arc: [
    "It makes a bridge of light that’s strong enough to walk on.",
    "A path of light stretches from it to {landmark}, and you can walk across.",
  ],
};

export const PLACES = [
  "You’ll usually find it {where}, not far from {landmark}.",
  "Look for it {where}, close to {landmark}.",
  "It lives {where}, within sight of {landmark}.",
  "It makes its home {where}, a short walk from {landmark}.",
];
export const ALONE = [
  "It lives in the dark between worlds, on a small patch of ground of its own.",
  "It doesn’t belong to any world, but it seems quite at home in between.",
  "It lives far from any planet, with a little weather of its own.",
];
/** How lines about living on no world began before they were rewritten. */
const WAS_ALONE = /^(Found in the dark between|Belongs to no world|Keeps its own small weather)/;

const GIFT: Record<Offer, readonly [flora: string, fauna: string]> = {
  shelter: [
    "{taker} does well under {giver}, where it’s dry and out of the wind.",
    "{giver} blocks the wind, so {taker} stays close to it.",
  ],
  light: [
    "{giver} gives off a little light in the evening, and {taker} makes the most of it.",
    "{giver} leaves a faint glow behind it, and {taker} is always near the brightest part.",
  ],
  seed: [
    "{giver} scatters little bits of itself every day, and {taker} helps them spread.",
    "{giver} buries seeds near {taker} and usually forgets about them.",
  ],
  water: [
    "Dew collects on {giver} overnight, and {taker} gets the first of it.",
    "{giver} shakes itself dry beside {taker}, which gets a free shower.",
  ],
  sound: [
    "{giver} hums softly in the wind, and {taker} stays close enough to hear.",
    "{giver} rustles past every evening, and {taker} always seems to notice.",
  ],
  perch: [
    "{taker} leans on {giver} and gets the best view around.",
    "{giver} stands still for hours so {taker} can lean on it.",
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
    .replace(/^the /, "The ");

export function fill(text: string, motif: MotifKey): string {
  const { at, place, landmark, thing } = motifOf(motif);
  return text
    .replaceAll("a {thing}", /^[aeiou]/.test(thing) ? `an ${thing}` : `a ${thing}`)
    .replaceAll("{landmark}", `the ${landmark.replace(/^(a|an) /, "")}`)
    .replaceAll("{where}", `${at} ${place}`)
    .replaceAll("{thing}", thing);
}

/** Only what this plant could do with the parts it is drawn with. */
export const fitting = (texts: readonly string[], growth: Growth) =>
  texts.filter(
    (text) =>
      (hasLeaves(growth) || !/\bleaf|\bleaves/i.test(text)) &&
      (hasFlowers(growth) || !/\bflower/i.test(text)) &&
      (hasSeeds(growth) || !/\bseed/i.test(text)),
  );

/** Every quirk in a fixed order. The general ones keep their old places, so earlier signatures still match. */
const ALL_FAUNA_QUIRKS = [...FAUNA_QUIRKS, ...MOTIF_KEYS.flatMap((key) => KIN[key].faunaQuirks)];
const ALL_FLORA_QUIRKS = [...FLORA_QUIRKS, ...MOTIF_KEYS.flatMap((key) => KIN[key].floraQuirks)];
export const quirkNumber = ({ kind, quirk, theme }: SpecimenRecipe): number =>
  (kind === "fauna" ? ALL_FAUNA_QUIRKS : ALL_FLORA_QUIRKS).findIndex((text) => fill(text, theme) === quirk);

/**
 * The words to show for a saved discovery. Its own are kept while they are still in use here. A line that has since
 * been rewritten gives way to a new one that suits the same shape and place, and always to the same one. Nothing else
 * about the discovery changes, and nothing is saved. The end of its saved signature says which quirk it has, so two
 * species told apart by their quirks still are.
 */
export function reworded(recipe: SpecimenRecipe, signature = ""): SpecimenRecipe {
  // Words written for one creature have no newer version.
  if (recipe.kind === "fauna" && recipe.drawn) return recipe;
  const { motif, theme, adaptation, wonder } = recipe;
  const kin = KIN[theme];
  const choose = (field: string, saved: string, lines: readonly string[]) =>
    lines.includes(saved)
      ? saved
      : random(`${recipe.name}/${recipe.colors.join("")}`, `words/${field}`).pick(lines);
  const placed = (lines: readonly string[], from: MotifKey) => lines.map((line) => fill(line, from));
  const quirkOf = (lines: readonly string[], all: readonly string[]) => {
    const its = all[Number(signature.split(":").at(-1) || -1)];
    const isCurrent = placed(lines, theme).includes(recipe.quirk);
    return !isCurrent && its && lines.includes(its)
      ? fill(its, theme)
      : choose("quirk", recipe.quirk, placed(lines, theme));
  };
  const power = adaptation ? RARE_TEXT[adaptation][recipe.kind] : wonder ? MYTHICAL_TEXT[wonder] : null;
  const isAlone = ALONE.includes(recipe.habitat) || WAS_ALONE.test(recipe.habitat);
  const both = {
    habitat: choose("habitat", recipe.habitat, isAlone ? ALONE : placed(PLACES, motif)),
    power: recipe.power && power ? choose("power", recipe.power, placed(power, motif)) : recipe.power,
  };
  if (recipe.kind === "flora") {
    const suits = (lines: readonly string[]) => fitting(lines, recipe.growth);
    return {
      ...recipe,
      ...both,
      shape: describeGrowth(recipe.growth),
      habit: choose("habit", recipe.habit, placed(suits(FLORA_HABITS), motif)),
      quirk: quirkOf(suits([...kin.floraQuirks, ...FLORA_QUIRKS]), ALL_FLORA_QUIRKS),
      light: choose("light", recipe.light, LIGHT),
      moisture: choose("moisture", recipe.moisture, watersOf(recipe.growth)),
    } satisfies FloraRecipe;
  }
  return {
    ...recipe,
    ...both,
    shape: recipe.look ? describeLook(recipe.look) : describeOutline(recipe.outline),
    habit: choose("habit", recipe.habit, placed(FAUNA_HABITS, motif)),
    quirk: quirkOf([...kin.faunaQuirks, ...FAUNA_QUIRKS], ALL_FAUNA_QUIRKS),
    movement: choose("movement", recipe.movement, MOVES[recipe.outline.plan]),
    temperament: choose("temperament", recipe.temperament, TEMPERS),
    diet: choose("diet", recipe.diet, [...kin.diets, ...DIETS]),
  } satisfies FaunaRecipe;
}
