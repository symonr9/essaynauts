import { ACCENT, BODY, Canvas, INK, type Point, type Raster, type Tone } from "../raster";
import { bend, colorsOf, FAR_ACCENT, oval, raised, shape } from "./ink";

/*
 * How a creature changes when it evolves. Its picture is stretched, with its face left alone, and then grows new parts
 * around its outline. It works from the picture itself, so every built-in, older or designed creature can evolve.
 */

/** What an evolution takes after. Each comes from something that happened on its planet. */
export const FORM_PATHS = ["bloom", "ember", "star", "tide", "wind", "frost", "moon", "hearth"] as const;
export type FormPath = (typeof FORM_PATHS)[number];
/** The first form is the one it was found in. */
export const MOST_FORMS = 3;

/** An evolved creature needs room for wings and antlers, so its square is wider. */
const GROWN = 64;
const GROWN_SMALL = 48;

/** Two colors for each path. The body and accent stay the creature's own. */
const PATH_COLORS: Readonly<Record<FormPath, string>> = {
  bloom: "5aa85c ef7f9c",
  ember: "e2553f f7b53c",
  star: "f4cf5e 8d8ff0",
  tide: "3fa7b8 9fe0dc",
  wind: "eef0f8 86b7e8",
  frost: "a5dcf2 e9f8ff",
  moon: "6f5bb5 d9ccff",
  hearth: "f0b355 c9603f",
};
const WOOD = "8a6a4a e8d3ac";

/** Where things grow on a picture. */
interface Shape {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The middle of its face. */
  face: Point;
  /** The highest point above its face. */
  crown: Point;
  /** It looks straight ahead, so what it grows is the same on both sides. */
  isFront: boolean;
  /** The highest row in each column, or -1 where there is nothing. */
  tops: number[];
  /** The width and height of its square. */
  side: number;
  /** One step of size. Older creatures are drawn on a smaller square. */
  unit: number;
}
interface Tones {
  one: Tone;
  two: Tone;
  wood: Tone;
  bone: Tone;
}
type Part = (art: Canvas, at: Shape, tones: Tones, size: number) => void;

const topOf = (at: Shape, x: number) => {
  const column = Math.max(at.left, Math.min(at.right, Math.round(x)));
  for (let step = 0; step < at.tops.length; step++)
    for (const near of [column - step, column + step]) {
      const top = at.tops[near];
      if (top !== undefined && top >= 0) return top;
    }
  return at.top;
};
/** Both sides of a face that looks ahead, or the near side of one that looks right. */
const sides = [-1, 1] as const;

/** Points along its back, from its rear to just behind its face. */
function along(at: Shape, step: number): Point[] {
  const { left, right, face, isFront, unit } = at;
  const from = left + 4 * unit;
  const to = isFront ? right - 4 * unit : Math.max(from + 3 * step, face[0] - 6 * unit);
  const found: Point[] = [];
  for (let x = from; x <= to; x += step) found.push([x, topOf(at, x)]);
  return found;
}

/** Wings of one shape on each side, or one behind it and one in front of it. `points` run out from the shoulder. */
function wings(
  behind: (art: Canvas, points: (points: readonly Point[]) => Point[], isFar: boolean) => void,
): { behind: Part; front: Part } {
  const place =
    (at: Shape, [wide, tall]: readonly [number, number], side: number, x: number, y: number) =>
    (points: readonly Point[]) =>
      points.map(([u, v]) => [x + side * u * wide * at.unit, y - v * tall * at.unit] as const);
  /** Wings that would leave the picture are smaller instead. */
  const fit = (at: Shape, size: number, x: number, y: number) => {
    const space = x - SPARE;
    const side = at.isFront ? Math.min(space, at.side - space) : space;
    return [
      Math.min(size, (side - 2) / (26 * at.unit)),
      Math.min(size * (at.isFront ? 1.15 : 1), (y - SPARE - 2) / (25 * at.unit)),
    ] as const;
  };
  const shoulder = (at: Shape): Point => {
    if (at.isFront) return [(at.left + at.right) / 2, at.top + (at.bottom - at.top) * 0.45];
    const x = at.left + (Math.min(at.face[0], at.right) - at.left) * 0.55;
    return [x, topOf(at, x) + 5 * at.unit];
  };
  return {
    behind: (art, at, _, size) => {
      const [x, y] = shoulder(at);
      if (at.isFront) {
        const half = (at.right - at.left) / 2;
        const from = x - half * 0.3;
        const fitted = fit(at, size, from, y);
        for (const side of sides) behind(art, place(at, fitted, side, x + side * half * 0.3, y), false);
      } else behind(art, place(at, fit(at, size * 0.92, x, y), -1, x + 8 * at.unit, y), true);
    },
    front: (art, at, _, size) => {
      if (at.isFront) return;
      const [x, y] = shoulder(at);
      behind(art, place(at, fit(at, size, x, y), -1, x, y), false);
    },
  };
}
const feathered = (tone: "own" | "one") => (tones: Tones) =>
  wings((art, points, isFar) => {
    const [base, tip] = tone === "own" ? [ACCENT, tones.one] : [tones.one, tones.two];
    const paint = isFar ? (tone === "own" ? FAR_ACCENT : tones.two) : base;
    for (const [to, bottom] of [
      [
        [23, 5],
        [9, -3],
      ],
      [
        [26, 13],
        [11, 1],
      ],
      [
        [25, 22],
        [10, 6],
      ],
    ] as const)
      shape(art, points([[0, 0], [2, 8], to, bottom]), isFar ? paint : tip);
    shape(
      art,
      points([
        [-1, -2],
        [1, 9],
        [12, 18],
        [21, 22],
        [16, 9],
        [8, 1],
      ]),
      paint,
    );
  });
