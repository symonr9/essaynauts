import { Canvas, INK, type Raster } from "../raster";
import type { FaunaPlan, Outline } from "../fauna";
import { ANIMALS } from "./animals";
import { BEASTS } from "./beasts";
import type { Creature } from "./creature";
import { HANDMADE } from "./handmade";
import { type Anchor, HEAD_INKS, ITEM, LEAF, PATTERN, SIDE, slug } from "./ink";
import { ITEMS } from "./items";
import { type Draw, HEAD_KITS, KITS } from "./kits";
import { LIVING } from "./living";
import { FLOOR, HABITAT, PLACES } from "./places";
import { type Idea, ITEM_NAME, type ItemKey, type Pattern, PLACE_NAME, type PlaceKey } from "./words";

export { SIDE } from "./ink";

/** Real animals, or close to it. */
export const NATURAL: readonly Creature[] = [...HANDMADE, ...ANIMALS];
/** Things that came alive and animals that could not exist. */
export const UNREAL: readonly Creature[] = [...LIVING, ...BEASTS];

export const CREATURES: ReadonlyMap<string, Creature> = new Map(
  [...NATURAL, ...UNREAL].map((creature) => [slug(creature.name), creature]),
);
export const CREATURE_KEYS = [...CREATURES.keys()];
export const keyOf = ({ name }: Creature) => slug(name);

/** Bodies that can wear another animal's head, and heads that can be worn. */
const kitOf = ({ draw }: Creature) => draw.kit ?? "";
export const BODIES = ANIMALS.filter((animal) => kitOf(animal) in KITS);
export const HEADS = ANIMALS.filter((animal) => HEAD_KITS.has(kitOf(animal)));

/** What a creature was made from. Everything about its picture follows from these. */
export interface Look {
  v: 1;
  body: string;
  /** The animal whose head it has, or null for its own. */
  head: string | null;
  /** What it carries, and what stands beside it where it lives. */
  item: ItemKey | null;
  beside: ItemKey | null;
  place: PlaceKey | null;
  pattern: Pattern | null;
  /** Its main idea, then the one that colors its pattern. */
  ideas: Idea[];
  /** How vivid its colors are, from 0 to 100. */
  color: number;
}

export function nameOf({ body, head }: Pick<Look, "body" | "head">): string {
  const own = CREATURES.get(body)!.name;
  return head ? `${CREATURES.get(head)!.name}-headed ${own.toLowerCase()}` : own;
}
const withArticle = (name: string) =>
  `${/^[aeiou]/i.test(name) && !/^uni/i.test(name) ? "An" : "A"} ${name[0]!.toLowerCase()}${name.slice(1)}`;
export function describeLook(look: Look): string {
  const holds = look.item && `carrying ${ITEM_NAME[look.item]}`;
  const traits = [look.pattern && `with ${look.pattern}`, holds].filter(Boolean).join(", ");
  return `${withArticle(nameOf(look))}${traits && ` ${traits}`}.`;
}
/** The picture of where it lives, in words. */
export const describeHabitat = (look: Look) =>
  `${describeLook(look).slice(0, -1)}, ${PLACE_NAME[look.place ?? "meadow"]}${look.beside ? ` beside ${ITEM_NAME[look.beside]}` : ""}.`;

/** The kind of body each drawing is closest to, so its habits and measurements suit it. */
const PLANS: Readonly<Record<string, FaunaPlan>> = {
  four: "walker",
  bird: "bird",
  swim: "fish",
  bug: "beetle",
  flutter: "moth",
  stand: "walker",
  coil: "serpent",
  worm: "crawler",
  claw: "crab",
  lobster: "crab",
  arms: "jelly",
  spiral: "snail",
};
const PLAN_OF: Readonly<Record<string, FaunaPlan>> = {
  toad: "hopper",
  hare: "hopper",
  snail: "snail",
  goose: "bird",
  hen: "bird",
  swallow: "bird",
  "pair-of-birds": "bird",
  owl: "owl",
  "barn-owl": "owl",
  ant: "beetle",
  whale: "fish",
  jellyfish: "jelly",
  spider: "beetle",
  bat: "moth",
  starfish: "crab",
  seahorse: "fish",
  eel: "fish",
  "tree-frog": "hopper",
  gecko: "lizard",
  chameleon: "lizard",
  crocodile: "lizard",
  "star-gecko": "lizard",
  "many-eyed-chameleon": "lizard",
  dragon: "lizard",
  hydra: "serpent",
  "fire-bat": "moth",
  "candle-goldfish": "fish",
  "bright-idea-salmon": "fish",
  "balloon-manatee": "fish",
  "wind-up-bee": "beetle",
  "bulb-octopus": "jelly",
  "moonlit-crow": "bird",
  "candle-swan": "bird",
  "propeller-duck": "bird",
  "party-turkey": "bird",
  "butterfly-flamingo": "bird",
  phoenix: "bird",
  "two-headed-raven": "bird",
  "rocket-crane": "bird",
};
const LIVING_KEYS = new Set(LIVING.map(keyOf));
export function outlineFor(body: string): Outline {
  const plan =
    PLAN_OF[body] ??
    (LIVING_KEYS.has(body) ? "horn" : (PLANS[CREATURES.get(body)!.draw.kit ?? ""] ?? "walker"));
  return { v: 1, plan, wide: 6, tall: 6, legs: 4, reach: 4, tail: "none", crest: "none", lift: 0 };
}

