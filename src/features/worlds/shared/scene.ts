import { CLOUD, drawWonder, GLOW, GROUND, LAND, MARK, SEA } from "./landmarks";
import type { MotifKey } from "./motifs";
import { type PlanetRecipe, placeLandmark, placeThing, planetColors, type Stage } from "./planet";
import { random } from "./random";
import { Canvas, type Raster } from "./raster";
import { drawSpecimen, specimenColors, type SpecimenRecipe } from "./specimens";

export const SCENE = { width: 176, height: 88 } as const;
const GROUND_LINE = 68;

export interface Painting {
  raster: Raster;
  palette: string[];
}

/** Where a creature that belongs to no book lives. */
export const nowhere = (motif: MotifKey, grain: string): PlanetRecipe => ({
  v: 1,
  motif,
  cue: null,
  shell: "round",
  terrain: "belts",
  climate: "dusk",
  change: "lights",
  feature: "dust",
  tier: "common",
  lean: 0,
  mirrored: false,
  grain,
});

/** What stands on a world, larger than on its globe. A design's own things are smaller, so they grow by one step more. */
function placeMain(art: Canvas, home: PlanetRecipe, x: number, ground: number, by = 1) {
  if (home.drawn) placeThing(art, home.drawn, 0, x, ground, by > 1 ? by + 1 : 1, home.mirrored);
  else placeLandmark(art, home, x, ground, by);
}

/**
 * A close view of one place on a world. The landmark shows how large a resident is: it towers over small ones, and a
 * vast one towers over it.
 */
export function drawScene(
  home: PlanetRecipe,
  stage: Stage,
  residents: readonly SpecimenRecipe[],
  pose: 0 | 1 = 0,
  influence: MotifKey | null = null,
): Painting {
  const art = new Canvas(SCENE.width, SCENE.height);
  const { width, height } = SCENE;
  const choose = random(home.grain, "scene");
  const palette = planetColors(home);
  art.flat(art.mask().rect(0, 0, width, 24), LAND.skyHigh);
  art.flat(art.mask().rect(0, 25, width, 46), LAND.sky);
  art.flat(art.mask().rect(0, 47, width, height), LAND.skyLow);
  // Two rows of loose pixels stand in for a blend between bands.
  for (let x = 0; x < width; x += 4) {
    art.put(x, 25, LAND.skyHigh);
    art.put(x + 2, 47, LAND.sky);
  }
  for (let star = 0; star < 14; star++) art.put(choose.int(2, width - 3), choose.int(2, 30), LAND.cloud);
  // Far hills.
  const far = art.mask();
  const [wave, start] = [choose.int(13, 22), choose.int(0, 30)];
  far.fill(
    0,
    40,
    width - 1,
    GROUND_LINE,
    (x, y) => y > 56 - Math.sin((x + start) / wave) * 6 - Math.sin((x + start) / 5.3) * 1.5,
  );
  art.flat(far, LAND.landShade);
  art.part(art.mask().rect(0, GROUND_LINE, width - 1, height), GROUND, null);

  if (home.drawn) placeThing(art, home.drawn, 1, 140, 60, 1, true);
  else if (home.far) placeLandmark(art, { motif: home.far.motif, mirrored: true }, 140, 58, 0.5);
  if (influence) placeLandmark(art, { motif: influence, mirrored: false }, 84, 58, 0.5);
  const [main] = residents;
  const by = main?.size === "vast" ? 1 : main?.size === "large" ? 2 : 3;
  const landmarkX = main ? (by === 3 ? 38 : by === 2 ? 30 : 20) : 80;
  drawGround(art, home, stage, landmarkX);
  placeMain(art, home, landmarkX, GROUND_LINE + (by === 3 ? 4 : 2), main ? by : 2);

  const spots = [96, 156, 124] as const;
  if (main?.wonder) drawWonder(art, main.wonder, main.size === "vast" ? 134 : 125, GROUND_LINE + 1);
  residents.slice(0, 3).forEach((resident, at) => {
    const offset = palette.length;
    palette.push(...specimenColors(resident));
    const sprite = drawSpecimen(resident, at === 0 ? pose : 0);
    const side = sprite.width;
    // A larger picture is already as tall as this view allows.
    const scale = at === 0 && resident.size === "vast" && side * 2 < GROUND_LINE ? 2 : 1;
    const rise = at === 0 && resident.adaptation === "float" ? 6 : 0;
    const left = spots[at]! - (side * scale) / 2;
    const top = GROUND_LINE + 6 + at * 2 - side * scale - rise;
    if (at === 0 && resident.adaptation) drawAdaptation(art, home, resident, spots[at]!, sprite, offset);
    for (let y = 0; y < side * scale; y++) {
      for (let x = 0; x < side * scale; x++) {
        const ink = sprite.data[Math.floor(y / scale) * side + Math.floor(x / scale)]!;
        if (ink) art.put(left + x, top + y, ink + offset);
      }
    }
  });
  return { raster: art, palette };
}

