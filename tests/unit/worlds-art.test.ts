import { createHash } from "node:crypto";
import {
  DETACHED,
  drawFauna,
  FAUNA_PLANS,
  MARKINGS,
  type Outline,
  outlineOf,
  shapeFrom,
  SPRITE,
  STRANGE,
} from "@/features/worlds/shared/fauna";
import { BLOOMS, drawFlora, FLORA_PLANS, type Growth } from "@/features/worlds/shared/flora";
import { landmark, WONDERS } from "@/features/worlds/shared/landmarks";
import {
  CHANGES,
  MOTIF_KEYS,
  motifOf,
  readCues,
  readPlot,
  readThemes,
} from "@/features/worlds/shared/motifs";
import {
  describePlanet,
  drawGlobe,
  FEATURES,
  hasStructure,
  makePlanet,
  moonsFor,
  planetColors,
  planetRecipe,
  type PlanetRecipe,
  tierOfFeature,
  withLandmark,
} from "@/features/worlds/shared/planet";
import { drawTier, random, tierOf } from "@/features/worlds/shared/random";
import { Canvas, enlarge, INK, type Raster, silhouette, toRgba } from "@/features/worlds/shared/raster";
import { drawScene, nowhere } from "@/features/worlds/shared/scene";
import {
  drawSpecimen,
  makeFauna,
  makeFlora,
  shapeKey,
  signatureOf,
  specimenRecipe,
} from "@/features/worlds/shared/specimens";
import { BALANCED, oddsOf, readTuning, tint } from "@/features/worlds/shared/tuning";

const details = (title: string, more: object = {}) => ({
  title,
  genre: null,
  description: null,
  tags: [] as string[],
  ...more,
});
const home = { motif: "tide" as const, influence: null, settled: true, plants: [] };
const digest = (raster: Raster) => createHash("sha256").update(raster.data).digest("hex").slice(0, 12);
const spread = (low: number, high: number) => Array.from({ length: high - low + 1 }, (_, at) => low + at);