const leathery = () =>
  wings((art, points, isFar) => {
    shape(
      art,
      points([
        [-1, -3],
        [3, 12],
        [12, 24],
        [15, 18],
        [26, 16],
        [22, 9],
        [24, 1],
        [16, 3],
        [13, -4],
        [7, 0],
      ]),
      isFar ? FAR_ACCENT : ACCENT,
    );
    const [joint, ...tips] = points([
      [4, 11],
      [25, 15],
      [23, 2],
      [13, -3],
    ]);
    for (const tip of tips)
      art.flat(art.mask().line(joint![0], joint![1], tip[0], tip[1], 1), INK.accentShade);
  });
const finned = (tones: Tones) =>
  wings((art, points, isFar) => {
    const edge = points([
      [0, -3],
      [3, 9],
      [18, 20],
      [15, 12],
      [24, 10],
      [18, 4],
      [22, -3],
      [9, -5],
    ]);
    shape(art, edge, isFar ? tones.one : tones.two);
    const [root, ...tips] = points([
      [2, 0],
      [16, 17],
      [21, 9],
      [19, -2],
    ]);
    for (const tip of tips) art.flat(art.mask().line(root![0], root![1], tip[0], tip[1], 1), tones.one[1]);
  });
const icy = (tones: Tones) =>
  wings((art, points, isFar) => {
    for (const [from, to] of [
      [
        [5, -3],
        [23, 0],
      ],
      [
        [5, 1],
        [25, 11],
      ],
      [
        [3, 4],
        [20, 21],
      ],
      [
        [0, 5],
        [9, 25],
      ],
    ] as const)
      shape(
        art,
        points([[0, 0], [from[0] + 2, from[1] - 3], to, [from[0] - 2, from[1] + 4]]),
        isFar ? tones.one : tones.two,
      );
  });
type Wings = ReturnType<typeof wings>;
const flying = (make: (tones: Tones) => Wings): { behind: Part; front: Part } => ({
  behind: (art, at, tones, size) => make(tones).behind(art, at, tones, size),
  front: (art, at, tones, size) => make(tones).front(art, at, tones, size),
});

/** Spikes, flames or crystals that stand along its back. */
const ridge =
  (
    tone: (tones: Tones) => Tone,
    heights: readonly number[],
    lean: number,
    core?: (tones: Tones) => Tone,
  ): Part =>
  (art, at, tones, size) => {
    along(at, 5 * at.unit).forEach(([x, y], index) => {
      const tall = heights[index % heights.length]! * size * at.unit;
      const wide = 3.4 * at.unit;
      shape(
        art,
        [
          [x - wide, y + 5],
          [x - lean * tall, y - tall],
          [x + wide, y + 5],
        ],
        tone(tones),
      );
      if (core)
        shape(
          art,
          [
            [x - wide * 0.4, y + 4],
            [x - lean * tall * 0.4, y - tall * 0.45],
            [x + wide * 0.4, y + 4],
          ],
          core(tones),
        );
    });
  };
