import type { Canvas, Tone } from "../raster";
import { box, oval, shape } from "./ink";
import type { PlaceKey } from "./words";

/** The size of a picture of a creature where it lives. */
export const HABITAT = { width: 120, height: 68 } as const;
/** Where the ground begins. */
export const FLOOR = 60;
const FIRST: Tone = [6, 7, 8];
const SECOND: Tone = [9, 10, 11];

interface Place {
  /** Edges, two of sky, two of ground, then two things in the background with a shade and a light of each. */
  colors: readonly string[];
  draw(art: Canvas): void;
}

export const PLACES: Readonly<Record<PlaceKey, Place>> = {
  meadow: {
    colors: [
      "#33433c",
      "#d5e6e4",
      "#c4dbd0",
      "#94b981",
      "#7ba36d",
      "#a9c8a0",
      "#8fb38b",
      "#bdd8b2",
      "#f3e7b0",
      "#d6c587",
      "#fff7d2",
    ],
    draw(art) {
      for (const [x, r] of [
        [14, 22],
        [70, 30],
        [112, 20],
      ] as const)
        art.part(art.mask().ellipse(x, FLOOR - 4, r, 12), FIRST, null);
    },
  },
  kitchen: {
    colors: [
      "#4a3a35",
      "#f3dfc1",
      "#ecd2ac",
      "#c78f63",
      "#a87048",
      "#a9714a",
      "#835235",
      "#c98f63",
      "#d6e4dc",
      "#a3b9b0",
      "#f3faf6",
    ],
    draw(art) {
      box(art, 4, 18, 38, 19, FIRST);
      for (const [x, h] of [
        [8, 6],
        [17, 9],
        [26, 5],
        [33, 8],
      ] as const) {
        box(art, x - 2, 17 - h, x + 2, 16, SECOND);
      }
      box(art, 82, 8, 112, 32, FIRST);
      art.flat(art.mask().rect(84, 10, 110, 30), 9);
      art.flat(art.mask().rect(96, 10, 98, 30).rect(84, 19, 110, 20), 6);
      for (let x = 6; x < HABITAT.width; x += 16)
        art.flat(art.mask().line(x, FLOOR - 3, x - 5, HABITAT.height, 1), 5);
    },
  },
  sea: {
    colors: [
      "#294257",
      "#cfe3ee",
      "#b7d6e6",
      "#ecd9a4",
      "#cfb67b",
      "#5e9fc4",
      "#3f7da5",
      "#8fc3dd",
      "#f7f3e6",
      "#cfc7b2",
      "#ffffff",
    ],
    draw(art) {
      art.flat(art.mask().rect(0, 36, HABITAT.width, FLOOR - 4), 6);
      for (let y = 39; y < FLOOR - 5; y += 5)
        for (let x = (y * 7) % 13; x < HABITAT.width; x += 17)
          art.flat(art.mask().line(x, y, x + 6, y, 1), 8);
      shape(
        art,
        [
          [100, 36],
          [103, 14],
          [108, 14],
          [111, 36],
        ],
        SECOND,
      );
      box(art, 102, 9, 109, 13, FIRST);
      art.flat(art.mask().rect(102, 20, 109, 24), 7);
    },
  },
  forest: {
    colors: [
      "#26382f",
      "#cfdccb",
      "#b9ccb4",
      "#7f9a62",
      "#66804e",
      "#5f8a63",
      "#456b4c",
      "#83ab80",
      "#87664a",
      "#634832",
      "#a98564",
    ],
    draw(art) {
      for (const [x, s] of [
        [10, 1],
        [27, 0.8],
        [94, 0.9],
        [110, 1.1],
      ] as const) {
        box(art, x - 1, 46, x + 1, FLOOR, SECOND);
        for (const d of [0, 9, 18])
          shape(
            art,
            [
              [x, FLOOR - 50 * s + d],
              [x - (7 + d / 4) * s, FLOOR - 34 * s + d],
              [x + (7 + d / 4) * s, FLOOR - 34 * s + d],
            ],
            FIRST,
          );
      }
    },
  },
  city: {
    colors: [
      "#3a3b55",
      "#dcd9ea",
      "#cfcadf",
      "#a9a5b8",
      "#8b879d",
      "#9c98b8",
      "#7c789b",
      "#b9b5d0",
      "#f7dc8e",
      "#d6b45c",
      "#fff1c0",
    ],
    draw(art) {
      for (const [x, w, h] of [
        [2, 14, 30],
        [18, 12, 42],
        [80, 12, 36],
        [94, 14, 48],
        [109, 10, 28],
      ] as const) {
        box(art, x, FLOOR - h, x + w, FLOOR, FIRST);
        for (let y = FLOOR - h + 4; y < FLOOR - 4; y += 6)
          for (let i = x + 3; i < x + w - 2; i += 5)
            if ((i * y) % 3) art.flat(art.mask().rect(i, y, i + 1, y + 2), 9);
      }
    },
  },
  snow: {
    colors: [
      "#435069",
      "#d3deed",
      "#c5d3e6",
      "#f3f7fc",
      "#d1ddec",
      "#a9bbd3",
      "#8a9fbd",
      "#f8fbff",
      "#7e8b86",
      "#5e6a66",
      "#a0ada7",
    ],
    draw(art) {
      for (const [x, h] of [
        [12, 40],
        [46, 26],
        [104, 46],
      ] as const) {
        shape(
          art,
          [
            [x - 26, FLOOR],
            [x, FLOOR - h],
            [x + 26, FLOOR],
          ],
          FIRST,
        );
        art.flat(
          art.mask().polygon([
            [x - 6, FLOOR - h + 10],
            [x, FLOOR - h + 1],
            [x + 6, FLOOR - h + 10],
          ]),
          8,
        );
      }
      for (let i = 0; i < 26; i++) art.put((i * 37) % HABITAT.width, (i * 23) % 54, 4);
    },
  },
  library: {
    colors: [
      "#43332f",
      "#ead9c0",
      "#e0cbad",
      "#9d6d50",
      "#80543c",
      "#8c5f45",
      "#6b4531",
      "#ad7d5f",
      "#5f87a8",
      "#a94f4f",
      "#7da36a",
    ],
    draw(art) {
      for (const x of [3, 86]) {
        box(art, x, 6, x + 30, FLOOR, FIRST);
        for (let s = 0; s < 4; s++) {
          art.flat(art.mask().rect(x + 2, 8 + s * 13, x + 28, 17 + s * 13), 7);
          for (let i = 0; i < 12; i++)
            art.flat(
              art.mask().rect(x + 3 + i * 2, 10 + s * 13 + ((i * s) % 3), x + 3 + i * 2, 17 + s * 13),
              [9, 10, 11, 3][(i * 3 + s) % 4]!,
            );
        }
      }
    },
  },
  garden: {
    colors: [
      "#38483a",
      "#dcecdc",
      "#cce2c8",
      "#8fb873",
      "#76a05d",
      "#f4efdf",
      "#cfc7ae",
      "#ffffff",
      "#e27d92",
      "#b04f6c",
      "#f9b3bd",
    ],
    draw(art) {
      for (let x = 3; x < HABITAT.width; x += 9)
        art.part(
          art.mask().polygon([
            [x, FLOOR],
            [x, 38],
            [x + 2, 35],
            [x + 4, 38],
            [x + 4, FLOOR],
          ]),
          FIRST,
        );
      art.flat(art.mask().rect(0, 44, HABITAT.width, 45), 7);
      for (const x of [7, 24, 33, 88, 99, 113]) {
        art.flat(art.mask().line(x, FLOOR + 3, x, FLOOR - 9, 1), 5);
        oval(art, x, FLOOR - 11, 2.4, 2.4, SECOND);
      }
    },
  },
  factory: {
    colors: [
      "#3c3b45",
      "#dcd6cf",
      "#cfc6bd",
      "#9a948f",
      "#7e7873",
      "#a2705f",
      "#7b5045",
      "#c08d7b",
      "#8f99a6",
      "#69727f",
      "#b5becb",
    ],
    draw(art) {
      box(art, 2, 26, 30, FLOOR, FIRST);
      for (const x of [2, 12, 22])
        shape(
          art,
          [
            [x, 26],
            [x, 17],
            [x + 9, 26],
          ],
          FIRST,
        );
      box(art, 94, 12, 101, FLOOR, FIRST);
      box(art, 106, 22, 113, FLOOR, FIRST);
      for (const [x, y, r] of [
        [98, 6, 4],
        [104, 3, 3],
        [111, 15, 3],
      ] as const)
        oval(art, x, y, r, r - 1, SECOND);
      for (const x of [6, 14, 22]) art.flat(art.mask().rect(x, 34, x + 4, 40), 9);
    },
  },
  road: {
    colors: [
      "#5a4638",
      "#f5dfc0",
      "#f0d0a4",
      "#dcb27a",
      "#c0935c",
      "#cf9a6a",
      "#ab7549",
      "#e6b98c",
      "#7fa38f",
      "#5a7f6c",
      "#a3c3b0",
    ],
    draw(art) {
      for (const [x, r] of [
        [18, 30],
        [98, 34],
      ] as const)
        art.part(art.mask().ellipse(x, FLOOR, r, 16), FIRST, null);
      shape(
        art,
        [
          [56, FLOOR - 4],
          [62, FLOOR - 4],
          [96, HABITAT.height],
          [40, HABITAT.height],
        ],
        SECOND,
      );
      art.flat(art.mask().line(59, FLOOR - 2, 62, HABITAT.height, 1.4), 11);
    },
  },
};