/** Separate clusters of drawn pixels. Corners touching count as joined. */
function pieces({ width, height, data }: Raster): number[] {
  const seen = new Uint8Array(data.length);
  const sizes: number[] = [];
  for (let start = 0; start < data.length; start++) {
    if (!data[start] || seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    for (let at = 0; at < queue.length; at++) {
      const [x, y] = [queue[at]! % width, Math.floor(queue[at]! / width)];
      for (const dx of [-1, 0, 1]) {
        for (const dy of [-1, 0, 1]) {
          const [nx, ny] = [x + dx, y + dy];
          const next = ny * width + nx;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || !data[next] || seen[next]) continue;
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    sizes.push(queue.length);
  }
  return sizes;
}

/** The rules every specimen follows. Returns what is wrong, so a test can also prove that faults are caught. */
function faults(raster: Raster, rgba: Uint8ClampedArray, scale = 1): string[] {
  const wrong: string[] = [];
  if (raster.width !== SPRITE || raster.height !== SPRITE) wrong.push("size");
  if (raster.data.filter(Boolean).length < 60) wrong.push("empty");
  if (raster.data.filter(Boolean).length > 700) wrong.push("background");
  const wide = SPRITE * scale;
  for (let at = 0; at < rgba.length; at += 4) {
    const x = Math.floor(((at / 4) % wide) / scale);
    const y = Math.floor(at / 4 / wide / scale);
    const ink = raster.data[y * SPRITE + x];
    if (rgba[at + 3] !== (ink ? 255 : 0)) return [...wrong, `alpha at ${x},${y}`];
  }
  return wrong;
}

describe("BW-20 pixels", () => {
  const COLORS = Array.from({ length: 11 }, (_, at) => `#${(at + 1).toString(16).repeat(6)}`);

  it("enlarges one pixel into exactly one block", () => {
    for (const [x, y] of [
      [3, 5],
      [0, 0],
      [31, 0],
      [0, 31],
      [31, 31],
    ] as const) {
      const grid = new Canvas(SPRITE, SPRITE);
      grid.put(x, y, 1);
      const big = enlarge(grid, 8);
      const on = [...big.data.entries()]
        .filter(([, ink]) => ink)
        .map(([at]) => [at % 256, Math.floor(at / 256)]);
      expect(on).toHaveLength(64);
      expect([Math.min(...on.map(([left]) => left!)), Math.max(...on.map(([left]) => left!))]).toEqual([
        x * 8,
        x * 8 + 7,
      ]);
      expect([Math.min(...on.map(([, top]) => top!)), Math.max(...on.map(([, top]) => top!))]).toEqual([
        y * 8,
        y * 8 + 7,
      ]);
    }
  });

  it("draws every creature whole, hard-edged and clear around it, in both poses", () => {
    for (const plan of FAUNA_PLANS) {
      for (const copy of spread(1, 40)) {
        const outline: Outline = { ...outlineOf(`${plan}/${copy}`), plan };
        for (const pose of [0, 1] as const) {
          const raster = drawFauna(outline, MARKINGS[copy % MARKINGS.length], pose);
          expect({ plan, copy, pose, wrong: faults(raster, toRgba(raster, COLORS)) }).toMatchObject({
            wrong: [],
          });
          const parts = pieces(raster);
          // Declared gaps are part of the animal. Anything else in two pieces lost a limb.
          if (DETACHED.includes(plan)) expect(parts.length).toBeGreaterThan(plan === "school" ? 7 : 1);
          else expect({ plan, copy, pose, parts: parts.length }).toMatchObject({ parts: 1 });
        }
      }
    }
  });

  it("draws every plant hard-edged and clear around it, in both poses", () => {
    for (const plan of FLORA_PLANS) {
      for (const bloom of BLOOMS) {
        for (const count of spread(2, 5)) {
          const growth: Growth = { v: 1, plan, bloom, count, height: 17 + count, lean: count - 3 };
          for (const pose of [0, 1] as const) {
            const raster = drawFlora(growth, pose);
            expect({ growth, wrong: faults(raster, toRgba(raster, COLORS)) }).toMatchObject({ wrong: [] });
          }
        }
      }
    }
  });

  it("paints the exact color of each ink and changes every sprite between poses", () => {
    const one = new Canvas(1, 1);
    one.put(0, 0, 1);
    expect([...toRgba(one, ["#123456"])]).toEqual([0x12, 0x34, 0x56, 255]);
    for (const plan of FLORA_PLANS) {
      const growth: Growth = { v: 1, plan, bloom: "cup", count: 3, height: 20, lean: 1 };
      expect({ plan, same: digest(drawFlora(growth, 0)) === digest(drawFlora(growth, 1)) }).toEqual({
        plan,
        same: false,
      });
    }
    for (const plan of FAUNA_PLANS) {
      const outline: Outline = { ...outlineOf("gesture"), plan };
      const same = digest(drawFauna(outline, "plain", 0)) === digest(drawFauna(outline, "plain", 1));
      expect({ plan, same }).toEqual({ plan, same: false });
    }
  });

  it("catches a shift, a soft edge, a filled background and a missing part", () => {
    const outline: Outline = { ...outlineOf("reference"), plan: "walker", crest: "antlers" };
    const good = drawFauna(outline);
    const rgba = toRgba(good, COLORS);
    expect(faults(good, rgba)).toEqual([]);
    const shifted = { ...good, width: 32, height: 32, data: new Uint8Array(good.data) };
    shifted.data.copyWithin(1, 0);
    expect(digest(shifted)).not.toBe(digest(good));
    expect(faults(good, toRgba(shifted, COLORS))).not.toEqual([]);
    const soft = new Uint8ClampedArray(rgba);
    soft[soft.findIndex((_, at) => at % 4 === 3 && soft[at] === 255)] = 128;
    expect(faults(good, soft)).not.toEqual([]);
    const filled = { width: 32, height: 32, data: good.data.map((ink) => ink || 2) };
    expect(faults(filled, toRgba(filled, COLORS))).toContain("background");
    const blurred = toRgba(enlarge(good, 2), COLORS);
    expect(faults(good, blurred, 2)).toEqual([]);
    blurred[blurred.findIndex((value, at) => at % 4 === 3 && value === 0)] = 90;
    expect(faults(good, blurred, 2)).not.toEqual([]);
    // Antlers are part of the promised outline, so a drawing without them is a different animal.
    expect(shapeKey(drawFauna({ ...outline, crest: "none" }))).not.toBe(shapeKey(good));
  });

  it("keeps drawing version 1 exactly as saved worlds expect", () => {
    const samples = {
      fauna: FAUNA_PLANS.map((plan) => digest(drawFauna({ ...outlineOf("pinned"), plan }, "spots"))),
      flora: FLORA_PLANS.map((plan) =>
        digest(drawFlora({ v: 1, plan, bloom: "cup", count: 4, height: 20, lean: 1 })),
      ),
      globes: MOTIF_KEYS.map((motif, at) =>
        digest(
          drawGlobe(
            {
              ...makePlanet("pinned", details("")),
              motif,
              feature: FEATURES[at % FEATURES.length]!,
              change: CHANGES[at % 5]!,
            },
            2,
            at % 7,
          ),
        ),
      ),
      outline: outlineOf("pinned"),
    };
    // A changed drawing needs a new recipe version. Update this only for art that no library holds yet.
    expect(samples).toMatchSnapshot();
  });
});

describe("BW-11, BW-12 and BW-15 planets", () => {
  it("reads places and objects from what the reader recorded, most deliberate first", () => {
    expect(readCues(details("The Light Argument"))).toEqual([]);
    expect(readCues(details("The Lighthouse Keeper"))[0]).toMatchObject({ motif: "beacon", from: "title" });
    const cues = readCues(
      details("The Bell", {
        description: "Two towns share an orchard. The orchard is dying.",
        tags: ["winter"],
      }),
    );
    expect(cues.map((cue) => [cue.motif, cue.from])).toEqual([
      ["orchard", "description"],
      ["city", "description"],
      ["winter", "tags"],
      ["bell", "title"],
    ]);
  });

  it("gives two readers different worlds around the same landmark", () => {
    const book = details("The Orchard Below High Water");
    const worlds = spread(1, 30).map((reader) => makePlanet(`reader ${reader}`, book));
    expect(new Set(worlds.map((world) => world.motif))).toEqual(new Set(["orchard"]));
    const shapes = worlds.map((world) => shapeKey(silhouette(drawGlobe(world, 0))));
    expect(new Set(shapes).size).toBeGreaterThan(20);
    const other = makePlanet("reader 1", details("A Winter Crossing"));
    expect(other.motif).toBe("winter");
    expect(makePlanet("reader 1", book)).toEqual(worlds[0]);
  });

  it("follows the plot: its weather, its land, what changes, and a second place far off", () => {
    const dune = details("Dune", {
      description:
        "Set on the desert planet Arrakis, Dune is the story of the heir to a noble family. Coveted across the known universe, the spice is a prize worth killing for.",
    });
    expect(readPlot(dune)).toMatchObject({ climate: "dune", terrain: "belts" });
    const worlds = spread(1, 20).map((reader) => makePlanet(`reader ${reader}`, dune));
    for (const world of worlds) {
      expect(world).toMatchObject({ motif: "desert", climate: "dune", terrain: "belts" });
      expect(world.far).toEqual({ motif: "ember", word: "heir", from: "description" });
      expect(planetRecipe.parse(JSON.parse(JSON.stringify(world)))).toEqual(world);
      // The far place is drawn, not only described, with or without a landmark.
      for (const built of [world, { ...world, tier: "rare" as const, structure: true }]) {
        const alone = { ...built, far: undefined };
        expect(drawGlobe(built, 0).data).not.toEqual(drawGlobe(alone, 0).data);
      }
    }
    expect(describePlanet({ ...worlds[0]!, tier: "rare", structure: true }, 0)).toMatchObject({
      landscape: expect.stringContaining("with a broken gate that still stands far off"),
      why: "Imagined from the words “desert” and “heir” in the description.",
    });
    expect(describePlanet({ ...worlds[0]!, tier: "common" }, 0).landscape).toBe(
      "A dune field that moves at night covers most of it.",
    );
    const winter = details("X", { description: "An envoy crosses the ice to a frozen kingdom of snow." });
    expect(makePlanet("reader 1", winter)).toMatchObject({
      motif: "winter",
      climate: "frost",
      terrain: "cap",
    });
  });

  it("does not mistake praise on a cover for the plot", () => {
    const praised = details("X", {
      description:
        "The #1 New York Times bestseller. A story of two years in a lighthouse. Winner of the Orchard Book Award.",
    });
    expect(readCues(praised)[0]).toMatchObject({ motif: "beacon", word: "lighthouse" });
    expect(readCues(praised).map((cue) => cue.motif)).not.toContain("orchard");
  });

  it("says when nothing in the book shaped a world, and never claims a plot", () => {
    const sparse = makePlanet("sparse", details("9781234567897"));
    expect(sparse.cue).toBeNull();
    expect(describePlanet(sparse, 0).why).toMatch(/^Imagined freely/);
    expect(describePlanet(makePlanet("x", details("Winter")), 0).why).toBe(
      "Imagined from the word “winter” in the title.",
    );
  });

  it("shows each landmark above the rim and both reading steps, even at map size", () => {
    for (const motif of MOTIF_KEYS) {
      for (const change of motifOf(motif).changes) {
        const recipe: PlanetRecipe = {
          ...makePlanet(`${motif}${change}`, details("")),
          motif,
          change,
          feature: "mist",
          tier: "rare",
          structure: true,
        };
        const views = ([0, 1, 2] as const).map((stage) => drawGlobe(recipe, stage));
        const above = (raster: Raster) => raster.data.subarray(0, 80 * 22).filter(Boolean).length;
        expect({ motif, above: above(views[0]!) > 25 }).toEqual({ motif, above: true });
        const changed = (a: Raster, b: Raster) => a.data.filter((ink, at) => ink !== b.data[at]).length;
        expect({
          motif,
          change,
          first: changed(views[0]!, views[1]!) > 12,
          last: changed(views[1]!, views[2]!) > 25,
        }).toEqual({
          motif,
          change,
          first: true,
          last: true,
        });
        // The landmark itself stays as it was.
        expect(landmark(motif).data.filter(Boolean).length).toBeGreaterThan(80);
        const sky = views[0]!.data.subarray(0, 80 * 16);
        for (const later of [views[1]!, views[2]!]) {
          const lost = sky.filter((ink, at) => ink && later.data[at] !== ink).length;
          expect({ motif, change, lost }).toEqual({ motif, change, lost: 0 });
        }
        const texts = ([0, 1, 2] as const).map((stage) => describePlanet(recipe, stage));
        expect(new Set(texts.map((text) => text.change)).size).toBe(3);
        expect(new Set(texts.map((text) => text.landscape)).size).toBe(1);
      }
    }
  });

  it("never lets scenery hide a remarkable feature", () => {
    for (const change of CHANGES) {
      for (const feature of FEATURES) {
        // Mist and lakes both lie on the ground, so anything that covers one hides the difference.
        const other = feature === "mist" ? "lakes" : "mist";
        for (const stage of [0, 1, 2] as const) {
          const recipe: PlanetRecipe = { ...makePlanet("feature", details("Sea")), change };
          const [plain, special] = [
            drawGlobe({ ...recipe, feature: other }, stage),
            drawGlobe({ ...recipe, feature }, stage),
          ];
          const seen = plain.data.filter((ink, at) => ink !== special.data[at]).length;
          expect({ change, feature, stage, seen: seen > 8 }).toEqual({ change, feature, stage, seen: true });
        }
      }
    }
  });

  it("keeps landmarks off Common worlds and puts them on only some rarer ones", () => {
    const worlds = spread(1, 4000).map((at) =>
      makePlanet(`built ${at}`, details("The Lighthouse"), { ...BALANCED, planetLuck: 4 }),
    );
    const share = (tier: string) => {
      const some = worlds.filter((world) => world.tier === tier);
      return some.filter(hasStructure).length / some.length;
    };
    expect(share("common")).toBe(0);
    expect(share("rare")).toBeGreaterThan(0.25);
    expect(share("rare")).toBeLessThan(0.45);
    expect(share("mythical")).toBeGreaterThan(0.45);
    expect(share("mythical")).toBeLessThan(0.75);
    // A world saved before the rule keeps its landmark only if it is rarer than Common.
    const saved = { ...worlds[0]! };
    delete saved.structure;
    expect(hasStructure({ ...saved, tier: "common" })).toBe(false);
    expect(hasStructure({ ...saved, tier: "rare" })).toBe(true);
    // Its landmark is gone from the picture, and natural ground breaks the rim instead.
    const common = { ...saved, tier: "common" as const };
    const built = { ...saved, tier: "rare" as const, structure: true };
    expect(drawGlobe(common, 0).data).not.toEqual(drawGlobe(built, 0).data);
    expect(
      drawGlobe(common, 0)
        .data.subarray(0, 80 * 24)
        .filter(Boolean).length,
    ).toBeGreaterThan(0);
  });

  it("takes its features and weather from the work as often as the reader asks", () => {
    const sea = details("X", { description: "An island in the sea, waves on every shore." });
    const worlds = (source: number) =>
      spread(1, 600).map((at) => makePlanet(`sea ${at}`, sea, { ...BALANCED, source }));
    const suited = (source: number) =>
      worlds(source).filter(
        (world) => world.tier !== "common" || ["reefs", "mist", "storm"].includes(world.feature),
      ).length;
    expect(suited(100)).toBe(600);
    expect(suited(0)).toBeLessThan(suited(100) * 0.6);
  });

  it("BW-02: counts one moon for every 250 pages and six at most", () => {
    expect([null, 1, 250, 251, 1500, 1501].map(moonsFor)).toEqual([0, 1, 1, 2, 6, 6]);
    const recipe = makePlanet("moons", details("Sea"));
    const count = (moons: number) => drawGlobe(recipe, 0, moons).data.filter((ink) => ink === 14).length;
    const steps = spread(0, 6).map(count);
    expect(steps.every((value, at) => !at || value > steps[at - 1]!)).toBe(true);
  });

  it("adds what the reader chose to the picture and the words", () => {
    const recipe = makePlanet("choice", details("Sea"));
    const [plain, chosen] = [drawGlobe(recipe, 1), drawGlobe(recipe, 1, 0, "letter")];
    expect(plain.data).not.toEqual(chosen.data);
    expect(describePlanet(recipe, 1, "letter").influence).toMatch(/post tower/);
    expect(describePlanet(recipe, 1).influence).toBeNull();
  });
});

describe("BW-13 rarity", () => {
  it("maps every number to its tier", () => {
    const counts = { common: 0, rare: 0, mythical: 0 };
    for (const draw of spread(0, 99)) counts[tierOf(draw)]++;
    expect(counts).toEqual({ common: 78, rare: 20, mythical: 2 });
    expect([77, 78, 97, 98].map(tierOf)).toEqual(["common", "rare", "rare", "mythical"]);
  });

  it("draws 78, 20 and 2 in a hundred for planets, plants and creatures", () => {
    const size = 20_000;
    for (const kind of ["planet", "flora", "fauna"]) {
      const counts = { common: 0, rare: 0, mythical: 0 };
      for (let at = 0; at < size; at++) counts[drawTier(`${kind}:${at}`)]++;
      // About four standard deviations either way.
      expect(Math.abs(counts.common / size - 0.78)).toBeLessThan(0.012);
      expect(Math.abs(counts.rare / size - 0.2)).toBeLessThan(0.012);
      expect(Math.abs(counts.mythical / size - 0.02)).toBeLessThan(0.004);
    }
  });

  it("cannot be guessed from the body of a creature", () => {
    const common: Record<string, number[]> = {};
    for (let at = 0; at < 20_000; at++) {
      (common[outlineOf(`hidden ${at}`).plan] ??= []).push(drawTier(`hidden ${at}`) === "common" ? 1 : 0);
    }
    expect(Object.keys(common)).toHaveLength(FAUNA_PLANS.length);
    for (const [plan, draws] of Object.entries(common)) {
      const share = draws.reduce((sum, one) => sum + one, 0) / draws.length;
      expect({ plan, near: Math.abs(share - 0.78) < 0.06 }).toEqual({ plan, near: true });
    }
  });

  it("only says what a plant has the parts to do", () => {
    for (let at = 0; at < 600; at++) {
      const { growth, habit, quirk, moisture, shape } = makeFlora(`words ${at}`, 0, home);
      const text = [habit, quirk, moisture].join(" ");
      if (growth.plan === "caps" || growth.plan === "column") expect(text).not.toMatch(/\bleaf|\bleaves/);
      if (growth.plan === "column" && growth.count < 3) expect(shape).toMatch(/one raised arm/);
      expect(text).not.toMatch(/\ba [aeiou]/);
    }
  });

  it("keeps the tier whatever else is tried, and gives each tier what it promises", () => {
    for (let at = 0; at < 400; at++) {
      const seed = `tier ${at}`;
      const tier = drawTier(seed);
      for (const attempt of [0, 3, 40]) {
        for (const recipe of [
          makeFauna(seed, attempt, home, outlineOf(seed)),
          makeFlora(seed, attempt, home),
        ]) {
          expect(recipe.tier).toBe(tier);
          expect([recipe.adaptation !== null, recipe.wonder !== null]).toEqual([
            tier === "rare",
            tier === "mythical",
          ]);
          expect(recipe.power === null).toBe(tier === "common");
          expect(specimenRecipe.safeParse(recipe).error).toBeUndefined();
        }
      }
    }
  });
});

describe("BW-14 and BW-21 identity", () => {
  it("keeps the body it is given in every design", () => {
    const outline = outlineOf("promise");
    const promised = shapeKey(drawFauna(outline));
    for (const attempt of [0, 1, 9]) {
      const recipe = makeFauna("promise", attempt, { ...home, motif: "bell" }, outline);
      expect(shapeKey(drawSpecimen(recipe))).toBe(promised);
    }
    expect(outline).not.toHaveProperty("tier");
  });

  it("reaches every body, including those no animal has", () => {
    const plans = new Set(spread(1, 800).map((at) => outlineOf(`s${at}`).plan));
    expect(plans).toEqual(new Set(FAUNA_PLANS));
    expect(STRANGE).toHaveLength(9);
  });

  it("treats a new name, a new color or a mirror image as the same species", () => {
    const recipe = makeFauna("twin", 0, home, outlineOf("twin"));
    const copy = { ...recipe, name: "Other Name", colors: [...recipe.colors].reverse() };
    expect(signatureOf(copy)).toBe(signatureOf(recipe));
    const art = drawFauna(recipe.outline);
    const mirrored = new Canvas(SPRITE, SPRITE);
    for (let y = 0; y < SPRITE; y++) {
      for (let x = 0; x < SPRITE; x++) mirrored.put(SPRITE - 1 - x, y, art.data[y * SPRITE + x]!);
    }
    expect(shapeKey(mirrored)).toBe(shapeKey(art));
    expect(signatureOf({ ...recipe, marking: recipe.marking === "seam" ? "spots" : "seam" })).not.toBe(
      signatureOf(recipe),
    );
  });

  it("keeps separate choices separate", () => {
    const first = random("seed", "clouds").next();
    random("seed", "mountains").next();
    expect(random("seed", "clouds").next()).toBe(first);
    expect(random("seed", "mountains").next()).not.toBe(first);
  });
});

describe("BW-17 scenes", () => {
  it("shows each wonder and adaptation around a resident", () => {
    const world = makePlanet("scene", details("Sea"));
    const recipe = makeFauna("scene", 0, home, outlineOf("scene"));
    const plain = drawScene(world, 1, [{ ...recipe, adaptation: null, wonder: null }]);
    expect(Math.max(...plain.raster.data)).toBeLessThanOrEqual(plain.palette.length);
    expect(plain.raster.data.every(Boolean)).toBe(true);
    const others = [
      ...WONDERS.map((wonder) => ({ ...recipe, wonder, adaptation: null })),
      ...(["glow", "mirror", "float", "trail", "carry"] as const).map((adaptation) => ({
        ...recipe,
        wonder: null,
        adaptation,
      })),
    ].map((variant) => digest(drawScene(world, 1, [variant]).raster));
    expect(new Set([digest(plain.raster), ...others]).size).toBe(WONDERS.length + 6);
    expect(drawScene(nowhere("star", "x"), 0, [recipe]).raster.data.every(Boolean)).toBe(true);
    expect(planetColors(world)).toHaveLength(18);
    expect(INK.extraShade).toBe(11);
  });
});

describe("BW-28 the reader's taste", () => {
  const rich = details("The Keeper", {
    description: "A lighthouse in the snow, a clock without hands, a desert road and a broken bell.",
  });

  it("changes nothing in the middle", () => {
    for (const at of spread(1, 60)) {
      const seed = `middle ${at}`;
      expect(makePlanet(seed, rich, BALANCED)).toEqual(makePlanet(seed, rich));
      expect(drawTier(seed, 1)).toBe(drawTier(seed));
    }
    expect(tint("#2f8f9d", 50)).toBe("#2f8f9d");
  });

  it("makes natural worlds and bodies at one end and strange ones at the other", () => {
    const shells = (fantasy: number) =>
      spread(1, 200).map((at) => makePlanet(`shell ${at}`, rich, { ...BALANCED, fantasy }).shell);
    expect(shells(0).every((shell) => shell === "round" || shell === "wide")).toBe(true);
    expect(shells(100).some((shell) => shell === "round" || shell === "wide")).toBe(false);
    const strange = (fantasy: number) =>
      spread(1, 400).filter((at) => STRANGE.includes(shapeFrom(`body ${at}`, 0, ["tide"], fantasy).plan))
        .length;
    expect(strange(0)).toBe(0);
    expect(strange(50)).toBeLessThan(strange(100));
  });

  it("multiplies the chance of a rare find and always leaves whole odds", () => {
    for (const luck of [0, 0.5, 1, 3, 10]) {
      const odds = oddsOf(luck);
      expect(odds.common + odds.rare + odds.mythical).toBeCloseTo(100);
      const draws = spread(1, 20_000).map((at) => drawTier(`luck ${at}`, luck));
      for (const tier of ["common", "rare", "mythical"] as const) {
        const share = (100 * draws.filter((draw) => draw === tier).length) / draws.length;
        expect(Math.abs(share - odds[tier])).toBeLessThan(1.5);
      }
    }
  });

  it("keeps the good parts of saved choices it cannot read whole", () => {
    expect(readTuning({ fantasy: 80, color: "loud", later: 1 })).toEqual({ ...BALANCED, fantasy: 80 });
    expect(readTuning(null)).toEqual(BALANCED);
  });

  it("shows more of the book as the reader asks for more", () => {
    const echoes = (detail: number) => makePlanet("one", rich, { ...BALANCED, detail }).echoes ?? [];
    expect([0, 1, 3].map((detail) => echoes(detail).length)).toEqual([0, 1, 3]);
    const world = makePlanet("one", rich);
    expect(drawGlobe(world, 0).data).not.toEqual(drawGlobe({ ...world, echoes: [] }, 0).data);
    expect(planetRecipe.parse(JSON.parse(JSON.stringify(world)))).toEqual(world);
  });

  it("never hides a remarkable feature or a reading step behind its smaller landmarks", () => {
    const echoes = (["bell", "clock", "orchard", "winter"] as const).map((motif) => ({
      motif,
      word: "x",
      from: "description" as const,
    }));
    const base = makePlanet("echo", details("The Sea"));
    for (const lean of [-6, 6]) {
      for (const change of CHANGES) {
        const world = { ...base, lean, change, echoes };
        expect(drawGlobe(world, 1).data).not.toEqual(drawGlobe(world, 0).data);
        expect(drawGlobe(world, 2).data).not.toEqual(drawGlobe(world, 1).data);
      }
      // Whatever a feature changes on the bare globe still shows on the full one.
      for (const feature of FEATURES) {
        const plain = { ...base, lean, feature: "none" as (typeof FEATURES)[number] };
        const pixels = (more: object) => drawGlobe({ ...plain, ...more } as PlanetRecipe, 0).data;
        const [bare, full] = [pixels({ feature }), pixels({ feature, echoes })];
        const without = pixels({});
        const own = [...bare.keys()].filter((at) => bare[at] !== without[at]);
        const seen = own.filter((at) => full[at] === bare[at]);
        expect({ feature, shown: seen.length >= own.length * 0.9 }).toEqual({ feature, shown: true });
      }
    }
  });

  it("trades places when the reader brings another landmark forward", () => {
    const world = makePlanet("one", rich);
    const next = withLandmark(world, world.far!.motif);
    expect(next).toMatchObject({ motif: world.far!.motif, by: "reader", far: { motif: world.motif } });
    expect(next.cue).toEqual({ word: world.far!.word, from: world.far!.from });
    const outside = MOTIF_KEYS.find(
      (key) => ![world, world.far!, ...world.echoes!].some((one) => one.motif === key),
    )!;
    expect(withLandmark(world, outside)).toMatchObject({ motif: outside, cue: null, far: world.far });
    expect(FEATURES.map(tierOfFeature)).toContain("mythical");
  });

  it("grows Flora and Fauna that take after their essay and their work", () => {
    const rooted = (source: number) => ({
      ...home,
      motif: "desert" as const,
      roots: [
        { motif: "tide" as const, from: "essay" as const },
        { motif: "desert" as const, from: "book" as const },
      ],
      tuning: { ...BALANCED, source },
    });
    const sea = ["kelp", "raft", "reeds", "fan"];
    const plants = (source: number) =>
      spread(1, 400).filter((at) => sea.includes(makeFlora(`kin ${at}`, 0, rooted(source)).growth.plan))
        .length;
    // What the essay dwells on most leads by default.
    expect(plants(85)).toBeGreaterThan(200);
    expect(plants(0)).toBeLessThan(plants(85) / 2);
    const marine = ["ray", "fish", "crab", "snail", "jelly"];
    const bodies = spread(1, 400).filter((at) =>
      marine.includes(shapeFrom(`kin ${at}`, 0, ["tide", "desert"], 0, 85).plan),
    ).length;
    expect(bodies).toBeGreaterThan(160);
    const diets = spread(1, 200).map(
      (at) => makeFauna(`kin ${at}`, 0, rooted(100), outlineOf(`kin ${at}`)).diet,
    );
    expect(diets.filter((diet) => /tide|shallows/.test(diet)).length).toBeGreaterThan(60);
  });

  it("reads what an essay dwells on, and ignores a passing plain word", () => {
    expect(readThemes("The tide came in. The tide went out. The clock stopped at the house.")).toEqual([
      "tide",
      "clock",
    ]);
    expect(readThemes("My family walked home to our house.")).toEqual([]);
  });
});