/** One fin from its rear to its head, with ribs. */
const sail: Part = (art, at, { one, two }, size) => {
  const points = along(at, 4 * at.unit);
  const last = points.length - 1;
  const high = points.map(
    ([x, y], index) =>
      [
        x - 2 * at.unit,
        y - Math.sin(((index + 0.6) / (last + 1.2)) * Math.PI) * 14 * size * at.unit,
      ] as const,
  );
  const low = points.map(([x, y]) => [x, y + 5] as const).reverse();
  shape(art, [...high, ...low], two);
  points.forEach(([x, y], index) => {
    const [u, v] = high[index]!;
    art.flat(art.mask().line(x, y, u, v + 1, 1), one[1]);
  });
};
const garden: Part = (art, at, { one, two, bone }, size) => {
  along(at, 5 * at.unit).forEach(([x, y], index) => {
    const tall = [7, 11, 5, 13, 8][index % 5]! * size * at.unit;
    const lean = [-2, 1, 2, -1, 0][index % 5]! * at.unit;
    bend(art, [x, y + 3], [x, y - tall / 2], [x + lean, y - tall], 2, 1, one);
    const bloom = index % 3 === 1 ? bone : two;
    oval(art, x + lean, y - tall, 2.8 * at.unit, 2.8 * at.unit, bloom);
    art.put(x + lean, y - tall, index % 3 === 1 ? two[0] : bone[0]);
    oval(art, x - 2 * at.unit, y - 1, 2.6 * at.unit, 1.6 * at.unit, one);
  });
};

const antlers =
  (isBlooming: boolean): Part =>
  (art, { crown: [x, y], unit: u }, { wood, one, two }, size) => {
    const k = size * u;
    for (const side of sides) {
      art.part(
        art
          .mask()
          .curve(
            [x + side * 2 * u, y + 2],
            [x + side * 9 * k, y - 3 * k],
            [x + side * 8 * k, y - 13 * k],
            2.4,
            1.4,
          )
          .line(x + side * 7 * k, y - 5 * k, x + side * 13 * k, y - 9 * k, 1.6, 1)
          .line(x + side * 5 * k, y - 3 * k, x + side * 3 * k, y - 9 * k, 1.6, 1),
        wood,
      );
      for (const [dx, dy] of [
        [8, 14],
        [13, 10],
        [3, 10],
      ] as const)
        oval(art, x + side * dx * k, y - dy * k, 2 * u, 1.8 * u, isBlooming ? two : one);
    }
  };
const horns: Part = (art, { crown: [x, y], unit: u }, { bone }, size) => {
  for (const side of sides)
    bend(
      art,
      [x + side * 2.5 * u, y + 3],
      [x + side * 10 * u * size, y],
      [x + side * 7 * u * size, y - 11 * u * size],
      4 * u,
      1,
      bone,
    );
};
const fins: Part = (art, { crown: [x, y], face, isFront, unit: u }, { one, two }, size) => {
  const k = u * size;
  for (const side of isFront ? sides : [-1]) {
    const from = isFront ? x + side * 5 * u : face[0] - 3 * u;
    shape(
      art,
      [
        [from, y + 3],
        [from + side * 7 * k, y - 9 * k],
        [from + side * 8 * k, y - 2 * k],
        [from + side * 13 * k, y - 1 * k],
        [from + side * 9 * k, y + 4 * k],
        [from + side * 10 * k, y + 9 * k],
        [from, y + 9],
      ],
      two,
    );
    for (const [dx, dy] of [
      [6, -7],
      [11, 0],
      [8, 7],
    ] as const)
      art.flat(art.mask().line(from + side, y + 5, from + side * dx * k, y + dy * k, 1), one[0]);
  }
};
const crest: Part = (art, { crown: [x, y], unit: u }, { one, two }, size) => {
  const k = u * size;
  [
    [-13, -5],
    [-10, -11],
    [-4, -14],
  ].forEach(([dx, dy], index) => {
    bend(
      art,
      [x, y + 2],
      [x + dx! * 0.3 * k, y + dy! * k],
      [x + dx! * k, y + dy! * k],
      3 * u,
      2.4 * u,
      index % 2 ? two : ACCENT,
    );
    oval(art, x + dx! * k, y + dy! * k, 2 * u, 2 * u, index % 2 ? one : two);
  });
};
const spire: Part = (art, { crown: [x, y], unit: u }, { one, two }, size) => {
  const k = u * size;
  for (const [dx, tall] of [
    [-6, 8],
    [6, 8],
    [-3, 12],
    [3, 12],
    [0, 16],
  ] as const)
    shape(
      art,
      [
        [x + dx * 0.6 * u - 2 * u, y + 3],
        [x + dx * k, y - tall * k],
        [x + dx * 0.6 * u + 2 * u, y + 3],
      ],
      dx ? one : two,
    );
};
const halo: Part = (art, { crown: [x, y], unit: u }, { one, two }, size) => {
  const k = u * size;
  const high = y - 6 * k;
  art.part(
    art
      .mask()
      .ellipse(x, high, 11 * k, 3.6 * k)
      .ellipse(x, high, 8.4 * k, 1.4 * k, 0),
    one,
  );
  for (const [dx, dy] of [
    [-10, -4],
    [0, -7],
    [10, -4],
  ] as const)
    star(art, x + dx * k, high + dy * k, 2.6 * u, dx ? one : two);
};
const crown: Part = (art, { crown: [x, y], unit: u }, { one, two }, size) => {
  const k = u * size;
  shape(
    art,
    [
      [x - 6 * k, y + 2],
      [x - 8 * k, y - 8 * k],
      [x - 3.5 * k, y - 4 * k],
      [x, y - 11 * k],
      [x + 3.5 * k, y - 4 * k],
      [x + 8 * k, y - 8 * k],
      [x + 6 * k, y + 2],
    ],
    one,
  );
  for (const [dx, dy] of [
    [-8, -9],
    [0, -12],
    [8, -9],
  ] as const)
    oval(art, x + dx * k, y + dy * k, 1.4 * u, 1.4 * u, two);
};

