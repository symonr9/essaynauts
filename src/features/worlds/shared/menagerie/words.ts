/**
 * Everyday words that decide what a creature is, what it carries and where it lives. Each word is a plain form, such as
 * "promise" for "promised". A word belongs to one entry in each list.
 */
const listed = <Key extends string>(lists: Record<Key, string>): ReadonlyMap<string, Key> =>
  new Map(
    (Object.entries(lists) as [Key, string][]).flatMap(([key, words]) =>
      words.split(" ").map((word) => [word, key] as const),
    ),
  );

export const IDEAS = [
  "trust",
  "power",
  "grief",
  "justice",
  "technology",
  "identity",
  "humor",
  "work",
  "nature",
  "memory",
  "love",
  "freedom",
  "home",
  "learning",
  "fear",
  "travel",
] as const;
export type Idea = (typeof IDEAS)[number];

/** What an essay is about. The strongest idea picks the creature, and the second one its pattern or its head. */
export const IDEA_WORDS = listed<Idea>({
  trust:
    "trust doubt confidence belief believe promise honesty rely reliance betray betrayal certainty faith loyalty oath vow pledge ally alliance friendship friend credibility suspicion suspect sincerity assurance reassure depend dependence commitment commit integrity truth secret confide",
  power:
    "power authority rule obey obedience king ruler crown citizen council govern government seize vote queen ban command empire emperor politics politician policy control dominance dominate hierarchy leader leadership influence tyranny tyrant dictator regime throne election parliament nation state conquer conquest war army soldier battle ambition status privilege elite corruption",
  grief:
    "grief grieve mourn mourning loss death funeral die bury burial sorrow cry weep grave comfort sadness despair widow widower orphan tear farewell absence regret lament tragedy heartbreak loneliness coffin cemetery obituary condolence melancholy suffering suffer pain wound mortality",
  justice:
    "justice law punish punishment mercy revenge crime criminal victim judge court jury guilt prison trial lawyer sentence innocence fairness equality inequality right rights legal injustice morality moral ethic ethics virtue vice responsibility blame accuse verdict police witness evidence forgive forgiveness reform prejudice discrimination racism slavery oppression protest",
  technology:
    "machine phone algorithm computer screen software technology robot scroll internet data device app network digital engineer engineering invention invent innovation automation automate program programmer code website online platform media video email camera engine electricity electric battery science scientist laboratory experiment intelligence surveillance tech",
  identity:
    "self mask identity pretend perform performance disguise lie face mirror gender race culture personality belong role persona image appearance beauty body skin label stereotype individual individuality conformity conform transformation transform transition reveal costume heritage ethnicity tradition language accent nationality expectation shame pride",
  humor:
    "joke laugh laughter comedy comedian humor satire irony parody funny wit clown prank fool absurdity nonsense tease mock mockery sarcasm punchline cartoon sketch silliness amusement amuse entertain entertainment fun giggle grin farce gag jester ridicule",
  work: "work job labor worker employee employer boss factory office career profession business company corporation industry wage salary money profit economy economics market trade tool craft build effort productivity schedule deadline shift strike union capitalism capitalist customer client manager management meeting task duty retire retirement hustle",
  nature:
    "nature river ocean sea forest tree animal earth climate weather rain storm wind mountain wilderness ecology ecosystem environment species plant soil landscape wildlife pollution conservation extinction season winter summer spring autumn garden farm farmer lake island sky sun moon star flood drought wave desert habitat insect whale bird fish",
  memory:
    "memory remember forget past history nostalgia childhood photograph ancestor recall reminder remind archive museum relic souvenir memoir diary monument memorial decade century generation age aging tradition legacy record antique artifact ruin historian recollection forgetting origin trace",
  love: "love romance marriage marry husband wife heart affection desire passion kiss lover beloved wedding partner relationship intimacy jealousy devotion devote adore crush attraction couple tenderness care compassion kindness empathy date divorce bride groom valentine courtship",
  freedom:
    "freedom liberty escape independence choice choose liberate liberation autonomy release fly flight wing rebel rebellion revolution emancipation emancipate resist resistance break open wild free will agency exile refugee expression censorship censor democracy consent",
  home: "home house family mother father parent child sister brother grandmother grandfather kitchen room meal dinner neighbor neighborhood community village domestic household cook roof door shelter baby daughter son bed table furniture bread hearth roommate apartment aunt uncle cousin sibling",
  learning:
    "learn learning school teacher teach student education knowledge study read reading question understand curiosity idea theory lesson university college philosophy philosopher logic reason argument think thought research discovery discover wisdom classroom exam curriculum professor scholar scholarship concept insight literacy grammar mathematics science book library literature poem poet poetry",
  fear: "fear horror terror danger threat monster nightmare anxiety panic dread haunt ghost darkness dark scream hide threaten scare frighten risk paranoia worry superstition witch curse demon devil evil violence kill murder murderer poison predator prey shadow cruelty cruel suspense",
  travel:
    "travel journey road trip map route voyage adventure destination wander explore explorer exploration tourist tourism passport border immigration immigrant migration migrate migrant airport train car drive driver ship boat plane highway pilgrimage pilgrim quest stranger foreigner abroad depart departure arrive arrival suitcase luggage passenger distance expedition navigation navigate",
});

