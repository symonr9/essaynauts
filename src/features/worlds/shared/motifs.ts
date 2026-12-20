/** How land lies across a globe. */
export const TERRAINS = ["atolls", "continent", "belts", "terraces", "split", "cap"] as const;
export type Terrain = (typeof TERRAINS)[number];
/** What reading changes. Each has a beginning, a first step and an ending. */
export const CHANGES = ["bridge", "lights", "bloom", "thaw", "flood"] as const;
export type Change = (typeof CHANGES)[number];
export const CLIMATES = ["lagoon", "dusk", "ember", "moss", "frost", "dune", "storm", "rose"] as const;
export type Climate = (typeof CLIMATES)[number];

interface Motif {
  /** Offered to a reader as something that stayed with them. */
  label: string;
  /** Whole words that name this place or object. Words with a common second meaning stay out. */
  words: string;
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
    label: "The sea and its tides",
    words:
      "sea seas ocean oceans tide tides tidal shore shores coast coastal beach wave waves island islands isle lagoon reef",
    place: "a shore that the tide keeps redrawing",
    landmark: "a tall sea arch",
    thing: "wet shell",
    terrains: ["atolls", "split"],
    climates: ["lagoon", "storm", "dusk"],
    changes: ["bridge", "flood"],
    names: ["Tide", "Brine", "Shoal", "Ebb", "Salt"],
  }),
  beacon: motif({
    label: "A light to steer by",
    words:
      "lighthouse lighthouses beacon lantern lanterns harbor harbour port ship ships sailor sailors boat boats voyage",
    place: "a harbor with one dependable light",
    landmark: "a striped lighthouse",
    thing: "coil of rope",
    terrains: ["atolls", "cap"],
    climates: ["storm", "dusk", "lagoon"],
    changes: ["lights", "bridge"],
    names: ["Beacon", "Harbor", "Lamp", "Mooring", "Keel"],
  }),
  orchard: motif({
    label: "Something someone tended",
    words:
      "orchard orchards garden gardens gardener pear apple apples fruit farm farmer harvest field fields meadow vineyard seeds",
    place: "an orchard in uneven rows",
    landmark: "a fruit tree as tall as weather",
    thing: "windfallen pear",
    terrains: ["terraces", "continent"],
    climates: ["moss", "rose", "dune"],
    changes: ["bloom", "flood"],
    names: ["Orchard", "Windfall", "Pear", "Bough", "Pip"],
  }),
  forest: motif({
    label: "Deep woods",
    words: "forest forests wood woods tree trees wilderness jungle oak pine overstory wolf wolves bear fox",
    place: "a forest with its own weather",
    landmark: "three old pines that share a shadow",
    thing: "pine cone",
    terrains: ["continent", "belts"],
    climates: ["moss", "frost", "dusk"],
    changes: ["bloom", "lights"],
    names: ["Fern", "Pine", "Moss", "Hollow", "Bramble"],
  }),
  desert: motif({
    label: "A dry, open distance",
    words: "desert deserts dune dunes sand sands oasis drought camel arid",
    place: "a dune field that moves at night",
    landmark: "a leaning stone needle",
    thing: "smooth pebble",
    terrains: ["belts", "terraces"],
    climates: ["dune", "ember", "rose"],
    changes: ["flood", "bloom"],
    names: ["Dune", "Mirage", "Dust", "Needle", "Thirst"],
  }),
  mountain: motif({
    label: "A hard climb",
    words: "mountain mountains summit peak peaks alps everest cliff cliffs climb valley hill hills volcano",
    place: "a slope with no level ground",
    landmark: "a double summit",
    thing: "loose slate",
    terrains: ["terraces", "cap"],
    climates: ["frost", "storm", "dusk"],
    changes: ["bridge", "thaw"],
    names: ["Scree", "Summit", "Ledge", "Slate", "Ridge"],
  }),
  winter: motif({
    label: "A long winter",
    words: "winter winters snow snows ice frost frozen cold glacier arctic antarctic blizzard",
    place: "a channel under thick ice",
    landmark: "a spire of old ice",
    thing: "icicle",
    terrains: ["cap", "split"],
    climates: ["frost", "storm", "lagoon"],
    changes: ["thaw", "bridge"],
    names: ["Frost", "Rime", "Sleet", "Hush", "Icicle"],
  }),
  city: motif({
    label: "A crowded street",
    words:
      "city cities street streets town towns urban london paris york dublin rome tokyo neighborhood apartment tower towers",
    place: "a street folded around a hill",
    landmark: "a stack of crooked towers",
    thing: "loose button",
    terrains: ["terraces", "split"],
    climates: ["dusk", "ember", "storm"],
    changes: ["lights", "bridge"],
    names: ["Gutter", "Chimney", "Awning", "Alley", "Tram"],
  }),
  house: motif({
    label: "A house and who was in it",
    words:
      "house houses home homes room rooms family families mother father daughter son sister sisters brother brothers kitchen door window mansion inheritance",
    place: "a lawn that remembers every guest",
    landmark: "a house with one lit window",
    thing: "spare key",
    terrains: ["continent", "terraces"],
    climates: ["rose", "dusk", "moss"],
    changes: ["lights", "bloom"],
    names: ["Attic", "Latch", "Parlor", "Cupboard", "Hearth"],
  }),
  library: motif({
    label: "Books and what is kept in them",
    words:
      "library libraries book books bookshop reader readers reading archive archives dictionary poem poems poetry page pages story stories author writing manuscript school professor university philosophy",
    place: "an archive with low tables and high shelves",
    landmark: "a leaning tower of books",
    thing: "paper slip",
    terrains: ["terraces", "belts"],
    climates: ["dune", "rose", "dusk"],
    changes: ["lights", "bridge"],
    names: ["Vellum", "Footnote", "Margin", "Inkwell", "Folio"],
  }),
  bell: motif({
    label: "Music, or a sound",
    words:
      "bell bells music musical song songs piano violin orchestra opera jazz choir symphony concerto singer sound melody",
    place: "a valley that repeats every note",
    landmark: "a great hanging bell",
    thing: "tuning fork",
    terrains: ["belts", "cap"],
    climates: ["frost", "ember", "rose"],
    changes: ["thaw", "lights"],
    names: ["Chime", "Echo", "Reed", "Cadence", "Toll"],
  }),
  clock: motif({
    label: "Time running out",
    words:
      "time times hour hours clock clocks watchmaker year years century day days midnight tomorrow yesterday history memory memories remembrance past",
    place: "a plain where the shadows disagree",
    landmark: "a clock face on a stone post",
    thing: "brass cog",
    terrains: ["split", "belts"],
    climates: ["dusk", "dune", "storm"],
    changes: ["lights", "thaw"],
    names: ["Minute", "Pendulum", "Noon", "Cog", "Sundial"],
  }),
  road: motif({
    label: "A long way to go",
    words:
      "road roads journey journeys travel travels traveler train trains railway railroad highway path walk walking pilgrim pilgrimage map maps atlas border",
    place: "a road that doubles back on itself",
    landmark: "a signpost with too many arms",
    thing: "worn ticket",
    terrains: ["split", "continent"],
    climates: ["dune", "moss", "storm"],
    changes: ["bridge", "lights"],
    names: ["Milepost", "Detour", "Ticket", "Wander", "Furrow"],
  }),
  letter: motif({
    label: "Words meant for someone",
    words:
      "letter letters post postman mail diary diaries journal correspondence telegram message messages envelope love lover lovers marriage wedding",
    place: "a shore where the post arrives late",
    landmark: "a post tower with one raised flag",
    thing: "unsigned letter",
    terrains: ["atolls", "split"],
    climates: ["rose", "lagoon", "dusk"],
    changes: ["bridge", "flood"],
    names: ["Stamp", "Parcel", "Postscript", "Envelope", "Courier"],
  }),
  ember: motif({
    label: "Fire, war or what was lost",
    words:
      "fire fires ash ashes burning flame flames smoke war wars battle soldier soldiers army revolution ruin ruins bomb weapon weapons empire king kings queen throne",
    place: "warm ground under old ash",
    landmark: "a broken gate that still stands",
    thing: "warm cinder",
    terrains: ["continent", "split"],
    climates: ["ember", "storm", "dusk"],
    changes: ["bloom", "lights"],
    names: ["Cinder", "Ash", "Ember", "Kindling", "Smolder"],
  }),
  star: motif({
    label: "The sky at night",
    words:
      "star stars galaxy galactic space planet planets moon mars universe cosmos cosmic astronomy astronaut sky night nights comet robot robots alien aliens",
    place: "a high plain close to the sky",
    landmark: "an open observatory",
    thing: "fallen spark",
    terrains: ["cap", "belts"],
    climates: ["dusk", "storm", "frost"],
    changes: ["lights", "thaw"],
    names: ["Comet", "Orbit", "Zenith", "Meteor", "Halo"],
  }),
  river: motif({
    label: "Water finding its way",
    words:
      "river rivers water waters reservoir aqueduct canal canals dam lake lakes flood floods rain rains creek stream well wells pond marsh swamp",
    place: "a valley built to carry water",
    landmark: "an aqueduct on stilts",
    thing: "leaking bucket",
    terrains: ["belts", "continent"],
    climates: ["lagoon", "moss", "storm"],
    changes: ["flood", "bridge"],
    names: ["Sluice", "Eddy", "Puddle", "Bucket", "Weir"],
  }),
  mirror: motif({
    label: "Something not quite real",
    words:
      "mirror mirrors glass dream dreams dreaming ghost ghosts haunted haunting magic magical magician witch witches spirit spirits shadow shadows mind minds secret secrets mystery murder stranger",
    place: "still water with the wrong reflection",
    landmark: "a standing mirror with no back",
    thing: "folded shadow",
    terrains: ["atolls", "cap"],
    climates: ["dusk", "frost", "rose"],
    changes: ["thaw", "lights"],
    names: ["Glint", "Shade", "Veil", "Mirror", "Wisp"],
  }),
} as const satisfies Record<string, Motif>;