function star(art: Canvas, x: number, y: number, r: number, tone: Tone) {
  art.part(
    art.mask().polygon([
      [x, y - r],
      [x + r * 0.35, y - r * 0.35],
      [x + r, y],
      [x + r * 0.35, y + r * 0.35],
      [x, y + r],
      [x - r * 0.35, y + r * 0.35],
      [x - r, y],
      [x - r * 0.35, y - r * 0.35],
    ]),
    tone,
  );
}

/** Where a tail leaves its body, and how far it can reach. */
const rear = ({ left, right, top, bottom, isFront, unit }: Shape): Point =>
  isFront ? [left + (right - left) * 0.3, bottom - 6 * unit] : [left + 7 * unit, top + (bottom - top) * 0.62];
const sweep =
  (
    paint: (tones: Tones) => { body: Tone; tip: Tone },
    wide: number,
    end: "flame" | "leaf" | "star" | "tuft",
  ): Part =>
  (art, at, tones, size) => {
    const [x, y] = rear(at);
    const k = at.unit * size;
    const { body, tip } = paint(tones);
    const to: Point = [Math.max(SPARE + 6 * at.unit, x - 14 * k), Math.max(SPARE + 9 * at.unit, y - 20 * k)];
    bend(art, [x, y], [x - 17 * k, y + 3 * k], to, wide * at.unit, wide * 0.9 * at.unit, body);
    const [u, v] = to;
    if (end === "flame")
      for (const [dx, tall, tone] of [
        [-3, 7, body],
        [3, 8, body],
        [0, 12, body],
        [0, 6, tip],
      ] as const)
        shape(
          art,
          [
            [u + dx - 3 * k, v + 3],
            [u + dx, v - tall * k],
            [u + dx + 3 * k, v + 3],
          ],
          tone,
        );
    if (end === "leaf")
      for (const [dx, dy] of [
        [-4, 2],
        [5, 1],
        [-3, -5],
        [4, -5],
        [0, -8],
      ] as const)
        oval(art, u + dx * k, v + dy * k, 3 * k, 2.2 * k, dy === -8 ? tip : body);
    if (end === "star") star(art, u, v, 7 * k, tip);
    if (end === "tuft") oval(art, u + k, v - k, 5.4 * k, 6 * k, tip);
  };
