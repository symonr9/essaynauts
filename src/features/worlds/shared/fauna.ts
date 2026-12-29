import { KIN } from "./life";
import type { MotifKey } from "./motifs";
import { type Random, random } from "./random";
import { ACCENT, BODY, Canvas, EXTRA, INK, type Mask, type Raster } from "./raster";

export const SPRITE = 32;

export const FAUNA_PLANS = [
  "walker",
  "bird",
  "ray",
  "fish",
  "snail",
  "serpent",
  "crab",
  "hopper",
  "moth",
  "strider",
  "crawler",
  "house",
  "chair",
  "horn",
  "cloud",
  "loop",
  "school",
  "stamps",
  "beetle",
  "jelly",
  "lizard",
  "owl",
  "book",
  "lantern",
] as const;
export type FaunaPlan = (typeof FAUNA_PLANS)[number];
/** Bodies that no animal has. Each one is still a single creature. */
export const STRANGE: readonly FaunaPlan[] = [
  "house",
  "chair",
  "horn",
  "cloud",
  "loop",
  "school",
  "stamps",
  "book",
  "lantern",
];
/** Bodies made of separate pieces. The gaps are intended. */
export const DETACHED: readonly FaunaPlan[] = ["school", "stamps"];

export const TAILS = ["none", "tuft", "curl", "fan", "fork", "paddle"] as const;
export const CRESTS = ["none", "ears", "horns", "antlers", "plume", "sail", "lure"] as const;

/** The shape of a creature. It is chosen once, when the creature is unlocked. */
export interface Outline {
  v: 1;
  plan: FaunaPlan;
  /** Half the width and height of the body, in pixels. */
  wide: number;
  tall: number;
  legs: number;
  reach: number;
  tail: (typeof TAILS)[number];
  crest: (typeof CRESTS)[number];
  /** How far the head rises or the body leans. */
  lift: number;
}

/** Bodies that suit what a creature grew from. The first of each pair could live. The second could not. */
const SUITED: Record<MotifKey, readonly [natural: readonly FaunaPlan[], strange: readonly FaunaPlan[]]> = {
  tide: [
    ["ray", "fish", "crab", "snail", "jelly"],
    ["school", "cloud"],
  ],
  beacon: [
    ["bird", "fish", "crab", "moth", "owl"],
    ["lantern", "horn", "house"],
  ],
  orchard: [
    ["snail", "moth", "hopper", "bird", "beetle"],
    ["chair", "cloud"],
  ],
  forest: [
    ["walker", "moth", "crawler", "snail", "owl", "beetle"],
    ["house", "chair"],
  ],
  desert: [
    ["serpent", "strider", "hopper", "crawler", "lizard", "beetle"],
    ["loop", "cloud"],
  ],
  mountain: [
    ["walker", "strider", "bird", "lizard"],
    ["loop", "cloud"],
  ],
  winter: [
    ["walker", "hopper", "bird", "owl"],
    ["cloud", "house"],
  ],
  city: [
    ["bird", "crawler", "walker", "beetle"],
    ["house", "lantern", "stamps"],
  ],
  house: [
    ["snail", "hopper", "moth"],
    ["house", "chair", "lantern"],
  ],
  library: [
    ["moth", "bird", "crawler", "owl"],
    ["book", "stamps", "chair"],
  ],
  bell: [
    ["bird", "moth", "hopper"],
    ["horn", "loop"],
  ],
  clock: [
    ["crab", "strider", "crawler", "beetle"],
    ["loop", "chair"],
  ],
  road: [
    ["strider", "walker", "serpent", "lizard"],
    ["house", "loop"],
  ],
  letter: [
    ["bird", "moth", "snail"],
    ["book", "stamps", "school"],
  ],
  ember: [
    ["serpent", "moth", "walker", "lizard"],
    ["horn", "lantern", "cloud"],
  ],
  star: [
    ["ray", "moth", "strider", "jelly"],
    ["lantern", "loop", "school"],
  ],
  river: [
    ["fish", "serpent", "strider", "snail", "jelly"],
    ["school", "cloud"],
  ],
  mirror: [
    ["moth", "serpent", "ray", "jelly"],
    ["book", "loop", "stamps"],
  ],
};

/** About one in four is something no animal could be, more or fewer to suit the reader. */
const strangeness = (fantasy: number) =>
  fantasy <= 50 ? (0.26 * fantasy) / 50 : 0.26 + ((fantasy - 50) / 50) * 0.5;

/**
 * Choose a body from what the essay and its books are about. The first root, what the essay dwells on most, counts
 * twice. Each attempt is a different animal. `source` is how often the roots decide, from 0 to 100.
 */
