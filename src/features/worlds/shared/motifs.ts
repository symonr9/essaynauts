/** How land lies across a globe. */
export const TERRAINS = ["atolls", "continent", "belts", "terraces", "split", "cap"] as const;
export type Terrain = (typeof TERRAINS)[number];
/** What reading changes. Each has a beginning, a first step and an ending. */
export const CHANGES = ["bridge", "lights", "bloom", "thaw", "flood"] as const;
export type Change = (typeof CHANGES)[number];
export const CLIMATES = [
  "lagoon",
  "dusk",
  "ember",
  "moss",
  "frost",
  "dune",
  "storm",
  "rose",
  "abyss",
  "jungle",
  "ash",
  "amber",
] as const;
export type Climate = (typeof CLIMATES)[number];

interface Motif {
  /** Offered to a reader as something that stayed with them. */
  label: string;
  /** Whole words that name this place or object. Words with a common second meaning stay out. */
  words: string;
  /** The small word before `place`, as in “on a wide, sandy shore”. */
  at: string;
  place: string;
  landmark: string;
  /** A small object from the same place. */
  thing: string;
  terrains: readonly Terrain[];
  climates: readonly Climate[];
  changes: readonly Change[];
  /** First words for the names of what lives here. */
  names: readonly string[];
}

const motif = (value: Motif) => value;