const fluke: Part = (art, at, { one, two }, size) => {
  const [x, y] = rear(at);
  const k = at.unit * size;
  bend(art, [x, y], [x - 9 * k, y + 5 * k], [x - 13 * k, y - 6 * k], 8 * at.unit, 4 * at.unit, BODY);
  shape(
    art,
    [
      [x - 12 * k, y - 4 * k],
      [x - 24 * k, y - 9 * k],
      [x - 17 * k, y - 11 * k],
      [x - 15 * k, y - 21 * k],
      [x - 9 * k, y - 8 * k],
    ],
    two,
  );
  art.flat(art.mask().line(x - 13 * k, y - 6 * k, x - 20 * k, y - 9 * k, 1), one[1]);
};
const plumes: Part = (art, at, { one, two }, size) => {
  const [x, y] = rear(at);
  const k = at.unit * size;
  for (const [index, [dx, dy]] of (
    [
      [-19, 3],
      [-20, -7],
      [-16, -17],
      [-8, -23],
    ] as const
  ).entries()) {
    bend(
      art,
      [x, y],
      [x + dx * 0.4 * k, y + dy * k],
      [x + dx * k, y + dy * k],
      3.4 * at.unit,
      3 * at.unit,
      index % 2 ? two : ACCENT,
    );
    oval(art, x + dx * k, y + dy * k, 2.8 * at.unit, 2.8 * at.unit, one);
  }
};
const shards: Part = (art, at, { one, two }, size) => {
  const [x, y] = rear(at);
  const k = at.unit * size;
  for (const [dx, dy, tone] of [
    [-20, 2, one],
    [-14, -17, one],
    [-20, -8, two],
  ] as const)
    shape(
      art,
      [
        [x, y - 4 * k],
        [x + dx * 0.6 * k, y + dy * 0.6 * k - 4 * k],
        [x + dx * k, y + dy * k],
        [x + dx * 0.5 * k, y + dy * 0.5 * k + 4 * k],
        [x, y + 3 * k],
      ],
      tone,
    );
};

/** Fur, petals or points around its face. Most of it hides behind the body. */
const ruff =
  (tone: (tones: Tones) => Tone, kind: "round" | "point"): Part =>
  (art, { face: [x, eyes], unit: u, isFront, crown: [, top], bottom }, tones, size) => {
    const reach = Math.max(9 * u, Math.min(14 * u, eyes - top + 4 * u)) * size;
    // It stays off the ground, however low the head is.
    const y = Math.min(eyes, bottom - reach - (kind === "round" ? 3.4 : 4) * u);
    const cx = isFront ? x : x - 2 * u;
    const paint = tone(tones);
    for (let turn = 0; turn < 12; turn++) {
      const a = (turn * Math.PI) / 6;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      if (kind === "round") oval(art, cx + cos * reach, y + 1 + sin * reach, 3.4 * u, 3.4 * u, paint);
      else
        shape(
          art,
          [
            [cx + cos * reach * 0.6 - sin * 3 * u, y + sin * reach * 0.6 + cos * 3 * u],
            [cx + cos * (reach + 5 * u), y + sin * (reach + 5 * u)],
            [cx + cos * reach * 0.6 + sin * 3 * u, y + sin * reach * 0.6 - cos * 3 * u],
          ],
          paint,
        );
    }
    oval(art, cx, y + 1, reach, reach, paint);
  };
/** A moon that rises behind it. */
const crescent: Part = (art, at, { two }, size) => {
  const r = 17 * size * at.unit;
  const x = (at.left + at.right) / 2 - 2 * at.unit;
  const y = at.top + 5 * at.unit;
  art.part(
    art
      .mask()
      .ellipse(x, y, r, r)
      .ellipse(x + r * 0.42, y - r * 0.2, r * 0.82, r * 0.82, 0),
    two,
  );
};

/** Something on its head, no taller than the room above it. `tall` and `wide` are its reach at full size. */
const above =
  (part: Part, tall: number, wide: number): Part =>
  (art, at, tones, size) => {
    const [x, y] = at.crown;
    const room =
      Math.min((y - SPARE - 2) / tall, (Math.min(x - SPARE, at.side + SPARE - x) - 2) / wide) / at.unit;
    // It sinks a little into a head that reaches the top, so it is never too small to see.
    const least = Math.max(0.7, Math.min(size, room));
    const lower = Math.max(0, tall * least * at.unit + 2 + SPARE - y);
    part(art, { ...at, crown: [x, y + lower] }, tones, least);
  };
