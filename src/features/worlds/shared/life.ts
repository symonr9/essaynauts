import type { CRESTS, FaunaPlan, Marking, TAILS } from "./fauna";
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
  /** Written for this place. {thing}, {landmark} and {place} name its parts. */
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
      "It counts the waves and starts again at seven.",
      "It keeps a {thing} under one arm in case the tide forgets it.",
    ],
    floraQuirks: ["It sways a little after the water has gone.", "It grows toward the sound of the sea."],
    diets: ["Sieves the shallows for salt and small news.", "Eats what the tide brings, and only that."],
  }),
  beacon: kin({
    plants: ["lantern", "reeds", "spire"],
    blooms: ["star", "coin"],
    tones: [3, 4, 11],
    crests: ["lure", "plume"],
    tails: ["fork", "fan"],
    markings: ["bands", "mask"],
    faunaQuirks: [
      "It blinks in a slow rhythm that ships seem to understand.",
      "It stands watch every night and sleeps through every morning.",
    ],
    floraQuirks: [
      "It brightens before fog and nobody knows how it knows.",
      "It turns slowly to face the water.",
    ],
    diets: ["Lives on lamp oil and sea spray.", "Eats moths that came for the light."],
  }),
  orchard: kin({
    plants: ["tree", "bell", "arch", "rosette"],
    blooms: ["cup", "bead", "star"],
    tones: [1, 7, 5, 4],
    crests: ["ears", "plume"],
    tails: ["tuft", "curl"],
    markings: ["spots", "belly"],
    faunaQuirks: [
      "It shakes the low branches and waits for something to fall.",
      "It keeps a {thing} for each season and eats the oldest.",
    ],
    floraQuirks: ["It ripens one fruit at a time, never two.", "It grows in the row it was planted in."],
    diets: [
      "Eats windfalls and nothing that is still hanging.",
      "Nibbles bark, then apologizes to the tree.",
    ],
  }),
  forest: kin({
    plants: ["tree", "spire", "caps", "fan", "willow"],
    blooms: ["none", "bead"],
    tones: [1, 7, 10],
    crests: ["antlers", "ears"],
    tails: ["tuft", "curl", "fan"],
    markings: ["spots", "saddle"],
    faunaQuirks: [
      "It walks the same deer path every evening and moves branches back where they were.",
      "It hides among the {thing}s and expects to be found.",
    ],
    floraQuirks: ["It grows only where the canopy leaves a gap.", "It smells of rain a day early."],
    diets: ["Eats pine needles from the bottom up.", "Forages for mushrooms and leaves the best one."],
  }),
  desert: kin({
    plants: ["column", "thistle", "rosette", "crystal"],
    blooms: ["star", "cup"],
    tones: [4, 8, 3],
    crests: ["sail", "horns", "ears"],
    tails: ["curl", "fork"],
    markings: ["bands", "saddle"],
    faunaQuirks: [
      "It digs a new shade every afternoon and gives the old one away.",
      "It walks only on the cool side of each dune.",
    ],
    floraQuirks: [
      "It saves every drop for one wild night of growth.",
      "It casts more shade than its size explains.",
    ],
    diets: ["Drinks once a season and remembers it fondly.", "Licks dew off stones before the sun can."],
  }),
  mountain: kin({
    plants: ["spire", "rosette", "thistle", "crystal"],
    blooms: ["star", "bead"],
    tones: [11, 8, 10],
    crests: ["horns", "antlers"],
    tails: ["tuft", "none"],
    markings: ["saddle", "mask"],
    faunaQuirks: [
      "It climbs one more ledge than it needs to.",
      "It stacks loose stones into cairns and trusts none of them.",
    ],
    floraQuirks: ["It holds the slope together and expects thanks.", "It grows sideways out of rock."],
    diets: ["Grazes lichen from the shady side of boulders.", "Eats thin air and the occasional seed."],
  }),
  winter: kin({
    plants: ["crystal", "spire", "rosette"],
    blooms: ["star", "none"],
    tones: [11, 6, 2],
    crests: ["ears", "plume"],
    tails: ["tuft", "fan"],
    markings: ["belly", "plain"],
    faunaQuirks: [
      "It turns white a week before anyone else.",
      "It breathes small clouds and watches them leave.",
    ],
    floraQuirks: ["It keeps a ring of open ground around itself in any snow.", "It grows frost on purpose."],
    diets: ["Eats snow and finds it filling.", "Chews frozen berries slowly, to make them last."],
  }),
  city: kin({
    plants: ["arch", "caps", "lantern", "column"],
    blooms: ["coin", "bead"],
    tones: [11, 10, 0],
    crests: ["ears", "plume"],
    tails: ["fork", "tuft"],
    markings: ["mask", "seam"],
    faunaQuirks: [
      "It waits at crossings for a signal no one else can see.",
      "It knows every gap under every fence.",
    ],
    floraQuirks: ["It grows from cracks and widens them politely.", "It climbs toward the lit windows."],
    diets: ["Eats crumbs from the busiest corner.", "Lives on dropped things and the smell of bakeries."],
  }),
  house: kin({
    plants: ["bell", "rosette", "arch", "pitcher"],
    blooms: ["cup", "bead"],
    tones: [8, 5, 3],
    crests: ["ears", "none"],
    tails: ["curl", "tuft"],
    markings: ["belly", "spots"],
    faunaQuirks: [
      "It checks each door twice before it sleeps.",
      "It keeps a {thing} by the hearth and guards it at night.",
    ],
    floraQuirks: ["It grows best by a window someone opens.", "It turns toward voices in the next room."],
    diets: ["Eats crumbs swept under rugs.", "Drinks from the kettle when nobody is looking."],
  }),
  library: kin({
    plants: ["spire", "fan", "spiral", "arch"],
    blooms: ["bead", "tassel"],
    tones: [10, 8, 4],
    crests: ["ears", "plume"],
    tails: ["curl", "fan"],
    markings: ["seam", "bands"],
    faunaQuirks: [
      "It turns pages it cannot read and marks its place with a {thing}.",
      "It sorts what it finds by size, then by color, then gives up.",
    ],
    floraQuirks: ["It grows only where it is quiet.", "It presses itself flat between heavy things."],
    diets: ["Eats the margins of old notes and leaves the words.", "Lives on dust and paper slips."],
  }),
  bell: kin({
    plants: ["bell", "reeds", "lantern"],
    blooms: ["cup", "tassel"],
    tones: [4, 0, 11],
    crests: ["plume", "horns"],
    tails: ["fan", "curl"],
    markings: ["bands", "plain"],
    faunaQuirks: ["It hums the note it heard last.", "It rings when it lands, very softly."],
    floraQuirks: ["It chimes in a crosswind.", "It holds one note for a whole afternoon."],
    diets: ["Feeds on echoes and the hum of insects.", "Eats seeds that rattle."],
  }),
  clock: kin({
    plants: ["spiral", "column", "caps"],
    blooms: ["coin", "star"],
    tones: [4, 10, 8],
    crests: ["horns", "none"],
    tails: ["curl", "fork"],
    markings: ["bands", "seam"],
    faunaQuirks: [
      "It ticks while it sleeps and stops when it is happy.",
      "It arrives exactly on time and waits for everyone else.",
    ],
    floraQuirks: [
      "It opens at the same minute every day.",
      "It turns with the shadows, one notch at a time.",
    ],
    diets: ["Eats once an hour, on the hour.", "Lives on spare minutes."],
  }),
  road: kin({
    plants: ["reeds", "thistle", "rosette", "tree"],
    blooms: ["star", "tassel"],
    tones: [8, 10, 7],
    crests: ["ears", "horns"],
    tails: ["tuft", "fork"],
    markings: ["saddle", "bands"],
    faunaQuirks: [
      "It follows travelers for a mile and then turns back.",
      "It never sleeps twice in the same place.",
    ],
    floraQuirks: ["It grows along the edge of every path.", "Its seeds ride on boots and go far."],
    diets: [
      "Eats what travelers drop and nothing they offer.",
      "Grazes the verge from one milepost to the next.",
    ],
  }),
  letter: kin({
    plants: ["fan", "raft", "arch", "pitcher"],
    blooms: ["cup", "star"],
    tones: [5, 3, 8],
    crests: ["plume", "ears"],
    tails: ["fork", "fan"],
    markings: ["seam", "spots"],
    faunaQuirks: [
      "It carries a {thing} to someone and forgets who.",
      "It waits by the post every morning, in case.",
    ],
    floraQuirks: [
      "It folds itself in half at night, like a note.",
      "It leans the way the wind carries mail.",
    ],
    diets: ["Eats stamps from old envelopes.", "Lives on the glue of sealed things."],
  }),
  ember: kin({
    plants: ["thistle", "column", "lantern", "crystal"],
    blooms: ["star", "coin"],
    tones: [3, 10, 4],
    crests: ["horns", "sail"],
    tails: ["fork", "curl"],
    markings: ["mask", "bands"],
    faunaQuirks: [
      "It stays warm long after the fire has gone out.",
      "It circles old ruins and leaves before dark.",
    ],
    floraQuirks: ["It grows first after a fire.", "It is warm to the touch on cold nights."],
    diets: ["Eats cinders and leaves the ash.", "Lives on warm ground and the odd spark."],
  }),
  star: kin({
    plants: ["lantern", "crystal", "spire", "spiral"],
    blooms: ["star", "bead"],
    tones: [0, 6, 11],
    crests: ["lure", "antlers"],
    tails: ["fan", "none"],
    markings: ["spots", "plain"],
    faunaQuirks: ["It looks up whenever it is lost.", "It sleeps by day and points at the sky by night."],
    floraQuirks: ["It opens only under a clear sky.", "It turns to follow one particular star."],
    diets: ["Eats moonlight and a little frost.", "Feeds on fallen sparks."],
  }),
  river: kin({
    plants: ["reeds", "raft", "kelp", "willow"],
    blooms: ["cup", "bead"],
    tones: [2, 9, 1],
    crests: ["sail", "none"],
    tails: ["paddle", "fan"],
    markings: ["bands", "belly"],
    faunaQuirks: [
      "It goes downstream to think and upstream to decide.",
      "It builds small dams and lets them leak on purpose.",
    ],
    floraQuirks: ["It leans the way the water runs.", "It trails roots in the current."],
    diets: ["Filters the current for whatever is passing.", "Eats reeds from the waterline down."],
  }),
  mirror: kin({
    plants: ["crystal", "lantern", "spiral", "willow"],
    blooms: ["coin", "none"],
    tones: [0, 11, 5],
    crests: ["lure", "plume"],
    tails: ["curl", "fork"],
    markings: ["mask", "seam"],
    faunaQuirks: [
      "It is slightly farther away than it looks.",
      "It copies whoever watches it, a moment late.",
    ],
    floraQuirks: [
      "Its reflection grows faster than it does.",
      "It is easier to see from the corner of an eye.",
    ],
    diets: ["Eats shadows and leaves the light.", "Lives on reflections in still water."],
  }),
};