const only = ({ draw }: Creature, half: "body" | "head", at?: readonly [number, number]): Draw =>
  KITS[draw.kit!]!({ ...draw.options, only: half, ...(at && { at }) });

function drawBody(art: Canvas, look: Look): Anchor {
  const body = CREATURES.get(look.body)!;
  const head = look.head ? CREATURES.get(look.head) : undefined;
  if (!head || !BODIES.includes(body) || !HEADS.includes(head)) return body.draw(art);
  const spot = only(body, "body")(art);
  const options = head.draw.options!;
  const isBird = head.draw.kit === "bird";
  const radius = options.hr ?? (isBird ? 4 : 4.5);
  // Leave room for its beak or snout, and for its horns or ears.
  const reach = isBird ? (options.bl ?? 4) : (options.sn ?? 3);
  const above =
    (options.hh ?? radius) +
    (options.horn
      ? ["ant", "palm", "up"].includes(String(options.horn))
        ? 11
        : 4
      : options.crest
        ? 6
        : options.ear === "long"
          ? 7
          : 4);
  const at = [
    Math.min(spot.hx!, 46 - radius - reach),
    Math.max(above, Math.min(spot.hy!, 42 - radius)),
  ] as const;
  const worn = new Canvas(SIDE, SIDE);
  only(head, "head", at)(worn);
  art.stamp(worn, 0, 0, (ink) => (ink >= INK.base && ink <= INK.accentLight ? ink + HEAD_INKS : ink));
  return { ...spot, hx: at[0], hy: at[1], hr: radius };
}

const PATTERN_AT: Record<Pattern, (x: number, y: number) => boolean> = {
  bands: (x) => x % 6 < 2,
  patches: (x, y) =>
    (
      [
        [17, 31, 5, 4],
        [29, 36, 4, 4],
        [33, 22, 3, 3],
        [9, 36, 3, 3],
      ] as const
    ).some(([cx, cy, rx, ry]) => ((x - cx) / (rx + 0.25)) ** 2 + ((y - cy) / (ry + 0.25)) ** 2 <= 1),
  speckles: (x, y) => (x * 7 + y * 11) % 13 === 0,
  spots: (x, y) => {
    const row = Math.floor((y - 14) / 6);
    const start = (14 + row * 6) % 12 ? 4 : 7;
    return y >= 14 && (y - 14) % 6 < 2 && x >= start && (x - start) % 6 < 2;
  },
  ripples: (x, y) => (y + Math.round(Math.sin(x / 2.5) * 1.5)) % 6 === 0,
  streaks: (x, y) => (x + y) % 7 < 2,
};

/** Find room for an item near `x` without hiding a face or leaving the picture. Null means it stands on the ground. */
function roomFor(art: Canvas, item: ItemKey, x: number, y: number): number | null {
  const MARGIN = 20;
  const wide = SIDE + MARGIN * 2;
  const alone = new Canvas(wide, wide);
  ITEMS[item].draw(alone, x + MARGIN, y + MARGIN);
  const drawn: [x: number, y: number][] = [];
  alone.data.forEach((ink, at) => {
    if (ink) drawn.push([(at % wide) - MARGIN, Math.floor(at / wide) - MARGIN]);
  });
  const eyes: [x: number, y: number][] = [];
  art.data.forEach((ink, at) => {
    const [left, top] = [at % SIDE, Math.floor(at / SIDE)];
    if (ink === INK.glint && art.at(left + 1, top + 1) === INK.eye) eyes.push([left, top]);
  });
  for (const shift of [0, -3, -6, -9]) {
    const isCut = drawn.some(
      ([left, top]) => left + shift < 0 || left + shift >= SIDE || top < 0 || top >= SIDE,
    );
    if (isCut) continue;
    let covered = 0;
    for (const [left, top] of drawn)
      for (const [eyeX, eyeY] of eyes)
        if (Math.abs(left + shift - eyeX) <= 3 && Math.abs(top - eyeY) <= 3) covered++;
    if (covered < 8) return x + shift;
  }
  return null;
}

interface Drawn {
  raster: Raster;
  /** Its item had no room on its back, so it stands on the ground nearby. */
  isDown: boolean;
}
function drawCreature(look: Look): Drawn {
  const art = new Canvas(SIDE, SIDE);
  const spot = drawBody(art, look);
  if (look.pattern) art.mark(art.mask().fill(0, 0, SIDE - 1, SIDE - 1, PATTERN_AT[look.pattern]), PATTERN);
  if (!look.item) return { raster: art, isDown: false };
  if (spot.hang !== undefined) {
    const { hang, x } = spot;
    art.flat(
      art
        .mask()
        .line(x - 3, hang, x - 3, 30, 1)
        .line(x + 3, hang, x + 3, 30, 1),
      INK.outline,
    );
    ITEMS[look.item].draw(art, x, spot.y);
    return { raster: art, isDown: false };
  }
  const x = roomFor(art, look.item, spot.x, spot.y);
  if (x !== null) ITEMS[look.item].draw(art, x, spot.y);
  return { raster: art, isDown: x === null };
}