/** A cloak that hangs behind it. */
const cloak: Part = (art, at, { two, one }, size) => {
  const { left, right, top, bottom, isFront, side, unit: u } = at;
  const y = top + (bottom - top) * 0.34;
  const spread = 7 * u * size;
  const points: Point[] = isFront
    ? [
        [left + (right - left) * 0.3, y],
        [Math.max(SPARE + 2, left - spread), bottom - 4 * u],
        [left + 2 * u, bottom],
        [(left + right) / 2, bottom - 3 * u],
        [right - 2 * u, bottom],
        [Math.min(SPARE + side - 3, right + spread), bottom - 4 * u],
        [left + (right - left) * 0.7, y],
      ]
    : [
        [at.face[0] - 2 * u, at.face[1] + 2 * u],
        [left + 9 * u, topOf(at, left + 9 * u) - 6 * u * size],
        [Math.max(SPARE + 2, left - 8 * u * size), topOf(at, left + 4 * u) - 9 * u * size],
        [Math.max(SPARE + 2, left - 5 * u * size), y + 6 * u],
        [Math.max(SPARE + 3, left - 7 * u * size), bottom - 5 * u],
        [left + 12 * u, bottom - 6 * u],
      ];
  shape(art, points, two);
  points.slice(1, -1).forEach(([px, py]) => oval(art, px, py, 1.6 * u, 1.6 * u, one));
};

interface Growth {
  /** Its second form has the head and tail of a path. Its third form has all of it. */
  head: Part;
  finest: Part;
  tail: Part;
  ruff?: Part;
  /** Behind the body, then in front of it. */
  back: { behind?: Part; front?: Part };
  /** Smaller, and only in a second form that needs more of a change. */
  small?: { behind?: Part; front?: Part };
  /** Small marks across its body. */
  isMarked?: boolean;
}
const own = (tones: Tones) => ({ body: BODY, tip: tones.one });
const GROWTH: Readonly<Record<FormPath, Growth>> = {
  bloom: {
    head: above(antlers(false), 16, 15),
    finest: above(antlers(true), 16, 15),
    tail: sweep(({ one, two }) => ({ body: one, tip: two }), 3, "leaf"),
    ruff: ruff(({ two }) => two, "round"),
    back: { front: garden },
  },
  ember: {
    head: above(horns, 12, 11),
    finest: above(horns, 12, 11),
    tail: sweep(({ one, two }) => ({ body: one, tip: two }), 5, "flame"),
    back: {
      behind: ridge(
        ({ one }) => one,
        [13, 19, 15, 21, 12],
        0.3,
        ({ two }) => two,
      ),
    },
    small: {
      behind: ridge(
        ({ one }) => one,
        [7, 10],
        0.3,
        ({ two }) => two,
      ),
    },
  },
  star: {
    head: above(halo, 17, 13),
    finest: above(halo, 17, 13),
    tail: sweep(({ two, one }) => ({ body: two, tip: one }), 3.4, "star"),
    back: flying(feathered("one")),
    isMarked: true,
  },
  tide: {
    head: fins,
    finest: fins,
    tail: fluke,
    back: { ...flying(finned) },
    small: { behind: sail },
  },
  wind: {
    head: above(crest, 17, 15),
    finest: above(crest, 17, 15),
    tail: plumes,
    back: flying(feathered("own")),
    small: flying(feathered("own")),
  },
  frost: {
    head: above(spire, 17, 9),
    finest: above(spire, 17, 9),
    tail: shards,
    back: flying(icy),
    small: { behind: ridge(({ one }) => one, [8, 12, 9], 0.2) },
    isMarked: true,
  },
  moon: {
    head: above(horns, 12, 11),
    finest: above(horns, 12, 11),
    tail: sweep(own, 3, "star"),
    back: {
      behind: (art, at, tones, size) => {
        crescent(art, at, tones, size);
        leathery().behind(art, at, tones, size);
      },
      front: leathery().front,
    },
    small: flying(leathery),
    isMarked: true,
  },
  hearth: {
    head: above(crown, 14, 10),
    finest: above(crown, 14, 10),
    tail: sweep(own, 9, "tuft"),
    ruff: ruff(({ one }) => one, "point"),
    back: { behind: cloak },
  },
};

/** The eyes in a picture: a glint with a dark pixel beside it, or the glints alone on a dark face. */
function eyesOf({ data, width }: Raster): Point[] {
  const found: Point[] = [];
  const bare: Point[] = [];
  data.forEach((ink, at) => {
    if (ink === INK.glint) bare.push([at % width, Math.floor(at / width)]);
    if (
      ink === INK.glint &&
      (data[at + 1] === INK.eye || data[at + width] === INK.eye || data[at - 1] === INK.eye)
    )
      found.push([at % width, Math.floor(at / width)]);
  });
  return found.length || bare.length > 4 ? found : bare;
}