export const MOTIFS = {
  tide: motif({
    label: "The sea",
    words:
      "sea seas ocean oceans tide tides tidal shore shores coast coastal beach wave waves island islands isle lagoon reef",
    at: "on",
    place: "a wide, sandy shore",
    landmark: "a tall sea arch",
    thing: "seashell",
    terrains: ["atolls", "split"],
    climates: ["lagoon", "storm", "dusk", "abyss"],
    changes: ["bridge", "flood"],
    names: ["Tide", "Brine", "Shoal", "Ebb", "Salt"],
  }),
  beacon: motif({
    label: "Lighthouses and harbors",
    words:
      "lighthouse lighthouses beacon lantern lanterns harbor harbour port ship ships sailor sailors boat boats voyage",
    at: "by",
    place: "a quiet harbor",
    landmark: "a striped lighthouse",
    thing: "piece of rope",
    terrains: ["atolls", "cap"],
    climates: ["storm", "dusk", "lagoon"],
    changes: ["lights", "bridge"],
    names: ["Beacon", "Harbor", "Lamp", "Mooring", "Keel"],
  }),
  orchard: motif({
    label: "Gardens and orchards",
    words:
      "orchard orchards garden gardens gardener pear apple apples fruit farm farmer harvest field fields meadow vineyard seeds",
    at: "in",
    place: "an old orchard",
    landmark: "a giant fruit tree",
    thing: "fallen pear",
    terrains: ["terraces", "continent"],
    climates: ["moss", "rose", "dune", "amber"],
    changes: ["bloom", "flood"],
    names: ["Orchard", "Windfall", "Pear", "Bough", "Pip"],
  }),
  forest: motif({
    label: "Deep woods",
    words: "forest forests wood woods tree trees wilderness jungle oak pine overstory wolf wolves bear fox",
    at: "in",
    place: "a deep, misty forest",
    landmark: "a stand of old pines",
    thing: "pine cone",
    terrains: ["continent", "belts"],
    climates: ["moss", "frost", "dusk", "jungle", "amber"],
    changes: ["bloom", "lights"],
    names: ["Fern", "Pine", "Moss", "Hollow", "Bramble"],
  }),
  desert: motif({
    label: "Deserts",
    words:
      "desert deserts dune dunes sand sands sandworm sandworms spice oasis drought camel caravan nomad nomads arid",
    at: "in",
    place: "a desert of shifting dunes",
    landmark: "a leaning rock spire",
    thing: "smooth pebble",
    terrains: ["belts", "terraces"],
    climates: ["dune", "ember", "rose"],
    changes: ["flood", "bloom"],
    names: ["Dune", "Mirage", "Dust", "Needle", "Thirst"],
  }),
  mountain: motif({
    label: "Mountains",
    words: "mountain mountains summit peak peaks alps everest cliff cliffs climb valley hill hills volcano",
    at: "on",
    place: "a steep, rocky slope",
    landmark: "a two-peaked mountain",
    thing: "piece of slate",
    terrains: ["terraces", "cap"],
    climates: ["frost", "storm", "dusk"],
    changes: ["bridge", "thaw"],
    names: ["Scree", "Summit", "Ledge", "Slate", "Ridge"],
  }),
  winter: motif({
    label: "Long winters",
    words: "winter winters snow snows ice frost frozen cold glacier arctic antarctic blizzard",
    at: "on",
    place: "a frozen sea",
    landmark: "a tall spire of ice",
    thing: "icicle",
    terrains: ["cap", "split"],
    climates: ["frost", "storm", "lagoon"],
    changes: ["thaw", "bridge"],
    names: ["Frost", "Rime", "Sleet", "Hush", "Icicle"],
  }),
  city: motif({
    label: "Busy streets",
    words:
      "city cities street streets town towns urban london paris york dublin rome tokyo neighborhood apartment tower towers",
    at: "in",
    place: "a maze of narrow streets",
    landmark: "a cluster of crooked towers",
    thing: "lost button",
    terrains: ["terraces", "split"],
    climates: ["dusk", "ember", "storm", "ash"],
    changes: ["lights", "bridge"],
    names: ["Gutter", "Chimney", "Awning", "Alley", "Tram"],
  }),
  house: motif({
    label: "Home and family",
    words:
      "house houses home homes room rooms family families mother father daughter son sister sisters brother brothers kitchen door window mansion inheritance",
    at: "in",
    place: "an overgrown garden",
    landmark: "a house with one lit window",
    thing: "spare key",
    terrains: ["continent", "terraces"],
    climates: ["rose", "dusk", "moss", "amber"],
    changes: ["lights", "bloom"],
    names: ["Attic", "Latch", "Parlor", "Cupboard", "Hearth"],
  }),
  library: motif({
    label: "Books and libraries",
    words:
      "library libraries book books bookshop reader readers reading archive archives dictionary poem poems poetry page pages story stories author writing manuscript school professor university philosophy",
    at: "in",
    place: "a huge old library",
    landmark: "a leaning tower of books",
    thing: "scrap of paper",
    terrains: ["terraces", "belts"],
    climates: ["dune", "rose", "dusk", "amber"],
    changes: ["lights", "bridge"],
    names: ["Vellum", "Footnote", "Margin", "Inkwell", "Folio"],
  }),
  bell: motif({
    label: "Music and sound",
    words:
      "bell bells music musical song songs piano violin orchestra opera jazz choir symphony concerto singer sound melody",
    at: "in",
    place: "a valley full of echoes",
    landmark: "a giant bell",
    thing: "tuning fork",
    terrains: ["belts", "cap"],
    climates: ["frost", "ember", "rose"],
    changes: ["thaw", "lights"],
    names: ["Chime", "Echo", "Reed", "Cadence", "Toll"],
  }),
  clock: motif({
    label: "Time",
    words:
      "time times hour hours clock clocks watchmaker year years century day days midnight tomorrow yesterday history memory memories remembrance past",
    at: "on",
    place: "an open plain with long shadows",
    landmark: "a tall stone clock",
    thing: "brass gear",
    terrains: ["split", "belts"],
    climates: ["dusk", "dune", "storm", "amber"],
    changes: ["lights", "thaw"],
    names: ["Minute", "Pendulum", "Noon", "Cog", "Sundial"],
  }),
  road: motif({
    label: "Long journeys",
    words:
      "road roads journey journeys travel travels traveler train trains railway railroad highway path walk walking pilgrim pilgrimage map maps atlas border",
    at: "along",
    place: "a long, winding road",
    landmark: "a crowded signpost",
    thing: "old ticket",
    terrains: ["split", "continent"],
    climates: ["dune", "moss", "storm"],
    changes: ["bridge", "lights"],
    names: ["Milepost", "Detour", "Ticket", "Wander", "Furrow"],
  }),
  letter: motif({
    label: "Letters",
    words:
      "letter letters post postman mail diary diaries journal correspondence telegram message messages envelope love lover lovers marriage wedding",
    at: "on",
    place: "a windswept coast",
    landmark: "an old post tower",
    thing: "lost letter",
    terrains: ["atolls", "split"],
    climates: ["rose", "lagoon", "dusk"],
    changes: ["bridge", "flood"],
    names: ["Stamp", "Parcel", "Postscript", "Envelope", "Courier"],
  }),
  ember: motif({
    label: "Fire, war and loss",
    words:
      "fire fires ash ashes burning flame flames smoke war wars battle soldier soldiers army revolution ruin ruins bomb weapon weapons empire emperor king kings queen throne duke noble nobles heir dynasty",
    at: "on",
    place: "a field of warm ash",
    landmark: "an old broken gate",
    thing: "warm stone",
    terrains: ["continent", "split"],
    climates: ["ember", "storm", "dusk", "ash"],
    changes: ["bloom", "lights"],
    names: ["Cinder", "Ash", "Ember", "Kindling", "Smolder"],
  }),
  star: motif({
    label: "The night sky",
    words:
      "star stars galaxy galactic space planet planets moon mars universe cosmos cosmic astronomy astronaut sky night nights comet robot robots alien aliens",
    at: "on",
    place: "a high, open plain",
    landmark: "a hilltop observatory",
    thing: "star-shaped stone",
    terrains: ["cap", "belts"],
    climates: ["dusk", "storm", "frost", "abyss"],
    changes: ["lights", "thaw"],
    names: ["Comet", "Orbit", "Zenith", "Meteor", "Halo"],
  }),
  river: motif({
    label: "Rivers",
    words:
      "river rivers water waters reservoir aqueduct canal canals dam lake lakes flood floods rain rains creek stream well wells pond marsh swamp",
    at: "in",
    place: "a green river valley",
    landmark: "a stone aqueduct",
    thing: "old bucket",
    terrains: ["belts", "continent"],
    climates: ["lagoon", "moss", "storm", "jungle"],
    changes: ["flood", "bridge"],
    names: ["Sluice", "Eddy", "Puddle", "Bucket", "Weir"],
  }),
  mirror: motif({
    label: "Dreams and reflections",
    words:
      "mirror mirrors glass dream dreams dreaming ghost ghosts haunted haunting magic magical magician witch witches spirit spirits shadow shadows mind minds secret secrets mystery murder stranger",
    at: "beside",
    place: "a still, silvery lake",
    landmark: "a giant mirror",
    thing: "piece of glass",
    terrains: ["atolls", "cap"],
    climates: ["dusk", "frost", "rose", "abyss"],
    changes: ["thaw", "lights"],
    names: ["Glint", "Shade", "Veil", "Mirror", "Wisp"],
  }),
} as const satisfies Record<string, Motif>;