export function shapeFrom(
  seed: string,
  attempt: number,
  roots: readonly MotifKey[],
  fantasy = 50,
  source = 85,
): Outline {
  const body = random(seed, `shape/${attempt}`);
  const isStrange = body.chance(strangeness(fantasy));
  const suited = roots.flatMap((root, at) => {
    const plans = SUITED[root][isStrange ? 1 : 0];
    return at === 0 ? [...plans, ...plans] : plans;
  });
  const all = isStrange ? STRANGE : FAUNA_PLANS.filter((plan) => !STRANGE.includes(plan));
  // Now and then something unexpected moves in.
  const isExpected = body.chance(source / 100);
  const outline = measured(body, body.pick(suited.length && isExpected ? suited : all));
  const first = roots[0];
  if (!first) return outline;
  // Its crest and tail take after the same place, as often as its body does.
  const parts = random(seed, `parts/${attempt}`);
  const [crest, tail] = [parts.next() < source / 100, parts.next() < source / 100];
  return {
    ...outline,
    crest: crest ? parts.pick(KIN[first].crests) : outline.crest,
    tail: tail ? parts.pick(KIN[first].tails) : outline.tail,
  };
}

export function outlineOf(seed: string): Outline {
  const body = random(seed, "outline/1");
  // About one in four is something no animal could be.
  const ordinary = FAUNA_PLANS.filter((plan) => !STRANGE.includes(plan));
  return measured(body, body.chance(0.26) ? body.pick(STRANGE) : body.pick(ordinary));
}

function measured(body: Random, plan: FaunaPlan): Outline {
  return {
    v: 1,
    plan,
    wide: body.int(6, 9),
    tall: body.int(4, 7),
    legs: body.int(2, 4),
    reach: body.int(4, 8),
    tail: body.pick(TAILS),
    crest: body.pick(CRESTS),
    lift: body.int(0, 4),
  };
}

export const MARKINGS = ["plain", "spots", "bands", "saddle", "belly", "mask", "seam"] as const;
export type Marking = (typeof MARKINGS)[number];

/** Move a part by a pixel in the second pose. The first pose is the resting one. */
type Pose = 0 | 1;

const round = Math.round;

function crest(art: Canvas, o: Outline, x: number, from: number, pose: Pose) {
  // A tall animal keeps its whole crest inside the picture.
  const y = Math.max(from, 8);
  const part = art.mask();
  const lean = pose ? 1 : 0;
  if (o.crest === "ears") part.line(x - 2, y, x - 3 - lean, y - 5, 2, 1).line(x + 1, y, x + 2, y - 5, 2, 1);
  else if (o.crest === "horns") part.curve([x, y], [x + 3, y - 2], [x + 2 + lean, y - 6], 2, 1);
  else if (o.crest === "antlers") {
    part
      .line(x, y, x - 1, y - 6, 1)
      .line(x - 1, y - 3, x - 4, y - 6, 1)
      .line(x, y - 4, x + 3, y - 7 + lean, 1);
  } else if (o.crest === "plume") {
    for (const bend of [-3, 0, 3]) part.curve([x, y], [x + bend, y - 3], [x + bend - lean, y - 6], 1.4, 1);
  } else if (o.crest === "sail") {
    part.polygon([
      [x - 4, y + 1],
      [x - 2, y - 6 + lean],
      [x + 3, y - 3],
      [x + 3, y + 1],
    ]);
  } else if (o.crest === "lure") {
    part.curve([x, y], [x + 2, y - 7], [x + 5, y - 4 + lean], 1);
    art.part(part, ACCENT);
    art.part(art.mask().ellipse(x + 5, y - 3 + lean, 1, 1), EXTRA);
    return;
  }
  art.part(part, ACCENT);
}

/** A tail that leaves the body at this point, toward the left. */
function tail(art: Canvas, o: Outline, x: number, y: number, pose: Pose) {
  const part = art.mask();
  const sway = pose ? -1 : 0;
  if (o.tail === "tuft") {
    part.curve([x, y], [x - 4, y + 1], [x - 5, y - 4 + sway], 1.4, 1);
    art.part(part, BODY);
    art.part(art.mask().ellipse(x - 5, y - 5 + sway, 1.6, 1.6), ACCENT);
    return;
  }
  if (o.tail === "curl") {
    part.curve([x, y], [x - 6, y + 2], [x - 5, y - 3 + sway], 2, 1.4);
    part.curve([x - 5, y - 3 + sway], [x - 3, y - 6 + sway], [x - 2, y - 3 + sway], 1.2, 1);
  } else if (o.tail === "fan") {
    for (const rise of [-5, -2, 1]) part.line(x, y, x - 6, y + rise + sway, 1.4, 2);
    art.part(part, ACCENT);
    return;
  } else if (o.tail === "fork") {
    part
      .line(x, y, x - 4, y, 2)
      .line(x - 4, y, x - 7, y - 3 + sway, 1.4)
      .line(x - 4, y, x - 7, y + 3, 1.4);
  } else if (o.tail === "paddle") {
    part.line(x, y, x - 3, y + 1, 2).ellipse(x - 6, y + 1 + sway, 2.6, 1.8);
  }
  art.part(part, BODY);
}

function eye(art: Canvas, x: number, y: number) {
  art.put(x, y, INK.eye);
  art.put(x, y - 1, INK.glint);
}

