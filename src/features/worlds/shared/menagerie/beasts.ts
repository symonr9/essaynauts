import { Canvas } from "../raster";
import {
  SIDE,
  ACCENT,
  type Anchor,
  BEAK,
  bend,
  BODY,
  box,
  DARK,
  eye,
  FAR,
  FAR_ACCENT,
  oval,
  RED,
  shape,
  stroke,
  thin,
  WHITE,
} from "./ink";
import { bird, coil, type Draw, four } from "./kits";
import { ANIMALS } from "./animals";
import { type Creature, made } from "./creature";

type Part = (art: Canvas, a: Anchor) => void;
const HX = (a: Anchor) => a.hx ?? a.x + 12,
  HY = (a: Anchor) => a.hy ?? a.y,
  HR = (a: Anchor) => a.hr ?? 4;
export const PARTS: Record<string, { behind?: Part; front?: Part }> = {
  wings: {
    behind: (art, a) =>
      shape(
        art,
        [
          [a.x + 4, a.y + 3],
          [a.x - 1, a.y - 15],
          [a.x + 9, a.y - 11],
          [a.x + 10, a.y + 2],
        ],
        [27, 27, 26],
      ),
    front: (art, a) => {
      shape(
        art,
        [
          [a.x - 4, a.y + 5],
          [a.x - 16, a.y - 13],
          [a.x - 5, a.y - 13],
          [a.x + 3, a.y - 5],
          [a.x + 5, a.y + 5],
        ],
        WHITE,
      );
      for (const d of [0, 4]) thin(art, a.x - 10 + d, a.y - 9, a.x - 3 + d, a.y + 2, 27);
    },
  },
  leather: {
    behind: (art, a) =>
      shape(
        art,
        [
          [a.x + 4, a.y + 3],
          [a.x + 4, a.y - 15],
          [a.x + 14, a.y - 12],
          [a.x + 10, a.y + 2],
        ],
        FAR_ACCENT,
      ),
    front: (art, a) =>
      shape(
        art,
        [
          [a.x - 3, a.y + 4],
          [a.x - 9, a.y - 15],
          [a.x - 17, a.y - 4],
          [a.x - 12, a.y - 5],
          [a.x - 9, a.y + 1],
          [a.x - 6, a.y - 1],
          [a.x + 4, a.y + 5],
        ],
        ACCENT,
      ),
  },
  flutter: {
    behind: (art, a) => {
      for (const [x, y, r] of [
        [-9, -8, 7],
        [3, -9, 6],
      ] as const) {
        oval(art, a.x + x, a.y + y, r, r, RED);
        oval(art, a.x + x, a.y + y, r * 0.4, r * 0.4, BEAK);
      }
    },
  },
  horn: {
    front: (art, a) => {
      shape(
        art,
        [
          [HX(a) - 1, HY(a) - HR(a) + 1],
          [HX(a) + 4, Math.max(1, HY(a) - HR(a) - 9)],
          [HX(a) + 3, HY(a) - HR(a) + 2],
        ],
        BEAK,
      );
    },
  },
  antlers: {
    front: (art, a) => {
      for (const s of [-1, 1])
        art.part(
          art
            .mask()
            .curve(
              [HX(a) + s, HY(a) - HR(a) + 1],
              [HX(a) + s * 7, HY(a) - HR(a) - 3],
              [HX(a) + s * 5, HY(a) - HR(a) - 9],
              1.8,
              1,
            )
            .line(HX(a) + s * 5, HY(a) - HR(a) - 3, HX(a) + s * 8, HY(a) - HR(a) - 6, 1),
          BEAK,
        );
    },
  },
  blossom: {
    front: (art, a) => {
      for (const s of [-1, 1]) {
        bend(
          art,
          [HX(a) + s, HY(a) - HR(a) + 1],
          [HX(a) + s * 6, HY(a) - HR(a) - 3],
          [HX(a) + s * 5, HY(a) - HR(a) - 9],
          1.8,
          1,
          [21, 21, 20],
        );
        for (const [x, y] of [
          [5, -9],
          [6, -4],
          [2, -6],
        ] as const)
          oval(art, HX(a) + s * x, HY(a) - HR(a) + y, 1.8, 1.8, RED);
      }
    },
  },
  halo: {
    front: (art, a) =>
      art.part(
        art
          .mask()
          .ellipse(HX(a), HY(a) - HR(a) - 6, 6, 2.2)
          .ellipse(HX(a), HY(a) - HR(a) - 6, 3.6, 0.6, 0),
        BEAK,
      ),
  },
  flames: {
    behind: (art, a) => {
      for (const [x, h] of [
        [-9, 9],
        [-4, 13],
        [1, 15],
        [6, 11],
      ] as const) {
        shape(
          art,
          [
            [a.x + x - 4, a.y + 5],
            [a.x + x - 1, a.y - h],
            [a.x + x + 4, a.y + 5],
          ],
          RED,
        );
        shape(
          art,
          [
            [a.x + x - 2, a.y + 5],
            [a.x + x, a.y - h + 7],
            [a.x + x + 2, a.y + 5],
          ],
          BEAK,
        );
      }
    },
  },
  mushrooms: {
    front: (art, a) => {
      for (const [x, h, r] of [
        [-7, 5, 4],
        [1, 8, 5.5],
        [8, 4, 3],
      ] as const) {
        stroke(art, a.x + x, a.y + 2, a.x + x, a.y - h, 2, 2, WHITE);
        art.part(
          art
            .mask()
            .fill(0, 0, 47, a.y - h, (u, v) => ((u - a.x - x) / r) ** 2 + ((v - a.y + h) / r) ** 2 <= 1),
          RED,
        );
        art.put(a.x + x - 1, a.y - h - 2, 28);
        art.put(a.x + x + 2, a.y - h - 1, 28);
      }
    },
  },
  propeller: {
    front: (art, a) => {
      stroke(art, HX(a), HY(a) - HR(a), HX(a), HY(a) - HR(a) - 5, 1.6, 1.6, DARK);
      oval(art, HX(a), HY(a) - HR(a) + 1, 3.6, 2, RED);
      oval(art, HX(a) - 5, HY(a) - HR(a) - 6, 4.4, 1.2, BEAK);
      oval(art, HX(a) + 5, HY(a) - HR(a) - 6, 4.4, 1.2, BEAK);
    },
  },
  windup: {
    front: (art, a) => {
      stroke(art, a.x, a.y + 2, a.x, a.y - 6, 2, 2, DARK);
      art.part(
        art
          .mask()
          .ellipse(a.x - 4, a.y - 9, 4, 4)
          .ellipse(a.x + 4, a.y - 9, 4, 4)
          .ellipse(a.x - 4, a.y - 9, 1.2, 1.2, 0)
          .ellipse(a.x + 4, a.y - 9, 1.2, 1.2, 0),
        BEAK,
      );
    },
  },
  stars: {
    front: (art) => {
      art.mark(
        art.mask().fill(0, 0, 47, 47, (x, y) => (x * 5 + y * 9) % 23 === 0),
        [28, 28, 28],
      );
      art.mark(
        art.mask().fill(0, 0, 47, 47, (x, y) => (x * 7 + y * 3) % 37 === 0),
        [20, 20, 20],
      );
    },
  },
  balloons: {
    behind: (art, a) => {
      for (const [x, y, t] of [
        [-8, -15, RED],
        [1, -18, BEAK],
        [9, -14, WHITE],
      ] as const) {
        art.flat(art.mask().line(a.x, a.y + 1, a.x + x, a.y + y + 5, 1), 1);
        oval(art, a.x + x, Math.max(5, a.y + y), 4.4, 5, t);
      }
    },
  },
  candles: {
    front: (art, a) => {
      for (const x of [-7, 0, 7]) {
        box(art, a.x + x - 1, a.y - 6, a.x + x + 1, a.y + 1, WHITE);
        shape(
          art,
          [
            [a.x + x, a.y - 12],
            [a.x + x - 2, a.y - 8],
            [a.x + x + 2, a.y - 8],
          ],
          BEAK,
        );
      }
    },
  },
  smoke: {
    front: (art, a) => {
      for (const x of [-5, 3]) {
        box(art, a.x + x - 1, a.y - 6, a.x + x + 2, a.y + 1, DARK);
        oval(art, a.x + x - 1, a.y - 9, 2.4, 2, WHITE);
        oval(art, a.x + x - 4, a.y - 13, 3.2, 2.4, WHITE);
      }
    },
  },
  wheels: {
    front: (art) => {
      for (const x of [12, 30]) {
        oval(art, x, 40, 5, 5, DARK);
        oval(art, x, 40, 2, 2, BEAK);
      }
    },
  },
  eyes: {
    front: (art, a) => {
      for (const [x, y] of [
        [-8, 5],
        [-3, 8],
        [2, 4],
        [-5, 1],
        [5, 9],
      ] as const) {
        oval(art, a.x + x, a.y + y, 1.8, 1.6, BEAK);
        art.put(a.x + x, a.y + y, 8);
      }
    },
  },
  palm: {
    front: (art, a) => {
      oval(art, a.x, a.y + 1, 9, 2.4, BEAK);
      bend(art, [a.x, a.y - 1], [a.x - 3, a.y - 7], [a.x + 1, a.y - 11], 2, 1, [21, 21, 20]);
      for (const [x, y] of [
        [-7, -8],
        [-4, -14],
        [7, -14],
        [8, -7],
      ] as const)
        bend(
          art,
          [a.x + 1, a.y - 11],
          [a.x + 1 + x / 2, a.y - 14],
          [a.x + 1 + x, a.y + y],
          2,
          1,
          [32, 33, 34],
        );
    },
  },
  flowers: {
    front: (art, a) => {
      for (const [x, y, t] of [
        [-8, 0, RED],
        [-3, -3, WHITE],
        [2, -1, BEAK],
        [7, -3, RED],
      ] as const) {
        for (const [u, v] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ] as const)
          oval(art, a.x + x + u, a.y + y + v, 1.2, 1.2, t);
        art.put(a.x + x, a.y + y, t === BEAK ? 26 : 20);
      }
    },
  },
  cloud: {
    front: (art, a) => {
      art.part(
        art
          .mask()
          .ellipse(a.x - 6, a.y, 6, 4)
          .ellipse(a.x + 1, a.y - 3, 7, 6)
          .ellipse(a.x + 8, a.y, 5, 4),
        WHITE,
      );
    },
  },
  house: {
    front: (art, a) => {
      box(art, a.x + 3, a.y - 16, a.x + 5, a.y - 9, DARK);
      box(art, a.x - 7, a.y - 7, a.x + 7, a.y + 2, WHITE);
      shape(
        art,
        [
          [a.x, a.y - 16],
          [a.x + 11, a.y - 7],
          [a.x - 11, a.y - 7],
        ],
        RED,
      );
      box(art, a.x - 2, a.y - 4, a.x + 1, a.y + 2, DARK);
      box(art, a.x + 3, a.y - 4, a.x + 5, a.y - 2, BEAK);
    },
  },
  rocket: {
    front: (art, a) => {
      shape(
        art,
        [
          [a.x - 12, a.y - 5],
          [a.x - 19, a.y - 2],
          [a.x - 12, a.y + 1],
        ],
        BEAK,
      );
      art.part(art.mask().ellipse(a.x - 1, a.y - 2, 12, 4), WHITE);
      shape(
        art,
        [
          [a.x + 6, a.y - 6],
          [a.x + 13, a.y - 2],
          [a.x + 6, a.y + 2],
        ],
        RED,
      );
      shape(
        art,
        [
          [a.x - 8, a.y - 4],
          [a.x - 13, a.y - 11],
          [a.x - 4, a.y - 5],
        ],
        RED,
      );
    },
  },
  cake: {
    front: (art, a) => {
      box(art, a.x - 8, a.y - 5, a.x + 8, a.y + 2, WHITE);
      box(art, a.x - 5, a.y - 11, a.x + 5, a.y - 5, WHITE);
      for (const x of [-7, -3, 1, 5]) oval(art, a.x + x, a.y - 4, 1.6, 1.6, RED);
      box(art, a.x, a.y - 15, a.x + 1, a.y - 12, BEAK);
    },
  },
  bulb: {
    front: (art, a) => {
      box(art, HX(a) - 2, HY(a) - HR(a) - 3, HX(a) + 2, HY(a) - HR(a) + 1, DARK);
      oval(art, HX(a), HY(a) - HR(a) - 8, 5, 5, BEAK);
      art.put(HX(a) - 2, HY(a) - HR(a) - 10, 9);
    },
  },
  fishtail: {
    front: (art, a) => {
      art.part(
        art.mask().fill(0, a.y + 7, a.x + 2, 47, () => true),
        BODY,
      );
      art.data.forEach((_, i) => {
        if (i % 48 < a.x + 3 && Math.floor(i / 48) > a.y + 1) art.data[i] = 0;
      });
      bend(art, [a.x + 5, a.y + 6], [a.x - 10, a.y + 15], [a.x - 12, a.y + 3], 11, 4, [32, 33, 34]);
      shape(
        art,
        [
          [a.x - 12, a.y + 4],
          [a.x - 19, a.y - 4],
          [a.x - 11, a.y - 1],
          [a.x - 5, a.y - 7],
          [a.x - 9, a.y + 4],
        ],
        [32, 33, 34],
      );
    },
  },
  rainbow: {
    front: (art) => {
      ["17", "20", "32", "35"].forEach((k, i) =>
        art.mark(
          art.mask().fill(0, 0, 47, 47, (x, y) => Math.floor((x + y) / 3) % 4 === i),
          [+k, +k + 1, +k + 2],
        ),
      );
    },
  },
};
const from = (name: string): Draw => ANIMALS.find((animal) => animal.name === name)!.draw;
const beast =
  (base: string | Draw, ...parts: string[]): Draw =>
  (art) => {
    const draw = typeof base === "string" ? from(base) : base,
      at = draw(new Canvas(SIDE, SIDE));
    for (const p of parts) PARTS[p]!.behind?.(art, at);
    draw(art);
    for (const p of parts) PARTS[p]!.front?.(art, at);
    const tall = parts.some(
      (p) =>
        ![
          "horn",
          "antlers",
          "halo",
          "stars",
          "eyes",
          "wheels",
          "propeller",
          "bulb",
          "blossom",
          "rainbow",
          "fishtail",
        ].includes(p),
    );
    return { ...at, y: tall ? -9 : at.y };
  };