/** Draw it at rest, or with its body raised by one pixel for a breath. */
export function drawLook(look: Look, pose: 0 | 1 = 0): Raster {
  const { raster } = drawCreature(look);
  return pose ? raised(raster) : raster;
}
/** Everything above its feet, one pixel higher. A top row that is in use stays, so nothing is cut off. */
function raised({ width, height, data }: Raster): Raster {
  const feet = height - 9;
  if (data.subarray(0, width).some((ink) => ink > 0)) return { width, height, data };
  const moved = data.slice();
  moved.copyWithin(0, width, feet * width);
  return { width, height, data: moved };
}

const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
const blend = (one: string, other: string) =>
  "#" +
  [1, 3, 5]
    .map((at) =>
      Math.round(channel(one, at) * 0.45 + channel(other, at) * 0.55)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
/** Red, gold, dark and white parts, in ink order. */
const FIXED = [
  "#d8475a",
  "#96293d",
  "#f58a95",
  "#f2b13e",
  "#b5742a",
  "#ffd98a",
  "#3a3645",
  "#26222f",
  "#5d5970",
  "#f7f3ea",
  "#cdc5b8",
  "#ffffff",
];
const LEAVES = ["#4fa65a", "#2f6f48", "#94d58a"];
/** For the few drawings that use a head's inks without wearing one. */
const BLUES = ["#5a86d8", "#3a5a9c", "#a3c2f5", "#5a86d8", "#3a5a9c", "#a3c2f5"];
const OUTLINE = "#171423";
const EYES = ["#12101c", "#ffffff"];
const IDEA_COLORS = new Map(HANDMADE.map(({ idea, colors }) => [idea, colors]));

/** Its colors in ink order. `tint` applies the reader's choice of vividness. */
export function paletteOf(look: Look, tint: (hex: string, color: number) => string): string[] {
  const own = CREATURES.get(look.body)!.colors;
  const second = look.ideas[1] && IDEA_COLORS.get(look.ideas[1]);
  const pattern = own.slice(0, 3).map((hex, at) => (second ? blend(hex, second[at]!) : own[at + 3]!));
  const head = (look.head && CREATURES.get(look.head)?.colors) || BLUES;
  const tinted = (colors: readonly string[]) => colors.map((hex) => tint(hex, look.color));
  return [
    OUTLINE,
    ...tinted(own),
    ...EYES,
    ...tinted(ITEMS[look.item ?? "key"].colors),
    "#ffffff",
    ...FIXED,
    ...tinted(pattern),
    ...LEAVES,
    ...tinted(head),
  ];
}
/** The inks a palette must reach. Tests hold the two together. */
export const LAST_INK = Math.max(...LEAF, ...ITEM, INK.accentLight + HEAD_INKS);

/** Draw it where it lives, with whatever stands beside it. */
export function drawHabitat(
  look: Look,
  tint: (hex: string, color: number) => string,
  pose: 0 | 1 = 0,
): { raster: Raster; palette: string[] } {
  const { width, height } = HABITAT;
  const key = look.place ?? "meadow";
  const place = PLACES[key];
  const art = new Canvas(width, height);
  const palette = [...place.colors];
  art.flat(art.mask().rect(0, 0, width, height), 2);
  art.flat(art.mask().rect(0, 30, width, height), 3);
  place.draw(art);
  art.flat(art.mask().rect(0, FLOOR - 2, width, height), 4);
  if (key === "kitchen")
    for (let x = 6; x < width; x += 16) art.flat(art.mask().line(x, FLOOR - 2, x - 5, height, 1), 5);
  else
    for (let x = 5; x < width; x += 11) {
      const y = FLOOR + 1 + (x % 5);
      art.flat(art.mask().line(x, y, x + 3, y, 1), 5);
    }
  art.flat(art.mask().ellipse(60, FLOOR + 4, 18, 2), 5);
  const stand = (raster: Raster, colors: readonly string[], left: number, top: number) => {
    const offset = palette.length;
    palette.push(...colors);
    art.stamp(raster, left, top, (ink) => ink + offset);
  };
  const onGround = (item: ItemKey, left: number) => {
    const alone = new Canvas(SIDE, SIDE);
    ITEMS[item].draw(alone, 24, 44);
    const colors = ITEMS[item].colors.map((hex) => tint(hex, look.color));
    stand(
      alone,
      [OUTLINE, ...Array<string>(6).fill(OUTLINE), ...EYES, ...colors, "#ffffff"],
      left,
      FLOOR - 39,
    );
  };
  if (look.beside) onGround(look.beside, 78);
  const { raster, isDown } = drawCreature(look);
  stand(pose ? raised(raster) : raster, paletteOf(look, tint), 36, FLOOR - 41);
  if (isDown && look.item) onGround(look.item, -3);
  return { raster: art, palette };
}
