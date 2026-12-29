import type { Canvas } from "../raster";
import {
  ACCENT,
  BEAK,
  bend,
  BODY,
  box,
  DARK,
  eye,
  FAR,
  fillBox,
  oval,
  RED,
  shape,
  stroke,
  thin,
  WHITE,
} from "./ink";
import type { Draw } from "./kits";
import { type Creature, made } from "./creature";

type Limb = "two" | "four" | "boots" | "crab" | "arms" | "wheels" | "wings" | "snail" | "paws";
const limbs: Record<Limb, (art: Canvas, y: number, w: number) => void> = {
  two: (art, y, w) => {
    for (const d of [-1, 1]) {
      const x = 24 + d * Math.max(3, w * 0.45);
      stroke(art, x, y, x, 43, 1, 1, BEAK);
      art.flat(art.mask().line(x - 1, 44, x + 3, 44, 1), 21);
    }
  },
  four: (art, y, w) => {
    for (const d of [-0.85, -0.35, 0.35, 0.85]) stroke(art, 24 + d * w, y, 24 + d * w * 1.15, 44, 2, 2, DARK);
  },
  boots: (art, y, w) => {
    for (const d of [-1, 1]) {
      const x = 24 + d * Math.max(4, w * 0.5);
      stroke(art, x, y, x, 42, 2, 2, DARK);
      art.part(
        art
          .mask()
          .rect(x - 1, 41, x + 1, 44)
          .rect(x - 1, 43, x + 4, 44),
        RED,
      );
    }
  },
  crab: (art, y, w) => {
    for (const s of [-1, 1])
      for (const d of [0, 4, 8])
        art.part(
          art
            .mask()
            .line(24 + s * (w - 3), y - 2, 24 + s * (w + 1 + d / 2), y - 4 + d / 4, 1.4)
            .line(24 + s * (w + 1 + d / 2), y - 4 + d / 4, 24 + s * (w + d / 1.5), 44, 1.4, 1),
          RED,
        );
  },
  arms: (art, y, w) => {
    for (let i = 0; i < 5; i++) {
      const x = 24 + (i - 2) * w * 0.45;
      bend(art, [x, y - 1], [x + (i % 2 ? 4 : -4), y + 4], [x + (i - 2) * 2, 44], 3.4, 1.4, ACCENT);
    }
  },
  wheels: (art, y, w) => {
    for (const d of [-1, 1]) {
      const x = 24 + d * w * 0.6;
      oval(art, x, 40, 4, 4, DARK);
      oval(art, x, 40, 1.4, 1.4, WHITE);
    }
  },
  wings: (art, y, w) => {
    for (const s of [-1, 1])
      shape(
        art,
        [
          [24 + s * (w - 2), y - 12],
          [24 + s * (w + 11), y - 22],
          [24 + s * (w + 10), y - 12],
          [24 + s * (w + 6), y - 6],
          [24 + s * (w - 2), y - 5],
        ],
        WHITE,
      );
    limbs.two(art, y, w);
  },
  snail: (art, y, w) => {
    art.part(
      art.mask().polygon([
        [24 - w - 5, 44],
        [24 - w, y],
        [24 + w, y],
        [24 + w + 7, y + 1],
        [24 + w + 8, 44],
      ]),
      BEAK,
    );
  },
  paws: (art, y, w) => {
    for (const d of [-0.7, 0.5]) {
      stroke(art, 24 + d * w, y, 24 + d * w, 42, 4, 4, FAR);
      oval(art, 24 + d * w + 1, 43, 3, 1.6, BODY);
    }
  },
};
/** ACCENT thing that has come alive. It is drawn from y 6 to `foot`, `w` pixels to each side of the middle. */
const alive =
  (
    limb: Limb,
    foot: number,
    w: number,
    eyes: [number, number][],
    draw: (art: Canvas) => void,
    top = 10,
  ): Draw =>
  (art) => {
    limbs[limb](art, foot, w);
    draw(art);
    for (const [x, y] of eyes) eye(art, x, y);
    return { x: 24, y: top, hx: 24, hy: top + 5, hr: 4 };
  };

