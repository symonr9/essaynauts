import { SPRITE } from "./fauna";
import type { Random } from "./random";
import { ACCENT, BODY, Canvas, EXTRA, INK, type Raster } from "./raster";

export const FLORA_PLANS = [
  "fan",
  "reeds",
  "rosette",
  "bell",
  "caps",
  "tree",
  "column",
  "spiral",
  "raft",
  "arch",
  "lantern",
  "spire",
  "kelp",
  "crystal",
  "thistle",
  "willow",
  "pitcher",
] as const;
export type FloraPlan = (typeof FLORA_PLANS)[number];
export const BLOOMS = ["star", "cup", "tassel", "coin", "bead", "none"] as const;
export type Bloom = (typeof BLOOMS)[number];

/** The shape of a plant. */
export interface Growth {
  v: 1;
  plan: FloraPlan;
  bloom: Bloom;
  /** Leaves, stems or caps, from 2 to 5. */
  count: number;
  height: number;
  /** Which way the plant leans, from -2 to 2. */
  lean: number;
}

/** What a plant's source suggests, and how often to follow it, from 0 to 100. */
export interface Suited {
  plans: readonly FloraPlan[];
  blooms: readonly Bloom[];
  source: number;
}

/** Choose a plant's shape. The plans to avoid are ones this world already has. */
export function growthOf(
  choose: Random,
  avoid: readonly FloraPlan[] = [],
  suited: Suited = { plans: [], blooms: [], source: 0 },
): Growth {
  const open = FLORA_PLANS.filter((plan) => !avoid.includes(plan));
  const all = open.length ? open : FLORA_PLANS;
  const fits = suited.plans.filter((plan) => all.includes(plan));
  const [follows, bloomFollows] = [choose.next() < suited.source / 100, choose.next() < suited.source / 100];
  return {
    v: 1,
    plan: choose.pick(follows && fits.length ? fits : all),
    bloom: choose.pick(bloomFollows && suited.blooms.length ? suited.blooms : BLOOMS),
    count: choose.int(2, 5),
    height: choose.int(17, 24),
    lean: choose.int(-2, 2),
  };
}

type Pose = 0 | 1;

function bloom(art: Canvas, kind: Bloom, x: number, y: number, size = 2.4) {
  if (kind === "none") return;
  const part = art.mask();
  if (kind === "star") part.line(x - size, y, x + size, y, 1.4).line(x, y - size, x, y + size, 1.4);
  else if (kind === "cup")
    part.polygon([
      [x - size, y - 2],
      [x + size, y - 2],
      [x + 1, y + 2],
      [x - 1, y + 2],
    ]);
  else if (kind === "tassel") for (const dx of [-2, 0, 2]) part.line(x, y - 1, x + dx, y + 3, 1);
  else if (kind === "coin") part.ellipse(x, y, size, size);
  else part.ellipse(x, y, 1.3, 1.3);
  art.part(part, ACCENT);
  if (kind === "star" || kind === "coin") art.put(x, y, INK.extra);
}

const roots = (art: Canvas, x: number) =>
  art.part(
    art
      .mask()
      .line(x, 28, x - 3, 30, 1)
      .line(x, 28, x + 3, 30, 1),
    BODY,
  );

