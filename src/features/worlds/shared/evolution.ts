import type { FormPath } from "./menagerie/forms";
import { random } from "./random";
import type { Raster } from "./raster";
import { drawSpecimen, type FaunaRecipe, pictureOf, signatureOf } from "./specimens";

/** What a second form is called, before the name it was found with. */
const SECOND: Readonly<Record<FormPath, readonly string[]>> = {
  bloom: ["Antlered", "Budding", "Rooted", "Mossback", "Orchard", "Leafy", "Hedgerow", "Thicket"],
  ember: ["Horned", "Kindled", "Cinder", "Singed", "Lantern-lit", "Furnace", "Smoldering", "Matchstick"],
  star: ["Haloed", "Star-tailed", "Comet", "Midnight", "Skywritten", "Orbiting", "Shining", "Wished-On"],
  tide: ["Finned", "Sail-backed", "Brackish", "Deepwater", "Harbor", "Salted", "Undertow", "Seafaring"],
  wind: ["Winged", "Crested", "Plumed", "Updraft", "Windblown", "Weathervane", "Fledged", "Feathered"],
  frost: ["Frosted", "Icicle", "Crystal", "Snowbound", "Glacial", "Winter", "Unthawed", "Glassy"],
  moon: ["Moonlit", "Dusk", "Bat-winged", "Crescent", "Nocturnal", "Late-Night", "Eclipse", "Lunar"],
  hearth: ["Maned", "Crowned", "Fireside", "Golden", "Sunday", "Well-Loved", "Honored", "Velvet"],
};
/** What a third form is called. It keeps the first word of the name it was found with. */
const THIRD: Readonly<Record<FormPath, readonly string[]>> = {
  bloom: [
    "Walking Garden",
    "Grovekeeper",
    "Orchard Elder",
    "Thornwarden",
    "Greenmantle",
    "Wildwood Regent",
    "Bloomcrown",
    "Hedge Sovereign",
  ],
  ember: [
    "Leviathan",
    "Emberback",
    "Wildfire",
    "Furnace Heart",
    "Pyrewalker",
    "Cinder Crown",
    "Stormforge",
    "Flamekeeper",
  ],
  star: [
    "Star Herald",
    "Sunwing",
    "Constellation",
    "Night Pilot",
    "Comet Rider",
    "Wishbearer",
    "Astronomer",
    "North Light",
  ],
  tide: [
    "Tidecaller",
    "Deep Sovereign",
    "Maelstrom",
    "Reefwing",
    "Undersea Bell",
    "Wavebreaker",
    "Fathom",
    "Lighthouse Eater",
  ],
  wind: [
    "Stormwing",
    "Skyfarer",
    "Gale",
    "Cloudherd",
    "High Traveler",
    "Thermal",
    "Galecrest",
    "Weathermaker",
  ],
  frost: [
    "Glacier",
    "Winterwing",
    "Icebound Oracle",
    "Snow Regent",
    "Aurora",
    "Frostspire",
    "Long Winter",
    "Crystal Choir",
  ],
  moon: [
    "Nightwing",
    "Moonkeeper",
    "Eclipse",
    "Midnight Court",
    "Tide of Night",
    "Umbra",
    "Lantern of Owls",
    "Dreamwarden",
  ],
  hearth: [
    "Regent",
    "Lionheart",
    "Golden Host",
    "Keeper of the Feast",
    "Good Neighbor",
    "Crownbearer",
    "Hearthguard",
    "Grand Marshal",
  ],
};
/** What changed, for its entry. Each says only what the picture shows. */
const CHANGED: Readonly<Record<FormPath, readonly [second: readonly string[], third: readonly string[]]>> = {
  bloom: [
    [
      "It grew antlers, and the antlers grew leaves.",
      "Its tail put out leaves and one flower. It pretends not to know about the flower.",
      "There are petals around its neck now, and it holds very still for bees.",
    ],
    [
      "A whole garden took root along its back. It walks slowly so nothing spills.",
      "Its antlers bloomed all at once. Bees follow it everywhere.",
      "Flowers grow wherever it naps, starting with itself.",
    ],
  ],
  ember: [
    [
      "It grew horns and a tail with a small fire at the end. It’s careful around curtains.",
      "A row of little flames came up along its back. It has stopped complaining about the cold.",
      "There’s a small flame at the end of its tail now. It likes the company.",
    ],
    [
      "Its back is a line of tall flames. Nobody has needed a lantern since.",
      "Flames dance all along its back, and it has never seemed calmer.",
      "The fire along its back leans toward whoever is telling the story.",
    ],
  ],
  star: [
    [
      "A ring of light settled over its head, and nobody can reach high enough to check it.",
      "Its tail ends in a star. It points roughly north.",
      "It came back with a halo and no explanation.",
    ],
    [
      "It grew golden wings, and small stars stay lit in its coat until morning.",
      "Its wings are the color of a comet. It lands very gently for its size.",
      "It’s covered in stars, and some of them move.",
    ],
  ],
  tide: [
    [
      "It grew fins and a tail made for deeper water than there is here.",
      "A tall sail came up along its back. It turns to face the wind.",
      "It has fins now, and it’s much more interested in puddles.",
    ],
    [
      "It grew wide fins, and it moves through the air as if it were water.",
      "Its fins open like sails. Everything nearby smells a little of the sea.",
      "It swims now, whether or not there’s any water.",
    ],
  ],
  wind: [
    [
      "It grew a crest, a spray of tail feathers and wings it hasn’t mastered.",
      "It has wings. So far they’re mostly for show.",
      "New feathers came in overnight, more than it knows what to do with.",
    ],
    [
      "Its new wings are enormous. Taking off is still a project.",
      "It learned to fly properly and has been unbearable about it.",
      "One beat of its wings moves every leaf on the planet.",
    ],
  ],
  frost: [
    [
      "Clear crystals came up along its back, and it chimes when it moves.",
      "It grew a crown of ice that never melts, even at lunch.",
      "Its tail froze into long shards. It’s very proud of them.",
    ],
    [
      "It grew wings of ice. Light goes in white and comes out in colors.",
      "Its crown is as tall as a church window and about as fragile.",
      "It snows a little wherever it sits down.",
    ],
  ],
  moon: [
    [
      "It grew horns and a pair of night wings, and it no longer gets up before noon.",
      "Small lights came out all over it, the kind you only see after dark.",
      "Its wings are quiet enough that it surprises itself.",
    ],
    [
      "A crescent moon rises behind it wherever it stands.",
      "Its wings open like an evening. Everyone nearby gets sleepy.",
      "It carries its own moon now, a little behind and to the left.",
    ],
  ],
  hearth: [
    [
      "It grew a golden mane, a small crown and a tail as big as the rest of it.",
      "It has an enormous tail now. Several friends have borrowed it as a blanket.",
      "It has a mane now, and sits up straighter because of it.",
    ],
    [
      "It wears a cloak and a crown and still shares its lunch.",
      "Its mane catches the light like a window on a cold night.",
      "It grew grand enough for a statue, and it would rather have company.",
    ],
  ],
};