const heads =
  (base: Draw, ...more: [number, number][]): Draw =>
  (art) => {
    const k = base.kit === "bird" ? bird : four,
      at = base(new Canvas(SIDE, SIDE));
    for (const [x, y] of more) stroke(art, at.x + 8, at.y + 6, at.hx! + x, at.hy! + y, 5, 4, FAR);
    base(art);
    for (const [x, y] of more) k({ ...base.options, only: "head", at: [at.hx! + x, at.hy! + y] })(art);
    return at;
  };

export const BEASTS: readonly Creature[] = [
  made("Halo hound", "trust", "f3dfae c98d55", "angel guard faithful", beast("Dog", "halo", "wings")),
  made(
    "Three-headed dog",
    "trust",
    "6a5048 d9b48a",
    "guard loyal gate",
    heads(
      four({ ear: "flop", et: "FAR", tail: "up", ny: -3, nx: 1, L: 10, cx: 17, st: "A", hr: 4, hh: 3.4 }),
      [-3, -9],
      [5, -6],
    ),
  ),
  made("Balloon manatee", "trust", "5f8fc4 e6eff5", "rescue save ship", beast("Manatee", "balloons")),
  made(
    "Dragon",
    "power",
    "c9402f f0b04a",
    "fire treasure rule",
    beast(
      four({
        L: 11,
        H: 6,
        leg: 6,
        w: 4,
        tail: "long",
        ear: "none",
        horn: "up",
        hl: 6,
        crest: 1,
        sn: 4,
        sh: 2.4,
        ny: -10,
        nx: 4,
        nw: 6,
        belly: 1,
        cx: 20,
      }),
      "leather",
    ),
  ),
  made("Griffin", "power", "d9a24a f4efe2", "guard treasure noble", (art) => {
    const b = four({ L: 11, H: 6, leg: 9, tail: "tuft", only: "body", ny: -7 }),
      a = b(new Canvas(SIDE, SIDE));
    PARTS.wings!.behind!(art, a);
    b(art);
    bird({ bk: "hook", only: "head", at: [a.hx!, a.hy!], hr: 5, headt: "A" })(art);
    PARTS.wings!.front!(art, a);
    return { ...a, y: -9 };
  }),
  made(
    "Crowned rhino on wheels",
    "power",
    "8d86a8 e7d49a",
    "war tank machine",
    beast("Rhino", "wheels", "flames"),
  ),
  made("Moonlit crow", "grief", "3a3f6b 8f98d8", "moon night star", beast("Crow", "stars", "halo")),
  made(
    "Cloud elephant",
    "grief",
    "a9b6d6 d9c4e0",
    "rain sky heavy",
    beast(
      four({
        L: 12,
        H: 8,
        leg: 8,
        w: 5,
        trunk: 1,
        ear: "flop",
        et: "A",
        sn: 0,
        ny: -5,
        nx: 2,
        nw: 9,
        hr: 6,
        hh: 6,
        tail: "thin",
        cx: 16,
      }),
      "cloud",
    ),
  ),
  made("Candle swan", "grief", "f0eef6 cfd2e2", "vigil flame mourn", beast("Swan", "candles")),
  made(
    "Unicorn",
    "justice",
    "f7f3fa d99ad0",
    "pure noble rare",
    beast(
      four({ L: 12, H: 6, leg: 12, nx: 5, ny: -9, nw: 6, sn: 4, mane: "neck", tail: "horse", cx: 19 }),
      "horn",
    ),
  ),
  made(
    "Two-headed ram",
    "justice",
    "dcd2bd 8b5e3c",
    "argue side opposite",
    heads(
      four({
        wool: 1,
        horn: "curl",
        legs: "DK",
        headt: "WH",
        ear: "none",
        sn: 3,
        tail: "stub",
        ny: -2,
        cx: 19,
      }),
      [-1, -11],
    ),
  ),
  made("Winged bison", "justice", "70503f 3a2a28", "free land treaty", beast("Bison", "wings")),
  made(
    "Robot dog",
    "technology",
    "aebac6 4fc3b5",
    "robot obey machine",
    beast(four({ ear: "point", tail: "up", sn: 4, st: "A", ny: -7, legs: "A", pat: "stripes" }), "propeller"),
  ),
  made("Wind-up bee", "technology", "e6a93a 5a4a42", "clockwork gear mechanical", beast("Bee", "windup")),
  made(
    "Bulb octopus",
    "technology",
    "7a6fd0 c3bdf2",
    "idea invent bright",
    beast((art) => ({ ...from("Octopus")(art), hx: 24, hy: 26, hr: 11 }), "bulb"),
  ),
  made(
    "Rainbow zebra",
    "identity",
    "ffffff 4a4458",
    "color pride self",
    beast(
      four({ L: 12, leg: 13, nx: 5, ny: -10, nw: 6, sn: 4, st: "DK", mane: "neck", tail: "tuft", cx: 19 }),
      "rainbow",
    ),
  ),
  made("Moth-winged cat", "identity", "b9a6d6 f0e6fa", "dream strange become", beast("Cat", "flutter")),
  made("Many-eyed chameleon", "identity", "4fae9a f0c14f", "watch hide change", beast("Chameleon", "eyes")),
  made("Flying pig", "humor", "f5a9b4 d7737c", "impossible never fly", beast("Pig", "wings")),
  made("Propeller duck", "humor", "f4f1e6 f09a3e", "silly fly noise", beast("Duck", "propeller")),
  made("Party turkey", "humor", "4a4350 e9b9a4", "party dance balloon", beast("Turkey", "balloons")),
  made("Rocket ox", "work", "a9714a f0e2c8", "hurry deadline fast", beast("Ox", "rocket")),
  made("Steam rhino", "work", "6f7a86 c98a4e", "factory smoke engine", beast("Rhino", "smoke")),
  made("Rolling horse", "work", "b5673f 4a3028", "wheel deliver traffic", beast("Horse", "wheels")),
  made("Mushroom bear", "nature", "7f5a40 c49a6c", "forest damp autumn", beast("Bear", "mushrooms")),
  made("Island turtle", "nature", "5fa58a 8a7a52", "island ocean world", beast("Sea turtle", "palm")),
  made(
    "Blossom stag",
    "nature",
    "b07a50 ecd9b8",
    "spring bloom flower",
    beast(
      four({ L: 10, leg: 12, ear: "side", ny: -9, nx: 3, sn: 3.4, belly: 1, tail: "stub", cx: 18 }),
      "blossom",
    ),
  ),
  made("Galaxy mammoth", "memory", "3a3568 6a5fae", "ancient universe time", beast("Mammoth", "stars")),
  made("Clockwork mouse", "memory", "b0a8a0 d98a8f", "toy childhood tick", beast("Mouse", "windup")),
  made("Candle goldfish", "memory", "f0903a fbd08a", "birthday year wish", beast("Goldfish", "candles")),
  made("Garden llama", "love", "ead9bd c78d5e", "garden bloom gentle", beast("Llama", "flowers")),
  made("Winged rabbit", "love", "f7ecef eaa9ae", "soft dream gentle", beast("Rabbit", "wings")),
  made("Butterfly flamingo", "love", "f7a0b8 d85f80", "flutter dance blush", beast("Flamingo", "flutter")),
  made("Pegasus", "freedom", "f4f4f8 9fb2d8", "fly sky ride", beast("Horse", "wings")),
  made("Balloon cow", "freedom", "f4f1ea 3a3542", "float lift escape", beast("Cow", "balloons")),
  made(
    "Phoenix",
    "freedom",
    "ef5a35 f8c04a",
    "rise ash again burn",
    beast(
      bird({ tail: "plume", crest: "up", leg: 5, neck: 7, rx: 8, ry: 6, cx: 22, bk: "hook", wt: "A" }),
      "flames",
    ),
  ),
  made(
    "House tortoise",
    "home",
    "7fa05a a8764e",
    "house move carry",
    beast(
      four({
        L: 11,
        H: 5,
        leg: 4,
        w: 4,
        shell: 1,
        ear: "none",
        ny: 0,
        nx: 2,
        sn: 2.4,
        hr: 4.4,
        tail: "stub",
      }),
      "house",
    ),
  ),
  made("Birthday sheep", "home", "f7f3ea 4a4149", "birthday sweet celebrate", beast("Sheep", "cake")),
  made("Chimney hedgehog", "home", "c9a27c 6b4b3a", "fire warm hearth", beast("Hedgehog", "smoke")),
  made("Bright-idea salmon", "learning", "4f7fc0 dbe7f2", "idea think understand", beast("Salmon", "bulb")),
  made(
    "Two-headed raven",
    "learning",
    "2e3450 6d7ec0",
    "debate think opposite",
    heads(
      bird({ beak: "DK", lt: "DK", bl: 5, neck: 4, tail: "long", wt: "A", rx: 9, ry: 7, cx: 20, hr: 3.6 }),
      [-9, -7],
    ),
  ),
  made("Star gecko", "learning", "3f3f7a 8f8fe0", "star space discover", beast("Gecko", "stars")),
  made("Watchful cat", "fear", "2f2a3c 6f5f9c", "watch eye spy", beast("Black cat", "eyes")),
  made(
    "Fire bat",
    "fear",
    "5a3a42 d8574a",
    "fire hell burn",
    beast((art) => ({ ...from("Bat")(art), y: 20 }), "flames"),
  ),
  made("Hydra", "fear", "5f9a5a c9d97a", "multiply monster endless", (art) => {
    for (const [x, y, q] of [
      [10, 14, 12],
      [22, 6, 20],
    ] as const) {
      bend(art, [20, 34], [q - 8, 24], [x, y + 2], 6, 4, FAR);
      oval(art, x + 2, y, 5, 3.6, BODY);
      eye(art, x + 3, y - 1);
    }
    return coil({ pat: "spots" })(art);
  }),
  made(
    "Jackalope",
    "travel",
    "c9a27c f1e3cc",
    "legend road desert",
    beast(
      four({
        L: 9,
        H: 6,
        leg: 6,
        ear: "long",
        tail: "stub",
        tt: "WH",
        belly: 1,
        ny: -6,
        nx: 2,
        sn: 2,
        cx: 21,
      }),
      "antlers",
    ),
  ),
  made("Rocket crane", "travel", "e9ecef 4a5262", "space launch leave", beast("Crane", "rocket")),
  made(
    "Fish-tailed horse",
    "travel",
    "d9c3a4 7a5a48",
    "ocean ride deep",
    beast(four({ L: 10, leg: 12, nx: 5, ny: -10, nw: 6, sn: 4, mane: "neck", cx: 24 }), "fishtail"),
  ),
];