const DRAW: Record<FloraPlan, (art: Canvas, g: Growth, pose: Pose) => void> = {
  fan(art, g, pose) {
    const leaves = g.count + 2;
    for (let leaf = 0; leaf < leaves; leaf++) {
      const spread = (leaf / (leaves - 1)) * 2 - 1;
      const tip = [16 + spread * 12 + g.lean, 29 - g.height * (1 - Math.abs(spread) * 0.5) + pose] as const;
      const part = art.mask().curve([16, 28], [16 + spread * 5, 22], [tip[0], tip[1] + 2], 2, 3);
      art.part(part, leaf % 2 ? BODY : [INK.shade, INK.shade, INK.base]);
      bloom(art, g.bloom === "none" ? "none" : "bead", round(tip[0]), round(tip[1]) + 1);
    }
    roots(art, 16);
  },
  reeds(art, g, pose) {
    for (let stem = 0; stem < g.count; stem++) {
      const x = 8 + (stem * 15) / Math.max(1, g.count - 1);
      const top = 30 - g.height + (stem % 2 ? 5 : 0);
      art.part(art.mask().curve([x, 30], [x, 20], [x + g.lean, top], 1.4, 1), BODY);
      const flag = art.mask().polygon([
        [x + g.lean, top],
        [x + g.lean + 6, top + 2 + (pose ? 1 : 0)],
        [x + g.lean, top + 5],
      ]);
      art.part(flag, ACCENT);
    }
  },
  rosette(art, g, pose) {
    const rings = g.count > 3 ? 3 : 2;
    for (let ring = 0; ring < rings; ring++) {
      const leaves = g.count + 1 - ring;
      const size = 12 - ring * 4;
      for (let leaf = 0; leaf < leaves; leaf++) {
        const spread = (leaf / Math.max(1, leaves - 1)) * 2 - 1;
        // The outer leaves lift a little when it moves.
        const lift = pose && !ring ? 1 : 0;
        const tip = [
          16 + spread * size,
          25 - lift - ring * 4 - (1 - Math.abs(spread)) * (g.height / 4),
        ] as const;
        art.part(
          art.mask().line(16, 27 - ring * 2, tip[0], tip[1], 4, 2),
          ring % 2 ? [INK.light, INK.base, INK.light] : BODY,
        );
      }
    }
    const top = 27 - Math.min(20, g.height);
    if (g.bloom !== "none") art.part(art.mask().line(16, 16, 16 + g.lean * 2, top, 1.4, 1), BODY);
    bloom(art, g.bloom, 16 + g.lean * 2, top, 3);
  },
  bell(art, g, pose) {
    const top = 30 - g.height;
    const side = g.lean < 0 ? -1 : 1;
    art.part(art.mask().curve([14, 30], [13, top - 2], [16 + side * 6, top + 3], 2, 1), BODY);
    art.part(
      art.mask().curve([14, 26], [8, 22], [5, 26], 3, 1).curve([14, 24], [20, 19], [24, 24], 3, 1),
      BODY,
    );
    const [x, y] = [16 + side * 6, top + 4];
    art.part(
      art.mask().polygon([
        [x - 2, y],
        [x + 2, y],
        [x + 5, y + 8 + pose],
        [x - 5, y + 8 + pose],
      ]),
      ACCENT,
    );
    art.part(art.mask().ellipse(x, y + 10 + pose, 1, 1), EXTRA);
    if (g.count > 3) bloom(art, g.bloom, 10, top + 9);
    roots(art, 14);
  },
  caps(art, g, pose) {
    const places = [
      [16, 0, 8],
      [7, 9, 5],
      [25, 7, 5],
      [11, 14, 3],
      [21, 15, 3],
    ] as const;
    for (const [x, drop, wide] of places.slice(0, Math.max(2, g.count))) {
      const top = 30 - g.height + drop + 3;
      art.part(art.mask().line(x, top, x, 30, wide > 4 ? 3 : 2), [INK.light, INK.shade, INK.light]);
      const cap = art.mask().ellipse(x, top, wide, wide * 0.65 + (pose ? 0.5 : 0));
      cap.fill(0, top + 2, 31, 31, () => true, 0);
      art.part(cap, ACCENT);
      if (g.bloom !== "none") for (const dot of [-2, 1]) art.put(x + dot, top - 1, INK.extra);
    }
  },
  tree(art, g, pose) {
    const top = 30 - g.height;
    art.part(art.mask().curve([16, 30], [15, 22], [16 + g.lean, top + 6], 4, 2), EXTRA);
    art.part(art.mask().line(16, 29, 11, 31, 2).line(16, 29, 21, 31, 2), EXTRA);
    const crown = art.mask();
    for (let puff = 0; puff < g.count; puff++) {
      const spread = (puff / (g.count - 1)) * 2 - 1;
      crown.ellipse(16 + g.lean + spread * 8, top + 5 + Math.abs(spread) * 3 - pose, 5, 4);
    }
    crown.ellipse(16 + g.lean, top + 4 - pose, 6, 4);
    art.part(crown, BODY);
    for (const [x, y] of [
      [-6, 6],
      [0, 3],
      [6, 6],
    ] as const)
      bloom(art, g.bloom === "none" ? "none" : "bead", 16 + g.lean + x, top + y);
  },
  column(art, g, pose) {
    const top = 30 - g.height;
    art.part(art.mask().line(16, 30, 16, top + 3, 7), BODY);
    for (const side of [-1, 1].slice(0, armsOf(g))) {
      const arm = 20 - side * 2 - (g.lean % 2);
      art.part(
        art
          .mask()
          .line(16 + side * 4, arm, 16 + side * 9, arm, 4)
          .line(16 + side * 9, arm, 16 + side * 9, arm - 6 - pose, 4),
        BODY,
      );
    }
    const ribs = art.mask().line(16, top + 3, 16, 29, 1);
    art.flat(ribs, INK.shade);
    bloom(art, g.bloom === "none" ? "star" : g.bloom, 16, top, 2);
  },
  spiral(art, g, pose) {
    const stems = Math.max(1, g.count - 2);
    for (let stem = 0; stem < stems; stem++) {
      const x = 11 + stem * 7;
      const top = 33 - g.height + stem * 5;
      const part = art.mask().curve([x + 2, 30], [x - 5, 22], [x - 2, top + 4], 2.4, 2);
      for (let turn = 0; turn < 26; turn++) {
        const angle = Math.PI - turn * 0.34 + (pose ? 0.2 : 0);
        const radius = 5 * (1 - turn / 30);
        part.dot(x + 3 + Math.cos(angle) * radius, top + 4 - Math.sin(angle) * radius, 2);
      }
      art.part(part, stem % 2 ? ACCENT : BODY);
      bloom(art, "bead", x + 3, top + 4);
    }
    roots(art, 13);
  },
  raft(art, g, pose) {
    art.part(art.mask().ellipse(16, 23, 9 + (g.height % 5), 3 + (g.count % 2)), BODY);
    const notch = art.mask().polygon([
      [16, 23],
      [27, 19],
      [29, 23],
    ]);
    art.flat(notch, INK.shade);
    for (const x of [8, 16, 24].slice(0, g.count))
      art.part(art.mask().line(x, 27, x + (pose ? 1 : 0), 30, 1), EXTRA);
    const top = 25 - Math.min(16, g.height - 6);
    art.part(art.mask().line(14, 21, 14 + g.lean, top + 3, 2, 1), BODY);
    bloom(art, g.bloom === "none" ? "cup" : g.bloom, 14 + g.lean, top + 1, 4);
  },
  arch(art, g, pose) {
    const top = 32 - g.height;
    art.part(
      art
        .mask()
        .curve([5, 30], [4, top - 8], [16, top], 2, 2)
        .curve([16, top], [28, top - 6], [27, 30], 2, 2),
      BODY,
    );
    for (let hang = 0; hang < g.count; hang++) {
      const x = 9 + (hang * 14) / Math.max(1, g.count - 1);
      const from = top + 1 + Math.abs(x - 16) * 0.2;
      const long = 4 + ((hang * 3 + g.height) % 5) + pose;
      art.part(art.mask().line(x, from, x, from + long, 1), BODY);
      bloom(art, g.bloom === "none" ? "bead" : g.bloom, round(x), round(from + long) + 2, 1.6);
    }
  },
  lantern(art, g, pose) {
    const top = 30 - g.height;
    art.part(art.mask().line(16, 30, 16, top + 4, 2, 1), BODY);
    for (const side of [-1, 1]) {
      const y = top + 8 + (side > 0 ? g.count : 0);
      art.part(art.mask().curve([16, y], [16 + side * 4, y - 4], [16 + side * 8, y], 1.4, 1), BODY);
      art.part(art.mask().ellipse(16 + side * 8, y + 4 + pose, 2.6, 3.2), ACCENT);
      art.put(16 + side * 8, y + 4 + pose, INK.extra);
    }
    art.part(art.mask().ellipse(16, top + 3, 3, 3.6), ACCENT);
    art.put(16, top + 3, INK.extra);
    art.part(art.mask().line(16, 28, 10, 25, 3, 1).line(16, 28, 22, 25, 3, 1), BODY);
  },
  spire(art, g, pose) {
    const top = 30 - g.height;
    const tiers = g.count + 1;
    art.part(art.mask().line(16, 31, 16, 24, 3), EXTRA);
    for (let tier = 0; tier < tiers; tier++) {
      const y = 27 - ((27 - top - 3) * tier) / tiers;
      const wide = 10 * (1 - tier / (tiers + 1));
      const high = (27 - top) / tiers + 2;
      art.part(
        art.mask().polygon([
          [16 - wide, y],
          [16 + g.lean * (tier / tiers), y - high - (tier === tiers - 1 ? pose : 0)],
          [16 + wide, y],
        ]),
        BODY,
      );
    }
    bloom(art, g.bloom === "none" ? "none" : "bead", 16 + g.lean, top - 1);
  },
  kelp(art, g, pose) {
    const strands = Math.max(2, g.count - 1);
    for (let strand = 0; strand < strands; strand++) {
      const x = 9 + (strand * 14) / Math.max(1, strands - 1);
      const top = 31 - g.height + (strand % 2) * 3;
      const part = art.mask();
      for (let y = 30; y >= top; y--) {
        part.dot(x + Math.sin((y + strand * 3 + pose * 2) * 0.5) * 2 + (g.lean * (30 - y)) / 20, y, 2);
      }
      art.part(part, strand % 2 ? ACCENT : BODY);
      if (g.bloom !== "none") art.part(art.mask().ellipse(round(x) + 2, top + 5, 1.4, 1.4), EXTRA);
    }
  },
  crystal(art, g, pose) {
    const points = Math.min(5, g.count + 1);
    for (let at = 0; at < points; at++) {
      const spread = (at / (points - 1)) * 2 - 1;
      const x = 16 + spread * 8;
      const high = g.height - Math.abs(spread) * 8 - (at % 2) * 2;
      const [tx, ty] = [x + spread * 4 + g.lean, 30 - high];
      art.part(
        art.mask().polygon([
          [x - 2.5, 30],
          [x + 2.5, 30],
          [tx + 1.5, ty + 3],
          [tx, ty],
          [tx - 1.5, ty + 3],
        ]),
        at % 2 ? ACCENT : BODY,
      );
    }
    const middle = Math.floor(points / 2);
    const spread = (middle / (points - 1)) * 2 - 1;
    const glint = [
      round(16 + spread * 12 + g.lean),
      round(30 - (g.height - Math.abs(spread) * 8)) + 3 + pose * 2,
    ];
    art.put(glint[0]!, glint[1]!, INK.extra);
    art.put(glint[0]!, glint[1]! + 1, INK.extra);
    if (g.bloom !== "none") bloom(art, "bead", 8, 28);
  },
  thistle(art, g, pose) {
    const heads = Math.min(3, Math.max(1, g.count - 2));
    art.part(art.mask().line(16, 29, 6, 25, 2, 1).line(16, 29, 26, 25, 2, 1), BODY);
    for (let at = 0; at < heads; at++) {
      const offset = at - (heads - 1) / 2;
      const [x, y] = [16 + offset * 9 + g.lean, 34 - g.height + Math.abs(offset) * 4];
      art.part(art.mask().line(16, 30, x, y + 3, 2, 1), BODY);
      const spikes = art.mask();
      for (let spike = 0; spike < 5; spike++) {
        const angle = -Math.PI * (0.15 + spike * 0.175);
        spikes.line(x, y, x + Math.cos(angle) * 5, y + Math.sin(angle) * (4 + pose), 1);
      }
      art.part(spikes, ACCENT);
      art.part(art.mask().ellipse(x, y + 2, 3, 2.6), BODY);
    }
  },
  willow(art, g, pose) {
    const top = 31 - g.height;
    art.part(art.mask().curve([16, 31], [15, 24], [16 + g.lean, top + 4], 3, 2), EXTRA);
    const strands = g.count + 3;
    for (let at = 0; at < strands; at++) {
      const x = 16 + g.lean - 9 + (at * 18) / (strands - 1);
      const long = 8 + ((at * 5 + g.height) % 6);
      const out = x < 16 + g.lean ? -1 : 1;
      art.part(
        art
          .mask()
          .curve([x, top + 5], [x + pose, top + 5 + long / 2], [x + out * (1 + pose), top + 5 + long], 1, 1),
        BODY,
      );
      if (g.bloom !== "none" && at % 2) art.put(x + out * (1 + pose), top + 6 + long, INK.accent);
    }
    art.part(art.mask().ellipse(16 + g.lean, top + 4, 9, 3.4), BODY);
  },
  pitcher(art, g, pose) {
    const top = 31 - Math.min(g.height, 22);
    art.part(art.mask().line(16, 31, 16, 26, 2).line(16, 29, 8, 26, 2, 1).line(16, 29, 24, 26, 2, 1), BODY);
    art.part(
      art
        .mask()
        .polygon([
          [11, top + 4],
          [21, top + 4],
          [20, 26],
          [12, 26],
        ])
        .ellipse(16, 25, 4.5, 2.4),
      ACCENT,
    );
    art.flat(art.mask().ellipse(16, top + 4, 4, 1), INK.accentShade);
    art.part(
      art.mask().polygon([
        [13, top + 2 - pose],
        [22, top - 1 - pose],
        [21, top + 2],
      ]),
      BODY,
    );
    if (g.bloom !== "none") bloom(art, "bead", 16, top + 10 + (g.count % 3) * 3);
  },
};
const round = Math.round;
const armsOf = ({ count }: Growth) => (count > 2 ? 2 : 1);