export type MotifKey = keyof typeof MOTIFS;
export const MOTIF_KEYS = Object.keys(MOTIFS) as [MotifKey, ...MotifKey[]];
export const motifOf = (key: MotifKey): Motif => MOTIFS[key];

const BY_WORD = new Map<string, MotifKey>(
  MOTIF_KEYS.flatMap((key) => MOTIFS[key].words.split(" ").map((word) => [word, key] as const)),
);

/** The only details a world may read. Notes, essays and reflections are never among them. */
export interface BookDetails {
  title: string;
  genre: string | null;
  description: string | null;
  tags: string[];
}

export const CUE_PLACES = ["description", "tags", "genre", "title"] as const;
/** The word that shaped a world, and where the reader can find it. */
export interface Cue {
  motif: MotifKey;
  word: string;
  from: (typeof CUE_PLACES)[number];
}

/** Cues in order of trust. What the reader wrote about the book comes before a word in its title. */
export function readCues(details: BookDetails): Cue[] {
  const found: Cue[] = [];
  const text = {
    description: (details.description ?? "").slice(0, 5000),
    tags: details.tags.join(" "),
    genre: details.genre ?? "",
    title: details.title,
  };
  for (const from of CUE_PLACES) {
    const counts = new Map<MotifKey, { word: string; count: number }>();
    for (const word of text[from].toLowerCase().match(/\p{L}+/gu) ?? []) {
      const key = BY_WORD.get(word);
      if (!key) continue;
      const seen = counts.get(key);
      if (seen) seen.count += 1;
      else counts.set(key, { word, count: 1 });
    }
    for (const [key, { word }] of [...counts].sort((a, b) => b[1].count - a[1].count)) {
      if (!found.some((cue) => cue.motif === key)) found.push({ motif: key, word, from });
    }
  }
  return found;
}
