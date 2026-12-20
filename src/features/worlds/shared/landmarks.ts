import type { MotifKey } from "./motifs";
import { Canvas, type Tone } from "./raster";

/** Inks for planets and scenes. Specimens use their own set. */
export const LAND = {
  outline: 1,
  sea: 2,
  seaShade: 3,
  seaLight: 4,
  land: 5,
  landShade: 6,
  landLight: 7,
  mark: 8,
  markShade: 9,
  markLight: 10,
  glow: 11,
  glowShade: 12,
  cloud: 13,
  moon: 14,
  moonShade: 15,
  skyHigh: 16,
  sky: 17,
  skyLow: 18,
} as const;
export const SEA: Tone = [LAND.sea, LAND.seaShade, LAND.seaLight];
export const GROUND: Tone = [LAND.land, LAND.landShade, LAND.landLight];
export const MARK: Tone = [LAND.mark, LAND.markShade, LAND.markLight];
export const GLOW: Tone = [LAND.glow, LAND.glowShade, LAND.glow];
export const CLOUD: Tone = [LAND.cloud, LAND.cloud, LAND.cloud];

export const LANDMARK = 24;

/** Each landmark stands on the bottom row and is centered on column 12. */
const DRAW: Record<MotifKey, (art: Canvas) => void> = {
  tide(art) {
    const arch = art.mask().ellipse(12, 13, 9, 11).rect(3, 13, 21, 23);
    arch.ellipse(12, 17, 4.5, 7, 0).rect(8, 17, 16, 23, 0);
    art.part(arch, MARK);
    art.part(art.mask().ellipse(12, 21, 3, 1), GLOW);
  },
  beacon(art) {
    art.part(
      art.mask().polygon([
        [9, 7],
        [15, 7],
        [17, 23],
        [7, 23],
      ]),
      MARK,
    );
    art.flat(art.mask().rect(9, 11, 15, 13).rect(8, 18, 16, 20), LAND.markShade);
    art.part(art.mask().rect(9, 3, 15, 6), GLOW);
    art.part(
      art.mask().polygon([
        [8, 2],
        [12, 0],
        [16, 2],
      ]),
      MARK,
    );
  },
  orchard(art) {
    art.part(art.mask().curve([12, 23], [11, 17], [13, 12], 4, 3), MARK);
    art.part(art.mask().ellipse(12, 7, 10, 6).ellipse(6, 10, 4, 3).ellipse(19, 10, 4, 3), GROUND);
    for (const [x, y] of [
      [6, 9],
      [12, 5],
      [17, 8],
      [12, 11],
    ] as const) {
      art.flat(art.mask().rect(x, y, x + 1, y + 1), LAND.glow);
    }
  },
  forest(art) {
    for (const [x, top, wide] of [
      [5, 7, 4],
      [19, 5, 4],
      [12, 1, 6],
    ] as const) {
      art.part(art.mask().rect(x - 1, 20, x, 23), MARK);
      for (const drop of [0, 5, 10]) {
        art.part(
          art.mask().polygon([
            [x, top + drop],
            [x - wide * (0.5 + drop / 20), top + drop + 7],
            [x + wide * (0.5 + drop / 20), top + drop + 7],
          ]),
          GROUND,
        );
      }
    }
  },
  desert(art) {
    art.part(
      art.mask().polygon([
        [14, 0],
        [18, 8],
        [16, 23],
        [8, 23],
        [10, 10],
      ]),
      MARK,
    );
    art.flat(art.mask().line(11, 9, 16, 10, 1).line(10, 15, 15, 16, 1), LAND.markShade);
    art.part(art.mask().ellipse(4, 22, 4, 2), GROUND);
  },
  mountain(art) {
    art.part(
      art.mask().polygon([
        [16, 3],
        [23, 23],
        [8, 23],
      ]),
      MARK,
    );
    art.part(
      art.mask().polygon([
        [8, 0],
        [17, 23],
        [0, 23],
      ]),
      MARK,
    );
    art.flat(
      art
        .mask()
        .polygon([
          [8, 1],
          [5, 8],
          [8, 6],
          [10, 9],
        ])
        .polygon([
          [16, 4],
          [15, 8],
          [18, 9],
        ]),
      LAND.cloud,
    );
  },
  winter(art) {
    art.part(
      art.mask().polygon([
        [5, 10],
        [8, 23],
        [2, 23],
      ]),
      GLOW,
    );
    art.part(
      art.mask().polygon([
        [19, 7],
        [22, 23],
        [15, 23],
      ]),
      GLOW,
    );
    art.part(
      art.mask().polygon([
        [12, 0],
        [17, 23],
        [7, 23],
      ]),
      MARK,
    );
    art.flat(art.mask().line(11, 5, 10, 21, 1), LAND.markLight);
  },
  city(art) {
    art.part(art.mask().rect(2, 11, 8, 23), MARK);
    art.part(art.mask().rect(16, 8, 22, 23), MARK);
    art.part(
      art.mask().polygon([
        [8, 4],
        [15, 3],
        [17, 23],
        [8, 23],
      ]),
      MARK,
    );
    art.part(
      art.mask().polygon([
        [7, 4],
        [12, 0],
        [16, 3],
      ]),
      GROUND,
    );
    for (const [x, y] of [
      [4, 14],
      [6, 18],
      [10, 8],
      [13, 12],
      [10, 17],
      [18, 11],
      [20, 16],
    ] as const) {
      art.flat(art.mask().rect(x, y, x, y + 1), LAND.glow);
    }
  },
  house(art) {
    art.part(art.mask().rect(16, 2, 18, 8), MARK);
    art.part(art.mask().rect(4, 11, 20, 23), MARK);
    art.part(
      art.mask().polygon([
        [1, 12],
        [12, 2],
        [23, 12],
      ]),
      GROUND,
    );
    art.part(art.mask().rect(7, 14, 10, 17), GLOW);
    art.part(art.mask().rect(14, 16, 17, 23), GROUND);
  },
  library(art) {
    for (const [at, [x, wide]] of (
      [
        [4, 16],
        [2, 15],
        [6, 14],
        [3, 15],
        [7, 12],
      ] as const
    ).entries()) {
      const y = 20 - at * 4;
      art.part(art.mask().rect(x, y, x + wide, y + 3), at % 2 ? GROUND : MARK);
      art.flat(art.mask().rect(x + wide - 2, y + 1, x + wide, y + 2), LAND.cloud);
    }
    art.part(
      art.mask().polygon([
        [9, 3],
        [13, 0],
        [18, 3],
      ]),
      GLOW,
    );
  },
  bell(art) {
    art.part(art.mask().rect(1, 2, 3, 23).rect(21, 2, 23, 23).rect(1, 1, 23, 3), GROUND);
    art.part(
      art.mask().polygon([
        [10, 5],
        [14, 5],
        [17, 15],
        [19, 18],
        [5, 18],
        [7, 15],
      ]),
      MARK,
    );
    art.part(art.mask().ellipse(12, 20, 1.4, 1.4), GLOW);
  },
  clock(art) {
    art.part(
      art.mask().polygon([
        [9, 14],
        [15, 14],
        [17, 23],
        [7, 23],
      ]),
      GROUND,
    );
    art.part(art.mask().ellipse(12, 8, 8, 8), MARK);
    art.flat(art.mask().ellipse(12, 8, 5.4, 5.4), LAND.cloud);
    art.flat(art.mask().line(12, 8, 12, 4, 1).line(12, 8, 15, 9, 1), LAND.outline);
  },
  road(art) {
    art.part(art.mask().rect(11, 2, 13, 23), MARK);
    art.part(
      art.mask().polygon([
        [12, 3],
        [20, 3],
        [23, 5],
        [20, 7],
        [12, 7],
      ]),
      GLOW,
    );
    art.part(
      art.mask().polygon([
        [12, 9],
        [4, 9],
        [1, 11],
        [4, 13],
        [12, 13],
      ]),
      MARK,
    );
    art.part(
      art.mask().polygon([
        [12, 14],
        [18, 14],
        [20, 16],
        [18, 18],
        [12, 18],
      ]),
      GROUND,
    );
  },
  letter(art) {
    art.part(
      art.mask().polygon([
        [8, 8],
        [16, 8],
        [18, 23],
        [6, 23],
      ]),
      MARK,
    );
    art.part(
      art.mask().polygon([
        [6, 9],
        [12, 3],
        [18, 9],
      ]),
      GROUND,
    );
    art.part(art.mask().line(12, 4, 12, 0, 1), MARK);
    art.part(
      art.mask().polygon([
        [13, 0],
        [21, 1],
        [13, 4],
      ]),
      GLOW,
    );
    art.part(art.mask().rect(9, 12, 15, 16), CLOUD);
    art.flat(art.mask().line(9, 12, 12, 14, 1).line(12, 14, 15, 12, 1), LAND.markShade);
  },
  ember(art) {
    const gate = art.mask().rect(3, 6, 21, 23);
    gate
      .rect(9, 12, 15, 23, 0)
      .ellipse(12, 12, 3, 3, 0)
      .polygon(
        [
          [14, 4],
          [22, 4],
          [22, 13],
          [18, 9],
        ],
        0,
      );
    art.part(gate, MARK);
    art.part(art.mask().rect(3, 3, 5, 6).rect(9, 3, 11, 6), MARK);
    art.part(
      art.mask().polygon([
        [12, 16],
        [10, 23],
        [14, 23],
      ]),
      GLOW,
    );
  },
  star(art) {
    art.part(art.mask().rect(4, 13, 20, 23), MARK);
    const dome = art.mask().ellipse(12, 13, 8, 8);
    dome.rect(0, 14, 23, 23, 0).polygon(
      [
        [12, 13],
        [14, 2],
        [19, 5],
      ],
      0,
    );
    art.part(dome, GROUND);
    art.part(art.mask().line(12, 12, 18, 3, 3, 2), GLOW);
    art.part(art.mask().rect(10, 18, 13, 23), GROUND);
  },
  river(art) {
    art.part(art.mask().rect(0, 7, 23, 11), MARK);
    for (const x of [2, 9, 16, 21]) art.part(art.mask().rect(x, 12, x + 1, 23), MARK);
    art.flat(art.mask().rect(0, 6, 23, 7), LAND.seaLight);
    art.part(art.mask().curve([23, 8], [26, 14], [21, 23], 2, 3), SEA);
  },
  mirror(art) {
    art.part(art.mask().line(6, 22, 3, 23, 2).line(18, 22, 21, 23, 2), MARK);
    art.part(art.mask().ellipse(12, 11, 8, 11), MARK);
    art.flat(art.mask().ellipse(12, 11, 5, 8), LAND.seaLight);
    art.flat(art.mask().line(9, 13, 13, 6, 1).line(11, 15, 15, 8, 1), LAND.cloud);
    art.part(art.mask().ellipse(12, 16, 1.4, 1.4), GLOW);
  },
};