/** The next form of a creature. Its rarity, its habits and what it offers its neighbors stay. */
export function evolved(
  now: FaunaRecipe,
  /** The recipe it was found with. */
  first: FaunaRecipe,
  path: FormPath,
  seed: string,
  attempt = 0,
): { recipe: FaunaRecipe; signature: string } {
  const paths = [...(now.grown?.paths ?? []), path].slice(-2);
  const isThird = now.name !== first.name;
  const choose = random(seed, `form/${isThird ? 3 : 2}/${attempt}`);
  const start = first.name.split(" ")[0]!;
  const title = isThird
    ? `${start} ${choose.pick(THIRD[path].filter((words) => !words.includes(start)))}`
    : `${choose.pick(SECOND[path].filter((word) => word !== start))} ${first.name}`;
  const recipe: FaunaRecipe = {
    ...now,
    name: (attempt > 8 ? `${title} ${attempt - 7}` : title).slice(0, 80),
    grown: { paths, stage: isThird ? 3 : 2, text: choose.pick(CHANGED[path][isThird ? 1 : 0]) },
  };
  return { recipe, signature: signatureOf(recipe) };
}

/** Moving a picture a few pixels is no change, so the best place for it is found first. */
const NUDGE = 5;
/** How much of two outlines differs, with both standing on the same ground. 1 is everything. */
export function outlineChange(one: Raster, other: Raster): number {
  const on = ({ data, width, height }: Raster, x: number, y: number) => {
    const [u, v] = [x + Math.floor(width / 2), height - 1 - y];
    return u >= 0 && u < width && v >= 0 && data[v * width + u]! > 0;
  };
  const side = Math.max(one.width, one.height, other.width, other.height);
  let least = 1;
  for (let nudge = -NUDGE; nudge <= NUDGE; nudge++) {
    let [both, either] = [0, 0];
    for (let y = 0; y < side; y++)
      for (let x = -side / 2 - NUDGE; x < side / 2 + NUDGE; x++) {
        const [a, b] = [on(one, x, y), on(other, x + nudge, y)];
        if (a && b) both++;
        if (a || b) either++;
      }
    if (either) least = Math.min(least, 1 - both / either);
  }
  return least;
}

/** Less change than this looks like the same creature in another mood. */
const LEAST_CHANGE = 0.25;
/** Of its first colors, which are the body, the accent and one more, this many have to stay. */
const COLORS_KEPT = 2;
/** Whether a model's design is a new form of this creature: another outline in the same colors. */
export function isEvolution(now: FaunaRecipe, next: FaunaRecipe): boolean {
  if (!now.drawn || !next.drawn) return false;
  const same = (color: string) => color.replace("#", "").toLowerCase();
  const colors = next.drawn.colors.map(same);
  const kept = now.drawn.colors.slice(0, 3).filter((color) => colors.includes(same(color)));
  if (kept.length < COLORS_KEPT || !kept.includes(now.drawn.colors[0]!)) return false;
  if (now.drawn.eyes.length > 0 !== next.drawn.eyes.length > 0) return false;
  return outlineChange(drawSpecimen(pictureOf(now)), drawSpecimen(pictureOf(next))) >= LEAST_CHANGE;
}