/** Feet that stand on one line, spread under a body. */
function legs(art: Canvas, o: Outline, from: number, to: number, top: number, ground: number, pose: Pose) {
  const count = Math.max(2, o.legs);
  for (let leg = 0; leg < count; leg++) {
    const x = round(from + ((to - from) * leg) / (count - 1));
    const step = pose && leg % 2 ? -1 : 0;
    art.part(art.mask().line(x, top, x + (leg % 2 ? 1 : 0), ground + step, 2, 2), BODY);
  }
}

const DRAW: Record<FaunaPlan, (art: Canvas, o: Outline, pose: Pose) => void> = {
  walker(art, o, pose) {
    const ground = 29;
    const y = ground - o.reach - o.tall + 1;
    tail(art, o, 15 - o.wide, y, pose);
    legs(art, o, 16 - o.wide + 2, 13 + o.wide - 1, y + o.tall - 2, ground, pose);
    art.part(art.mask().ellipse(14, y, o.wide, o.tall), BODY);
    const [hx, hy] = [14 + o.wide + 1, y - o.lift - 2];
    art.part(
      art
        .mask()
        .line(13 + o.wide - 3, y - 1, hx, hy, 5, 4)
        .ellipse(hx, hy, 3.4, 2.8)
        .rect(hx + 2, hy, hx + 4, hy + 2),
      BODY,
    );
    crest(art, o, hx - 1, hy - 3, pose);
    eye(art, hx + 1, hy);
  },
  bird(art, o, pose) {
    const ground = 30;
    const y = ground - o.reach - o.tall;
    for (const x of [13, 17]) {
      art.part(
        art
          .mask()
          .line(x, y + o.tall - 1, x, ground, 1)
          .line(x, ground, x + 2, ground, 1),
        EXTRA,
      );
    }
    tail(art, { ...o, tail: o.tail === "none" ? "fan" : o.tail }, 16 - o.wide, y, pose);
    art.part(art.mask().ellipse(15, y, o.wide - 1, o.tall), BODY);
    const [hx, hy] = [14 + o.wide, y - o.tall - o.lift + 1];
    art.part(
      art
        .mask()
        .line(12 + o.wide, y - 2, hx, hy, 4, 3)
        .ellipse(hx, hy, 2.8, 2.6),
      BODY,
    );
    art.part(
      art.mask().polygon([
        [hx + 3, hy - 1],
        [hx + 3 + (o.legs % 3) + 2, hy + 1],
        [hx + 3, hy + 2],
      ]),
      EXTRA,
    );
    art.part(art.mask().ellipse(13, y - (pose ? 1 : 0), o.wide - 4, Math.max(1.6, o.tall - 3)), ACCENT);
    crest(art, o, hx - 1, hy - 3, pose);
    eye(art, hx + 1, hy);
  },
  ray(art, o, pose) {
    const flap = pose ? 2 : 0;
    const y = 14;
    art.part(art.mask().curve([16, y + 5], [18 + o.lift, 25], [13, 30], 2, 1), BODY);
    const wing = art.mask().polygon([
      [16, y - o.tall],
      [2, y + o.lift - flap],
      [9, y + o.tall],
      [16, y + o.tall + 2],
      [23, y + o.tall],
      [29, y + o.lift - flap],
    ]);
    // A notch in the leading edge.
    if (o.legs > 2) wing.ellipse(16, y - o.tall, 1.5, 2, 0);
    art.part(wing, BODY);
    art.part(art.mask().ellipse(16, y + 1, 3 + o.legs / 2, o.tall - 1), ACCENT);
    eye(art, 12, y - 1);
    eye(art, 20, y - 1);
  },
  fish(art, o, pose) {
    const y = 16;
    const sway = pose ? 1 : 0;
    art.part(
      art.mask().polygon([
        [15 - o.wide, y],
        [4, y - 6 + sway],
        [6, y],
        [4, y + 6 - sway],
      ]),
      ACCENT,
    );
    art.part(
      art.mask().polygon([
        [11, y - o.tall + 1],
        [13 + o.lift, y - o.tall - 5],
        [20, y - o.tall + 2],
      ]),
      ACCENT,
    );
    art.part(art.mask().ellipse(17, y, o.wide + 1, o.tall), BODY);
    art.part(
      art.mask().polygon([
        [15, y + 1],
        [11, y + 4 + sway],
        [17, y + 4],
      ]),
      ACCENT,
    );
    if (o.crest === "lure" || o.crest === "horns") crest(art, o, 22, y - o.tall, pose);
    for (let mouth = 0; mouth < 3; mouth++) art.put(18 + o.wide - mouth, y + 2, INK.outline);
    eye(art, 16 + o.wide - 2, y - 1);
  },
  snail(art, o, pose) {
    const ground = 29;
    const stretch = pose ? 1 : 0;
    art.part(
      art.mask().polygon([
        [3, ground],
        [8, ground - 4],
        [24, ground - 4],
        [28 + stretch, ground - 8],
        [30, ground - 5],
        [28, ground],
      ]),
      BODY,
    );
    for (const x of [26, 29])
      art.part(art.mask().line(x + stretch, ground - 8, x + stretch, ground - 12 - o.lift, 1), EXTRA);
    eye(art, 26 + stretch, ground - 12 - o.lift);
    const size = o.wide + 1;
    const [cx, cy] = [13, ground - size - 2];
    art.part(art.mask().ellipse(cx, cy, size, size), ACCENT);
    // A coil that reads at actual size.
    for (let turn = 0; turn < 22; turn++) {
      const angle = turn * 0.5;
      const radius = (size - 2) * (1 - turn / 24);
      art.put(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius, INK.accentShade);
    }
  },
  serpent(art, o, pose) {
    const sway = pose ? 1 : 0;
    const coil = art
      .mask()
      .curve([3, 27], [9, 30], [14, 26], 1, 4)
      .curve([14, 26], [22, 20], [12, 17], 4, 4)
      .curve([12, 17], [6, 13], [14, 9 - o.lift + sway], 4, 4)
      .line(14, 9 - o.lift + sway, 20, 8 - o.lift + sway, 4, 4);
    art.part(coil, BODY);
    const [hx, hy] = [22, 8 - o.lift + sway];
    art.part(art.mask().ellipse(hx, hy, 4, 2.8), BODY);
    if (o.crest !== "none") crest(art, o, hx - 2, hy - 2, pose);
    art.part(art.mask().line(hx + 4, hy + 2, hx + 7, hy + 3, 1), EXTRA);
    eye(art, hx + 1, hy);
  },
  crab(art, o, pose) {
    const y = 19;
    for (let side = -1; side <= 1; side += 2) {
      for (let leg = 0; leg < o.legs; leg++) {
        const x = 16 + side * (o.wide - 1 + leg);
        art.part(art.mask().line(16 + side * (o.wide - 2), y + 1, x + side * 2, 29 - leg * 2, 1.4, 1), BODY);
      }
      const lift = pose && side > 0 ? 2 : 0;
      const [cx, cy] = [16 + side * (o.wide + 4), y - 7 - lift];
      art.part(art.mask().line(16 + side * (o.wide - 1), y - 1, cx, cy + 2, 2), BODY);
      const big = side > 0 ? 1 : o.lift % 2;
      const claw = art.mask().ellipse(cx, cy, 2.2 + big, 2.2 + big);
      claw.polygon(
        [
          [cx, cy],
          [cx - 1, cy - 5],
          [cx + 1, cy - 5],
        ],
        0,
      );
      art.part(claw, ACCENT);
      art.part(art.mask().line(16 + side * 3, y - o.tall + 1, 16 + side * 3, y - o.tall - 3, 1), EXTRA);
      eye(art, 16 + side * 3, y - o.tall - 3);
    }
    art.part(art.mask().ellipse(16, y, o.wide, o.tall - 1), BODY);
  },
  hopper(art, o, pose) {
    const ground = 29;
    const y = ground - 8 - (pose ? 1 : 0);
    tail(art, { ...o, tail: o.tail === "fan" ? "tuft" : o.tail }, 10, y + 4, pose);
    art.part(art.mask().line(14, y - 2, 13, y + 4, o.wide + 4, o.wide + 5), BODY);
    art.part(art.mask().ellipse(12, ground - 4, 5, 3.6), BODY);
    art.part(art.mask().line(9, ground, 19, ground, 2), BODY);
    art.part(art.mask().line(19, y + 1, 22, y + 5, 2, 1), BODY);
    const [hx, hy] = [18, y - 8 - Math.min(2, o.lift)];
    art.part(art.mask().ellipse(hx, hy, 4.4, 3.8), BODY);
    const ears = { ...o, crest: o.crest === "none" ? ("ears" as const) : o.crest };
    crest(art, ears, hx - 1, hy - 4, pose);
    eye(art, hx + 2, hy);
  },
  moth(art, o, pose) {
    const fold = pose ? 2 : 0;
    const y = 15;
    for (const side of [-1, 1]) {
      art.part(
        art.mask().polygon([
          [16 + side * 2, y + 1],
          [16 + side * (9 - fold), y + 9 + (o.legs % 2)],
          [16 + side * (5 - fold), y + 13],
          [16 + side, y + 6],
        ]),
        ACCENT,
      );
      art.part(
        art.mask().polygon([
          [16 + side, y - 2],
          [16 + side * (13 - fold), y - 8 + o.lift],
          [16 + side * (14 - fold), y + o.tall - 2],
          [16 + side * 2, y + 4],
        ]),
        BODY,
      );
      art.part(
        art.mask().ellipse(16 + side * (9 - fold), y - 2 + Math.floor(o.lift / 2), 1.6, 1.6),
        EXTRA,
        null,
      );
      art.part(
        art.mask().curve([16 + side, y - 5], [16 + side * 2, y - 10], [16 + side * 6, y - 12], 1),
        EXTRA,
      );
    }
    art.part(art.mask().ellipse(16, y + 2, 1.8, 7), ACCENT);
    eye(art, 15, y - 4);
    eye(art, 17, y - 4);
  },
  strider(art, o, pose) {
    const ground = 30;
    const y = 15 - Math.floor(o.lift / 2);
    for (const [leg, x] of [10, 14, 18, 21].slice(0, o.legs).entries()) {
      const bend = pose && leg % 2 ? 1 : 0;
      art.part(
        art
          .mask()
          .line(x, y + 2, x - 1 + bend, 23, 1.4)
          .line(x - 1 + bend, 23, x + 1, ground, 1),
        BODY,
      );
    }
    tail(art, o, 8, y, pose);
    art.part(art.mask().ellipse(15, y, 7, Math.max(3, o.tall - 2)), BODY);
    art.part(art.mask().curve([20, y - 1], [24, y - 4], [23, 6], 3, 2), BODY);
    art.part(art.mask().ellipse(24, 5, 3, 2.2).line(26, 5, 29, 6, 2, 1), BODY);
    crest(art, o, 23, 3, pose);
    eye(art, 25, 5);
  },
  crawler(art, o, pose) {
    const ground = 28;
    const count = 3 + (o.legs % 3) + 1;
    for (let at = 0; at < count; at++) {
      const x = 5 + (at * 20) / (count - 1);
      const hump =
        Math.round(Math.sin((at / (count - 1)) * Math.PI) * (o.lift + 2)) + (pose && at % 2 ? 1 : 0);
      const size = 3.4 + (at === count - 1 ? 1 : 0);
      for (const foot of [-1, 1])
        art.part(art.mask().line(x + foot * 2, ground - 4 - hump, x + foot * 2, ground, 1), EXTRA);
      art.part(art.mask().ellipse(x, ground - 5 - hump, size, size), at % 2 ? ACCENT : BODY);
    }
    crest(art, { ...o, crest: o.crest === "none" ? "plume" : o.crest }, 25, ground - 10, pose);
    eye(art, 27, ground - 6);
  },
  house(art, o, pose) {
    const ground = 30;
    const half = o.wide;
    const floor = 27 - o.legs;
    const top = floor - 5 - o.tall;
    for (const side of [-1, 1]) {
      const x = 16 + side * (half - 2);
      const from = floor - (side < 0 && pose ? 1 : 0);
      art.part(
        art
          .mask()
          .line(x, from, x + side * 2, 28, 2)
          .line(x + side * 2, 28, x, ground, 2)
          .line(x, ground, x + 3, ground, 1),
        EXTRA,
      );
    }
    const stack = 16 + (o.reach % 2 ? 1 : -1) * 5;
    art.part(art.mask().rect(stack, top - 7, stack + 2, top), EXTRA);
    art.part(art.mask().rect(16 - half, top, 16 + half, floor), BODY);
    art.part(
      art.mask().polygon([
        [13 - half, top + 1],
        [14 + o.lift, top - 7],
        [18 + o.lift, top - 7],
        [19 + half, top + 1],
      ]),
      ACCENT,
    );
    art.part(art.mask().rect(15, floor - 5, 18, floor), EXTRA);
    eye(art, 18 - half, floor - 5);
    eye(art, 14 + half, floor - 5);
  },
  chair(art, o, pose) {
    const bend = pose ? 1 : 0;
    for (const [x, out] of [
      [9, -2],
      [13, 1],
      [20, -1],
      [24, 2],
    ] as const) {
      art.part(
        art
          .mask()
          .line(x, 20, x + out + bend, 25, 2)
          .line(x + out + bend, 25, x, 30, 2, 1),
        BODY,
      );
    }
    const back = art.mask().rect(7, 4 + o.lift, 14, 18);
    if (o.legs > 2) back.rect(10, 8 + o.lift, 11, 14, 0);
    art.part(back, BODY);
    art.part(
      art.mask().polygon([
        [7, 17],
        [25, 17],
        [27, 20],
        [7, 20],
      ]),
      ACCENT,
    );
    art.part(art.mask().line(16, 12, 24, 12, 2).line(24, 12, 24, 17, 1), BODY);
    eye(art, 9, 7 + o.lift);
    eye(art, 12, 7 + o.lift);
  },
  horn(art, o, pose) {
    const swell = pose ? 1 : 0;
    for (const x of [8, 13])
      art.part(
        art
          .mask()
          .line(x, 22, x - 1, 29, 1.4, 1)
          .line(x - 1, 29, x + 2, 29, 1),
        EXTRA,
      );
    const tube = art
      .mask()
      .curve([6, 10], [2, 26], [13, 22], 2, 4)
      .curve([13, 22], [20, 19], [19, 11 + o.lift], 4, 5);
    art.part(tube, BODY);
    art.part(
      art.mask().polygon([
        [16, 12 + o.lift],
        [12 - swell, 3 + o.lift],
        [29 + swell, 3 + o.lift],
        [23, 12 + o.lift],
      ]),
      ACCENT,
    );
    art.part(art.mask().ellipse(20, 4 + o.lift, 6, 1.4), EXTRA);
    for (const x of [8, 11]) art.part(art.mask().rect(x, 17, x, 20), EXTRA);
    eye(art, 13, 20);
  },
  cloud(art, o, pose) {
    const legs = [16 - o.wide, 16, 15 + o.wide].slice(0, Math.max(2, o.legs - 1));
    for (const [leg, x] of legs.entries()) {
      const jog = pose && leg % 2 ? 1 : 0;
      art.part(
        art
          .mask()
          .line(x, 18, x + 3, 22 + jog, 2)
          .line(x + 3, 22 + jog, x, 24, 2)
          .line(x, 24, x + 2, 24 + o.reach * 0.8, 1.4, 1),
        EXTRA,
      );
    }
    const puff = art
      .mask()
      .ellipse(16 - o.wide, 14, 5, 4)
      .ellipse(16 + o.wide, 14, 5, 4)
      .rect(16 - o.wide, 12, 16 + o.wide, 18);
    puff.ellipse(13, 11 - o.lift / 2, 5, 5).ellipse(20, 14 - o.tall, 5, 4);
    art.part(puff, BODY);
    eye(art, 12 + o.wide, 14);
    eye(art, 16 + o.wide, 14);
  },
  loop(art, o, pose) {
    const peak = 3 + (o.reach % 4) + (pose ? 1 : 0);
    const lean = (o.lift - 2) * 2;
    const half = 6 + o.wide - (o.tall % 2);
    const hole = 1 + o.tall / 10;
    const body = art.mask().polygon([
      [16 + lean, peak],
      [16 - half, 25],
      [16 + half, 25],
    ]);
    body.polygon(
      [
        [16 + lean / 2, peak + 9],
        [16 - 4 * hole, 20],
        [16 + 4 * hole, 20],
      ],
      0,
    );
    art.part(body, BODY);
    if (o.legs > 2)
      art.mark(
        art.mask().polygon([
          [16 + lean, 1],
          [0, 26],
          [10, 26],
          [17, peak + 8],
        ]),
        ACCENT,
      );
    art.part(
      art.mask().polygon([
        [16, 15],
        [14, 19],
        [18, 19],
      ]),
      EXTRA,
    );
    for (const x of [18 - half, 16, 14 + half].slice(0, Math.max(2, o.legs))) {
      art.part(art.mask().line(x, 26, x + (x - 16) / 8, 30, 1.4, 1), BODY);
    }
    eye(art, 13, 23);
    eye(art, 19, 23);
  },
  school(art, o, pose) {
    // Every fish has a place, and each school leaves different places empty. Two fish never touch.
    const places = [
      [25, 3],
      [25, 25],
      [15, 7],
      [15, 14],
      [15, 21],
      [5, 11],
      [5, 18],
      [5, 4],
      [5, 25],
      [15, 28],
    ] as const;
    const count = 7 + (o.wide % 2);
    for (let at = 0; at < count; at++) {
      const [x, y] = places[(at * 3 + o.lift + o.tall) % places.length]!;
      const bob = pose && at % 2 ? 1 : 0;
      art.part(
        art
          .mask()
          .ellipse(x, y + bob, 2, 1.4)
          .line(x - 2, y + bob, x - 4, y - 1 + bob, 1)
          .line(x - 2, y + bob, x - 4, y + 1 + bob, 1),
        at % 3 ? BODY : ACCENT,
      );
    }
    art.part(
      art
        .mask()
        .ellipse(26, 14, 3, 1 + o.legs / 2)
        .line(23, 14, 21, 12, 1)
        .line(23, 14, 21, 16, 1),
      ACCENT,
    );
    eye(art, 27, 14);
  },
  stamps(art, o, pose) {
    const lift = pose ? 1 : 0;
    const [far, low] = [o.lift, o.reach - 4];
    const pieces: [number, number, number, number][] = [
      [13, 13, 14 + o.wide - 4, 13 + o.tall - 2],
      [21, 8, 25, 12],
      [6, 8 - lift, 11, 11 - lift],
      [1, 2 + far - lift, 4, 5 + far - lift],
      [6, 20, 10, 20 + o.legs],
      [13, 21 + low, 17, 24 + low],
      [1, 24, 4, 27],
    ];
    for (const [at, [x0, y0, x1, y1]] of pieces.slice(0, 5 + (o.wide % 3)).entries()) {
      art.part(art.mask().rect(x0, y0, x1, y1), at % 2 ? ACCENT : BODY);
    }
    art.part(
      art.mask().polygon([
        [28, 9],
        [30, 10],
        [28, 11],
      ]),
      EXTRA,
    );
    eye(art, 23, 10);
  },
  beetle(art, o, pose) {
    const y = 19;
    const [rx, ry] = [Math.min(8, o.wide), Math.min(6, o.tall)];
    for (let side = -1; side <= 1; side += 2) {
      for (let leg = 0; leg < 3; leg++) {
        const x = 16 + side * (2 + leg * 3);
        const step = pose && leg === 1 ? -1 : 0;
        art.part(art.mask().line(x, y, x + side * 3, 29 + step, 1), EXTRA);
      }
    }
    art.part(art.mask().ellipse(16, y, rx, ry), BODY);
    art.flat(art.mask().line(16, y - ry + 1, 16, y + ry - 1, 1), INK.outline);
    const head = y - ry - 2;
    art.part(art.mask().ellipse(16, head, 3.4, 2.6), BODY);
    art.part(
      art
        .mask()
        .line(15, head - 2, 12 - pose, head - 6, 1)
        .line(17, head - 2, 20 + pose, head - 6, 1),
      EXTRA,
    );
    eye(art, 14, head);
    eye(art, 18, head);
  },
  jelly(art, o, pose) {
    const top = 5 + Math.min(3, o.lift);
    const [rx, ry] = [o.wide + 1, Math.min(6, o.tall + 1)];
    const bottom = top + ry;
    const bell = art.mask().ellipse(16, bottom, rx, ry);
    bell.fill(0, bottom + 1, 31, 31, () => true, 0);
    art.part(bell, BODY);
    const count = 3 + o.legs;
    for (let at = 0; at < count; at++) {
      const x = 16 - o.wide + (2 * o.wide * at) / (count - 1);
      const part = art.mask();
      const end = Math.min(30, bottom + o.reach + 8);
      for (let y = bottom; y <= end; y++) part.set(round(x + Math.sin((y + at * 2 + pose * 2) * 0.7)), y);
      art.part(part, ACCENT, null);
    }
    eye(art, 13, bottom - 2);
    eye(art, 19, bottom - 2);
  },
  lizard(art, o, pose) {
    const ground = 28;
    const y = ground - 4;
    const long = 5 + Math.round(o.wide / 3);
    art.part(art.mask().curve([16, y], [7, y + 1], [2, y - 3 - pose], 3, 1), BODY);
    for (const [at, x] of [10, 13, 20, 23].entries()) {
      const [out, step] = [at % 2 ? 1 : -1, pose && at % 2 ? -1 : 0];
      art.part(
        art
          .mask()
          .line(x, y, x + out, ground + step, 1.4, 1)
          .line(x + out, ground + step, x + out * 2, ground + step, 1),
        EXTRA,
      );
    }
    art.part(art.mask().ellipse(17, y - 1, long, 2.6), BODY);
    const [hx, hy] = [26, y - 2 - Math.floor(o.lift / 2)];
    art.part(
      art
        .mask()
        .line(21, y - 1, hx, hy, 3)
        .ellipse(hx, hy, 3.6, 2.2),
      BODY,
    );
    if (o.crest !== "none") crest(art, o, 17, y - 4, pose);
    eye(art, hx + 1, hy - 1);
  },
  owl(art, o, pose) {
    const ground = 29;
    const y = 23 - o.tall;
    const wide = 6 + Math.floor(o.wide / 4);
    art.part(
      art
        .mask()
        .line(13, ground - 3, 13, ground, 1)
        .line(19, ground - 3, 19, ground, 1),
      EXTRA,
    );
    art.part(art.mask().ellipse(16, y + 3, wide, o.tall + 4), BODY);
    const head = y - o.tall;
    art.part(
      art
        .mask()
        .line(11, head - 3, 10, head - 7 - pose, 2, 1)
        .line(21, head - 3, 22, head - 7 - pose, 2, 1),
      BODY,
    );
    art.part(art.mask().ellipse(16, head, 6, 5), BODY);
    art.part(art.mask().ellipse(13, head, 2.2, 2.2).ellipse(19, head, 2.2, 2.2), ACCENT);
    eye(art, 13, head + 1);
    eye(art, 19, head + 1);
    art.part(
      art.mask().polygon([
        [15, head + 2],
        [17, head + 2],
        [16, head + 4],
      ]),
      EXTRA,
    );
    art.part(art.mask().ellipse(16 + wide - 2, y + 3, 2, o.tall + 1 - pose), ACCENT);
  },
  book(art, o, pose) {
    const flap = pose ? 2 : 0;
    const top = 8 + Math.floor(o.lift / 2);
    const reach = 9 + Math.floor(o.wide / 3);
    for (const x of [12, 20]) {
      art.part(
        art
          .mask()
          .line(x, top + 11, x - 1 + pose, 29, 1.4, 1)
          .line(x - 1 + pose, 29, x + 1 + pose, 29, 1),
        EXTRA,
      );
    }
    for (const side of [-1, 1]) {
      const lift = side > 0 ? flap : 0;
      art.part(
        art.mask().polygon([
          [16, top + 3],
          [16 + side * reach, top - lift],
          [16 + side * reach, top + 12 - lift],
          [16, top + 15],
        ]),
        side < 0 ? BODY : ACCENT,
      );
    }
    for (const drop of [5, 8, 11]) art.flat(art.mask().line(9, top + drop - 1, 14, top + drop, 1), INK.shade);
    eye(art, 13, top + 3);
    eye(art, 19, top + 3 - Math.floor(flap / 2));
  },
  lantern(art, o, pose) {
    const top = 6 + Math.floor(o.lift / 2);
    art.part(art.mask().curve([12, top + 4], [16, top - 4], [20, top + 4], 1.4, 1), EXTRA);
    art.part(art.mask().rect(11, top + 4, 21, top + 6), EXTRA);
    art.part(art.mask().rect(12, top + 7, 20, top + 18), BODY);
    art.part(art.mask().ellipse(16, top + 13 - pose, 2.2, 3.4), ACCENT);
    art.part(art.mask().rect(11, top + 19, 21, top + 20), EXTRA);
    for (const x of [13, 19]) {
      const out = x < 16 ? -2 : 2;
      art.part(art.mask().line(x, top + 20, x + out + pose, 29, 1.4, 1), EXTRA);
    }
    eye(art, 14, top + 9);
    eye(art, 18, top + 9);
  },
};

