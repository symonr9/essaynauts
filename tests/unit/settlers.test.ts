import { FAUNA_PLANS } from "@/features/worlds/shared/fauna";
import { BLOOMS, drawFlora, FLORA_PLANS, type Growth } from "@/features/worlds/shared/flora";
import {
  drawGlobe,
  makePlanet,
  type PlanetRecipe,
  planetRecipe,
  shellOf,
  type Stage,
} from "@/features/worlds/shared/planet";
import { Canvas, INK, type Raster } from "@/features/worlds/shared/raster";
import {
  drawPlanet,
  homeOf,
  HOMES,
  NOBODY,
  rimSpots,
  SHOWN,
  type Settlers,
} from "@/features/worlds/shared/settlers";
import { makeFlora, specimenColors } from "@/features/worlds/shared/specimens";
import { drawYoung } from "@/features/worlds/shared/youth";

const book = { title: "The Lighthouse", genre: null, description: null, tags: [] };
const place = { motif: "tide" as const, influence: null, settled: true, plants: [] };
const SHELLS = planetRecipe.shape.shell.options;
const plants = Array.from({ length: 6 }, (_, at) => makeFlora(`plant ${at}`, 0, place));

/** The newest of each kind among so many residents, half of them plants, as the server sends them. */
function settle(residents: number): Settlers {
  const recipes = Array.from({ length: Math.ceil(residents / 2) }, (_, at) => plants[at % plants.length]!);
  const homes = Math.floor(residents / 2);
  return {
    plants: recipes.slice(0, SHOWN).map((picture, at) => ({ id: `plant ${at}`, at, picture })),
    homes: Array.from({ length: Math.min(SHOWN, homes) }, (_, at) => ({
      id: `home ${at}`,
      at,
      home: HOMES[at % HOMES.length]!,
      colors: specimenColors(plants[at]!),
    })),
  };
}
const changed = (one: Raster, other: Raster) =>
  one.data.reduce((sum: number, ink, at) => sum + Number(ink !== other.data[at]), 0);
const drawn = ({ data }: Raster) => data.reduce((sum: number, ink) => sum + Number(ink > 0), 0);

/** Every shape of planet, with its landmark in a few places along the rim. */
const planets: PlanetRecipe[] = SHELLS.flatMap((shell) =>
  [0, 1, 2].map((at) => ({ ...makePlanet(`planet ${shell} ${at}`, book), shell })),
);

describe("PLANET-05: residents show on a planet", () => {
  it.each(SHELLS)("changes a %s planet more with each resident, and never overflows", (shell) => {
    for (const recipe of planets.filter((planet) => planet.shell === shell)) {
      for (const stage of [0, 1, 2] as Stage[]) {
        const empty = drawPlanet(recipe, stage).raster;
        expect(empty.data).toEqual(drawGlobe(recipe, stage).data);
        const amounts = [1, 6, 24].map((residents) => {
          const { raster, palette } = drawPlanet(recipe, stage, 0, null, settle(residents));
          // Each ink has a color of its own.
          expect(Math.max(...raster.data)).toBeLessThanOrEqual(palette.length);
          expect([raster.width, raster.height]).toEqual([empty.width, empty.height]);
          return changed(empty, raster);
        });
        // Readable at a glance: one plant, then plants and homes together.
        expect(amounts[0]).toBeGreaterThan(80);
        expect(amounts[1]).toBeGreaterThan(amounts[0]! * 2);
        // More than what shows never crowds it.
        expect(amounts[2]).toBe(amounts[1]);
      }
    }
  });

  it("stands every plant and home on the ground, inside the picture", () => {
    for (const recipe of planets) {
      const full = settle(6);
      const alone = [
        ...full.plants.map((plant) => ({ plants: [plant], homes: [] })),
        ...full.homes.map((home) => ({ plants: [], homes: [home] })),
      ];
      const empty = drawPlanet(recipe, 1).raster;
      const shell = shellOf(new Canvas(empty.width, empty.height), recipe);
      for (const settlers of alone) {
        const { raster } = drawPlanet(recipe, 1, 0, null, settlers);
        const own = [...raster.data.keys()].filter((at) => raster.data[at] !== empty.data[at]);
        // Something of it touches the planet.
        expect(own.some((at) => shell.has(at % raster.width, Math.floor(at / raster.width)))).toBe(true);
        // Nothing is cut off at the edge.
        const atEdge = own.filter((at) => {
          const [x, y] = [at % raster.width, Math.floor(at / raster.width)];
          return x === 0 || y === 0 || x === raster.width - 1 || y === raster.height - 1;
        });
        expect(atEdge).toEqual([]);
      }
    }
  });

  it("keeps each one in its own place, clear of the landmark and of each other", () => {
    // A landmark leans at most this far from the middle.
    for (let spot = 34; spot <= 46; spot++) {
      const spots = rimSpots(spot);
      expect(spots).toHaveLength(SHOWN);
      for (const x of spots) expect(Math.abs(x - spot)).toBeGreaterThanOrEqual(9);
      const sorted = [...spots].sort((a, b) => a - b);
      for (let at = 1; at < sorted.length; at++)
        expect(sorted[at]! - sorted[at - 1]!).toBeGreaterThanOrEqual(8);
      expect(rimSpots(spot)).toEqual(spots);
    }
  });

  it("gives the same creature the same home, that suits its body", () => {
    for (const plan of FAUNA_PLANS) {
      const home = homeOf("creature", plan);
      expect(HOMES).toContain(home);
      expect(homeOf("creature", plan)).toBe(home);
    }
    expect(homeOf("any", "bird")).toBe("nest");
    expect(homeOf("any", "snail")).toBe("den");
    expect(drawPlanet(planets[0]!, 0, 0, null, NOBODY).raster.data).toEqual(
      drawPlanet(planets[0]!, 0).raster.data,
    );
  });
});

describe("PLANET-03: a plant looks younger until it is full grown", () => {
  const every: Growth[] = FLORA_PLANS.flatMap((plan) =>
    BLOOMS.flatMap((bloom) => plants.map(({ growth }) => ({ ...growth, plan, bloom }))),
  );
  it("grows at every step", () => {
    for (const growth of every) {
      const [seed, sprout] = [drawn(drawYoung("seed")), drawn(drawYoung("sprout"))];
      const [small, tall] = [drawYoung("young", growth, 0.6), drawYoung("young", growth, 0.8)];
      const full = drawFlora(growth);
      expect(seed).toBeLessThan(sprout);
      expect(changed(small, drawYoung("sprout"))).toBeGreaterThan(20);
      expect(changed(small, tall)).toBeGreaterThan(0);
      // A young plant has no flower yet and is about as tall as the full one at most. Leaves can lean by a pixel or two.
      const top = ({ data, width }: Raster) => Math.floor(data.findIndex((ink) => ink > 0) / width);
      expect(top(small) + 2).toBeGreaterThanOrEqual(top(full));
      expect(top(tall) + 2).toBeGreaterThanOrEqual(top(full));
      expect(changed(tall, full)).toBeGreaterThan(0);
    }
  });
  it("shows a sprout while the plant has no shape yet", () => {
    expect(drawYoung("young").data).toEqual(drawYoung("sprout").data);
    expect([...drawYoung("seed").data].some((ink) => ink === INK.outline)).toBe(false);
  });
});
