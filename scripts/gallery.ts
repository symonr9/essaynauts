import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { drawFauna, FAUNA_PLANS, MARKINGS, outlineOf } from "../src/features/worlds/shared/fauna";
import { drawFlora, FLORA_PLANS, growthOf } from "../src/features/worlds/shared/flora";
import { MOTIF_KEYS, motifOf } from "../src/features/worlds/shared/motifs";
import { drawGlobe, FEATURES, makePlanet, planetColors } from "../src/features/worlds/shared/planet";
import { drawTier, random, TIERS } from "../src/features/worlds/shared/random";
import { drawScene } from "../src/features/worlds/shared/scene";
import { makeFauna, makeFlora } from "../src/features/worlds/shared/specimens";
import { enlarge, type Raster, silhouette, toRgba } from "../src/features/worlds/shared/raster";

/** Draw contact sheets for looking at by eye. Run: npx tsx scripts/gallery.ts [folder] */
const folder = process.argv[2] ?? "artifacts/gallery";
const NIGHT = "#15161d";
const DAY = "#f4efe3";

function png(width: number, height: number, rgba: Uint8ClampedArray): Buffer {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    Buffer.from(rgba.buffer, y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
  }
  const chunk = (name: string, body: Buffer) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(name, 4, "latin1");
    body.copy(out, 8);
    out.writeUInt32BE(zlib.crc32(out.subarray(4, body.length + 8)), body.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", zlib.deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export interface Cell {
  raster: Raster;
  palette: readonly string[];
}

/** Lay pictures out in rows on one plain color. */
function sheet(name: string, cells: Cell[], columns: number, by: number, background = NIGHT) {
  const [wide, high] = [cells[0]!.raster.width * by + 8, cells[0]!.raster.height * by + 8];
  const [width, height] = [wide * columns, high * Math.ceil(cells.length / columns)];
  const out = toRgba({ width, height, data: new Uint8Array(width * height).fill(1) }, [background]);
  cells.forEach(({ raster, palette }, at) => {
    const big = enlarge(raster, by);
    const colors = toRgba(big, palette);
    const [left, top] = [(at % columns) * wide + 4, Math.floor(at / columns) * high + 4];
    for (let y = 0; y < big.height; y++) {
      for (let x = 0; x < big.width; x++) {
        const from = (y * big.width + x) * 4;
        if (colors[from + 3]) out.set(colors.subarray(from, from + 4), ((top + y) * width + left + x) * 4);
      }
    }
  });
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `${name}.png`), png(width, height, out));
}

const PLAIN = [
  "#1c1b2b",
  "#8f7fd1",
  "#6656a8",
  "#c3b6f2",
  "#e0a458",
  "#b3763a",
  "#f6cf8f",
  "#12121a",
  "#ffffff",
  "#6fc2b4",
  "#3f8d84",
];
const GREEN = [
  "#14231d",
  "#5fa777",
  "#3d7a5a",
  "#a4d8a0",
  "#e58fa8",
  "#b45f7f",
  "#f7c5cf",
  "#12121a",
  "#ffffff",
  "#f2d06b",
  "#b88f3c",
];

const fauna = FAUNA_PLANS.flatMap((plan) =>
  [1, 2, 3, 4].map((copy) => ({
    raster: drawFauna({ ...outlineOf(`${plan}${copy}`), plan }, MARKINGS[(copy * 2) % MARKINGS.length]),
    palette: PLAIN,
  })),
);
sheet("fauna", fauna, 12, 4);
sheet(
  "fauna-shapes",
  fauna.map((cell) => ({ ...cell, raster: silhouette(cell.raster) })),
  24,
  1,
  DAY,
);
const flora = FLORA_PLANS.flatMap((plan) =>
  [1, 2, 3, 4].map((copy) => ({
    raster: drawFlora({ ...growthOf(random(`${plan}${copy}`, "growth")), plan }),
    palette: GREEN,
  })),
);
sheet("flora", flora, 12, 4);

const details = (title: string) => ({ title, genre: null, description: null, tags: [] });
const worlds = MOTIF_KEYS.flatMap((motif, at) =>
  ([0, 1, 2, 2] as const).map((stage, copy) => {
    const recipe = {
      ...makePlanet(`${motif}${copy > 2 ? "other" : ""}`, details(motifOf(motif).words.split(" ")[0]!)),
    };
    return { raster: drawGlobe(recipe, stage, copy === 3 ? (at % 6) + 1 : 0), palette: planetColors(recipe) };
  }),
);
sheet("planets", worlds, 12, 2);
sheet("planets-small", worlds, 24, 1, DAY);
const features = FEATURES.flatMap((feature, at) =>
  [0, 1].map((copy) => {
    const recipe = { ...makePlanet(`f${at}${copy}`, details("x")), feature };
    return { raster: drawGlobe(recipe, 1), palette: planetColors(recipe) };
  }),
);
sheet("features", features, 10, 2);

const scenes = Array.from({ length: 24 }, (_, at) => {
  const motif = MOTIF_KEYS[(at * 5) % MOTIF_KEYS.length]!;
  const home = makePlanet(`scene${at}`, details(motifOf(motif).words.split(" ")[0]!));
  const near = { motif, influence: null, settled: true, plants: [] };
  // Force each tier in turn. Natural draws are measured by the tests.
  const wanted = TIERS[at % 3]!;
  let seed = 0;
  while (drawTier(`s${at}-${seed}`) !== wanted) seed++;
  const creature = makeFauna(`s${at}-${seed}`, 0, near, outlineOf(`s${at}-${seed}`));
  const plant = makeFlora(`p${at}`, 0, near);
  console.log(
    creature.tier,
    creature.size,
    creature.name,
    "|",
    creature.power ?? creature.habit,
    "|",
    creature.quirk,
  );
  return drawScene(home, (at % 3) as 0 | 1 | 2, at % 2 ? [creature, plant] : [creature]);
});
sheet("scenes", scenes, 4, 3);