export function drawFlora(growth: Growth, pose: Pose = 0): Raster {
  const art = new Canvas(SPRITE, SPRITE);
  DRAW[growth.plan](art, growth, pose);
  return art;
}

const PLAN_WORDS: Record<FloraPlan, string> = {
  fan: "A fan of broad leaves",
  reeds: "Tall reeds with tips like little flags",
  rosette: "A low rosette of layered leaves",
  bell: "A curved stem with a hanging, bell-shaped flower",
  caps: "A cluster of mushrooms",
  tree: "A tree with a rounded crown",
  column: "A ribbed cactus with raised arms",
  spiral: "Fern-like fronds curled into tight coils",
  raft: "A floating lily pad with one tall flower",
  arch: "A vine that has grown into an arch",
  lantern: "A stalk hung with glowing pods",
  spire: "A pointed plant that grows in tiers",
  kelp: "Long strands of kelp that never stop swaying",
  crystal: "A cluster of pointed crystals",
  thistle: "A thistle with spiky heads",
  willow: "A willow with trailing branches",
  pitcher: "A pitcher-shaped plant with a lid",
};
export const describeGrowth = (growth: Growth): string =>
  growth.plan === "column" && armsOf(growth) === 1
    ? "A ribbed cactus with one raised arm."
    : `${PLAN_WORDS[growth.plan]}.`;
/** Parts a plant can be said to have. A cluster of caps has no leaves to close. */
export const hasLeaves = ({ plan }: Growth) =>
  !["column", "caps", "lantern", "reeds", "spire", "kelp", "crystal"].includes(plan);
/** Some plants always show a flower. Others only do when they were given a bloom. */
export const hasFlowers = ({ plan, bloom }: Growth) =>
  ["bell", "column", "raft", "arch", "thistle"].includes(plan) ||
  (["fan", "rosette", "tree", "willow"].includes(plan) && bloom !== "none");
export const hasSeeds = ({ plan }: Growth) => !["caps", "spiral", "kelp", "crystal"].includes(plan);