export type MotifKey = keyof typeof MOTIFS;
export const MOTIF_KEYS = Object.keys(MOTIFS) as [MotifKey, ...MotifKey[]];
export const motifOf = (key: MotifKey): Motif => MOTIFS[key];

/**
 * Words that say little about one particular book. Blurbs are full of them, so they count only when nothing better is
 * there.
 */
const PLAIN = new Set(
  (
    "time times hour hours year years century day days past history night nights house houses home homes family families " +
    "mother father daughter son sister sisters brother brothers room rooms door book books reader readers reading story " +
    "stories author writing page pages city cities town towns street streets love lover lovers mind minds secret secrets " +
    "stranger water world worlds planet planets universe space journey journeys travel travels path walk walking field fields wood woods hill well wells post school"
  ).split(" "),
);
/** Praise and shelving notes that would otherwise look like a town, a clock or a library. */
const PRAISE = [
  /\bnew york times\b|\b(best ?-?sell(er|ing)|winner of)\b[^.!?\n]{0,40}/gi,
  /\b[^.!?\n]{0,40}\b(best ?-?sell(er|ing)|book club)\b/gi,
  /\b(this|the|first|second|third|debut|new) (book|novel|story|volume)\b/gi,
  // Prizes are written as names, so "a prize worth killing for" stays part of the plot.
  /(\b\p{Lu}[\p{L}’']+ ){1,4}(Award|Prize|Medal)\b/gu,
];

/** What the weather of a plot sounds like. */
const WEATHER: Record<Climate, string> = {
  lagoon:
    "island islands lagoon reef tropical sea ocean beach sunlit summer pirate pirates mermaid whale coral",
  dusk: "night nights midnight murder ghost ghosts gothic vampire vampires detective noir crime shadow shadows darkness dark space stars haunted funeral",
  ember:
    "fire fires war wars battle volcano volcanic burning flame flames dragon dragons revolution ash ruin ruins hell furnace apocalypse apocalyptic bomb rebellion",
  moss: "forest forests garden gardens farm village countryside woods jungle meadow orchard swamp animals rabbit rabbits hobbit spring",
  frost: "winter snow ice frozen arctic antarctic glacier icy cold frost blizzard north siberia",
  dune: "desert deserts dune dunes sand arid drought sandworm sandworms spice nomad nomads egypt sahara camel frontier western cowboy",
  storm:
    "storm storms hurricane tempest shipwreck sailor sailors whaling rain flood thunder lightning typhoon wind monster revenge",
  rose: "love romance romantic marriage wedding courtship ball garden rose roses paris childhood friendship affair passion",
  abyss:
    "deep depths abyss underwater submarine drowned drowning kraken leviathan trench diver divers sunken",
  jungle:
    "jungle jungles rainforest vines expedition explorer explorers amazon parrot parrots tiger tigers monsoon",
  ash: "wasteland plague dystopia dystopian survivor survivors gray grey smog factory factories industrial",
  amber: "autumn harvest nostalgia grandmother grandfather october remembering heirloom heirlooms",
};
/** What the land of a plot looks like. */
const LAY: Record<Terrain, string> = {
  atolls: "island islands archipelago lagoon reef sea ocean voyage sailor sailors pirate pirates",
  continent: "kingdom empire continent nation country forest forests land realm dynasty wilderness",
  belts: "desert deserts dune dunes sand river rivers prairie plains road highway railway gas",
  terraces: "city town village farm orchard vineyard mountain mountains tower towers castle hill hills",
  split:
    "war wars border betrayal betrayed divided exile revolution civil rival rivals twins feud secret enemy enemies",
  cap: "winter snow ice arctic antarctic summit mountain mountains north glacier alone isolated station",
};
/** What a plot promises will change by its end. */
const TURN: Record<Change, string> = {
  bridge:
    "friendship journey quest peace stranger strangers alliance reunion search across border meets together",
  lights:
    "secret secrets mystery truth discovery discovers city knowledge school science detective memory murder reveals",
  bloom: "garden farm growing childhood recovery healing hope spring ecology orchard birth survival forest",
  thaw: "winter grief ice loneliness lonely loss silence curse sleep cold frozen forgiveness",
  flood: "desert flood river sea storm water rain drought ocean prophecy destiny uprising",
};
const wordsOf = <Key extends string>(lists: Record<Key, string>) =>
  new Map((Object.keys(lists) as Key[]).map((key) => [key, new Set(lists[key].split(" "))]));
const [WEATHER_WORDS, LAY_WORDS, TURN_WORDS] = [wordsOf(WEATHER), wordsOf(LAY), wordsOf(TURN)];

const BY_WORD = new Map<string, MotifKey>(
  MOTIF_KEYS.flatMap((key) => MOTIFS[key].words.split(" ").map((word) => [word, key] as const)),
);

/**
 * The only details a world may read. They describe the book or are its own words. The reader's Notes, essays and
 * reflections are never among them.
 */
export interface BookDetails {
  title: string;
  genre: string | null;
  description: string | null;
  tags: string[];
  /** Settings, objects and themes a model named when the reader asked for research. */
  research?: string | null;
  /** The book's own words, from saved Quotes. */
  quotes?: string[];
  series?: string | null;
  /** The works inside an anthology. */
  contents?: string | null;
}

/** In order of trust. */
export const CUE_PLACES = [
  "description",
  "research",
  "tags",
  "genre",
  "quotes",
  "series",
  "contents",
  "title",
] as const;
/** The word that shaped a world, and where the reader can find it. */
export interface Cue {
  motif: MotifKey;
  word: string;
  from: (typeof CUE_PLACES)[number];
}

const textOf = (details: BookDetails) => ({
  description: PRAISE.reduce(
    (text, praise) => text.replace(praise, " "),
    (details.description ?? "").slice(0, 5000),
  ),
  research: (details.research ?? "").slice(0, 5000),
  tags: details.tags.join(" "),
  genre: details.genre ?? "",
  quotes: (details.quotes ?? []).join(" ").slice(0, 20_000),
  series: details.series ?? "",
  contents: (details.contents ?? "").slice(0, 5000),
  title: details.title,
});
const wordsIn = (text: string) => text.toLowerCase().match(/\p{L}+/gu) ?? [];

/** True for an everyday word that says little about a place on its own, such as "family". */
export const isPlain = (word: string) => PLAIN.has(word);

/** The places and objects a text names, the ones it says most about first. */
function countCues(text: string): { motif: MotifKey; word: string; count: number }[] {
  const counts = new Map<MotifKey, { word: string; count: number; most: number }>();
  for (const word of wordsIn(text)) {
    const key = BY_WORD.get(word);
    if (!key) continue;
    const seen = counts.get(key);
    const count = PLAIN.has(word) ? 1 : 4;
    // The page names the word that says the most.
    if (seen)
      counts.set(key, {
        word: count > seen.most ? word : seen.word,
        count: seen.count + count,
        most: Math.max(count, seen.most),
      });
    else counts.set(key, { word, count, most: count });
  }
  return [...counts]
    .map(([motif, { word, count }]) => ({ motif, word, count }))
    .sort((a, b) => b.count - a.count);
}

/** Cues in order of trust. What the reader wrote about the book comes before a word in its title. */
export function readCues(details: BookDetails): Cue[] {
  const found: Cue[] = [];
  const text = textOf(details);
  for (const from of CUE_PLACES) {
    for (const { motif: key, word } of countCues(text[from])) {
      if (!found.some((cue) => cue.motif === key)) found.push({ motif: key, word, from });
    }
  }
  return found;
}

/** What an essay dwells on, at most this many. One plain word such as "house" is not enough. */
export const readThemes = (text: string, most = 2): MotifKey[] =>
  countCues(text)
    .filter(({ count }) => count >= 4)
    .slice(0, most)
    .map((cue) => cue.motif);

export interface Plot {
  climate: Climate | null;
  terrain: Terrain | null;
  change: Change | null;
}

/** The weather, land and turning point that the book's own words suggest most often. Null means they say nothing. */
export function readPlot(details: BookDetails): Plot {
  const words = Object.values(textOf(details)).flatMap(wordsIn);
  const most = <Key extends string>(lists: Map<Key, Set<string>>): Key | null => {
    let best: Key | null = null;
    let score = 0;
    for (const [key, list] of lists) {
      const count = words.filter((word) => list.has(word)).length;
      if (count > score) [best, score] = [key, count];
    }
    return best;
  };
  return { climate: most(WEATHER_WORDS), terrain: most(LAY_WORDS), change: most(TURN_WORDS) };
}
