import type { Canvas } from "../raster";
import { bend, box, ITEM, ITEM_TWO, limb, oval, shape } from "./ink";
import type { ItemKey } from "./words";

/** Something a creature carries or stands beside. It stands on `x`, `y` and is about 16 pixels wide and high. */
export interface Item {
  colors: readonly string[];
  draw(art: Canvas, x: number, y: number): void;
}

export const ITEMS: Readonly<Record<ItemKey, Item>> = {
  key: {
    colors: ["#f2c14e", "#b5842a", "#ffe59a", "#8a6a3a", "#5e4626", "#b9925a"],
    draw(art, x, y) {
      art.part(
        art
          .mask()
          .ellipse(x, y - 12, 4, 4)
          .ellipse(x, y - 12, 1.4, 1.4, 0),
        ITEM,
      );
      art.part(
        art
          .mask()
          .rect(x - 1, y - 8, x, y)
          .rect(x + 1, y - 1, x + 3, y)
          .rect(x + 1, y - 5, x + 3, y - 4),
        ITEM,
      );
    },
  },
  crown: {
    colors: ["#f5c542", "#b88722", "#ffe88f", "#d8475a", "#96293d", "#f58a95"],
    draw(art, x, y) {
      shape(
        art,
        [
          [x - 9, y],
          [x - 10, y - 11],
          [x - 5, y - 6],
          [x, y - 14],
          [x + 5, y - 6],
          [x + 10, y - 11],
          [x + 9, y],
        ],
        ITEM,
      );
      for (const d of [-6, 0, 6]) oval(art, x + d, y - 2, 1, 1, ITEM_TWO);
    },
  },
  chair: {
    colors: ["#b98a5a", "#80592f", "#dbb385", "#d8475a", "#96293d", "#f58a95"],
    draw(art, x, y) {
      box(art, x - 6, y - 17, x - 5, y, ITEM);
      box(art, x + 5, y - 7, x + 6, y, ITEM);
      box(art, x - 6, y - 17, x - 4, y - 9, ITEM);
      box(art, x - 6, y - 8, x + 7, y - 7, ITEM_TWO);
    },
  },
  scales: {
    colors: ["#e3b74a", "#a37c26", "#ffe08a", "#d5d9e4", "#969db2", "#ffffff"],
    draw(art, x, y) {
      box(art, x - 3, y - 1, x + 3, y, ITEM);
      art.part(art.mask().line(x, y, x, y - 15, 1), ITEM);
      art.part(art.mask().line(x - 8, y - 12, x + 8, y - 15, 1), ITEM);
      art.flat(
        art
          .mask()
          .line(x - 8, y - 12, x - 8, y - 6, 1)
          .line(x + 8, y - 15, x + 8, y - 10, 1),
        11,
      );
      shape(
        art,
        [
          [x - 12, y - 6],
          [x - 4, y - 6],
          [x - 6, y - 4],
          [x - 10, y - 4],
        ],
        ITEM_TWO,
      );
      shape(
        art,
        [
          [x + 4, y - 10],
          [x + 12, y - 10],
          [x + 10, y - 8],
          [x + 6, y - 8],
        ],
        ITEM_TWO,
      );
    },
  },
  screen: {
    colors: ["#e9e2cf", "#aaa08a", "#fffbee", "#57d6b8", "#2c8f7e", "#b9fff0"],
    draw(art, x, y) {
      box(art, x - 9, y - 17, x + 9, y - 1, ITEM);
      box(art, x - 6, y - 14, x + 6, y - 5, ITEM_TWO);
      art.flat(
        art
          .mask()
          .line(x - 4, y - 11, x + 2, y - 11, 1)
          .line(x - 4, y - 9, x + 4, y - 9, 1)
          .line(x - 4, y - 7, x, y - 7, 1),
        14,
      );
      art.put(x + 6, y - 3, 11);
      art.put(x + 4, y - 3, 11);
    },
  },
  mask: {
    colors: ["#fbf6ea", "#c4bba8", "#ffffff", "#d8475a", "#96293d", "#f58a95"],
    draw(art, x, y) {
      art.part(
        art.mask().polygon([
          [x - 8, y - 15],
          [x, y - 13],
          [x + 8, y - 15],
          [x + 8, y - 6],
          [x, y],
          [x - 8, y - 6],
        ]),
        ITEM,
      );
      art.flat(
        art
          .mask()
          .rect(x - 5, y - 10, x - 3, y - 9)
          .rect(x + 3, y - 10, x + 5, y - 9),
        1,
      );
      art.flat(art.mask().curve([x - 3, y - 5], [x, y - 2], [x + 3, y - 5], 1), 14);
      art.put(x - 6, y - 7, 13);
      art.put(x + 6, y - 7, 13);
    },
  },
  jester: {
    colors: ["#c9425a", "#8b2740", "#f0808c", "#f2c14e", "#b5842a", "#ffe59a"],
    draw(art, x, y) {
      bend(art, [x - 3, y - 3], [x - 6, y - 13], [x - 11, y - 5], 5, 2, ITEM);
      bend(art, [x + 3, y - 3], [x + 6, y - 13], [x + 11, y - 5], 5, 2, ITEM_TWO);
      bend(art, [x, y - 3], [x, y - 8], [x + 1, y - 12], 5, 2, ITEM);
      box(art, x - 6, y - 2, x + 6, y, ITEM_TWO);
      oval(art, x - 11, y - 4, 1, 1, ITEM_TWO);
      oval(art, x + 11, y - 4, 1, 1, ITEM);
      oval(art, x + 1, y - 12, 1, 1, ITEM_TWO);
    },
  },
  gear: {
    colors: ["#a8b0bf", "#6d7688", "#dde3ec", "#e39a3c", "#a3671f", "#ffc983"],
    draw(art, x, y) {
      const m = art.mask().ellipse(x, y - 9, 7, 7);
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        m.ellipse(x + Math.cos(a) * 8, y - 9 + Math.sin(a) * 8, 1.5, 1.5);
      }
      m.ellipse(x, y - 9, 2.4, 2.4, 0);
      art.part(m, ITEM);
    },
  },
  island: {
    colors: ["#e8c987", "#b2925a", "#fff0bd", "#4f9a4c", "#2f6b38", "#8fd07a"],
    draw(art, x, y) {
      oval(art, x, y, 10, 3, ITEM);
      bend(art, [x - 1, y - 2], [x - 2, y - 9], [x + 2, y - 14], 2, 1, [14, 14, 13]);
      for (const p of [
        [-7, -12],
        [-4, -18],
        [8, -11],
        [7, -18],
      ] as const)
        bend(art, [x + 2, y - 14], [x + 2 + p[0] / 2, y - 18], [x + 2 + p[0], y + p[1]], 2, 1, ITEM_TWO);
    },
  },
  clock: {
    colors: ["#f5eedb", "#bdb398", "#ffffff", "#a8643a", "#6f3f24", "#d99a68"],
    draw(art, x, y) {
      oval(art, x, y - 8, 8, 8, ITEM_TWO);
      oval(art, x, y - 8, 6, 6, ITEM);
      art.flat(
        art
          .mask()
          .line(x, y - 8, x, y - 12, 1)
          .line(x, y - 8, x + 3, y - 7, 1),
        1,
      );
      box(art, x - 1, y - 19, x + 1, y - 18, ITEM_TWO);
    },
  },
  letter: {
    colors: ["#fbf4e2", "#c7bb9d", "#ffffff", "#d8475a", "#96293d", "#f58a95"],
    draw(art, x, y) {
      box(art, x - 9, y - 12, x + 9, y, ITEM);
      art.flat(
        art
          .mask()
          .line(x - 8, y - 11, x, y - 5, 1)
          .line(x + 8, y - 11, x, y - 5, 1),
        11,
      );
      oval(art, x, y - 5, 2, 2, ITEM_TWO);
    },
  },
  cage: {
    colors: ["#d9b04c", "#957427", "#ffe08a", "#8f97aa", "#5c6479", "#c9d0de"],
    draw(art, x, y) {
      box(art, x - 8, y - 2, x + 8, y, ITEM);
      const m = art
        .mask()
        .curve([x - 7, y - 2], [x - 8, y - 17], [x, y - 16], 1)
        .curve([x + 7, y - 2], [x + 8, y - 17], [x, y - 16], 1);
      art.part(m, ITEM);
      art.flat(
        art
          .mask()
          .line(x - 3, y - 3, x - 3, y - 13, 1)
          .line(x + 1, y - 3, x + 1, y - 14, 1),
        10,
      );
      shape(
        art,
        [
          [x + 8, y - 3],
          [x + 14, y - 5],
          [x + 14, y - 13],
          [x + 8, y - 12],
        ],
        ITEM_TWO,
      );
    },
  },
  teapot: {
    colors: ["#7fa9d6", "#4c74a3", "#b9d6f3", "#f6f1e2", "#c6bda4", "#ffffff"],
    draw(art, x, y) {
      bend(art, [x - 6, y - 9], [x - 13, y - 8], [x - 6, y - 3], 2, 2, ITEM);
      limb(art, [x + 6, y - 4, x + 11, y - 10], 3, 2, ITEM);
      oval(art, x, y - 5, 7, 5, ITEM);
      box(art, x - 4, y - 11, x + 4, y - 10, ITEM_TWO);
      oval(art, x, y - 13, 1, 1, ITEM_TWO);
    },
  },
  lamp: {
    colors: ["#8b93a8", "#596078", "#c4cbda", "#ffd55e", "#e0a02f", "#fff3b0"],
    draw(art, x, y) {
      box(art, x - 5, y - 1, x + 5, y, ITEM);
      box(art, x - 4, y - 10, x + 4, y - 2, ITEM_TWO);
      box(art, x - 5, y - 12, x + 5, y - 11, ITEM);
      art.part(art.mask().curve([x - 4, y - 13], [x, y - 19], [x + 4, y - 13], 1), ITEM);
      art.flat(art.mask().line(x, y - 9, x, y - 3, 1), 11);
      art.flat(art.mask().ellipse(x, y - 5, 1.4, 2), 12);
    },
  },
  boat: {
    colors: ["#a9683f", "#713f26", "#d79a68", "#fbf4e2", "#c7bb9d", "#ffffff"],
    draw(art, x, y) {
      box(art, x, y - 17, x, y - 5, ITEM);
      shape(
        art,
        [
          [x + 2, y - 16],
          [x + 10, y - 6],
          [x + 2, y - 6],
        ],
        ITEM_TWO,
      );
      shape(
        art,
        [
          [x - 2, y - 13],
          [x - 8, y - 6],
          [x - 2, y - 6],
        ],
        ITEM_TWO,
      );
      shape(
        art,
        [
          [x - 11, y - 4],
          [x + 11, y - 4],
          [x + 7, y],
          [x - 7, y],
        ],
        ITEM,
      );
    },
  },
  flower: {
    colors: ["#5c9a52", "#386b3a", "#92c97d", "#e8647c", "#a93a59", "#ffa3ac"],
    draw(art, x, y) {
      limb(art, [x, y, x, y - 10], 1, 1, ITEM);
      oval(art, x - 4, y - 4, 3, 1, ITEM);
      oval(art, x + 4, y - 6, 3, 1, ITEM);
      for (const [a, b] of [
        [-4, -13],
        [4, -13],
        [0, -17],
        [0, -10],
      ] as const)
        oval(art, x + a, y + b, 2.6, 2.6, ITEM_TWO);
      oval(art, x, y - 13, 1.4, 1.4, [9, 15, 9]);
    },
  },
  book: {
    colors: ["#fbf4e2", "#c7bb9d", "#ffffff", "#4d7fb8", "#2f5482", "#8bb4e2"],
    draw(art, x, y) {
      shape(
        art,
        [
          [x - 12, y - 9],
          [x, y - 6],
          [x + 12, y - 9],
          [x + 12, y - 1],
          [x, y],
          [x - 12, y - 1],
        ],
        ITEM_TWO,
      );
      shape(
        art,
        [
          [x - 10, y - 11],
          [x - 1, y - 8],
          [x - 1, y - 2],
          [x - 10, y - 4],
        ],
        ITEM,
      );
      shape(
        art,
        [
          [x + 10, y - 11],
          [x + 1, y - 8],
          [x + 1, y - 2],
          [x + 10, y - 4],
        ],
        ITEM,
      );
      art.flat(
        art
          .mask()
          .line(x - 8, y - 8, x - 3, y - 6, 1)
          .line(x + 8, y - 8, x + 3, y - 6, 1),
        11,
      );
    },
  },
  bread: {
    colors: ["#d8984c", "#9c6128", "#f5c680", "#f7e6c0", "#cdb283", "#fff6dd"],
    draw(art, x, y) {
      oval(art, x, y - 4, 10, 5, ITEM);
      for (const d of [-5, 0, 5]) art.flat(art.mask().line(x + d - 1, y - 3, x + d + 1, y - 7, 1.6), 13);
    },
  },
  suitcase: {
    colors: ["#b0653f", "#753c25", "#dc9870", "#f2d49a", "#b59358", "#ffedc7"],
    draw(art, x, y) {
      art.part(art.mask().curve([x - 3, y - 12], [x, y - 17], [x + 3, y - 12], 1.4), ITEM);
      box(art, x - 10, y - 11, x + 10, y, ITEM);
      box(art, x - 6, y - 11, x - 5, y, ITEM_TWO);
      box(art, x + 5, y - 11, x + 6, y, ITEM_TWO);
    },
  },
  coat: {
    colors: ["#5f7a9c", "#3c5170", "#93b0cf", "#b98a5a", "#80592f", "#dbb385"],
    draw(art, x, y) {
      box(art, x, y - 19, x, y, ITEM_TWO);
      limb(art, [x - 5, y - 19, x + 5, y - 19], 1, 1, ITEM_TWO);
      shape(
        art,
        [
          [x - 4, y - 17],
          [x + 4, y - 17],
          [x + 8, y - 9],
          [x + 6, y - 3],
          [x - 6, y - 3],
          [x - 8, y - 9],
        ],
        ITEM,
      );
      art.flat(art.mask().line(x, y - 16, x, y - 4, 1), 11);
    },
  },
  ladder: {
    colors: ["#d3a35c", "#956c32", "#f3cd8e", "#d8475a", "#96293d", "#f58a95"],
    draw(art, x, y) {
      for (const d of [4, 8, 12, 16]) art.part(art.mask().line(x - 4, y - d, x + 4, y - d, 1), ITEM);
      box(art, x - 5, y - 20, x - 4, y, ITEM);
      box(art, x + 4, y - 20, x + 5, y, ITEM);
    },
  },
};