export const ITEM_KEYS = [
  "key",
  "crown",
  "chair",
  "scales",
  "screen",
  "mask",
  "jester",
  "gear",
  "island",
  "clock",
  "letter",
  "cage",
  "teapot",
  "lamp",
  "boat",
  "flower",
  "book",
  "bread",
  "suitcase",
  "coat",
  "ladder",
] as const;
export type ItemKey = (typeof ITEM_KEYS)[number];
export const ITEM_NAME: Record<ItemKey, string> = {
  key: "a big key",
  crown: "a crown",
  chair: "a chair",
  scales: "a set of scales",
  screen: "a glowing screen",
  mask: "a mask",
  jester: "a jester’s hat",
  gear: "a gear",
  island: "a tiny island",
  clock: "a clock",
  letter: "a letter",
  cage: "a birdcage",
  teapot: "a teapot",
  lamp: "a lamp",
  boat: "a small boat",
  flower: "a flower",
  book: "an open book",
  bread: "a loaf of bread",
  suitcase: "a suitcase",
  coat: "a coat on a stand",
  ladder: "a ladder",
};
export const ITEM_WORDS = listed<ItemKey>({
  key: "key lock secret unlock password mystery door solution clue access",
  crown: "crown king queen throne royalty prince princess emperor monarchy coronation",
  chair: "chair seat table sit furniture couch sofa desk rest guest",
  scales: "scale balance weigh judge weight fairness justice compare comparison equality measure",
  screen: "screen phone computer television software video film movie game internet website app laptop",
  mask: "mask disguise face costume pretend role actor theater stage persona drama",
  jester: "clown joke fool laughter comedy satire comedian prank jester circus",
  gear: "gear machine engine press factory bolt steel mechanism industry robot tool wheel technology",
  island: "island shore beach coast castaway palm vacation paradise isolation",
  clock: "clock hour time second afternoon watch minute deadline schedule morning midnight calendar age",
  letter: "letter card envelope receipt stamp message mail postcard invitation correspondence news newspaper",
  cage: "cage prison bar captivity prisoner jail trap cell confinement zoo captive",
  teapot: "kettle tea teapot pour bowl spoon cup coffee drink breakfast conversation",
  lamp: "lamp light lighthouse lantern candle beam flash hope idea insight darkness glow",
  boat: "boat ship sail sailor ferry canoe raft voyage captain harbor fisherman",
  flower: "flower rose garden petal blossom bloom bouquet tulip daisy beauty wedding spring",
  book: "library poem poetry literature text word dictionary scripture bible verse novel page diary lesson education school",
  bread: "bread flour dough bake baker recipe loaf food eat hunger meal feast famine cook dinner",
  suitcase:
    "suitcase luggage pack journey travel trip passport immigrant migration departure airport move bag",
  coat: "coat jacket clothes dress cloth suit uniform fashion wear winter wardrobe",
  ladder:
    "ladder climb rise stair step career ambition success promotion progress achievement goal class status roof",
});