function markings(art: Canvas, marking: Marking) {
  if (marking === "plain") return;
  const area: Mask = art.mask();
  if (marking === "spots") {
    for (const [x, y] of [
      [9, 14],
      [14, 11],
      [19, 15],
      [12, 19],
      [17, 21],
      [22, 19],
      [7, 22],
    ] as const)
      area.dot(x, y, 2);
  } else if (marking === "bands") {
    area.fill(0, 0, 31, 31, (x, y) => (x + Math.floor(y / 3)) % 5 === 0);
  } else if (marking === "saddle") area.ellipse(14, 12, 5, 5);
  else if (marking === "belly") area.fill(0, 0, 31, 31, (_, y) => y > 20);
  else if (marking === "mask") area.fill(20, 0, 31, 12, () => true);
  else area.fill(0, 0, 31, 31, (x) => x === 15 || x === 16);
  art.mark(area, ACCENT);
}

/** Draw a creature. Everything added after the discovery stays inside the outline the reader already knows. */
export function drawFauna(outline: Outline, marking: Marking = "plain", pose: Pose = 0): Raster {
  const art = new Canvas(SPRITE, SPRITE);
  DRAW[outline.plan](art, outline, pose);
  markings(art, marking);
  return art;
}

const BODY_WORDS: Record<FaunaPlan, string> = {
  walker: "A sturdy, sure-footed animal",
  bird: "A sharp-eyed bird",
  ray: "A wide, flat glider with a trailing tail",
  fish: "A fish that swims through the air",
  snail: "A snail with a coiled shell",
  serpent: "A long, coiling snake",
  crab: "A crab that holds both claws up",
  hopper: "A springy, crouching animal",
  moth: "A moth with broad wings",
  strider: "A tall, long-legged animal",
  crawler: "A humpbacked crawler",
  house: "A house that walks on two legs",
  chair: "A chair with four bent legs",
  horn: "A brass horn with two feet",
  cloud: "A cloud on legs of lightning",
  loop: "A three-sided loop with a smaller one inside",
  school: "A school of fish that swims through the air",
  stamps: "A bird made of separate scraps of paper",
  beetle: "A round beetle with two feelers",
  jelly: "A floating jellyfish with trailing threads",
  lizard: "A low, long-tailed lizard",
  owl: "An upright owl with tufted ears",
  book: "An open book that walks on two legs",
  lantern: "A lantern on two thin legs",
};
const CREST_WORDS: Record<Outline["crest"], string> = {
  none: "",
  ears: "tall ears",
  horns: "a curved horn",
  antlers: "antlers",
  plume: "a feathery plume",
  sail: "a tall fin on its back",
  lure: "a dangling lure",
};
const TAIL_WORDS: Record<Outline["tail"], string> = {
  none: "",
  tuft: "a tufted tail",
  curl: "a curled tail",
  fan: "a fanned tail",
  fork: "a forked tail",
  paddle: "a flat, paddle-shaped tail",
};
const HAS_CREST: readonly FaunaPlan[] = [
  "walker",
  "bird",
  "serpent",
  "hopper",
  "strider",
  "crawler",
  "lizard",
];
const HAS_TAIL: readonly FaunaPlan[] = ["walker", "bird", "hopper", "strider"];

/** What the shape shows, in words. Says nothing the silhouette does not. */
export function describeOutline(outline: Outline): string {
  const extras = [
    HAS_CREST.includes(outline.plan) ? CREST_WORDS[outline.crest] : "",
    // A hopper's fan is drawn as a tuft, because a fan would reach past the picture.
    HAS_TAIL.includes(outline.plan)
      ? TAIL_WORDS[outline.plan === "hopper" && outline.tail === "fan" ? "tuft" : outline.tail]
      : "",
  ].filter(Boolean);
  return `${BODY_WORDS[outline.plan]}${extras.length ? ` with ${extras.join(" and ")}` : ""}.`;
}
