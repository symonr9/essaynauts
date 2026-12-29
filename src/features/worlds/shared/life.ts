import type { CRESTS, Marking, TAILS } from "./fauna";
import type { Bloom, FloraPlan } from "./flora";
import type { MotifKey } from "./motifs";

/**
 * What a place or object from a work, or a theme an essay dwells on, suggests about the life that grows from it.
 * The tuning's `source` sets how often these are followed. The rest of the time anything may be chosen.
 */
interface Kin {
  plants: readonly FloraPlan[];
  blooms: readonly Bloom[];
  /** Body colors, as places in the shared tones. */
  tones: readonly number[];
  crests: readonly (typeof CRESTS)[number][];
  tails: readonly (typeof TAILS)[number][];
  markings: readonly Marking[];
  /** Written for this place, and true of every shape. Keep the order, which tells species apart. */
  faunaQuirks: readonly string[];
  floraQuirks: readonly string[];
  diets: readonly string[];
}

const kin = (value: Kin) => value;

export const KIN: Record<MotifKey, Kin> = {
  tide: kin({
    plants: ["kelp", "raft", "reeds", "fan"],
    blooms: ["bead", "coin"],
    tones: [2, 9, 6],
    crests: ["sail", "lure", "none"],
    tails: ["paddle", "fan", "fork"],
    markings: ["bands", "belly"],
    faunaQuirks: [
      "It waits for the seventh wave before it goes near the water.",
      "It tucks a {thing} somewhere safe before every high tide.",
    ],
    floraQuirks: [
      "It sways gently, even when the water is still.",
      "It always grows toward the sound of the sea.",
    ],
    diets: ["Salt and tiny shellfish", "Whatever the tide brings in"],
  }),
  beacon: kin({
    plants: ["lantern", "reeds", "spire"],
    blooms: ["star", "coin"],
    tones: [3, 4, 11],
    crests: ["lure", "plume"],
    tails: ["fork", "fan"],
    markings: ["bands", "mask"],
    faunaQuirks: [
      "It calls out to ships in the fog.",
      "It keeps watch all night and sleeps through the morning.",
    ],
    floraQuirks: ["It brightens a little when fog is on the way.", "It always turns to face the water."],
    diets: ["Small fish and sea spray", "Moths drawn to the light"],
  }),
  orchard: kin({
    plants: ["tree", "bell", "arch", "rosette"],
    blooms: ["cup", "bead", "star"],
    tones: [1, 7, 5, 4],
    crests: ["ears", "plume"],
    tails: ["tuft", "curl"],
    markings: ["spots", "belly"],
    faunaQuirks: [
      "It bumps the low branches and waits for fruit to fall.",
      "It hides a {thing} for winter and usually forgets where.",
    ],
    floraQuirks: [
      "It smells like ripe fruit on warm days.",
      "It grows best where someone has looked after the soil.",
    ],
    diets: ["Fallen fruit", "Bark and apple cores"],
  }),
  forest: kin({
    plants: ["tree", "spire", "caps", "fan", "willow"],
    blooms: ["none", "bead"],
    tones: [1, 7, 10],
    crests: ["antlers", "ears"],
    tails: ["tuft", "curl", "fan"],
    markings: ["spots", "saddle"],
    faunaQuirks: [
      "It takes the same path through the trees every evening.",
      "It plays hide-and-seek among the {thing}s and likes to be found.",
    ],
    floraQuirks: [
      "It grows wherever a gap in the trees lets in some light.",
      "It smells like rain the day before a storm.",
    ],
    diets: ["Pine needles and berries", "Mushrooms"],
  }),
  desert: kin({
    plants: ["column", "thistle", "rosette", "crystal"],
    blooms: ["star", "cup"],
    tones: [4, 8, 3],
    crests: ["sail", "horns", "ears"],
    tails: ["curl", "fork"],
    markings: ["bands", "saddle"],
    faunaQuirks: [
      "It scoops out a cool hollow each afternoon and leaves it for others to use.",
      "It always travels on the shady side of the dunes.",
    ],
    floraQuirks: [
      "It seems to know days ahead when a storm is coming.",
      "Lizards and beetles nap in its shade.",
    ],
    diets: ["Cactus fruit and dew", "Dry seeds"],
  }),
  mountain: kin({
    plants: ["spire", "rosette", "thistle", "crystal"],
    blooms: ["star", "bead"],
    tones: [11, 8, 10],
    crests: ["horns", "antlers"],
    tails: ["tuft", "none"],
    markings: ["saddle", "mask"],
    faunaQuirks: [
      "It always climbs one ledge higher than it needs to.",
      "It builds little towers of stones to mark the way home.",
    ],
    floraQuirks: [
      "It does best high up, where the air is thin.",
      "It keeps growing through the roughest weather.",
    ],
    diets: ["Lichen from shady rocks", "Grass and wildflowers"],
  }),
  winter: kin({
    plants: ["crystal", "spire", "rosette"],
    blooms: ["star", "none"],
    tones: [11, 6, 2],
    crests: ["ears", "plume"],
    tails: ["tuft", "fan"],
    markings: ["belly", "plain"],
    faunaQuirks: [
      "It turns a little paler when the first snow is on its way.",
      "It breathes out little clouds on cold mornings.",
    ],
    floraQuirks: [
      "Snow melts in a small ring around it.",
      "It grows a fine coat of frost, even on mild mornings.",
    ],
    diets: ["Snow, which it finds filling", "Frozen berries"],
  }),
  city: kin({
    plants: ["arch", "caps", "lantern", "column"],
    blooms: ["coin", "bead"],
    tones: [11, 10, 0],
    crests: ["ears", "plume"],
    tails: ["fork", "tuft"],
    markings: ["mask", "seam"],
    faunaQuirks: [
      "It waits at every crossing, even when the street is empty.",
      "It knows every shortcut and every gap in the fence.",
    ],
    floraQuirks: ["It doesn’t mind noise, crowds or streetlights.", "It grows toward lit windows at night."],
    diets: ["Crumbs from the busiest corner", "Anything that smells like a bakery"],
  }),
  house: kin({
    plants: ["bell", "rosette", "arch", "pitcher"],
    blooms: ["cup", "bead"],
    tones: [8, 5, 3],
    crests: ["ears", "none"],
    tails: ["curl", "tuft"],
    markings: ["belly", "spots"],
    faunaQuirks: [
      "It checks every door twice before it sleeps.",
      "It keeps a {thing} by the fireplace and guards it at night.",
    ],
    floraQuirks: [
      "It does best near a window that’s often open.",
      "It leans toward the sound of people talking.",
    ],
    diets: ["Crumbs from under the rug", "Cold tea and toast crusts"],
  }),
  library: kin({
    plants: ["spire", "fan", "spiral", "arch"],
    blooms: ["bead", "tassel"],
    tones: [10, 8, 4],
    crests: ["ears", "plume"],
    tails: ["curl", "fan"],
    markings: ["seam", "bands"],
    faunaQuirks: [
      "It uses a {thing} as a bookmark and never loses its place.",
      "It sorts everything it finds by size, then by color.",
    ],
    floraQuirks: ["It only grows in very quiet places.", "It smells a little like old books."],
    diets: ["The blank edges of old pages", "Dust and old paper"],
  }),
  bell: kin({
    plants: ["bell", "reeds", "lantern"],
    blooms: ["cup", "tassel"],
    tones: [4, 0, 11],
    crests: ["plume", "horns"],
    tails: ["fan", "curl"],
    markings: ["bands", "plain"],
    faunaQuirks: ["It hums the last tune it heard.", "It chimes softly whenever it stops to rest."],
    floraQuirks: ["It chimes softly in a breeze.", "It hums one low note on windy afternoons."],
    diets: ["Crickets and other noisy insects", "Seeds that rattle"],
  }),
  clock: kin({
    plants: ["spiral", "column", "caps"],
    blooms: ["coin", "star"],
    tones: [4, 10, 8],
    crests: ["horns", "none"],
    tails: ["curl", "fork"],
    markings: ["bands", "seam"],
    faunaQuirks: [
      "It makes a faint ticking sound while it sleeps.",
      "It turns up at the same spot at the same time every day.",
    ],
    floraQuirks: [
      "It stirs at the same minute every day, so you could set a watch by it.",
      "It turns with the sun, a little at a time.",
    ],
    diets: ["A small snack every hour, on the hour", "Seeds, one at a time"],
  }),
  road: kin({
    plants: ["reeds", "thistle", "rosette", "tree"],
    blooms: ["star", "tassel"],
    tones: [8, 10, 7],
    crests: ["ears", "horns"],
    tails: ["tuft", "fork"],
    markings: ["saddle", "bands"],
    faunaQuirks: [
      "It follows travelers for a mile, then turns back.",
      "It never sleeps in the same place twice.",
    ],
    floraQuirks: ["It grows along the edges of old paths.", "Its seeds stick to boots and travel for miles."],
    diets: ["Whatever travelers drop", "Grass from the roadside"],
  }),
  letter: kin({
    plants: ["fan", "raft", "arch", "pitcher"],
    blooms: ["cup", "star"],
    tones: [5, 3, 8],
    crests: ["plume", "ears"],
    tails: ["fork", "fan"],
    markings: ["seam", "spots"],
    faunaQuirks: [
      "It carries a {thing} around for days, as if it has somewhere to deliver it.",
      "It waits for the mail every morning, just in case.",
    ],
    floraQuirks: [
      "Its leaves fold flat at night, like letters.",
      "It always leans the way the wind is blowing.",
    ],
    diets: ["Old stamps", "The glue from old envelopes"],
  }),
  ember: kin({
    plants: ["thistle", "column", "lantern", "crystal"],
    blooms: ["star", "coin"],
    tones: [3, 10, 4],
    crests: ["horns", "sail"],
    tails: ["fork", "curl"],
    markings: ["mask", "bands"],
    faunaQuirks: [
      "It stays warm for hours after the sun goes down.",
      "It settles down wherever a fire has just gone out.",
    ],
    floraQuirks: [
      "It’s one of the first things to grow back after a fire.",
      "It stays warm to the touch on cold nights.",
    ],
    diets: ["Cinders and charred bark", "Roots baked in warm ash"],
  }),
  star: kin({
    plants: ["lantern", "crystal", "spire", "spiral"],
    blooms: ["star", "bead"],
    tones: [0, 6, 11],
    crests: ["lure", "antlers"],
    tails: ["fan", "none"],
    markings: ["spots", "plain"],
    faunaQuirks: [
      "It looks up at the sky whenever it’s lost.",
      "It sleeps all day and comes out when the first star appears.",
    ],
    floraQuirks: [
      "It’s at its best under a clear night sky.",
      "It turns slowly through the night to follow one star.",
    ],
    diets: ["Moonlight and a little frost", "Night-flying insects"],
  }),
  river: kin({
    plants: ["reeds", "raft", "kelp", "willow"],
    blooms: ["cup", "bead"],
    tones: [2, 9, 1],
    crests: ["sail", "none"],
    tails: ["paddle", "fan"],
    markings: ["bands", "belly"],
    faunaQuirks: [
      "It heads downstream when it’s hungry and upstream when it wants to be alone.",
      "It builds small dams, then lets a little water through.",
    ],
    floraQuirks: ["It leans the way the water flows.", "It grows best within earshot of running water."],
    diets: ["Anything that floats past", "Water plants and small fish"],
  }),
  mirror: kin({
    plants: ["crystal", "lantern", "spiral", "willow"],
    blooms: ["coin", "none"],
    tones: [0, 11, 5],
    crests: ["lure", "plume"],
    tails: ["curl", "fork"],
    markings: ["mask", "seam"],
    faunaQuirks: [
      "It’s always a little farther away than it looks.",
      "It copies whoever is watching it, a moment late.",
    ],
    floraQuirks: [
      "Its reflection always looks a little taller than it does.",
      "It’s easier to see out of the corner of your eye.",
    ],
    diets: ["Shadows", "Reflections in still water"],
  }),
};