export const PLACE_KEYS = [
  "meadow",
  "kitchen",
  "sea",
  "forest",
  "city",
  "snow",
  "library",
  "garden",
  "factory",
  "road",
] as const;
export type PlaceKey = (typeof PLACE_KEYS)[number];
export const PLACE_NAME: Record<PlaceKey, string> = {
  meadow: "in a meadow",
  kitchen: "in a kitchen",
  sea: "by the sea",
  forest: "in a forest",
  city: "in a city",
  snow: "in the snow",
  library: "in a library",
  garden: "in a garden",
  factory: "by a factory",
  road: "on a long road",
};
export const PLACE_WORDS = listed<PlaceKey>({
  meadow: "meadow field farm farmer pasture prairie countryside village hill grass cattle",
  kitchen: "kitchen flour kettle cook soup dough recipe bread spoon bowl plate dinner meal breakfast food",
  sea: "sea ocean island boat wave lighthouse beach tide coast shore harbor ship sailor fisherman whale",
  forest: "forest tree wood leaf jungle woodland wilderness bark cabin wolf hunter",
  city: "city street market station office restaurant citizen shop hall subway traffic building apartment town crowd neighborhood capital court government",
  snow: "snow winter ice cold frost glacier blizzard arctic sled avalanche",
  library:
    "library school study poem university classroom student teacher museum archive scholar education college lecture literature",
  garden: "garden rose flower fence bean vegetable pond lawn orchard blossom greenhouse gardener yard",
  factory:
    "factory machine press steel worker foreman shift industry engine smoke warehouse mill mine laboratory robot",
  road: "road map route journey desert travel path highway trip car driver horizon caravan pilgrimage mile",
});

export const PATTERNS = ["bands", "patches", "speckles", "spots", "ripples", "streaks"] as const;
export type Pattern = (typeof PATTERNS)[number];
/** What people do in an essay sets the pattern. */
export const PATTERN_WORDS = listed<Pattern>({
  bands:
    "measure count list weigh compare number store order organize divide separate define classify rule judge argue control repeat",
  patches:
    "burn break cut lose fall drown tear crack fail destroy hurt damage kill fight attack collapse forget die suffer",
  speckles:
    "hide pretend lie cover disguise leak wear paint deceive steal cheat conceal betray trick sneak suspect haunt",
  spots:
    "grow plant bake cook make build taste pour create feed raise shape develop produce design invent teach learn care help",
  ripples:
    "tell call speak laugh sing listen write read hear describe complain answer explain talk ask shout whisper discuss persuade express cry",
  streaks:
    "walk run leave travel carry climb wander visit fly move follow chase escape drive return arrive pass rush cross wait",
});

/** Other names for animals drawn here, so an essay about a puppy finds a dog. */
export const ALSO = new Map(
  Object.entries({
    puppy: "Dog",
    hound: "Dog",
    kitten: "Cat",
    pony: "Mustang",
    calf: "Cow",
    cattle: "Cow",
    lamb: "Sheep",
    sheep: "Sheep",
    chicken: "Hen",
    chick: "Hen",
    piglet: "Pig",
    hog: "Pig",
    deer: "Stag",
    serpent: "Snake",
    python: "Snake",
    ape: "Gorilla",
    chimpanzee: "Monkey",
    dove: "Pigeon",
    seagull: "Gull",
    rhinoceros: "Rhino",
    alligator: "Crocodile",
    turtle: "Sea turtle",
    tortoise: "Three-headed tortoise",
    bunny: "Rabbit",
    duckling: "Duck",
    buffalo: "Bison",
    reindeer: "Elk",
    hawk: "Eagle",
    falcon: "Eagle",
    toad: "Toad",
    frog: "Tree frog",
    worm: "Bookworm",
    dinosaur: "Crocodile",
    wasp: "Bee",
    bumblebee: "Bee",
  }),
);