export const LIVING: readonly Creature[] = [
  made(
    "Anchor",
    "trust",
    "7d8ba3 c94a3f",
    "harbor steady hold",
    alive(
      "two",
      38,
      8,
      [
        [22, 24],
        [26, 24],
      ],
      (art) => {
        art.part(art.mask().ellipse(24, 10, 4, 4).ellipse(24, 10, 1.4, 1.4, 0), BODY);
        box(art, 17, 16, 31, 18, BODY);
        box(art, 22, 14, 26, 37, BODY);
        bend(art, [11, 28], [14, 39], [24, 38], 3, 4, BODY);
        bend(art, [37, 28], [34, 39], [24, 38], 3, 4, BODY);
      },
      7,
    ),
  ),
  made(
    "Padlock",
    "trust",
    "e7b03c 8a8f9c",
    "key secret safe",
    alive(
      "four",
      36,
      10,
      [
        [20, 24],
        [27, 24],
      ],
      (art) => {
        art.part(
          art.mask().curve([17, 21], [17, 6], [24, 7], 3).curve([31, 21], [31, 6], [24, 7], 3),
          ACCENT,
        );
        box(art, 14, 20, 34, 36, BODY);
        oval(art, 24, 30, 1.6, 1.6, DARK);
        box(art, 23, 31, 25, 33, DARK);
      },
      7,
    ),
  ),
  made(
    "Umbrella",
    "trust",
    "4f86c6 f2f0e6",
    "rain shelter protect",
    alive(
      "boots",
      37,
      4,
      [
        [20, 18],
        [27, 18],
      ],
      (art) => {
        box(art, 23, 20, 25, 37, ACCENT);
        art.part(
          art
            .mask()
            .fill(
              6,
              6,
              42,
              24,
              (x, y) =>
                ((x - 24) / 18) ** 2 + ((y - 24) / 17) ** 2 <= 1 &&
                y < 24 - Math.abs(((x + 1) % 9) - 4) * 0.6,
            ),
          BODY,
        );
        for (const x of [15, 33]) thin(art, 24, 7, x, 22, 3);
        box(art, 23, 4, 25, 6, ACCENT);
      },
      6,
    ),
  ),
  made(
    "Lifebuoy",
    "trust",
    "f4efe4 e0503f",
    "save rescue drown",
    alive(
      "arms",
      36,
      12,
      [
        [20, 12],
        [27, 12],
      ],
      (art) => {
        art.part(art.mask().ellipse(24, 23, 14, 14).ellipse(24, 23, 5.5, 5.5, 0), BODY);
        art.mark(
          art.mask().fill(0, 0, 47, 47, (x, y) => Math.abs(Math.abs(x - 24) - Math.abs(y - 23)) < 4),
          ACCENT,
        );
      },
      9,
    ),
  ),
  made(
    "Castle",
    "power",
    "9a97a8 d8475a",
    "fortress kingdom wall",
    alive(
      "four",
      37,
      14,
      [
        [19, 24],
        [28, 24],
      ],
      (art) => {
        for (const x of [8, 33]) box(art, x, 12, x + 7, 37, BODY);
        box(art, 14, 19, 34, 37, BODY);
        for (const x of [8, 12, 15, 20, 25, 30, 33, 37])
          box(art, x, x < 13 || x > 32 ? 9 : 16, x + 2, x < 13 || x > 32 ? 12 : 19, BODY);
        box(art, 21, 30, 27, 37, DARK);
        stroke(art, 11, 2, 11, 9, 1, 1, DARK);
        shape(
          art,
          [
            [12, 2],
            [18, 4],
            [12, 6],
          ],
          ACCENT,
        );
      },
      14,
    ),
  ),
  made(
    "Throne",
    "power",
    "b3322f e7b03c",
    "king queen seat",
    alive(
      "paws",
      36,
      11,
      [
        [20, 15],
        [27, 15],
      ],
      (art) => {
        box(art, 14, 8, 34, 33, ACCENT);
        box(art, 17, 11, 31, 27, BODY);
        box(art, 11, 27, 37, 36, ACCENT);
        box(art, 14, 27, 34, 30, BODY);
        for (const x of [14, 24, 34]) oval(art, x, 7, 1.8, 1.8, ACCENT);
      },
      7,
    ),
  ),
  made(
    "Cannon",
    "power",
    "4b4f5e a5673a",
    "war attack fire",
    alive(
      "wheels",
      37,
      13,
      [
        [31, 17],
        [36, 15],
      ],
      (art) => {
        box(art, 12, 31, 34, 36, ACCENT);
        stroke(art, 14, 28, 38, 17, 14, 11, BODY);
        oval(art, 39, 17, 2.5, 5, DARK);
        stroke(art, 14, 24, 11, 19, 1, 1, WHITE);
        oval(art, 10, 18, 1.6, 1.6, BEAK);
      },
      16,
    ),
  ),
  made(
    "Trophy",
    "power",
    "f0bd3f 6b4a35",
    "win prize champion",
    alive(
      "two",
      38,
      8,
      [
        [20, 15],
        [27, 15],
      ],
      (art) => {
        for (const s of [-1, 1]) bend(art, [24 + s * 9, 11], [24 + s * 19, 12], [24 + s * 7, 22], 2, 2, BODY);
        art.part(
          art.mask().fill(13, 8, 35, 28, (x, y) => Math.abs(x - 24) < 11 - Math.max(0, y - 15) * 0.7),
          BODY,
        );
        box(art, 22, 27, 26, 32, BODY);
        box(art, 16, 32, 32, 38, ACCENT);
      },
      8,
    ),
  ),
  made(
    "Tombstone",
    "grief",
    "a3a7b3 6f9a5a",
    "grave bury rest",
    alive(
      "two",
      38,
      11,
      [
        [19, 19],
        [27, 19],
      ],
      (art) => {
        art.part(art.mask().rect(13, 18, 35, 37).ellipse(24, 18, 11, 10), BODY);
        for (const y of [27, 30]) thin(art, 18, y, 30, y, 3);
        oval(art, 14, 37, 4, 2.4, ACCENT);
        oval(art, 33, 37, 5, 2.4, ACCENT);
      },
      8,
    ),
  ),
  made(
    "Candle",
    "grief",
    "f5ecd6 8f97aa",
    "night light vigil",
    alive(
      "two",
      38,
      7,
      [
        [21, 24],
        [26, 24],
      ],
      (art) => {
        box(art, 19, 16, 29, 34, BODY);
        bend(art, [19, 17], [17, 22], [18, 25], 2, 2, BODY);
        box(art, 13, 34, 35, 38, ACCENT);
        thin(art, 24, 13, 24, 15, 1);
        shape(
          art,
          [
            [24, 3],
            [20, 10],
            [24, 14],
            [28, 10],
          ],
          BEAK,
        );
        oval(art, 24, 11, 1, 2, WHITE);
      },
      15,
    ),
  ),
  made(
    "Raincloud",
    "grief",
    "8c98b5 5f9fd6",
    "rain weep gray",
    alive(
      "wings",
      27,
      12,
      [
        [19, 18],
        [27, 18],
      ],
      (art) => {
        art.part(
          art.mask().ellipse(16, 21, 8, 7).ellipse(24, 16, 9, 9).ellipse(33, 21, 8, 7).rect(12, 21, 36, 27),
          BODY,
        );
        for (const [x, y] of [
          [14, 33],
          [24, 34],
          [34, 33],
          [19, 39],
          [29, 39],
        ] as const)
          oval(art, x, y, 1, 2, ACCENT);
      },
      8,
    ),
  ),
  made(
    "Willow",
    "grief",
    "7fa06a 7a5a44",
    "tree bend weep",
    alive(
      "paws",
      40,
      5,
      [
        [21, 28],
        [26, 28],
      ],
      (art) => {
        box(art, 20, 20, 28, 41, ACCENT);
        art.part(art.mask().ellipse(24, 14, 16, 10), BODY);
        for (const x of [9, 14, 19, 30, 35, 39])
          bend(art, [x, 14], [x + (x < 24 ? -3 : 3), 24], [x + (x < 24 ? -1 : 1), 33], 3, 1.4, BODY);
      },
      5,
    ),
  ),
  made(
    "Gavel",
    "justice",
    "9a5f3a e0b24a",
    "judge court verdict",
    alive(
      "four",
      38,
      11,
      [
        [20, 14],
        [27, 14],
      ],
      (art) => {
        box(art, 14, 35, 34, 39, BODY);
        stroke(art, 24, 21, 24, 35, 3, 3, BODY);
        box(art, 11, 9, 37, 21, BODY);
        for (const x of [14, 33]) box(art, x, 8, x + 2, 22, ACCENT);
      },
      8,
    ),
  ),
  made(
    "Marble column",
    "justice",
    "ece9e2 b7b1a4",
    "temple ancient order",
    alive(
      "boots",
      38,
      8,
      [
        [20, 19],
        [27, 19],
      ],
      (art) => {
        box(art, 16, 12, 32, 34, BODY);
        for (const x of [19, 24, 29]) thin(art, x, 24, x, 33, 3);
        box(art, 12, 33, 36, 38, BODY);
        box(art, 12, 8, 36, 12, BODY);
        for (const x of [13, 35]) oval(art, x, 13, 2.4, 2.4, ACCENT);
      },
      8,
    ),
  ),
  made(
    "Scroll",
    "justice",
    "f3e3bd b5522f",
    "law treaty document",
    alive(
      "two",
      37,
      9,
      [
        [20, 16],
        [27, 16],
      ],
      (art) => {
        box(art, 14, 10, 34, 34, BODY);
        for (const y of [22, 25, 28]) thin(art, 18, y, 30, y, 6);
        for (const y of [8, 35]) {
          box(art, 11, y - 2, 37, y + 2, BODY);
          for (const x of [10, 38]) oval(art, x, y, 1.4, 2.4, ACCENT);
        }
      },
      6,
    ),
  ),
  made(
    "Bell",
    "justice",
    "e0aa3e a37424",
    "alarm ring town",
    alive(
      "crab",
      34,
      11,
      [
        [20, 20],
        [27, 20],
      ],
      (art) => {
        oval(art, 24, 36, 3, 3, ACCENT);
        art.part(
          art
            .mask()
            .fill(
              8,
              8,
              40,
              34,
              (x, y) => Math.abs(x - 24) <= 5 + Math.max(0, y - 10) * 0.18 + (y > 26 ? (y - 26) * 0.9 : 3),
            ),
          BODY,
        );
        box(art, 11, 31, 37, 34, ACCENT);
        oval(art, 24, 7, 2.4, 2.4, ACCENT);
      },
      6,
    ),
  ),
  made(
    "Robot",
    "technology",
    "9fb0bf e0574a",
    "automatic machine human",
    alive(
      "boots",
      38,
      9,
      [],
      (art) => {
        for (const s of [-1, 1]) {
          stroke(art, 24 + s * 10, 24, 24 + s * 15, 30, 3, 3, DARK);
          oval(art, 24 + s * 15, 32, 2.4, 2.4, ACCENT);
        }
        box(art, 15, 22, 33, 37, BODY);
        box(art, 19, 26, 29, 32, DARK);
        for (const x of [21, 24, 27]) art.put(x, 29, x === 24 ? 17 : 20);
        box(art, 14, 8, 34, 21, BODY);
        stroke(art, 24, 4, 24, 8, 1, 1, DARK);
        oval(art, 24, 3, 1.6, 1.6, ACCENT);
        oval(art, 19, 14, 2.8, 2.8, WHITE);
        oval(art, 29, 14, 2.8, 2.8, WHITE);
        eye(art, 19, 14);
        eye(art, 29, 14);
        thin(art, 20, 19, 28, 19, 1);
      },
      2,
    ),
  ),
  made(
    "Television",
    "technology",
    "a8683c 5fc7b8",
    "watch screen news",
    alive(
      "two",
      36,
      12,
      [
        [18, 23],
        [25, 23],
      ],
      (art) => {
        stroke(art, 22, 11, 15, 3, 1, 1, DARK);
        stroke(art, 26, 11, 33, 3, 1, 1, DARK);
        box(art, 9, 12, 39, 36, BODY);
        box(art, 12, 15, 31, 32, ACCENT);
        for (const y of [18, 22, 27]) oval(art, 35, y, 1.4, 1.4, BEAK);
      },
      12,
    ),
  ),
  made(
    "Rocket",
    "technology",
    "f1eee6 d8475a",
    "space launch moon",
    alive(
      "arms",
      38,
      6,
      [
        [21, 23],
        [26, 23],
      ],
      (art) => {
        shape(
          art,
          [
            [16, 28],
            [9, 39],
            [17, 37],
          ],
          ACCENT,
        );
        shape(
          art,
          [
            [32, 28],
            [39, 39],
            [31, 37],
          ],
          ACCENT,
        );
        art.part(
          art.mask().fill(12, 5, 36, 37, (x, y) => ((x - 24) / 9) ** 2 + ((y - 26) / 22) ** 2 <= 1 && y < 37),
          BODY,
        );
        art.part(
          art.mask().fill(12, 3, 36, 14, (x, y) => ((x - 24) / 9) ** 2 + ((y - 26) / 22) ** 2 <= 1),
          ACCENT,
        );
        oval(art, 24, 31, 2.4, 2.4, DARK);
      },
      4,
    ),
  ),
  made(
    "Light bulb",
    "technology",
    "ffe27a 98a0ae",
    "invent idea electric",
    alive(
      "two",
      38,
      5,
      [
        [20, 17],
        [27, 17],
      ],
      (art) => {
        oval(art, 24, 17, 12, 12, BODY);
        shape(
          art,
          [
            [17, 24],
            [31, 24],
            [28, 31],
            [20, 31],
          ],
          BODY,
        );
        box(art, 19, 30, 29, 38, ACCENT);
        for (const y of [32, 35]) thin(art, 20, y, 28, y, 6);
        thin(art, 21, 25, 24, 22, 21);
        thin(art, 24, 22, 27, 25, 21);
      },
      5,
    ),
  ),
  made(
    "Mirror",
    "identity",
    "a8d5e0 d9a440",
    "reflection face beauty",
    alive(
      "paws",
      39,
      8,
      [
        [20, 17],
        [27, 17],
      ],
      (art) => {
        box(art, 16, 35, 32, 39, ACCENT);
        box(art, 22, 31, 26, 36, ACCENT);
        oval(art, 24, 18, 13, 15, ACCENT);
        oval(art, 24, 18, 9.5, 11.5, BODY);
        thin(art, 17, 24, 22, 28, 9);
        thin(art, 17, 20, 19, 22, 9);
      },
      4,
    ),
  ),
  made(
    "Nesting doll",
    "identity",
    "d8475a f3d9b4",
    "inside hide layer",
    alive(
      "two",
      41,
      8,
      [],
      (art) => {
        oval(art, 24, 31, 12, 11, BODY);
        oval(art, 24, 15, 9, 9, BODY);
        oval(art, 24, 16, 6, 6, ACCENT);
        eye(art, 21, 15);
        eye(art, 26, 15);
        art.put(24, 19, 17);
        art.flat(art.mask().line(12, 29, 36, 29, 1), 20);
        for (const [x, y] of [
          [24, 35],
          [21, 34],
          [27, 34],
          [24, 32],
          [24, 38],
        ] as const)
          oval(art, x, y, 1.2, 1.2, BEAK);
      },
      7,
    ),
  ),
  made(
    "Wardrobe",
    "identity",
    "9d6b45 d9b98a",
    "dress clothes change",
    alive(
      "four",
      38,
      13,
      [
        [17, 17],
        [29, 17],
      ],
      (art) => {
        box(art, 10, 7, 38, 38, BODY);
        box(art, 8, 5, 40, 8, ACCENT);
        box(art, 12, 11, 22, 35, ACCENT);
        box(art, 26, 11, 36, 35, ACCENT);
        art.put(21, 24, 1);
        art.put(27, 24, 1);
        art.put(21, 25, 1);
        art.put(27, 25, 1);
      },
      4,
    ),
  ),
  made("Ghost", "identity", "f3f1f7 c9c3dc", "haunt vanish spirit", (art) => {
    art.part(
      art
        .mask()
        .fill(8, 5, 40, 44, (x, y) =>
          y < 20
            ? ((x - 24) / 14) ** 2 + ((y - 20) / 14) ** 2 <= 1
            : Math.abs(x - 24) <= 14 && y < 41 + Math.round(Math.sin(x * 0.9) * 3),
        ),
      BODY,
    );
    for (const s of [-1, 1]) {
      oval(art, 24 + s * 5, 19, 2.4, 3.4, DARK);
      art.put(24 + s * 5 - 1, 17, 9);
    }
    oval(art, 24, 27, 2, 2.6, DARK);
    return { x: 24, y: 7, hx: 24, hy: 17, hr: 6 };
  }),
  made(
    "Banana",
    "humor",
    "f6d23f 7a5a34",
    "slip fruit silly",
    alive(
      "boots",
      38,
      4,
      [
        [22, 20],
        [28, 20],
      ],
      (art) => {
        art.part(
          art.mask().curve([31, 6], [36, 28], [14, 37], 6, 12).curve([31, 6], [34, 26], [20, 33], 10, 8),
          BODY,
        );
        stroke(art, 30, 8, 29, 3, 3, 3, ACCENT);
        oval(art, 13, 38, 2, 2, ACCENT);
      },
      6,
    ),
  ),
  made(
    "Party balloon",
    "humor",
    "e8506a ffd0d8",
    "party birthday pop",
    alive(
      "two",
      36,
      2,
      [
        [20, 17],
        [27, 17],
      ],
      (art) => {
        oval(art, 24, 18, 13, 14, BODY);
        shape(
          art,
          [
            [24, 31],
            [20, 36],
            [28, 36],
          ],
          BODY,
        );
        oval(art, 17, 11, 2, 3.4, ACCENT);
        art.flat(art.mask().curve([20, 24], [24, 28], [29, 24], 1), 1);
      },
      4,
    ),
  ),
  made(
    "Jack-in-the-box",
    "humor",
    "5a86d8 f0bd3f",
    "surprise box jump",
    alive(
      "two",
      42,
      10,
      [],
      (art) => {
        box(art, 12, 28, 36, 42, BODY);
        shape(
          art,
          [
            [24, 30],
            [19, 35],
            [24, 40],
            [29, 35],
          ],
          ACCENT,
        );
        for (const y of [27, 24, 21]) oval(art, 24, y, 5, 1.4, WHITE);
        oval(art, 24, 14, 7, 7, [26, 27, 28]);
        for (const s of [-1, 1])
          bend(art, [24 + s * 3, 8], [24 + s * 9, 2], [24 + s * 12, 9], 4, 2, s < 0 ? RED : ACCENT);
        oval(art, 24, 16, 1.4, 1.4, RED);
        eye(art, 20, 13);
        eye(art, 27, 13);
        art.flat(art.mask().curve([20, 18], [24, 21], [28, 18], 1), 1);
      },
      6,
    ),
  ),
  made(
    "Ice cream",
    "humor",
    "f6a9c4 dba45c",
    "sweet melt summer",
    alive(
      "wings",
      37,
      8,
      [
        [20, 16],
        [27, 16],
      ],
      (art) => {
        shape(
          art,
          [
            [14, 22],
            [34, 22],
            [24, 42],
          ],
          ACCENT,
        );
        thin(art, 18, 25, 26, 37, 6);
        thin(art, 30, 25, 22, 37, 6);
        oval(art, 24, 16, 11, 9, BODY);
        for (const x of [15, 21, 28, 33]) oval(art, x, 23, 2.4, 2.4, BODY);
        oval(art, 24, 6, 2.4, 2.4, RED);
      },
      5,
    ),
  ),
  made(
    "Hammer",
    "work",
    "9aa3b0 b5743f",
    "nail build strike",
    alive(
      "boots",
      38,
      3,
      [
        [18, 13],
        [25, 13],
      ],
      (art) => {
        box(art, 21, 17, 27, 38, ACCENT);
        box(art, 13, 7, 33, 19, BODY);
        shape(
          art,
          [
            [33, 8],
            [42, 14],
            [33, 16],
          ],
          BODY,
        );
      },
      7,
    ),
  ),
  made(
    "Toolbox",
    "work",
    "d8473c 8b93a0",
    "repair fix tool",
    alive(
      "wheels",
      37,
      13,
      [
        [18, 26],
        [28, 26],
      ],
      (art) => {
        stroke(art, 30, 20, 36, 8, 2, 2, ACCENT);
        oval(art, 36, 7, 3, 3, ACCENT);
        art.part(art.mask().curve([17, 18], [24, 9], [31, 18], 2), DARK);
        box(art, 9, 18, 39, 37, BODY);
        box(art, 9, 18, 39, 21, ACCENT);
        box(art, 22, 21, 26, 24, BEAK);
      },
      17,
    ),
  ),
  made(
    "Typewriter",
    "work",
    "4f8f88 f3eee0",
    "write type report",
    alive(
      "crab",
      38,
      13,
      [
        [18, 24],
        [28, 24],
      ],
      (art) => {
        box(art, 15, 5, 33, 18, ACCENT);
        for (const y of [8, 11]) thin(art, 18, y, 29, y, 6);
        box(art, 9, 16, 39, 20, DARK);
        shape(
          art,
          [
            [12, 20],
            [36, 20],
            [41, 38],
            [7, 38],
          ],
          BODY,
        );
        for (let x = 13; x < 37; x += 4) for (const y of [31, 34]) oval(art, x, y, 1, 1, WHITE);
      },
      5,
    ),
  ),
  made(
    "Briefcase",
    "work",
    "7a5138 e0b24a",
    "office business meeting",
    alive(
      "two",
      37,
      12,
      [
        [18, 24],
        [28, 24],
      ],
      (art) => {
        art.part(art.mask().curve([18, 15], [24, 7], [30, 15], 2.4), DARK);
        box(art, 8, 15, 40, 37, BODY);
        thin(art, 9, 28, 39, 28, 3);
        box(art, 22, 26, 26, 31, ACCENT);
      },
      14,
    ),
  ),
  made(
    "Mushroom",
    "nature",
    "d9473f f4ead6",
    "forest damp grow",
    alive(
      "paws",
      40,
      7,
      [
        [20, 28],
        [27, 28],
      ],
      (art) => {
        art.part(
          art.mask().polygon([
            [19, 20],
            [29, 20],
            [32, 40],
            [16, 40],
          ]),
          ACCENT,
        );
        art.part(
          art.mask().fill(6, 5, 42, 23, (x, y) => ((x - 24) / 17) ** 2 + ((y - 22) / 17) ** 2 <= 1 && y < 23),
          BODY,
        );
        for (const [x, y, r] of [
          [16, 15, 2.4],
          [25, 10, 2.8],
          [34, 17, 2],
        ] as const)
          oval(art, x, y, r, r, WHITE);
      },
      5,
    ),
  ),
  made(
    "Cactus",
    "nature",
    "5c9f5a e87c9a",
    "desert dry thorn",
    alive(
      "boots",
      38,
      5,
      [
        [21, 18],
        [26, 18],
      ],
      (art) => {
        bend(art, [20, 27], [10, 29], [11, 18], 5, 5, BODY);
        bend(art, [28, 31], [39, 31], [38, 21], 5, 5, BODY);
        art.part(art.mask().rect(18, 14, 30, 38).ellipse(24, 14, 6, 7), BODY);
        for (const [x, y] of [
          [20, 25],
          [27, 27],
          [22, 32],
          [28, 34],
        ] as const)
          art.put(x, y, 28);
        oval(art, 24, 6, 3, 2.4, ACCENT);
      },
      6,
    ),
  ),
  made(
    "Volcano",
    "nature",
    "6d5a5e ef6a35",
    "anger erupt burn",
    alive(
      "four",
      38,
      15,
      [
        [19, 24],
        [28, 24],
      ],
      (art) => {
        for (const [x, y] of [
          [24, 4],
          [18, 7],
          [31, 6],
        ] as const)
          oval(art, x, y, 1.6, 1.6, ACCENT);
        shape(
          art,
          [
            [18, 12],
            [30, 12],
            [42, 38],
            [6, 38],
          ],
          BODY,
        );
        oval(art, 24, 12, 6, 2.4, ACCENT);
        bend(art, [21, 12], [20, 18], [16, 21], 3, 2, ACCENT);
        bend(art, [28, 12], [31, 20], [33, 29], 3, 2, ACCENT);
      },
      11,
    ),
  ),
  made(
    "Oak tree",
    "nature",
    "5f9a52 85603f",
    "root leaf old",
    alive(
      "arms",
      38,
      5,
      [
        [21, 29],
        [26, 29],
      ],
      (art) => {
        box(art, 19, 22, 29, 38, ACCENT);
        art.part(
          art
            .mask()
            .ellipse(15, 17, 9, 8)
            .ellipse(24, 11, 10, 8)
            .ellipse(33, 17, 9, 8)
            .ellipse(24, 20, 10, 6),
          BODY,
        );
        for (const [x, y] of [
          [15, 18],
          [27, 11],
          [34, 19],
        ] as const)
          oval(art, x, y, 1.4, 1.4, RED);
      },
      4,
    ),
  ),
  made(
    "Camera",
    "memory",
    "4d5160 d9a440",
    "photograph picture lens",
    alive(
      "two",
      37,
      11,
      [],
      (art) => {
        box(art, 15, 12, 25, 17, BODY);
        box(art, 9, 16, 39, 37, BODY);
        box(art, 9, 16, 39, 20, ACCENT);
        oval(art, 24, 28, 8, 8, WHITE);
        oval(art, 24, 28, 5, 5, ACCENT);
        art.flat(art.mask().ellipse(24, 28, 2.6, 2.6), 8);
        art.put(23, 26, 9);
        art.put(22, 27, 9);
        box(art, 33, 13, 36, 15, RED);
      },
      11,
    ),
  ),
  made(
    "Cassette",
    "memory",
    "e08a4a f5efdf",
    "song record tape",
    alive(
      "boots",
      35,
      12,
      [
        [17, 22],
        [29, 22],
      ],
      (art) => {
        box(art, 8, 13, 40, 35, BODY);
        box(art, 11, 16, 37, 28, ACCENT);
        oval(art, 18, 23, 4, 4, WHITE);
        oval(art, 30, 23, 4, 4, WHITE);
        shape(
          art,
          [
            [15, 35],
            [17, 30],
            [31, 30],
            [33, 35],
          ],
          DARK,
        );
      },
      12,
    ),
  ),
  made(
    "Hourglass",
    "memory",
    "bfe0e6 a9713f",
    "wait time sand",
    alive(
      "two",
      39,
      9,
      [
        [20, 13],
        [27, 13],
      ],
      (art) => {
        shape(
          art,
          [
            [15, 9],
            [33, 9],
            [25, 23],
            [33, 36],
            [15, 36],
            [23, 23],
          ],
          BODY,
        );
        shape(
          art,
          [
            [18, 16],
            [30, 16],
            [24, 22],
          ],
          BEAK,
        );
        shape(
          art,
          [
            [17, 35],
            [31, 35],
            [24, 29],
          ],
          BEAK,
        );
        for (const y of [6, 37]) box(art, 12, y, 36, y + 2, ACCENT);
      },
      5,
    ),
  ),
  made(
    "Snow globe",
    "memory",
    "bcdcee a8543f",
    "winter snow small",
    alive(
      "snail",
      38,
      10,
      [
        [18, 24],
        [28, 24],
      ],
      (art) => {
        oval(art, 24, 20, 14, 14, BODY);
        shape(
          art,
          [
            [24, 11],
            [18, 21],
            [30, 21],
          ],
          [14, 14, 13],
        );
        shape(
          art,
          [
            [24, 10],
            [19, 19],
            [29, 19],
          ],
          FAR,
        );
        for (const [x, y] of [
          [15, 16],
          [32, 14],
          [34, 22],
          [14, 23],
          [20, 9],
        ] as const)
          art.put(x, y, 28);
        box(art, 13, 31, 35, 38, ACCENT);
      },
      6,
    ),
  ),
  made(
    "Heart",
    "love",
    "e8455f ff9db0",
    "heart beat love",
    alive(
      "boots",
      36,
      5,
      [
        [19, 18],
        [28, 18],
      ],
      (art) => {
        art.part(
          art
            .mask()
            .ellipse(17, 16, 8, 8)
            .ellipse(31, 16, 8, 8)
            .polygon([
              [9, 19],
              [39, 19],
              [24, 37],
            ]),
          BODY,
        );
        oval(art, 14, 13, 2, 2.6, ACCENT);
        art.flat(art.mask().curve([21, 24], [24, 27], [27, 24], 1), 1);
      },
      8,
    ),
  ),
  made(
    "Wedding cake",
    "love",
    "fbf5ec f2a3b5",
    "wedding marriage celebrate",
    alive(
      "two",
      38,
      12,
      [
        [20, 25],
        [27, 25],
      ],
      (art) => {
        for (const [a, y] of [
          [13, 30],
          [9, 20],
          [5, 11],
        ] as const) {
          box(art, 24 - a, y, 24 + a, y + 8, BODY);
          for (let x = 24 - a + 1; x < 24 + a; x += 4) oval(art, x, y + 1, 1.4, 1.4, ACCENT);
        }
        oval(art, 24, 7, 2.6, 2.6, RED);
      },
      5,
    ),
  ),
  made(
    "Teacup",
    "love",
    "f6f3ea 5a86c8",
    "tea warm share",
    alive(
      "paws",
      37,
      9,
      [
        [19, 23],
        [27, 23],
      ],
      (art) => {
        art.part(art.mask().ellipse(38, 24, 5, 5).ellipse(38, 24, 2.4, 2.4, 0), BODY);
        art.part(
          art.mask().fill(10, 15, 36, 34, (x, y) => Math.abs(x - 23) < 13 - Math.max(0, y - 24) * 0.8),
          BODY,
        );
        box(art, 10, 28, 34, 29, ACCENT);
        box(art, 9, 35, 38, 37, BODY);
        for (const x of [18, 24, 30]) art.flat(art.mask().curve([x, 12], [x + 3, 9], [x, 5], 1), 24);
      },
      14,
    ),
  ),
  made(
    "Gift box",
    "love",
    "5fae8a e8455f",
    "give present birthday",
    alive(
      "two",
      37,
      11,
      [
        [17, 26],
        [28, 26],
      ],
      (art) => {
        box(art, 12, 18, 36, 37, BODY);
        box(art, 10, 14, 38, 19, BODY);
        box(art, 22, 14, 26, 37, ACCENT);
        oval(art, 19, 10, 4, 3, ACCENT);
        oval(art, 29, 10, 4, 3, ACCENT);
        oval(art, 24, 12, 2, 2, ACCENT);
      },
      7,
    ),
  ),
  made(
    "Kite",
    "freedom",
    "ef6a45 f5c84a",
    "wind string sky",
    alive(
      "wings",
      27,
      4,
      [
        [20, 16],
        [27, 16],
      ],
      (art) => {
        shape(
          art,
          [
            [24, 2],
            [36, 17],
            [24, 32],
            [12, 17],
          ],
          BODY,
        );
        shape(
          art,
          [
            [24, 2],
            [36, 17],
            [24, 17],
          ],
          ACCENT,
        );
        bend(art, [24, 32], [30, 36], [22, 42], 1, 1, DARK);
      },
      4,
    ),
  ),
  made(
    "Paper plane",
    "freedom",
    "f7f5ef a9bfe0",
    "paper launch fold",
    alive(
      "two",
      36,
      5,
      [
        [28, 21],
        [33, 19],
      ],
      (art) => {
        shape(
          art,
          [
            [44, 12],
            [4, 22],
            [17, 27],
          ],
          BODY,
        );
        shape(
          art,
          [
            [44, 12],
            [17, 27],
            [20, 37],
          ],
          ACCENT,
        );
        shape(
          art,
          [
            [44, 12],
            [20, 37],
            [31, 31],
          ],
          BODY,
        );
      },
      17,
    ),
  ),
  made(
    "Hot-air balloon",
    "freedom",
    "e8604a f8d878",
    "rise float high",
    alive(
      "two",
      42,
      4,
      [
        [19, 16],
        [28, 16],
      ],
      (art) => {
        stroke(art, 14, 24, 20, 34, 1, 1, DARK);
        stroke(art, 34, 24, 28, 34, 1, 1, DARK);
        art.part(
          art
            .mask()
            .ellipse(24, 16, 14, 13)
            .polygon([
              [14, 24],
              [34, 24],
              [28, 30],
              [20, 30],
            ]),
          BODY,
        );
        art.mark(
          art.mask().fill(0, 0, 47, 31, (x) => x % 9 < 4),
          ACCENT,
        );
        box(art, 19, 34, 29, 42, [21, 21, 20]);
      },
      4,
    ),
  ),
  made(
    "Open door",
    "freedom",
    "4f86a8 ffe9a0",
    "door open threshold",
    alive(
      "four",
      38,
      9,
      [
        [27, 17],
        [34, 17],
      ],
      (art) => {
        box(art, 12, 6, 34, 38, DARK);
        fillBox(art, 14, 8, 32, 38, 5);
        shape(
          art,
          [
            [24, 8],
            [38, 4],
            [38, 41],
            [24, 38],
          ],
          BODY,
        );
        oval(art, 27, 25, 1.4, 1.4, BEAK);
      },
      5,
    ),
  ),
  made(
    "Walking house",
    "home",
    "f0d9ae c9483f",
    "house roof address",
    alive(
      "two",
      37,
      12,
      [
        [17, 24],
        [28, 24],
      ],
      (art) => {
        box(art, 32, 6, 36, 14, DARK);
        box(art, 11, 19, 37, 37, BODY);
        shape(
          art,
          [
            [24, 4],
            [42, 20],
            [6, 20],
          ],
          ACCENT,
        );
        box(art, 21, 29, 27, 37, [21, 21, 20]);
      },
      5,
    ),
  ),
  made(
    "Armchair",
    "home",
    "6f8f5a a9713f",
    "sofa rest sit",
    alive(
      "paws",
      38,
      12,
      [
        [19, 16],
        [28, 16],
      ],
      (art) => {
        art.part(art.mask().rect(13, 10, 35, 32).ellipse(24, 11, 11, 5), BODY);
        box(art, 14, 27, 34, 34, [4, 2, 4]);
        for (const x of [7, 34])
          art.part(
            art
              .mask()
              .rect(x, 22, x + 7, 38)
              .ellipse(x + 3.5, 22, 3.5, 3),
            BODY,
          );
        box(art, 14, 34, 34, 38, BODY);
      },
      7,
    ),
  ),
  made(
    "Standing lamp",
    "home",
    "f6d98a 6b5a4a",
    "evening light corner",
    alive(
      "two",
      40,
      5,
      [
        [19, 14],
        [28, 14],
      ],
      (art) => {
        box(art, 23, 20, 25, 37, ACCENT);
        oval(art, 24, 38, 8, 2.4, ACCENT);
        shape(
          art,
          [
            [17, 5],
            [31, 5],
            [38, 21],
            [10, 21],
          ],
          BODY,
        );
      },
      5,
    ),
  ),
  made(
    "Cooking pot",
    "home",
    "5a6478 ef8a4a",
    "cook soup dinner",
    alive(
      "crab",
      36,
      13,
      [
        [18, 24],
        [28, 24],
      ],
      (art) => {
        for (const x of [17, 24, 31]) art.flat(art.mask().curve([x, 11], [x + 3, 7], [x, 3], 1), 24);
        for (const x of [8, 40]) oval(art, x, 24, 3, 2, DARK);
        art.part(art.mask().rect(11, 18, 37, 31).ellipse(24, 31, 13, 5), BODY);
        box(art, 9, 15, 39, 18, ACCENT);
        oval(art, 24, 13, 2, 1.6, DARK);
      },
      12,
    ),
  ),
  made(
    "Pencil",
    "learning",
    "f5c33f f0a3a0",
    "write draw erase",
    alive(
      "boots",
      40,
      4,
      [
        [21, 22],
        [26, 22],
      ],
      (art) => {
        box(art, 18, 12, 30, 34, BODY);
        for (const x of [22, 26]) thin(art, x, 27, x, 34, 3);
        box(art, 18, 9, 30, 12, DARK);
        oval(art, 24, 6, 6, 4, ACCENT);
        shape(
          art,
          [
            [18, 34],
            [30, 34],
            [24, 43],
          ],
          WHITE,
        );
        oval(art, 24, 41, 1, 1, DARK);
      },
      4,
    ),
  ),
  made(
    "Desk globe",
    "learning",
    "4f9fd0 7fbf5f",
    "world country map",
    alive(
      "two",
      40,
      8,
      [
        [18, 17],
        [28, 17],
      ],
      (art) => {
        art.part(art.mask().ellipse(24, 18, 16, 16).ellipse(24, 18, 13.5, 13.5, 0), BEAK);
        oval(art, 24, 18, 12, 12, BODY);
        art.mark(
          art
            .mask()
            .ellipse(17, 12, 5, 4)
            .ellipse(31, 23, 5, 4)
            .ellipse(20, 27, 4, 2.4)
            .ellipse(32, 11, 3, 2),
          ACCENT,
        );
        box(art, 16, 36, 32, 40, DARK);
      },
      3,
    ),
  ),
  made(
    "Book stack",
    "learning",
    "4d7fb8 d8574a",
    "library read shelf",
    alive(
      "four",
      38,
      12,
      [
        [19, 20],
        [28, 20],
      ],
      (art) => {
        for (const [y, x, t] of [
          [32, 10, BODY],
          [25, 13, [14, 14, 13]],
          [17, 11, BODY],
          [10, 14, ACCENT],
        ] as const) {
          box(art, x, y, x + 26 - (y === 10 ? 4 : 0), y + 6, t === BODY || t === ACCENT ? t : [26, 27, 28]);
          thin(art, x + 2, y + 1, x + 2, y + 5, 9);
        }
      },
      10,
    ),
  ),
  made(
    "Ink bottle",
    "learning",
    "3f4a86 e9e5d8",
    "ink word pen",
    alive(
      "arms",
      38,
      9,
      [
        [19, 26],
        [27, 26],
      ],
      (art) => {
        stroke(art, 27, 12, 38, 1, 3, 5, ACCENT);
        box(art, 20, 11, 28, 17, DARK);
        shape(
          art,
          [
            [19, 16],
            [29, 16],
            [35, 24],
            [35, 38],
            [13, 38],
            [13, 24],
          ],
          BODY,
        );
        box(art, 16, 32, 32, 36, ACCENT);
      },
      10,
    ),
  ),
  made(
    "Pumpkin",
    "fear",
    "ef8a35 5f8a45",
    "autumn night costume",
    alive(
      "crab",
      35,
      14,
      [],
      (art) => {
        for (const x of [13, 35, 18, 30, 24]) oval(art, x, 24, x === 24 ? 7 : 6, 11, BODY);
        bend(art, [24, 13], [24, 8], [29, 6], 3, 3, ACCENT);
        shape(
          art,
          [
            [14, 22],
            [21, 22],
            [17, 17],
          ],
          DARK,
        );
        shape(
          art,
          [
            [27, 22],
            [34, 22],
            [31, 17],
          ],
          DARK,
        );
        art.flat(
          art.mask().polygon([
            [14, 27],
            [34, 27],
            [29, 32],
            [19, 32],
          ]),
          8,
        );
        fillBox(art, 20, 27, 22, 28, 2);
        fillBox(art, 27, 31, 28, 32, 2);
        art.put(17, 20, 20);
        art.put(31, 20, 20);
      },
      12,
    ),
  ),
  made(
    "Cauldron",
    "fear",
    "3d3f4d 86d15a",
    "witch poison brew",
    alive(
      "four",
      37,
      11,
      [
        [18, 24],
        [28, 24],
      ],
      (art) => {
        for (const [x, y, r] of [
          [17, 8, 2],
          [27, 5, 1.6],
          [31, 10, 2.4],
        ] as const)
          oval(art, x, y, r, r, ACCENT);
        art.part(art.mask().ellipse(24, 27, 15, 11), BODY);
        oval(art, 24, 16, 13, 3, ACCENT);
      },
      13,
    ),
  ),
  made(
    "Skull",
    "fear",
    "f4efe2 9aa39a",
    "death bone danger",
    alive(
      "two",
      38,
      6,
      [],
      (art) => {
        box(art, 17, 26, 31, 38, BODY);
        oval(art, 24, 18, 14, 12, BODY);
        for (const s of [-1, 1]) {
          oval(art, 24 + s * 6, 20, 3.6, 4, DARK);
          art.put(24 + s * 6, 20, 20);
          art.put(24 + s * 6 + 1, 20, 20);
        }
        shape(
          art,
          [
            [24, 24],
            [22, 28],
            [26, 28],
          ],
          DARK,
        );
        for (const x of [20, 24, 28]) thin(art, x, 32, x, 37, 1);
      },
      7,
    ),
  ),
  made(
    "Haunted bed",
    "fear",
    "8f6fae f3efe6",
    "sleep nightmare bed",
    alive(
      "paws",
      36,
      15,
      [
        [14, 18],
        [20, 18],
      ],
      (art) => {
        box(art, 6, 12, 9, 38, DARK);
        box(art, 38, 20, 41, 38, DARK);
        oval(art, 16, 24, 7, 4, ACCENT);
        shape(
          art,
          [
            [8, 27],
            [14, 24],
            [39, 27],
            [39, 36],
            [8, 36],
          ],
          BODY,
        );
        for (const x of [18, 26, 34]) thin(art, x, 27, x, 35, 3);
        oval(art, 17, 18, 7, 5, ACCENT);
      },
      14,
    ),
  ),
  made(
    "Compass",
    "travel",
    "d9a440 f6f1e2",
    "direction north lost",
    alive(
      "two",
      38,
      8,
      [
        [18, 16],
        [28, 16],
      ],
      (art) => {
        oval(art, 24, 6, 3, 3, BODY);
        oval(art, 24, 23, 15, 15, BODY);
        oval(art, 24, 23, 11.5, 11.5, ACCENT);
        shape(
          art,
          [
            [24, 14],
            [27, 24],
            [21, 24],
          ],
          RED,
        );
        shape(
          art,
          [
            [24, 33],
            [27, 24],
            [21, 24],
          ],
          DARK,
        );
      },
      5,
    ),
  ),
  made(
    "Steam train",
    "travel",
    "3f6f5f d8473c",
    "train railway station",
    alive(
      "wheels",
      37,
      14,
      [
        [32, 23],
        [37, 23],
      ],
      (art) => {
        oval(art, 33, 5, 4, 2.6, WHITE);
        oval(art, 27, 3, 3, 2, WHITE);
        box(art, 31, 9, 36, 18, DARK);
        box(art, 6, 10, 18, 36, BODY);
        box(art, 9, 14, 15, 21, BEAK);
        box(art, 18, 18, 38, 34, BODY);
        oval(art, 39, 26, 3, 8, ACCENT);
        box(art, 5, 33, 42, 37, ACCENT);
        oval(art, 24, 40, 4, 4, DARK);
      },
      9,
    ),
  ),
  made(
    "Tent",
    "travel",
    "ef9a45 7fae8a",
    "camp mountain sleep",
    alive(
      "crab",
      38,
      15,
      [
        [17, 27],
        [29, 27],
      ],
      (art) => {
        shape(
          art,
          [
            [24, 6],
            [43, 38],
            [5, 38],
          ],
          BODY,
        );
        shape(
          art,
          [
            [24, 14],
            [30, 38],
            [18, 38],
          ],
          DARK,
        );
        stroke(art, 24, 6, 24, 1, 1, 1, DARK);
        shape(
          art,
          [
            [25, 1],
            [31, 3],
            [25, 5],
          ],
          ACCENT,
        );
      },
      7,
    ),
  ),
  made(
    "Signpost",
    "travel",
    "a9774a 6f9a5a",
    "road path choose",
    alive(
      "boots",
      38,
      3,
      [
        [18, 12],
        [25, 12],
      ],
      (art) => {
        box(art, 22, 4, 26, 38, BODY);
        shape(
          art,
          [
            [11, 8],
            [33, 8],
            [39, 13],
            [33, 18],
            [11, 18],
          ],
          BODY,
        );
        shape(
          art,
          [
            [37, 22],
            [17, 22],
            [11, 26],
            [17, 30],
            [37, 30],
          ],
          ACCENT,
        );
        thin(art, 20, 26, 33, 26, 6);
      },
      4,
    ),
  ),
];
