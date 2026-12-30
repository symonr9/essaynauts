import { ACCENT, BEAK, bend, BODY, box, eye, limb, oval, RED, shape } from "./ink";
import { type Creature, made } from "./creature";

/** The first animal of each idea, drawn by hand. */
export const HANDMADE: readonly Creature[] = [
  made("Otter", "trust", "9a6a48 6f4932 c2936a f0d9b8 cfae86 fff1d8", "swim hold river", (art) => {
    bend(art, [12, 38], [4, 38], [2, 31], 5, 2, BODY);
    oval(art, 22, 37, 14, 6, BODY);
    art.mark(art.mask().ellipse(21, 34, 12, 4), ACCENT);
    limb(art, [11, 34, 9, 28], 4, 3, BODY);
    limb(art, [16, 33, 15, 27], 4, 3, BODY);
    oval(art, 39, 33, 6, 6, BODY);
    oval(art, 35, 27, 1.6, 1.6, BODY);
    oval(art, 43, 27, 1.6, 1.6, BODY);
    art.flat(art.mask().ellipse(40, 36, 3, 2), 5);
    art.put(40, 34, 8);
    art.put(41, 34, 8);
    eye(art, 37, 31);
    eye(art, 42, 31);
    limb(art, [29, 33, 27, 28], 3, 3, BODY);
    for (let x = 1; x < 47; x += 1) if ((x + 1) % 8 < 5) art.put(x, 44, 7);
    return { x: 22, y: 31 };
  }),
  made("Toad", "power", "5f9a4c 3f6d36 96c76c d8d47a a9a24c f2efab", "swamp croak", (art) => {
    oval(art, 8, 39, 6, 5, BODY);
    oval(art, 40, 39, 6, 5, BODY);
    oval(art, 24, 34, 16, 10, BODY);
    art.mark(art.mask().ellipse(24, 42, 12, 6), ACCENT);
    oval(art, 14, 26, 5, 5, BODY);
    oval(art, 34, 26, 5, 5, BODY);
    art.flat(art.mask().ellipse(14, 26, 3, 3), 7);
    art.flat(art.mask().ellipse(34, 26, 3, 3), 7);
    eye(art, 14, 26);
    eye(art, 33, 26);
    art.flat(art.mask().curve([13, 35], [24, 40], [35, 35], 1), 1);
    limb(art, [12, 44, 7, 44], 3, 3, BODY);
    limb(art, [36, 44, 41, 44], 3, 3, BODY);
    for (const [x, y] of [
      [20, 29],
      [29, 31],
      [24, 28],
    ] as const)
      art.put(x, y, 3);
    return { x: 24, y: 20 };
  }),
  made("Elephant", "grief", "7f8fae 5a688a acbad2 c8a7b8 94748a e6ccd8", "remember heavy", (art) => {
    box(art, 10, 35, 14, 44, BODY);
    box(art, 24, 35, 28, 44, BODY);
    bend(art, [7, 28], [3, 32], [5, 37], 2, 1, BODY);
    oval(art, 19, 30, 13, 9, BODY);
    box(art, 6, 36, 10, 44, BODY);
    box(art, 19, 36, 23, 44, BODY);
    oval(art, 35, 27, 7, 7, BODY);
    bend(art, [40, 28], [45, 34], [41, 42], 5, 3, BODY);
    oval(art, 30, 27, 5, 7, ACCENT);
    eye(art, 36, 26);
    limb(art, [38, 33, 42, 35], 2, 1, [9, 7, 9]);
    art.put(37, 29, 7);
    art.put(37, 30, 7);
    return { x: 15, y: 22 };
  }),
  made("Stag", "justice", "b9784a 865231 dda574 f3e3c4 c5ab84 fff6e2", "antler noble", (art) => {
    for (const x of [11, 26]) limb(art, [x + 2, 34, x + 2, 44], 2, 2, [3, 3, 2]);
    oval(art, 19, 31, 11, 6, BODY);
    for (const x of [10, 25]) limb(art, [x, 34, x - 1, 44], 2, 2, BODY);
    limb(art, [28, 29, 34, 21], 6, 5, BODY);
    oval(art, 36, 21, 5, 4, BODY);
    oval(art, 40, 23, 3, 2, ACCENT);
    bend(art, [33, 17], [27, 13], [28, 6], 2, 1, ACCENT);
    bend(art, [36, 17], [43, 13], [42, 6], 2, 1, ACCENT);
    limb(art, [29, 11, 25, 8], 1, 1, ACCENT);
    limb(art, [41, 11, 46, 8], 1, 1, ACCENT);
    eye(art, 35, 20);
    art.put(42, 22, 8);
    oval(art, 8, 28, 2, 2, ACCENT);
    art.mark(art.mask().ellipse(18, 36, 8, 3), ACCENT);
    return { x: 17, y: 26 };
  }),
  made("Snail", "technology", "c9a3d6 93699f e9cff0 6fd0c3 3f978e b5f0e6", "slow slime", (art) => {
    art.part(
      art.mask().polygon([
        [3, 44],
        [8, 39],
        [30, 39],
        [33, 33],
        [42, 33],
        [43, 40],
        [40, 44],
      ]),
      BODY,
    );
    limb(art, [36, 33, 36, 25], 2, 1, BODY);
    limb(art, [41, 33, 43, 26], 2, 1, BODY);
    oval(art, 36, 24, 2, 2, BODY);
    oval(art, 43, 25, 2, 2, BODY);
    eye(art, 36, 24);
    eye(art, 43, 25);
    art.flat(art.mask().curve([37, 39], [39, 41], [42, 39], 1), 1);
    return { x: 18, y: 38 };
  }),
  made("Fox", "identity", "d9693f 9f4429 f49a66 fbeede d3b9a2 ffffff", "clever trick", (art) => {
    bend(art, [15, 41], [1, 40], [6, 24], 9, 6, BODY);
    oval(art, 7, 23, 3, 4, ACCENT);
    art.part(
      art.mask().polygon([
        [19, 30],
        [31, 30],
        [36, 44],
        [14, 44],
      ]),
      BODY,
    );
    art.mark(art.mask().ellipse(26, 37, 4, 6), ACCENT);
    shape(
      art,
      [
        [20, 24],
        [19, 14],
        [26, 20],
      ],
      BODY,
    );
    shape(
      art,
      [
        [38, 24],
        [39, 14],
        [32, 20],
      ],
      BODY,
    );
    art.part(
      art.mask().polygon([
        [19, 22],
        [39, 22],
        [37, 28],
        [29, 34],
        [21, 28],
      ]),
      BODY,
    );
    art.flat(
      art.mask().polygon([
        [20, 27],
        [26, 29],
        [29, 33],
        [24, 31],
      ]),
      5,
    );
    art.flat(
      art.mask().polygon([
        [38, 27],
        [32, 29],
        [29, 33],
        [34, 31],
      ]),
      5,
    );
    eye(art, 24, 25);
    eye(art, 33, 25);
    art.put(29, 32, 8);
    art.put(28, 32, 8);
    box(art, 20, 41, 23, 44, ACCENT);
    box(art, 28, 41, 31, 44, ACCENT);
    return { x: 29, y: 20 };
  }),
  made("Goose", "humor", "f4f1e6 bdb8a8 ffffff f09a3e b9682a ffc47a", "honk silly", (art) => {
    limb(art, [18, 38, 16, 44], 2, 2, ACCENT);
    limb(art, [25, 38, 29, 43], 2, 2, ACCENT);
    limb(art, [14, 44, 19, 44], 2, 2, ACCENT);
    limb(art, [28, 43, 33, 41], 2, 2, ACCENT);
    shape(
      art,
      [
        [8, 31],
        [2, 25],
        [11, 26],
      ],
      BODY,
    );
    oval(art, 19, 32, 12, 8, BODY);
    bend(art, [27, 31], [34, 28], [30, 19], 5, 4, BODY);
    oval(art, 31, 17, 5, 4, BODY);
    shape(
      art,
      [
        [35, 15],
        [44, 13],
        [36, 18],
      ],
      ACCENT,
    );
    shape(
      art,
      [
        [35, 18],
        [43, 20],
        [35, 20],
      ],
      ACCENT,
    );
    eye(art, 31, 16);
    art.part(art.mask().ellipse(16, 31, 7, 4), [4, 3, 4]);
    return { x: 30, y: 13 };
  }),
  made("Ant", "work", "b5473c 7c2c2b e07a62 8c5a4a 5c3831 b98370", "carry colony", (art) => {
    for (const [a, b] of [
      [17, 10],
      [23, 22],
      [28, 34],
    ] as const)
      art.part(
        art
          .mask()
          .line(a + 1, 36, b + 1, 39, 1.4)
          .line(b + 1, 39, b, 44, 1.4),
        [3, 3, 2],
      );
    oval(art, 10, 34, 7, 5, BODY);
    oval(art, 23, 34, 5, 4, BODY);
    oval(art, 36, 33, 6, 5, BODY);
    art.part(art.mask().line(17, 34, 19, 34, 2), BODY);
    art.part(art.mask().line(28, 34, 31, 34, 2), BODY);
    art.mark(art.mask().rect(8, 28, 10, 40), ACCENT);
    bend(art, [38, 29], [41, 24], [45, 25], 1, 1, BODY);
    limb(art, [20, 32, 16, 26], 2, 1, BODY);
    limb(art, [26, 32, 31, 26], 2, 1, BODY);
    eye(art, 38, 32);
    limb(art, [41, 36, 44, 37], 2, 1, BODY);
    return { x: 23, y: 27 };
  }),
  made("Whale", "nature", "3f7fae 285a83 79b3d6 dfeef2 a3bfcb ffffff", "ocean deep", (art) => {
    bend(art, [10, 36], [2, 34], [4, 27], 5, 3, BODY);
    shape(
      art,
      [
        [4, 29],
        [0, 22],
        [7, 25],
      ],
      BODY,
    );
    shape(
      art,
      [
        [4, 29],
        [11, 22],
        [8, 28],
      ],
      BODY,
    );
    oval(art, 25, 35, 18, 9, BODY);
    art.mark(art.mask().ellipse(28, 43, 17, 6), ACCENT);
    for (const x of [24, 28, 32, 36]) art.flat(art.mask().line(x, 40, x - 1, 43, 1), 6);
    eye(art, 36, 34);
    shape(
      art,
      [
        [22, 39],
        [14, 46],
        [26, 42],
      ],
      BODY,
    );
    return { x: 22, y: 26 };
  }),
  made(
    "Three-headed tortoise",
    "memory",
    "8aa25a 5d7239 bdd088 a8764e 744d32 d3a57a",
    "past slow old",
    (art) => {
      box(art, 9, 38, 13, 44, BODY);
      box(art, 24, 38, 28, 44, BODY);
      bend(art, [27, 34], [33, 32], [34, 26], 4, 3, BODY);
      bend(art, [27, 36], [35, 36], [39, 32], 4, 3, BODY);
      bend(art, [27, 38], [33, 41], [37, 40], 4, 3, BODY);
      oval(art, 36, 24, 4, 3, BODY);
      oval(art, 41, 31, 4, 3, BODY);
      oval(art, 39, 39, 4, 3, BODY);
      eye(art, 37, 23);
      eye(art, 42, 30);
      eye(art, 40, 38);
      art.part(
        art.mask().fill(4, 24, 31, 39, (x, y) => ((x - 18) / 13) ** 2 + ((y - 39) / 14) ** 2 <= 1 && y <= 39),
        ACCENT,
      );
      for (const x of [12, 18, 24]) art.flat(art.mask().line(x, 28, x, 38, 1), 6);
      art.flat(art.mask().line(6, 34, 30, 34, 1), 6);
      return { x: 18, y: 26 };
    },
  ),
  made("Pair of birds", "love", "e58aa2 ab5673 ffbccb 6fa3cf 44719a a8cdeb", "couple together", (art) => {
    limb(art, [14, 40, 14, 44], 1, 1, [20, 21, 22]);
    limb(art, [33, 40, 33, 44], 1, 1, [20, 21, 22]);
    shape(
      art,
      [
        [6, 36],
        [1, 43],
        [10, 40],
      ],
      BODY,
    );
    shape(
      art,
      [
        [42, 36],
        [47, 43],
        [38, 40],
      ],
      ACCENT,
    );
    oval(art, 14, 34, 8, 8, BODY);
    oval(art, 34, 34, 8, 8, ACCENT);
    oval(art, 18, 27, 5, 5, BODY);
    oval(art, 30, 27, 5, 5, ACCENT);
    eye(art, 18, 26);
    eye(art, 29, 26);
    shape(
      art,
      [
        [22, 28],
        [24, 30],
        [21, 31],
      ],
      [20, 21, 22],
    );
    shape(
      art,
      [
        [26, 28],
        [24, 30],
        [27, 31],
      ],
      [20, 21, 22],
    );
    oval(art, 10, 35, 4, 5, [3, 3, 2]);
    oval(art, 38, 35, 4, 5, [6, 6, 5]);
    return { x: 24, y: 23 };
  }),
  made("Swallow", "freedom", "4c6fc4 324b8d 89a8ee f5c04f b98a2c ffe29a", "fly wing", (art) => {
    shape(
      art,
      [
        [22, 17],
        [4, 2],
        [1, 12],
        [14, 22],
      ],
      [3, 3, 2],
    );
    shape(
      art,
      [
        [10, 20],
        [0, 20],
        [2, 27],
        [12, 23],
      ],
      BODY,
    );
    oval(art, 22, 19, 13, 5, BODY);
    oval(art, 35, 16, 5, 5, BODY);
    shape(
      art,
      [
        [39, 14],
        [46, 17],
        [39, 18],
      ],
      ACCENT,
    );
    shape(
      art,
      [
        [16, 18],
        [18, 2],
        [30, 4],
        [28, 18],
      ],
      BODY,
    );
    for (const x of [20, 24]) art.flat(art.mask().line(x, 5, x + 1, 14, 1), 4);
    art.mark(art.mask().ellipse(24, 23, 9, 3), ACCENT);
    eye(art, 36, 15);
    return { x: 23, y: 46, hang: 23 };
  }),
  made("Hen", "home", "e0a45c a56d33 f8cd8c c9483f 8b2b2b ee8372", "egg nest", (art) => {
    limb(art, [20, 40, 20, 44], 1, 1, ACCENT);
    limb(art, [27, 40, 27, 44], 1, 1, ACCENT);
    art.flat(art.mask().line(18, 44, 22, 44, 1).line(25, 44, 29, 44, 1), 6);
    shape(
      art,
      [
        [13, 32],
        [3, 20],
        [9, 18],
        [18, 26],
      ],
      BODY,
    );
    shape(
      art,
      [
        [13, 32],
        [8, 17],
        [14, 17],
        [20, 27],
      ],
      BODY,
    );
    oval(art, 23, 32, 13, 9, BODY);
    limb(art, [31, 28, 35, 21], 8, 6, BODY);
    oval(art, 35, 13, 1.6, 2, RED);
    oval(art, 38, 14, 1.6, 2, RED);
    oval(art, 36, 19, 5, 5, BODY);
    shape(
      art,
      [
        [40, 18],
        [46, 20],
        [40, 21],
      ],
      BEAK,
    );
    oval(art, 39, 25, 1.4, 2, RED);
    oval(art, 19, 32, 7, 4, [3, 3, 2]);
    eye(art, 37, 18);
    return { x: 20, y: 24 };
  }),
  made("Owl", "learning", "8b6f9e 5e4871 b79bcb f1dfb4 c4ac7d fff3d2", "wise night", (art) => {
    oval(art, 24, 33, 12, 11, BODY);
    art.mark(art.mask().ellipse(24, 36, 7, 8), ACCENT);
    for (const [x, y] of [
      [21, 33],
      [26, 33],
      [23, 37],
      [28, 37],
      [20, 38],
    ] as const)
      art.put(x, y, 6);
    oval(art, 12, 33, 3, 8, [3, 3, 2]);
    oval(art, 36, 33, 3, 8, [3, 3, 2]);
    shape(
      art,
      [
        [14, 22],
        [12, 11],
        [21, 16],
      ],
      BODY,
    );
    shape(
      art,
      [
        [34, 22],
        [36, 11],
        [27, 16],
      ],
      BODY,
    );
    oval(art, 24, 21, 11, 7, BODY);
    oval(art, 19, 21, 4, 4, ACCENT);
    oval(art, 29, 21, 4, 4, ACCENT);
    eye(art, 19, 21);
    eye(art, 28, 21);
    shape(
      art,
      [
        [22, 25],
        [26, 25],
        [24, 29],
      ],
      BEAK,
    );
    art.flat(art.mask().rect(19, 44, 21, 44).rect(27, 44, 29, 44), 6);
    return { x: 24, y: 15 };
  }),
  made("Hare", "fear", "c7bda9 8f836f e8e0d0 e9a6a0 b06c6b ffd0c9", "run alert", (art) => {
    oval(art, 7, 37, 3, 3, [9, 7, 9]);
    oval(art, 17, 36, 11, 8, BODY);
    oval(art, 13, 41, 7, 3, BODY);
    box(art, 27, 36, 29, 44, BODY);
    box(art, 23, 38, 25, 44, BODY);
    limb(art, [26, 33, 32, 27], 7, 6, BODY);
    bend(art, [32, 22], [29, 14], [24, 8], 4, 3, BODY);
    bend(art, [35, 22], [36, 13], [33, 5], 4, 3, BODY);
    art.flat(art.mask().line(34, 18, 33, 8, 1).line(31, 19, 26, 11, 1), 5);
    oval(art, 35, 26, 6, 5, BODY);
    art.flat(art.mask().ellipse(36, 25, 2.3, 2.3), 9);
    art.put(37, 25, 8);
    art.put(36, 25, 8);
    art.put(40, 27, 5);
    art.put(41, 27, 5);
    return { x: 15, y: 28 };
  }),
  made("Camel", "travel", "d8a565 9f7040 f2ca90 7fa8a0 4f7871 b5d6cf", "desert caravan", (art) => {
    for (const x of [14, 29]) box(art, x, 34, x + 1, 44, [3, 3, 2]);
    bend(art, [8, 29], [4, 32], [5, 38], 1, 2, BODY);
    oval(art, 20, 30, 12, 6, BODY);
    oval(art, 20, 23, 6, 6, BODY);
    for (const x of [10, 25]) box(art, x, 34, x + 1, 44, BODY);
    bend(art, [30, 30], [38, 33], [37, 19], 5, 4, BODY);
    oval(art, 39, 17, 5, 3, BODY);
    oval(art, 35, 14, 1, 1, BODY);
    eye(art, 38, 16);
    art.mark(art.mask().rect(12, 26, 28, 29), ACCENT);
    art.put(43, 19, 8);
    return { x: 20, y: 18 };
  }),
];