/** The rows or columns that can be repeated with the least harm. None is next to an eye. */
function seams(raster: Raster, isRow: boolean, wanted: number, kept: ReadonlySet<number>): number[] {
  const { width, height, data } = raster;
  const [lines, across] = isRow ? [height, width] : [width, height];
  const ink = (line: number, at: number) => (isRow ? data[line * width + at]! : data[at * width + line]!);
  const costs: { line: number; cost: number }[] = [];
  for (let line = 1; line < lines - 2; line++) {
    if (kept.has(line)) continue;
    let [cost, filled] = [0, 0];
    for (let at = 0; at < across; at++) {
      const here = ink(line, at);
      if (here) filled++;
      // A line of outline that runs along here would become twice as thick.
      if (here !== ink(line + 1, at)) cost += here === INK.outline ? 3 : 1;
    }
    if (filled) costs.push({ line, cost });
  }
  const chosen = costs
    .sort((a, b) => a.cost - b.cost || a.line - b.line)
    .slice(0, Math.max(4, Math.ceil(wanted / 2)))
    .map(({ line }) => line);
  return Array.from({ length: wanted }, (_, index) => chosen[index % chosen.length]).flatMap(
    (line) => line ?? [],
  );
}

function stretch(raster: Raster, rows: number[], columns: number[]): Raster {
  const lines = (count: number, more: number[]) =>
    Array.from({ length: count }, (_, line) => line).flatMap((line) => [
      line,
      ...more.filter((one) => one === line),
    ]);
  const [ys, xs] = [lines(raster.height, rows), lines(raster.width, columns)];
  const data = new Uint8Array(ys.length * xs.length);
  ys.forEach((y, row) =>
    xs.forEach((x, column) => (data[row * xs.length + column] = raster.data[y * raster.width + x]!)),
  );
  return { width: xs.length, height: ys.length, data };
}

function boundsOf({ data, width }: Raster) {
  let [left, right, top, bottom] = [width, -1, Infinity, -1];
  data.forEach((ink, at) => {
    if (!ink) return;
    const [x, y] = [at % width, Math.floor(at / width)];
    [left, right, top, bottom] = [
      Math.min(left, x),
      Math.max(right, x),
      Math.min(top, y),
      Math.max(bottom, y),
    ];
  });
  return { left, right, top, bottom };
}

/** Read a picture's shape, so that parts grow where its head, back and rear are. */
function shapeOf(raster: Raster, unit: number): Shape {
  const bounds = boundsOf(raster);
  const { left, right, top, bottom } = bounds;
  const { width, height, data } = raster;
  const tops = Array.from({ length: width }, (_, x) => {
    for (let y = 0; y < height; y++) if (data[y * width + x]) return y;
    return -1;
  });
  const middle = (left + right) / 2;
  const eyes = eyesOf(raster);
  const first = eyes.reduce<Point | null>((best, one) => (!best || one[1] < best[1] ? one : best), null);
  // Two eyes on one level belong to a face that looks ahead.
  const level = first ? eyes.filter(([, y]) => Math.abs(y - first[1]) <= 2) : [];
  const spread = level.length ? Math.max(...level.map(([x]) => x)) - Math.min(...level.map(([x]) => x)) : 0;
  const x = level.length ? level.reduce((sum, one) => sum + one[0], 0) / level.length : middle;
  const isFront = !first || (spread >= 3 && Math.abs(x - middle) <= (right - left) * 0.2);
  const face: Point = [x, first?.[1] ?? top + (bottom - top) * 0.3];
  // Climb from the face until its head ends. A thin crest is not a place to stand.
  let y = Math.round(face[1]);
  const isHead = (row: number) =>
    [-2, -1, 0, 1, 2].filter((by) => data[row * width + Math.round(face[0]) + by]).length >= 4;
  while (y > 0 && face[1] - y < 14 * unit && isHead(y - 1)) y--;
  return { ...bounds, tops, face, crown: [face[0], y], isFront, side: width, unit };
}

/** Room above it and on each side while it is drawn, for what reaches past its square. */
const SPARE = 16;
/** How much larger a form is than the one it was found in. */
const LARGER = { 2: 1.22, 3: 1.32 } as const;
/** The most of its square that the body fills, which leaves room for what grows. */
const FILLS = { 2: 0.7, 3: 0.77 } as const;