function drawAdaptation(
  art: Canvas,
  home: PlanetRecipe,
  { adaptation }: SpecimenRecipe,
  x: number,
  sprite: Raster,
  offset: number,
) {
  const ground = GROUND_LINE + 7;
  const side = sprite.width;
  if (adaptation === "glow") {
    for (const [dx, dy] of [
      [-20, 12],
      [-17, 26],
      [18, 20],
      [21, 34],
      [-9, 38],
      [11, 40],
    ] as const) {
      art.part(art.mask().ellipse(x + dx, ground - dy, 1, 1), GLOW, null);
    }
  } else if (adaptation === "mirror") {
    art.part(art.mask().ellipse(x, ground + 6, 22, 7), SEA, LAND.landShade);
    for (let y = 0; y < 14; y++) {
      for (let column = 0; column < side; column++) {
        const ink = sprite.data[(side - 1 - y * 2) * side + column]!;
        if (ink && (column + y) % 2) art.put(x + 2 - side / 2 + column, ground + y, ink + offset);
      }
    }
  } else if (adaptation === "float") {
    art.flat(art.mask().ellipse(x, ground, 11, 1.6), LAND.landShade);
    for (const dx of [-14, -4, 8, 15])
      art.part(art.mask().ellipse(x + dx, ground - 5 - (Math.abs(dx) % 5), 1, 1), MARK);
  } else if (adaptation === "trail") {
    for (let step = 0; step < 7; step++) {
      const [left, top] = [x - 22 - step * 8, ground + 2 + (step % 2) * 4];
      art.flat(art.mask().ellipse(left, top, 1.6, 1), LAND.landShade);
      art.part(art.mask().ellipse(left + 3, top - 2, 1, 1), GLOW, null);
    }
  } else if (adaptation === "carry") {
    placeMain(art, home, x + 27, ground);
  }
}

function drawGround(art: Canvas, home: PlanetRecipe, stage: Stage, x: number) {
  const { change } = home;
  const low = GROUND_LINE + 9;
  if (change === "bridge") {
    art.part(art.mask().rect(0, low, 175, low + 6), SEA, null);
    const reach = [26, 92, 175][stage]!;
    art.part(art.mask().rect(0, low - 2, reach, low), MARK);
    for (let post = 6; post < reach; post += 14)
      art.part(art.mask().rect(post, low + 1, post + 1, low + 6), MARK);
    if (stage < 2) art.part(art.mask().rect(134, low - 2, 175, low), MARK);
  } else if (change === "lights") {
    for (const left of [8, 168, 62, 78, 114, 140].slice(0, [1, 3, 6][stage])) {
      art.part(art.mask().rect(left, GROUND_LINE - 6, left, GROUND_LINE + 3), MARK);
      art.part(art.mask().ellipse(left, GROUND_LINE - 8, 2, 2), GLOW);
    }
    if (stage === 2)
      art.part(
        art.mask().polygon([
          [x, 10],
          [175, 2],
          [175, 10],
        ]),
        GLOW,
        null,
      );
  } else if (change === "bloom") {
    const count = [2, 9, 24][stage]!;
    const choose = random(home.grain, "flowers");
    for (let flower = 0; flower < count; flower++) {
      const [left, top] = [choose.int(3, 172), choose.int(GROUND_LINE + 5, 85)];
      art.flat(art.mask().line(left, top, left, top + 2, 1), LAND.landShade);
      art.part(art.mask().ellipse(left, top - 1, 1, 1), flower % 3 ? GLOW : CLOUD, null);
    }
  } else if (change === "thaw") {
    const edge = [0, 80, 134][stage]!;
    art.part(art.mask().rect(0, low - 3, edge - 1, low + 5), SEA, null);
    art.part(
      art.mask().polygon([
        [edge, GROUND_LINE - 2],
        [175, GROUND_LINE - 3],
        [175, 87],
        [edge + 6, 87],
      ]),
      CLOUD,
      LAND.seaLight,
    );
  } else {
    const wide = [2, 5, 9][stage]!;
    art.part(
      art.mask().curve([x, GROUND_LINE + 2], [x + 50, low], [175, low + 3], wide / 2, wide),
      SEA,
      LAND.landShade,
    );
    if (stage === 2)
      art.part(art.mask().ellipse(128, low + 4, 30, 4), [LAND.seaLight, LAND.sea, LAND.cloud], null);
  }
}