const made = new Map<MotifKey, Canvas>();
export function landmark(key: MotifKey): Canvas {
  let art = made.get(key);
  if (!art) {
    art = new Canvas(LANDMARK, LANDMARK);
    DRAW[key](art);
    made.set(key, art);
  }
  return art;
}

export const WONDERS = ["uprain", "hour", "door", "night", "grove", "arc"] as const;
/** Something that could not happen anywhere else. The drawing must show it without its name. */
export type Wonder = (typeof WONDERS)[number];

/** Draw a wonder that stands on this point. It is about 30 pixels wide. */
export function drawWonder(art: Canvas, wonder: Wonder, x: number, y: number): void {
  if (wonder === "uprain") {
    // Rain that rises into its own broken cloud.
    for (const [dx, rise] of [
      [-12, 8],
      [-7, 15],
      [-2, 11],
      [3, 17],
      [8, 9],
      [12, 14],
    ] as const) {
      art.part(art.mask().line(x + dx, y - rise, x + dx, y - rise + 3, 1), GLOW, null);
      art.flat(art.mask().line(x + dx, y - 3, x + dx, y - 1, 1), LAND.glow);
    }
    const cloud = art
      .mask()
      .ellipse(x - 8, y - 22, 6, 2.6)
      .ellipse(x + 8, y - 24, 7, 3);
    art.part(cloud, CLOUD);
  } else if (wonder === "hour") {
    // A slice of another time of day, with its own sun.
    art.part(
      art.mask().polygon([
        [x - 13, y - 12],
        [x + 13, y - 17],
        [x + 9, y - 30],
        [x - 9, y - 27],
      ]),
      GLOW,
    );
    art.part(art.mask().ellipse(x + 1, y - 22, 3, 3), CLOUD);
    art.flat(art.mask().line(x - 8, y - 14, x + 8, y - 17, 1), LAND.outline);
  } else if (wonder === "door") {
    // An open door with a different horizon inside.
    art.part(art.mask().rect(x - 7, y - 24, x + 7, y), MARK);
    art.flat(art.mask().rect(x - 5, y - 22, x + 5, y - 9), LAND.cloud);
    art.flat(art.mask().rect(x - 5, y - 8, x + 5, y), LAND.seaLight);
    art.flat(art.mask().ellipse(x + 1, y - 9, 2.4, 2.4), LAND.glow);
    art.part(
      art.mask().polygon([
        [x + 8, y - 24],
        [x + 13, y - 21],
        [x + 13, y + 1],
        [x + 8, y],
      ]),
      MARK,
    );
  } else if (wonder === "night") {
    // A dome of night in the middle of the day.
    const dome = art.mask().ellipse(x, y - 12, 15, 14);
    dome.fill(0, y + 1, art.width - 1, art.height - 1, () => true, 0);
    art.flat(dome, LAND.outline);
    for (const [dx, dy] of [
      [-9, -14],
      [-4, -22],
      [3, -17],
      [9, -20],
      [10, -9],
      [-11, -6],
    ] as const) {
      art.put(x + dx, y + dy, LAND.cloud);
    }
    art.part(art.mask().ellipse(x + 5, y - 13, 2, 2), GLOW, null);
  } else if (wonder === "grove") {
    // A grove that springs up at once, smaller as it gets newer.
    for (const [dx, high] of [
      [-13, 22],
      [-6, 17],
      [1, 12],
      [7, 8],
      [12, 5],
    ] as const) {
      art.part(art.mask().line(x + dx, y, x + dx, y - high, 1.4, 1), MARK);
      art.part(art.mask().ellipse(x + dx, y - high, high / 5, high / 6), GLOW);
    }
  } else {
    // A path of light that bends over open air.
    art.part(art.mask().curve([x - 15, y], [x, y - 44], [x + 15, y], 3, 3), GLOW);
    for (const dx of [-9, -3, 3, 9]) art.put(x + dx, y - 22 + Math.abs(dx) * 1.2, LAND.cloud);
  }
}