function larger(raster: Raster, stage: Change["stage"], side: number): Raster {
  const { left, right, top, bottom } = boundsOf(raster);
  const more = (length: number) =>
    Math.max(0, Math.round(Math.min(length * LARGER[stage], side * FILLS[stage]) - length));
  const near = (lines: number[]) =>
    new Set(lines.flatMap((line) => [-2, -1, 0, 1, 2].map((by) => line + by)));
  const eyes = eyesOf(raster);
  return stretch(
    raster,
    seams(raster, true, more(bottom - top + 1), near(eyes.map(([, y]) => y))),
    seams(raster, false, more(right - left + 1), near(eyes.map(([x]) => x))),
  );
}

const toned = (first: number): Tone => [first, first + 1, first + 2];
export interface Change {
  paths: readonly FormPath[];
  stage: 2 | 3;
}
/** The inks of its new parts, after its own. */
export function grownColors(palette: readonly string[], { paths }: Change): string[] {
  const latest = paths.at(-1)!;
  const earlier = paths[0]!;
  return [...palette, ...colorsOf(PATH_COLORS[latest]), ...colorsOf(PATH_COLORS[earlier]), ...colorsOf(WOOD)];
}

/** Draw the form a creature has after these evolutions, from the picture it was found with. */
export function drawGrown(found: Raster, inks: number, { paths, stage }: Change, pose: 0 | 1 = 0): Raster {
  const side = found.width < GROWN_SMALL ? GROWN_SMALL : GROWN;
  const unit = side / GROWN;
  const body = larger(found, stage, side);
  const { left, right, bottom } = boundsOf(body);
  // Wings and a tail reach behind it, so it stands a little to the right.
  const lean = shapeOf(body, unit).isFront ? 0 : 5 * unit;
  const placed = new Canvas(side + SPARE * 2, side + SPARE).stamp(
    body,
    SPARE + Math.round(Math.min(side - 2 - right, (side - 1 - left - right) / 2 + lean)),
    SPARE + side - 3 - bottom,
  );
  const at = { ...shapeOf(placed, unit), side };
  const tonesFrom = (first: number): Tones => ({
    one: toned(first),
    two: toned(first + 3),
    wood: toned(inks + 13),
    bone: toned(inks + 16),
  });
  const [latest, earlier] = [GROWTH[paths.at(-1)!], GROWTH[paths[0]!]];
  const [now, before] = [tonesFrom(inks + 1), tonesFrom(inks + 7)];
  const draw = (by: number) => {
    const art = new Canvas(side + SPARE * 2, side + SPARE);
    if (stage === 2) {
      latest.small?.behind?.(art, at, now, 0.72 * by);
      latest.tail(art, at, now, 0.9 * by);
      latest.ruff?.(art, at, now, 0.9 * by);
      art.stamp(placed, 0, 0);
      latest.small?.front?.(art, at, now, 0.72 * by);
      latest.head(art, at, now, 0.85 * by);
    } else {
      latest.back.behind?.(art, at, now, 1.12 * by);
      earlier.tail(art, at, before, 1.05 * by);
      (latest.ruff ?? earlier.ruff)?.(art, at, latest.ruff ? now : before, 1.05 * by);
      art.stamp(placed, 0, 0);
      latest.back.front?.(art, at, now, 1.12 * by);
      latest.finest(art, at, now, 1.12 * by);
    }
    if (latest.isMarked)
      art.mark(
        art.mask().fill(0, 0, side + SPARE * 2, side + SPARE, (x, y) => ((x * 73) ^ (y * 151)) % 19 === 0),
        now.two,
      );
    // Whatever it grew, it still looks at you.
    for (const [x, y] of eyesOf(placed))
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const ink = placed.at(x + u, y + v);
        if (ink === INK.glint || ink === INK.eye) art.put(x + u, y + v, ink);
      }
    return art;
  };
  // What it grew is made smaller until all of it fits.
  let art = draw(1);
  for (const by of [0.88, 0.76, 0.64, 0.52, 0.4, 0.28]) {
    const { left: from, right: to, top } = boundsOf(art);
    if (to - from <= side - 3 && top > SPARE) break;
    art = draw(by);
  }
  const all = boundsOf(art);
  const across = Math.max(1 - all.left, Math.min(side - 2 - all.right, -SPARE));
  const whole = new Canvas(side, side).stamp(art, across, -SPARE);
  return pose ? raised(whole) : whole;
}
