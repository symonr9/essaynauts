import { z } from "zod";
import { random } from "./random";
import { ACCENT, BODY, Canvas, INK, type Raster } from "./raster";
import type { Specimen } from "./worlds";

/** Things and moments that no world grows. Neither has a tier, because neither is drawn by chance. */
export type WonderKind = "artifact" | "celestial";
export const WONDER_LABEL: Record<WonderKind, string> = {
  artifact: "Artifact",
  celestial: "Celestial event",
};

const SHAPES = {
  artifact: ["lantern", "key", "bell", "bowl", "compass", "tablet"],
  celestial: ["comet", "eclipse", "twins", "shower", "aurora", "ring"],
} as const;
type Shape = (typeof SHAPES)[WonderKind][number];
const ALL_SHAPES = [...SHAPES.artifact, ...SHAPES.celestial] as const;

/** Saved when it is found, so a later version never redraws it. */
export const wonderRecipe = z.strictObject({
  v: z.literal(1),
  shape: z.enum(ALL_SHAPES),
  /** One color per ink, in the order of INK. */
  colors: z.array(z.string().regex(/^#[0-9a-f]{6}$/)).length(11),
  about: z.string().max(300),
});
export type WonderRecipe = z.output<typeof wonderRecipe>;

const NOUNS: Record<Shape, string> = {
  lantern: "Lantern",
  key: "Key",
  bell: "Bell",
  bowl: "Bowl",
  compass: "Compass",
  tablet: "Tablet",
  comet: "Comet",
  eclipse: "Eclipse",
  twins: "Twin Stars",
  shower: "Star Shower",
  aurora: "Aurora",
  ring: "Ringed Moon",
};
const ADJECTIVES = {
  artifact: [
    "Mended",
    "Borrowed",
    "Salt-Worn",
    "Patient",
    "Unsigned",
    "Crooked",
    "Twice-Buried",
    "Quiet",
    "Smoke-Dark",
    "Hollow",
    "Traveling",
    "Left-Handed",
    "Half-Finished",
    "Well-Loved",
  ],
  celestial: [
    "Slow",
    "Copper",
    "Returning",
    "Midwinter",
    "Low",
    "Long-Awaited",
    "Silent",
    "Green",
    "Early",
    "Wandering",
    "Double",
    "Harvest",
    "Last",
    "Noonday",
  ],
} as const;
const ABOUT: Record<Shape, readonly string[]> = {
  lantern: [
    "Someone scratched a tally of nights into its base.",
    "The glass is new. The handle is very old.",
  ],
  key: ["It fits no door found so far.", "One tooth was filed down by hand."],
  bell: ["It has no clapper, and a dent where one hung.", "The rim is worn smooth on one side."],
  bowl: ["A crack runs through it, filled with a brighter metal.", "Two names are scratched under the foot."],
  compass: ["Its needle points a little west of north.", "The lid holds a pressed leaf."],
  tablet: [
    "The last line stops in the middle of a word.",
    "Someone corrected it, then corrected the correction.",
  ],
  comet: ["Its tail pointed at one world and then the other.", "It was brightest an hour before dawn."],
  eclipse: ["For nine minutes one world stood in the other's shadow.", "Birds on both worlds went quiet."],
  twins: ["They rose together, one from each horizon.", "For one night they looked like a single star."],
  shower: ["It fell on one world first and on the other an hour later.", "Most of it burned blue."],
  aurora: ["The same curtain of light hung over both worlds.", "It moved like a page being turned."],
  ring: [
    "The ring could be seen from both worlds, tilted two ways.",
    "Its shadow crossed both worlds in one night.",
  ],
};
/** Base, shade, light, accent, accent shade and accent light. */
type Colors = readonly [string, string, string, string, string, string];
const COLORS: Record<WonderKind, readonly Colors[]> = {
  artifact: [
    ["#b8863b", "#7f5623", "#e6bf72", "#4fa39a", "#2f6d70", "#97dccb"],
    ["#8f9bb0", "#5c6680", "#cfd8e6", "#c9643f", "#8a3b2c", "#f0a27a"],
    ["#a8573f", "#6e3430", "#dd9270", "#e2c25a", "#a88132", "#fbe9a0"],
    ["#5f8a63", "#3a5a48", "#a3c792", "#d9a441", "#966626", "#f7d98a"],
  ],
  celestial: [
    ["#e8d38a", "#b08f4c", "#fff6cf", "#7fb6e8", "#4a74b8", "#cbe8ff"],
    ["#d9835f", "#97483f", "#ffc79a", "#8d7bd6", "#5a4a9c", "#cbbdf7"],
    ["#9fc4e8", "#5f86bd", "#e6f5ff", "#6fcf9f", "#37907a", "#c3f5d6"],
  ],
};

export interface Drawn {
  name: string;
  recipe: WonderRecipe;
}

/** One design. The same seed and attempt always give the same one. */
export function makeWonder(kind: WonderKind, seed: string, attempt: number): Drawn {
  const pick = random(seed, `wonder ${attempt}`);
  const shape = pick.pick<Shape>(SHAPES[kind]);
  const [base, shade, light, accent, accentShade, accentLight] = pick.pick(COLORS[kind]);
  return {
    name: `${pick.pick(ADJECTIVES[kind])} ${NOUNS[shape]}`,
    recipe: {
      v: 1,
      shape,
      about: pick.pick(ABOUT[shape]),
      colors: [
        "#241b33",
        base,
        shade,
        light,
        accent,
        accentShade,
        accentLight,
        "#241b33",
        "#ffffff",
        accent,
        accentShade,
      ],
    },
  };
}

/** Draw on the same 32 by 32 grid as plants and creatures. */
export function drawWonder({ shape }: WonderRecipe): Raster {
  const art = new Canvas(32, 32);
  const mask = () => art.mask();
  const star = (x: number, y: number, long: number) =>
    art.flat(
      mask()
        .line(x - long, y, x + long, y)
        .line(x, y - long, x, y + long),
      INK.light,
    );
  switch (shape) {
    case "lantern":
      art.part(mask().curve([10, 9], [16, -3], [22, 9], 2), BODY);
      art.part(mask().rect(9, 9, 23, 12), BODY);
      art.part(mask().rect(10, 14, 22, 25), ACCENT);
      art.flat(mask().ellipse(16, 20, 2, 4), INK.glint);
      art.part(mask().rect(8, 26, 24, 29), BODY);
      break;
    case "key":
      art.part(
        mask()
          .ellipse(16, 8, 6, 6)
          .cut(mask().ellipse(16, 8, 2, 2)),
        BODY,
      );
      art.part(mask().rect(15, 15, 17, 29), BODY);
      art.part(mask().rect(18, 22, 22, 24).rect(18, 27, 21, 29), BODY);
      art.part(mask().rect(13, 15, 19, 16), ACCENT);
      break;
    case "bell":
      art.part(
        mask()
          .ellipse(16, 5, 3, 3)
          .cut(mask().ellipse(16, 5, 1, 1)),
        BODY,
      );
      art.part(
        mask().polygon([
          [13, 8],
          [19, 8],
          [23, 22],
          [27, 27],
          [5, 27],
          [9, 22],
        ]),
        BODY,
      );
      art.mark(mask().rect(5, 19, 27, 21), ACCENT);
      break;
    case "bowl":
      art.part(mask().rect(12, 25, 20, 28), BODY);
      art.part(
        mask()
          .ellipse(16, 12, 13, 13)
          .cut(mask().rect(0, 0, 31, 11)),
        BODY,
      );
      art.part(mask().ellipse(16, 12, 13, 2), ACCENT);
      art.flat(mask().line(19, 15, 16, 19).line(16, 19, 18, 24), INK.accentLight);
      break;
    case "compass":
      art.part(mask().rect(14, 1, 18, 4), BODY);
      art.part(mask().ellipse(16, 17, 12, 12), BODY);
      art.part(mask().ellipse(16, 17, 8, 8), [INK.light, INK.light, INK.glint]);
      art.flat(mask().line(16, 17, 20, 11, 2, 1), INK.accent);
      art.flat(mask().line(16, 17, 12, 23, 2, 1), INK.outline);
      break;
    case "tablet":
      art.part(
        mask().polygon([
          [6, 4],
          [25, 3],
          [26, 24],
          [20, 29],
          [7, 28],
        ]),
        BODY,
      );
      for (const [y, end] of [
        [9, 22],
        [13, 20],
        [17, 22],
        [21, 14],
      ] as const)
        art.flat(mask().line(10, y, end, y), INK.shade);
      art.flat(mask().ellipse(20, 23, 2, 2), INK.accent);
      break;
    case "comet":
      art.part(mask().curve([21, 21], [12, 16], [2, 3], 9, 1), ACCENT, null);
      art.part(mask().curve([22, 20], [17, 12], [11, 2], 5, 1), BODY, null);
      art.part(mask().ellipse(22, 22, 6, 6), BODY);
      star(5, 24, 2);
      break;
    case "eclipse":
      for (const [x, y] of [
        [16, 1],
        [16, 30],
        [1, 16],
        [30, 16],
        [5, 5],
        [26, 5],
        [5, 26],
        [26, 26],
      ] as const)
        art.flat(mask().line(16, 16, x, y, 3, 1), INK.accent);
      art.part(mask().ellipse(16, 16, 11, 11), BODY, null);
      art.flat(mask().ellipse(17, 16, 9, 9), INK.outline);
      break;
    case "twins":
      art.part(mask().ellipse(10, 20, 7, 7), BODY);
      art.part(mask().ellipse(23, 9, 6, 6), ACCENT);
      art.flat(mask().curve([14, 13], [15, 11], [17, 10]), INK.light);
      star(26, 25, 3);
      star(6, 5, 2);
      break;
    case "shower":
      for (const [x, y] of [
        [11, 11],
        [24, 9],
        [18, 20],
        [8, 26],
        [28, 24],
      ] as const) {
        art.flat(mask().line(x, y, x - 7, y - 8, 2, 1), INK.accent);
        art.part(mask().ellipse(x, y, 2, 2), BODY, null);
      }
      break;
    case "aurora":
      art.part(mask().curve([3, 6], [10, 14], [7, 27], 5, 2), ACCENT, null);
      art.part(mask().curve([13, 3], [19, 13], [15, 28], 5, 2), BODY, null);
      art.part(mask().curve([23, 5], [30, 14], [25, 26], 5, 2), ACCENT, null);
      star(28, 3, 1);
      break;
    case "ring":
      art.part(mask().ellipse(16, 16, 9, 9), BODY);
      art.part(
        mask()
          .ellipse(16, 17, 15, 5)
          .cut(mask().ellipse(16, 16, 11, 3))
          .cut(mask().rect(8, 8, 24, 15)),
        ACCENT,
      );
      break;
  }
  return art;
}

export interface Wonder {
  id: string;
  kind: WonderKind;
  name: string;
  foundAt: string;
  /** One book for an artifact and two for a celestial event. A hidden book is not named. */
  books: Pick<Specimen, "book" | "inHidden">[];
  /** Null when this version cannot read the saved design. */
  recipe: WonderRecipe | null;
  /** The essay it was found in, while the reader can open it. */
  essay: { id: string; title: string } | null;
}
export interface WonderPage {
  wonders: Wonder[];
  total: number;
  next: string | null;
}
