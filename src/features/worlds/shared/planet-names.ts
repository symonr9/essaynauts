import type { MotifKey } from "./motifs";
import { random } from "./random";

/** Words that begin or end a planet's name, by the place that shaped it. */
const WORDS: Record<MotifKey, { first: readonly string[]; last: readonly string[] }> = {
  tide: { first: ["Salt", "Brine", "Spindrift", "Ebb"], last: ["glass", "Reach", "Shallows", "Undertow"] },
  beacon: { first: ["Lamp", "Harbor", "Gull", "Mooring"], last: ["light", "Watch", "Berth", "Signal"] },
  orchard: { first: ["Windfall", "Pear", "Bough", "Graft"], last: ["Orchard", "Acre", "Harvest", "Row"] },
  forest: {
    first: ["Moss", "Alder", "Fern", "Thicket"],
    last: ["hollow", "Canopy", "Clearing", "Understory"],
  },
  desert: { first: ["Sand", "Mirage", "Dune", "Ochre"], last: ["wake", "Crossing", "Expanse", "Well"] },
  mountain: { first: ["Slate", "Cairn", "Ridge", "Scree"], last: ["fall", "Summit", "Pass", "Shoulder"] },
  winter: { first: ["Frost", "Thaw", "Snow", "Sleet"], last: ["mere", "Hearth", "Solstice", "Drift"] },
  city: {
    first: ["Lamplit", "Tram", "Rooftop", "Arcade"],
    last: ["Landing", "Quarter", "Terrace", "Junction"],
  },
  house: { first: ["Attic", "Stair", "Pantry", "Porch"], last: ["Landing", "Threshold", "Keep", "Hearth"] },
  library: { first: ["Folio", "Margin", "Ink", "Vellum"], last: ["Stacks", "Index", "Appendix", "Alcove"] },
  bell: { first: ["Low", "Hush", "Chime", "Vesper"], last: ["Bell", "Echo", "Peal", "Refrain"] },
  clock: { first: ["Slow", "Tick", "Noon", "Overtime"], last: ["Hour", "Pendulum", "Minute", "Interval"] },
  road: { first: ["Mile", "Detour", "Gravel", "Wayside"], last: ["Landing", "Bend", "Halt", "Fork"] },
  letter: {
    first: ["Envelope", "Post", "Seal", "Return"],
    last: ["Address", "Reply", "Postscript", "Delivery"],
  },
  ember: { first: ["Cinder", "Ember", "Kindling", "Soot"], last: ["fall", "Hearth", "Banks", "Glow"] },
  star: { first: ["Comet", "Orbit", "Parallax", "Zenith"], last: ["Drift", "Transit", "Station", "Window"] },
  river: { first: ["Eddy", "Silt", "Ferry", "Delta"], last: ["Crossing", "Bend", "Mouth", "Current"] },
  mirror: {
    first: ["Silver", "Quicksilver", "Gleam", "Glint"],
    last: ["glass", "Shimmer", "Likeness", "Reversal"],
  },
};
const BEFORE = [
  "Late",
  "Second",
  "Third",
  "Quiet",
  "Far",
  "Lesser",
  "Borrowed",
  "Almost",
  "Tuesday",
  "Upper",
  "Patient",
  "Nearly",
  "Old",
  "Little",
] as const;

/** Beginnings that describe, so they never follow another word that does. */
const DESCRIBES = ["Lamplit", "Low", "Slow"];

/** A name for a planet. Another attempt gives another name, so two planets need not share one. */
export function planetNameOf(seed: string, motif: MotifKey, attempt = 0): string {
  const choose = random(seed, `name/${attempt}`);
  const { first, last } = WORDS[motif];
  const [begins, ends] = [choose.pick(first), choose.pick(last)];
  // Some endings are part of the word before them, as in Saltglass.
  const isJoined = ends[0] === ends[0]!.toLowerCase();
  if (isJoined) return attempt > 2 ? `${choose.pick(BEFORE)} ${begins}${ends}` : `${begins}${ends}`;
  return attempt > 2 || choose.chance(0.45)
    ? `${choose.pick(BEFORE)} ${choose.chance(0.6) || DESCRIBES.includes(begins) ? ends : begins}`
    : `${begins} ${ends}`;
}
