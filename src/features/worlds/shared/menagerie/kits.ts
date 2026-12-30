import type { Canvas, Tone } from "../raster";
import {
  ACCENT,
  type Anchor,
  BEAK,
  bend,
  BODY,
  DARK,
  eye,
  FAR,
  FAR_ACCENT,
  oval,
  RED,
  shape,
  stroke,
  WHITE,
} from "./ink";

const TONES = { A: ACCENT, B: BODY, RED, BEAK, DK: DARK, WH: WHITE, FAR, AF: FAR_ACCENT } as const;
type ToneName = keyof typeof TONES;

/**
 * What sets one animal apart from another with the same kind of body. Sizes are in pixels, a flag is 1, and names that end
 * in `t` choose a color. Each kind of body reads only the options it knows.
 */
export interface Options {
  /** Draw one half, so that another animal can supply the rest. */
  only?: "body" | "head";
  /** Where the head goes when it joins another body. */
  at?: readonly [number, number];
  H?: number;
  L?: number;
  /** Half the width and height of an insect’s back end. */
  ab?: readonly [number, number];
  abt?: ToneName | number;
  alt?: ToneName;
  arch?: number;
  arm?: string;
  arms?: number;
  ax?: number;
  bandit?: number;
  bands?: number;
  bars?: number[];
  bart?: ToneName | number;
  bd?: number;
  beak?: ToneName;
  belly?: ToneName | number;
  bib?: ToneName;
  bk?: number | string;
  bl?: number;
  brow?: number;
  bt?: ToneName;
  cap?: ToneName;
  cheek?: ToneName;
  crab?: number;
  crest?: number | string;
  ct?: ToneName;
  cx?: number;
  cy?: number;
  dome?: number;
  dots?: number;
  ear?: string;
  er?: number;
  et?: ToneName;
  ex?: number;
  exx?: number;
  ey?: number;
  face?: ToneName;
  fan?: number;
  fanw?: number;
  fin?: ToneName;
  fl?: number;
  ft?: ToneName;
  fuzz?: number;
  fx?: number;
  gator?: number;
  gill?: number;
  gloss?: number;
  glow?: number;
  headt?: ToneName;
  heart?: number;
  hh?: number;
  hind?: number;
  hl?: number;
  hnt?: ToneName | number;
  ho?: number;
  hood?: number;
  horn?: string;
  hr?: number;
  ht?: ToneName;
  hump?: number;
  hx?: number;
  hy?: number;
  jaw?: number;
  leg?: number;
  legs?: ToneName | number;
  low?: number;
  lt?: ToneName;
  lure?: number;
  mane?: string;
  mask?: number;
  moth?: number;
  n?: number;
  neck?: number;
  neckt?: ToneName;
  nobelly?: number;
  nof?: number;
  nose?: number;
  nowing?: number;
  nt?: ToneName;
  nw?: number;
  nx?: number;
  ny?: number;
  pat?: string;
  patch?: number;
  patches?: number;
  pt?: ToneName;
  qt?: ToneName | number;
  quills?: number;
  r?: number;
  rx?: number;
  ry?: number;
  s?: number;
  sd?: number;
  sh?: number;
  shag?: number;
  shell?: number;
  sn?: number;
  snout?: number;
  spikes?: number;
  squid?: number;
  st?: ToneName;
  sting?: number;
  stripe?: number;
  /** The color of its sword. */
  sword?: string;
  sy?: number;
  tail?: string;
  tht?: ToneName;
  tilt?: number;
  top?: number;
  trunk?: number;
  ts?: number;
  tt?: ToneName;
  tuftb?: number;
  tusk?: string;
  w?: number;
  wattle?: number;
  whisk?: number;
  wing?: string;
  wool?: number;
  wt?: ToneName;
}
export type Draw = ((art: Canvas) => Anchor) & { kit?: string; options?: Options };

const kit =
  (name: string, make: (o: Options) => (art: Canvas) => Anchor) =>
  (options: Options): Draw =>
    Object.assign((art: Canvas) => make(options)(art), { kit: name, options });
const toneOf = (name: unknown, otherwise: Tone): Tone =>
  typeof name === "string" ? TONES[name as ToneName] : otherwise;
const pat = (art: Canvas, k: string | undefined, t: Tone) => {
  if (!k) return;
  const f = (fn: (x: number, y: number) => boolean) => art.mark(art.mask().fill(0, 0, 47, 47, fn), t);
  if (k === "stripes") f((x, y) => (x + Math.round(Math.sin(y / 2))) % 4 === 0);
  if (k === "spots") f((x, y) => (x + (Math.floor(y / 4) % 2) * 2) % 4 < 2 && y % 4 < 2);
  if (k === "patches")
    art.mark(art.mask().ellipse(13, 29, 5, 4).ellipse(25, 33, 4, 4).ellipse(36, 20, 3, 4), t);
  if (k === "net") f((x, y) => !((x + Math.floor(y / 5) * 3) % 6 === 0 || y % 5 === 0));
  if (k === "back") f((x, y) => y < (k === "back" ? 0 : 0));
  if (k === "speck") f((x, y) => (x * 7 + y * 11) % 13 === 0);
};
export const four = kit("four", (o: Options) => (art: Canvas): Anchor => {
  const hasBody = o.only !== "head",
    hasHead = o.only !== "body";
  const l = o.L ?? 11,
    h = o.H ?? 6,
    g = o.leg ?? 9,
    w = o.w ?? 3,
    cx = o.cx ?? 20,
    cy = 44 - g - h + 2,
    hx = o.at ? o.at[0] : Math.min(47 - (o.hr ?? 4.5) - (o.sn ?? 3) - 1, cx + l + (o.nx ?? 4)),
    hy = o.at ? o.at[1] : cy + (o.ny ?? -6),
    hr = o.hr ?? 4.5,
    hh = o.hh ?? 4,
    sn = o.sn ?? 3,
    bx = cx - l,
    lt = toneOf(o.legs, BODY),
    lf = o.legs ? toneOf(o.legs, BODY) : FAR;
  const leg = (x: number, t: Tone) =>
    art.part(art.mask().rect(Math.round(x - w / 2), cy + h - 4, Math.round(x - w / 2) + w - 1, 44), t);
  const tl = o.tail;
  if (hasBody) {
    if (o.quills)
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (1 + i / 9.5);
        stroke(
          art,
          cx,
          cy,
          cx + Math.cos(a) * (l + o.quills),
          cy + Math.sin(a) * (h + o.quills),
          3,
          1,
          toneOf(o.qt, ACCENT),
        );
      }
    leg(bx + 6, lf);
    leg(cx + l - 1, lf);
    if (tl === "thin") bend(art, [bx + 1, cy - 1], [bx - 6, cy + 1], [bx - 5, cy + 8], 2, 1, BODY);
    if (tl === "tuft") {
      bend(art, [bx + 1, cy - 2], [bx - 6, cy], [bx - 4, cy + 7], 1.4, 1, BODY);
      oval(art, bx - 4, cy + 8, 1.6, 2.4, ACCENT);
    }
    if (tl === "bush") bend(art, [bx + 2, cy], [bx - 6, cy + 2], [bx - 5, cy - 6], 7, 4, toneOf(o.tt, BODY));
    if (tl === "up") bend(art, [bx + 2, cy - 1], [bx - 5, cy], [bx - 4, cy - 11], 2.4, 2, BODY);
    if (tl === "stub") oval(art, bx, cy - 2, 2.4, 2.4, toneOf(o.tt, BODY));
    if (tl === "long") bend(art, [bx + 3, cy + 1], [bx - 6, cy + 6], [bx - 7, 42], 5, 1.4, BODY);
    if (tl === "huge") {
      bend(art, [bx + 4, cy + 2], [bx - 10, cy + 4], [bx - 1, cy - 14], 9, 9, toneOf(o.tt, BODY));
    }
    if (tl === "flat")
      art.part(
        art.mask().polygon([
          [bx + 1, cy + 3],
          [bx - 8, cy + 2],
          [bx - 9, cy + 7],
          [bx + 1, cy + 7],
        ]),
        ACCENT,
      );
    if (tl === "horse") bend(art, [bx + 1, cy - 2], [bx - 6, cy - 1], [bx - 5, cy + 9], 4, 2, ACCENT);
    if (tl === "curl")
      art.part(
        art
          .mask()
          .curve([bx + 1, cy - 2], [bx - 7, cy - 3], [bx - 3, cy - 8], 2)
          .curve([bx - 3, cy - 8], [bx + 1, cy - 6], [bx - 2, cy - 5], 1.4),
        BODY,
      );
    if (tl === "croc") bend(art, [bx + 3, cy + 1], [bx - 6, cy + 2], [bx - 9, cy + 5], 7, 1, BODY);
    if (tl === "ring") {
      bend(art, [bx + 2, cy], [bx - 6, cy + 2], [bx - 5, cy - 7], 6, 4, BODY);
    }
    if (o.hump) oval(art, cx + (o.hx ?? 0), cy - h + 1, o.hump, o.hump, toneOf(o.ht, BODY));
    oval(art, cx, cy, l, h, BODY);
    if (o.belly) art.mark(art.mask().ellipse(cx, cy + h, l, h * 0.8), toneOf(o.bt, ACCENT));
    if (o.wool) {
      const m = art.mask();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        m.ellipse(cx + Math.cos(a) * l * 0.8, cy + Math.sin(a) * h * 0.75, 3, 3);
      }
      m.ellipse(cx, cy, l, h);
      art.part(m, BODY);
    }
    leg(bx + 3, lt);
    leg(cx + l - 5, lt);
    if (o.shag)
      art.part(
        art.mask().fill(bx + 1, cy, cx + l, 42, (x, y) => y < cy + h + 3 - (x % 3)),
        BODY,
      );
    if (o.shell) {
      art.part(
        art
          .mask()
          .fill(
            bx - 1,
            cy - h - 4,
            cx + l,
            cy + 3,
            (x, y) => ((x - cx) / (l + 1)) ** 2 + ((y - cy - 3) / (h + 6)) ** 2 <= 1,
          ),
        ACCENT,
      );
      for (let x = bx + 3; x < cx + l; x += 4) art.flat(art.mask().line(x, cy - h + 1, x, cy + 1, 1), 6);
    }
  }
  if (hasHead && o.mane === "ring") oval(art, hx - 1, hy + 1, hr + 4, hh + 4.5, ACCENT);
  if (hasBody)
    stroke(
      art,
      cx + l - 4,
      cy - 1,
      hx - 1,
      hy,
      (o.nw ?? 5) + 1,
      o.nw ?? 5,
      o.neckt ? toneOf(o.neckt, ACCENT) : BODY,
    );
  if (hasBody && o.mane === "neck")
    bend(
      art,
      [cx + l - 7, cy - 3],
      [(cx + l + hx) / 2 - 5, (cy + hy) / 2 - 2],
      [hx - 3, hy - hh],
      3,
      3,
      ACCENT,
    );
  if (hasHead && o.mane === "beard")
    bend(art, [hx - 2, hy + hh], [hx - 2, hy + hh + 4], [hx + 1, hy + hh + 6], 5, 3, ACCENT);
  const ear = (dx: number, t: Tone) => {
    const x = hx + dx,
      y = hy - hh;
    const k = o.ear ?? "point";
    if (k === "point")
      shape(
        art,
        [
          [x - 2, y + 2],
          [x - 1, y - 4],
          [x + 2, y + 1],
        ],
        t,
      );
    if (k === "round") oval(art, x, y, o.er ?? 2, o.er ?? 2, t);
    if (k === "long") stroke(art, x, y + 1, x - 3, y - 7, 2.6, 2, t);
    if (k === "flop") oval(art, x - 1, y + 4, 2, 4, t);
    if (k === "side") stroke(art, x - 1, y + 2, x - 6, y, 2.6, 1.4, t);
    if (k === "tufted") {
      shape(
        art,
        [
          [x - 2, y + 2],
          [x - 1, y - 4],
          [x + 2, y + 1],
        ],
        t,
      );
      art.put(x - 1, y - 6, 1);
    }
  };
  const et = toneOf(o.et, BODY);
  if (hasHead) ear(2, et);
  const hn = hasHead ? o.horn : null,
    yh = hy - hh;
  if (hn === "ant") {
    for (const s of [-1, 1]) {
      art.part(
        art
          .mask()
          .curve([hx + s, yh], [hx + s * 7, yh - 4], [hx + s * 5, yh - 11], 1.8, 1)
          .line(hx + s * 5, yh - 4, hx + s * 9, yh - 8, 1),
        ACCENT,
      );
    }
  }
  if (hn === "palm")
    for (const s of [-1, 1])
      art.part(
        art.mask().polygon([
          [hx + s, yh],
          [hx + s * 4, yh - 3],
          [hx + s * 4 - 2, yh - 9],
          [hx + s * 8, yh - 7],
          [hx + s * 9, yh - 3],
          [hx + s * 3, yh + 1],
        ]),
        ACCENT,
      );
  if (hn === "nubs")
    for (const d of [-1, 2]) stroke(art, hx + d, yh, hx + d, yh - 3, 1, 1.6, toneOf(o.hnt, DARK));
  if (hasHead) {
    oval(art, hx, hy, hr, hh, toneOf(o.headt, BODY));
    if (o.trunk)
      bend(
        art,
        [hx + hr - 1, hy + 1],
        [hx + hr + 4, hy + 6],
        [hx + hr + 2, Math.min(43, hy + 19)],
        4,
        2,
        BODY,
      );
    if (o.gator) {
      art.part(art.mask().rect(hx + 1, hy, hx + hr + sn, hy + 2), BODY);
      art.flat(art.mask().line(hx + 3, hy + 2, hx + hr + sn, hy + 2, 1), 1);
      for (let x = hx + 4; x < hx + hr + sn; x += 2) art.put(x, hy + 3, 9);
    } else if (sn)
      oval(art, hx + hr - 1, hy + (o.sy ?? 1.4), sn, o.sh ?? hh * 0.55, o.st ? toneOf(o.st, ACCENT) : BODY);
  }
  if (hasBody) pat(art, o.pat, toneOf(o.pt, ACCENT));
  if (hasBody && tl === "ring")
    art.mark(
      art.mask().fill(0, 0, bx - 1, 47, (x, y) => y % 4 < 2),
      toneOf(o.pt, ACCENT),
    );
  if (hasBody && o.stripe)
    art.mark(
      art.mask().fill(0, 0, cx + l, cy - h + 3, () => true),
      WHITE,
    );
  if (hasHead && o.mask) art.mark(art.mask().ellipse(hx + 1, hy, 3, 1.6), DARK);
  if (hasHead && o.bandit)
    art.mark(
      art.mask().fill(hx - 5, 0, 47, 47, (x, y) => Math.abs(y - hy) > 1),
      WHITE,
    );
  if (hasBody && o.crest)
    for (let i = 0; i < 7; i++) {
      const x = bx + 2 + i * ((hx - bx - 2) / 7);
      shape(
        art,
        [
          [x - 1, cy - h + 2 - (x > cx + l - 4 ? 4 : 0)],
          [x + 1, cy - h - 2 - (x > cx + l - 4 ? 4 : 0)],
          [x + 3, cy - h + 2 - (x > cx + l - 4 ? 4 : 0)],
        ],
        ACCENT,
      );
    }
  if (hasHead) ear(-2, et);
  if (hn === "curl")
    art.part(
      art
        .mask()
        .curve([hx, yh + 1], [hx - 8, yh - 3], [hx - 6, yh + 5], 3, 2)
        .curve([hx - 6, yh + 5], [hx - 3, yh + 8], [hx - 1, yh + 5], 2, 1),
      ACCENT,
    );
  if (hn === "up")
    for (const d of [-2, 2])
      bend(art, [hx + d, yh + 1], [hx + d - 1, yh - 4], [hx + d - 4, yh - (o.hl ?? 7)], 1.8, 1, ACCENT);
  if (hn === "side")
    for (const s of [-1, 1]) bend(art, [hx + s * 2, yh], [hx + s * 7, yh], [hx + s * 6, yh - 5], 2, 1, WHITE);
  if (hn === "nose") {
    shape(
      art,
      [
        [hx + hr, hy],
        [hx + hr + 3, hy - 8],
        [hx + hr + 3, hy + 1],
      ],
      WHITE,
    );
    shape(
      art,
      [
        [hx + hr - 4, hy - 1],
        [hx + hr - 3, hy - 5],
        [hx + hr - 1, hy - 1],
      ],
      WHITE,
    );
  }
  if (hasHead) {
    if (o.tusk)
      bend(
        art,
        [hx + hr - 1, hy + 3],
        [hx + hr + 2, hy + 4],
        [hx + hr + 3, hy + (o.tusk === "big" ? -1 : 1)],
        1.6,
        1,
        WHITE,
      );
    if (o.patch) oval(art, hx + 1, hy, 1.8, 2, DARK);
    eye(art, hx + (o.ex ?? 0), hy - 1);
    if (sn && !o.trunk && !o.gator) art.put(hx + hr + sn - 2, hy + 1, 8);
  }
  return {
    hx,
    hy,
    hr,
    x: o.ax ?? cx - 1,
    y: Math.round(cy - h + 1 - (o.shell ? 3 : 0) - (o.hump ? o.hump * 0.8 : 0) - (o.wool ? 1 : 0)),
  };
});
export const bird = kit("bird", (o: Options) => (art: Canvas): Anchor => {
  const hasBody = o.only !== "head",
    hasHead = o.only !== "body";
  const rx = o.rx ?? 9,
    ry = o.ry ?? 7,
    g = o.leg ?? 5,
    cx = o.cx ?? 20,
    cy = 44 - g - ry + 1,
    nk = o.neck ?? 4,
    hr = o.hr ?? 4,
    hx = o.at ? o.at[0] : cx + rx - 1 + (o.nx ?? 0),
    hy = o.at ? o.at[1] : cy - ry + 2 - nk,
    lt = toneOf(o.lt, BEAK),
    bl = o.bl ?? 4;
  if (hasBody) {
    if (o.fan) {
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.9 + i * 0.085 * (o.fanw ?? 1)),
          r = o.fan,
          x = cx - 4 + Math.cos(a) * r,
          y = cy + Math.sin(a) * r;
        stroke(art, cx - 3, cy, x, y, 2, 3, toneOf(o.ft, BODY));
        oval(art, x, y, 1.8, 1.8, ACCENT);
        art.put(x, y, o.ey ?? 8);
      }
    }
    if (g > 0)
      for (const d of [-2, 3]) {
        stroke(art, cx + d, cy + ry - 1, cx + d, 44, 1, 1, lt);
        art.flat(art.mask().line(cx + d - 1, 44, cx + d + 3, 44, 1), lt[1]);
      }
    const t = o.tail ?? "short";
    if (t === "short")
      shape(
        art,
        [
          [cx - rx + 3, cy - 2],
          [cx - rx - 5, cy - 3],
          [cx - rx - 4, cy + 2],
          [cx - rx + 4, cy + 3],
        ],
        toneOf(o.tt, BODY),
      );
    if (t === "long")
      shape(
        art,
        [
          [cx - rx + 3, cy - 1],
          [cx - rx - 9, cy + 7],
          [cx - rx - 7, cy + 10],
          [cx - rx + 5, cy + 4],
        ],
        toneOf(o.tt, BODY),
      );
    if (t === "plume")
      for (const d of [0, 3, 6])
        bend(
          art,
          [cx - rx + 3, cy],
          [cx - rx - 7, cy - 9 + d],
          [cx - rx - 8, cy + 3 + d],
          3,
          2,
          toneOf(o.tt, ACCENT),
        );
    if (t === "up")
      shape(
        art,
        [
          [cx - rx + 3, cy + 1],
          [cx - rx - 3, cy - 10],
          [cx - rx + 2, cy - 10],
          [cx - rx + 6, cy - 2],
        ],
        toneOf(o.tt, BODY),
      );
    oval(art, cx, cy, rx, ry, BODY);
    if (o.belly) art.mark(art.mask().ellipse(cx + 3, cy + ry * 0.6, rx, ry * 0.8), toneOf(o.bt, ACCENT));
    if (o.s)
      art.part(
        art
          .mask()
          .curve([cx + rx - 3, cy], [cx + rx + 7, cy - nk * 0.35], [hx, cy - nk * 0.65], 4, 3)
          .curve([hx, cy - nk * 0.65], [hx - 4, hy - 1], [hx + 1, hy], 3, 3),
        toneOf(o.nt, BODY),
      );
    else
      stroke(
        art,
        cx + rx - 4,
        cy - 1,
        hx,
        hy,
        Math.min(hr * 2, o.nw ?? 7),
        o.nw ? o.nw : hr * 1.7,
        toneOf(o.nt, BODY),
      );
  }
  if (hasHead) {
    if (o.crest === "up")
      for (const d of [0, 2])
        shape(
          art,
          [
            [hx - 2 + d, hy - hr + 2],
            [hx - 4 + d, hy - hr - 5],
            [hx + 1 + d, hy - hr + 1],
          ],
          toneOf(o.ct, ACCENT),
        );
    if (o.crest === "comb") for (const d of [-2, 1]) oval(art, hx + d, hy - hr, 1.6, 2.2, RED);
    if (o.crest === "crown")
      for (const d of [-3, 0, 3]) {
        art.flat(art.mask().line(hx, hy - hr, hx + d, hy - hr - 4, 1), 1);
        oval(art, hx + d, hy - hr - 5, 0.8, 0.8, ACCENT);
      }
    if (o.crest === "back") stroke(art, hx - 2, hy - 1, hx - 8, hy - 4, 2.4, 1, toneOf(o.ct, ACCENT));
    oval(art, hx, hy, hr, hr, toneOf(o.headt, BODY));
    if (o.cheek) art.mark(art.mask().ellipse(hx + 1, hy + 1, hr * 0.8, hr * 0.7), toneOf(o.cheek, ACCENT));
    if (o.cap)
      art.mark(
        art.mask().fill(hx - 9, hy - 9, hx + 9, hy - 1.5, () => true),
        toneOf(o.cap, ACCENT),
      );
    const kt = toneOf(o.beak, BEAK),
      bx = hx + hr - 1,
      k = o.bk ?? "cone";
    if (k === "cone")
      shape(
        art,
        [
          [bx, hy - 1.6],
          [bx + bl, hy + 1],
          [bx, hy + 2.4],
        ],
        kt,
      );
    if (k === "hook")
      art.part(
        art.mask().polygon([
          [bx - 1, hy - 2],
          [bx + 3, hy - 1],
          [bx + 3, hy + 4],
          [bx - 1, hy + 2],
        ]),
        kt,
      );
    if (k === "needle") stroke(art, bx, hy, bx + bl, hy + (o.bd ?? 0), 1.6, 1, kt);
    if (k === "big") art.part(art.mask().curve([bx, hy], [bx + bl, hy - 3], [bx + bl, hy + 4], 5, 2), kt);
    if (k === "flat") art.part(art.mask().rect(bx, hy, bx + bl, hy + 1.6), kt);
    if (k === "pouch") {
      art.part(
        art.mask().polygon([
          [bx - 1, hy],
          [bx + bl, hy + 3],
          [bx + 2, hy + 8],
          [bx - 2, hy + 5],
        ]),
        kt,
      );
    }
    if (k === "bent")
      art.part(
        art
          .mask()
          .line(bx, hy, bx + 3, hy + 1, 3)
          .line(bx + 3, hy + 1, bx + 1, hy + 5, 3, 2),
        kt,
      );
    if (o.wattle) oval(art, hx + hr - 1, hy + hr + 1, 1.4, 2.4, RED);
  }
  if (hasBody) {
    pat(art, o.pat, toneOf(o.pt, ACCENT));
    if (!o.nowing) oval(art, cx - 2, cy, rx * 0.62, ry * 0.55, o.wt ? toneOf(o.wt, ACCENT) : FAR);
    if (o.bib) art.mark(art.mask().ellipse(cx + rx - 1, cy - 1, 4, 5), toneOf(o.bib, ACCENT));
  }
  if (hasHead) eye(art, hx + (o.ex ?? 0), hy - 1);
  return { hx, hy, hr, x: cx - 2, y: Math.round(cy - ry + 1) };
});
export const swim = kit("swim", (o: Options) => (art: Canvas): Anchor => {
  const hasHead = o.only !== "body";
  const rx = o.rx ?? 13,
    ry = o.ry ?? 7,
    cx = o.cx ?? 26,
    cy = o.cy ?? 32,
    tx = cx - rx,
    s = o.ts ?? 7,
    tl = o.tail ?? "fork",
    ft = toneOf(o.fin, BODY);
  if (tl === "fork")
    shape(
      art,
      [
        [tx + 3, cy - 1],
        [tx - s, cy - s],
        [tx - s + 3, cy],
        [tx - s, cy + s],
        [tx + 3, cy + 1],
      ],
      ft,
    );
  if (tl === "fan")
    art.part(
      art
        .mask()
        .ellipse(tx - s * 0.5, cy - 3, s * 0.7, 4)
        .ellipse(tx - s * 0.5, cy + 3, s * 0.7, 4),
      ft,
    );
  if (tl === "fluke") {
    stroke(art, tx + 4, cy, tx - 3, cy - 3, ry, 3, BODY);
    shape(
      art,
      [
        [tx - 2, cy - 3],
        [tx - 8, cy - 9],
        [tx - 4, cy - 2],
        [tx - 8, cy + 2],
      ],
      ft,
    );
  }
  if (tl === "paddle") {
    stroke(art, tx + 5, cy, tx - 2, cy + 2, ry + 2, 4, BODY);
    oval(art, tx - 4, cy + 3, 4, 3, ft);
  }
  if (tl === "shark") {
    stroke(art, tx + 5, cy, tx - 2, cy, ry, 2, BODY);
    shape(
      art,
      [
        [tx - 1, cy - 1],
        [tx - 7, cy - 11],
        [tx - 4, cy],
        [tx - 6, cy + 5],
      ],
      ft,
    );
  }
  if (o.top)
    shape(
      art,
      [
        [cx - o.top * 0.6, cy - ry + 2],
        [cx - o.top * 0.4 - (o.tilt ?? 2), cy - ry - o.top],
        [cx + o.top * 0.8, cy - ry + 2],
      ],
      ft,
    );
  if (o.low)
    shape(
      art,
      [
        [cx - o.low * 0.6, cy + ry - 2],
        [cx - o.low * 0.4 - 2, cy + ry + o.low],
        [cx + o.low * 0.8, cy + ry - 2],
      ],
      ft,
    );
  if (o.spikes)
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      stroke(art, cx, cy, cx + Math.cos(a) * (rx + 4), cy + Math.sin(a) * (ry + 4), 2, 1, ACCENT);
    }
  oval(art, cx, cy, rx, ry, BODY);
  if (o.belly) art.mark(art.mask().ellipse(cx + 1, cy + ry, rx, ry * 0.85), toneOf(o.belly, ACCENT));
  if (o.bars)
    for (const d of o.bars)
      art.mark(art.mask().rect(cx + d, cy - ry, cx + d + 2, cy + ry), toneOf(o.bart, ACCENT));
  pat(art, o.pat, toneOf(o.pt, ACCENT));
  const nx = cx + rx;
  if (hasHead) {
    if (o.nose) oval(art, nx, cy + 1, o.nose, 2, BODY);
    if (o.sword) stroke(art, nx - 1, cy, 47, cy - (o.sd ?? 1), 2, 1, o.sword === "W" ? WHITE : BODY);
    if (o.lure) {
      art.flat(art.mask().curve([cx + 4, cy - ry], [cx + 8, cy - ry - 10], [nx + 3, cy - ry - 4], 1), 1);
      oval(art, nx + 3, cy - ry - 3, 1.8, 1.8, [20, 20, 22]);
    }
    if (o.jaw) {
      art.flat(art.mask().curve([cx + 2, cy + 4], [cx + 7, cy + 1], [nx, cy + 1], 1.4), 1);
      for (let x = cx + 4; x < nx; x += 3) art.flat(art.mask().line(x, cy + 1, x, cy + 4, 1), 9);
    }
    if (o.whisk) for (const d of [2, 5]) art.flat(art.mask().line(nx - 1, cy + 2, nx + 3, cy + d + 1, 1), 1);
    if (o.patch) oval(art, cx + rx * 0.45, cy - 2, 2.6, 1.6, WHITE);
    if (o.gill)
      for (const d of [0, 2, 4]) art.flat(art.mask().line(cx + 2 + d, cy - 2, cx + 1 + d, cy + 2, 1), 1);
  }
  if (!o.nof)
    shape(
      art,
      [
        [cx - 1, cy + 2],
        [cx - 6, cy + (o.fl ?? 6)],
        [cx + 3, cy + 4],
      ],
      ft,
    );
  if (hasHead) eye(art, cx + rx * (o.exx ?? 0.62), cy - 2);
  return {
    hx: hasHead ? cx + rx * 0.7 : cx + rx - 1,
    hy: cy - 2,
    hr: 4,
    x: cx - (o.top ? 0 : 1),
    y: Math.round(cy - ry + 1 - (o.top ? Math.min(3, o.top * 0.5) : 0)),
  };
});
export const bug = kit("bug", (o: Options) => (art: Canvas): Anchor => {
  const hasHead = o.only !== "body";
  const cy = o.cy ?? 34,
    ab = o.ab ?? [9, 6],
    hx = 33,
    lt = toneOf(o.lt, DARK);
  for (const x of [17, 23, 28])
    art.part(
      art
        .mask()
        .line(x, cy + 3, x + (x < 20 ? -3 : x > 25 ? 3 : 0), cy + 6, 1)
        .line(x + (x < 20 ? -3 : x > 25 ? 3 : 0), cy + 6, x + (x < 20 ? -4 : x > 25 ? 4 : 0), 44, 1),
      lt,
      null,
    );
  if (o.hind)
    art.part(
      art
        .mask()
        .line(17, cy + 2, 10, cy - 9, 3, 2)
        .line(10, cy - 9, 6, 44, 1.6, 1),
      BODY,
    );
  oval(art, 17, cy, ab[0], ab[1], toneOf(o.abt, BODY));
  if (o.bands)
    art.mark(
      art.mask().fill(0, 0, 22, 47, (x) => x % 6 < 3),
      DARK,
    );
  oval(art, 27, cy, 5, 5, o.tht ? toneOf(o.tht, ACCENT) : BODY);
  if (o.dome) {
    art.part(
      art.mask().fill(6, cy - 12, 30, cy + 4, (x, y) => ((x - 18) / 12) ** 2 + ((y - cy - 3) / 14) ** 2 <= 1),
      BODY,
    );
    art.flat(art.mask().line(18, cy - 10, 18, cy + 2, 1), 1);
    if (o.dots)
      for (const [x, y] of [
        [12, -4],
        [14, 1],
        [23, -5],
        [25, 0],
        [21, 2],
        [10, 1],
      ] as const)
        oval(art, x, cy + y, 1, 1, DARK);
    if (o.gloss) art.mark(art.mask().ellipse(13, cy - 6, 2, 4), ACCENT);
  }
  oval(art, hx, cy - 1, 4, 4, o.ht ? toneOf(o.ht, ACCENT) : BODY);
  if (o.horn === "stag")
    for (const d of [0, 4])
      art.part(art.mask().curve([36, cy - 2 + d], [43, cy - 7 + d], [45, cy - 1 + d], 2, 1), ACCENT);
  if (o.horn === "rhino") bend(art, [35, cy - 3], [41, cy - 6], [41, cy - 13], 3, 1, ACCENT);
  for (const d of [0, 3])
    art.part(art.mask().curve([hx + d, cy - 4], [hx + 2 + d, cy - 10], [hx + 7 + d, cy - 10], 1), DARK, null);
  if (o.glow) oval(art, 10, cy + 1, 5, 4, [22, 20, 22]);
  if (o.wing === "up") {
    art.part(
      art
        .mask()
        .ellipse(20, cy - 11, 4, 8)
        .ellipse(27, cy - 10, 3.4, 7),
      WHITE,
    );
  }
  if (o.wing === "long")
    for (const [a, b] of [
      [8, -15],
      [17, -18],
    ] as const)
      stroke(art, 25, cy - 3, a, cy + b, 3, 5, WHITE);
  if (o.wing === "cover") bend(art, [29, cy - 4], [18, cy - 9], [5, cy - 1], 4, 4, ACCENT);
  if (hasHead) eye(art, 34, cy - 2);
  if (o.arms)
    art.part(
      art
        .mask()
        .line(32, cy + 2, 38, cy - 4, 2)
        .line(38, cy - 4, 42, cy + 3, 2, 1),
      BODY,
    );
  return {
    hx: 33,
    hy: cy - 1,
    hr: 4,
    x: o.wing === "up" ? 14 : 18,
    y: Math.round(cy - (o.dome ? 10 : ab[1] - 1)),
  };
});
export const flutter = kit("flutter", (o: Options) => (art: Canvas): Anchor => {
  for (const s of [-1, 1]) {
    const w = art.mask();
    if (o.moth) {
      w.polygon([
        [24, 22],
        [24 + s * 20, 17],
        [24 + s * 19, 29],
        [24 + s * 8, 34],
        [24, 32],
      ]);
    } else w.ellipse(24 + s * 11, 19, 9, 8);
    art.part(w, BODY);
    oval(art, 24 + s * 8, 34, o.moth ? 6 : 7, 6, o.moth ? FAR : BODY);
    oval(art, 24 + s * 12, o.moth ? 24 : 19, 3.5, 3.5, ACCENT);
    oval(art, 24 + s * 8, 34, 2.4, 2.4, ACCENT);
    art.put(24 + s * 12, o.moth ? 24 : 19, 1);
  }
  stroke(art, 24, 18, 24, 38, 3.4, 2, DARK);
  oval(art, 24, 15, 3, 3, DARK);
  for (const s of [-1, 1]) {
    if (o.moth) art.part(art.mask().curve([24 + s, 13], [24 + s * 3, 8], [24 + s * 8, 7], 2, 1), ACCENT);
    else art.flat(art.mask().curve([24 + s, 12], [24 + s * 2, 7], [24 + s * 6, 6], 1), 1);
  }
  art.put(23, 15, 9);
  art.put(26, 15, 9);
  return { x: 24, y: 47, hang: 33 };
});
export const stand = kit("stand", (o: Options) => (art: Canvas): Anchor => {
  const hasHead = o.only !== "body";
  const rx = o.rx ?? 8,
    ry = o.ry ?? 11,
    cy = 43 - ry,
    hr = o.hr ?? 6,
    hy = cy - ry - (o.ho ?? 2),
    cx = 22,
    ft = toneOf(o.ft, ACCENT);
  if (o.tail === "kang") bend(art, [cx - 4, 40], [8, 44], [3, 42], 6, 2, BODY);
  if (o.tail === "curl")
    art.part(
      art
        .mask()
        .curve([cx - 5, 40], [7, 42], [8, 30], 2)
        .curve([8, 30], [9, 25], [12, 28], 2),
      BODY,
    );
  if (o.tail === "slim") bend(art, [cx - 3, 41], [12, 42], [7, 43], 3, 1, BODY);
  for (const s of [-1, 1]) oval(art, cx + s * 4 + 1, 43, 4, 1.6, ft);
  oval(art, cx, cy, rx, ry, BODY);
  art.mark(art.mask().ellipse(cx + 2, cy + 2, rx * 0.68, ry * 0.8), o.nobelly ? BODY : toneOf(o.bt, ACCENT));
  const arm = o.arm ?? "side";
  if (arm === "side") {
    stroke(art, cx - rx + 1, cy - ry * 0.4, cx - rx - 1, cy + ry * 0.5, 4, 3, FAR);
    stroke(art, cx + rx - 1, cy - ry * 0.4, cx + rx + 1, cy + ry * 0.5, 4, 3, FAR);
  }
  if (arm === "long")
    for (const s of [-1, 1]) stroke(art, cx + s * (rx - 1), cy - ry * 0.5, cx + s * (rx + 3), 42, 5, 5, BODY);
  if (arm === "front")
    for (const d of [1, 5]) stroke(art, cx + d, cy - 2, cx + rx + d - 2, cy + 2, 2.6, 1.6, BODY);
  if (!hasHead) return { hx: cx + 1, hy, hr, x: cx, y: hy - 4 };
  const er = o.er ?? 2.4,
    k = o.ear;
  if (k === "round")
    for (const s of [-1, 1]) {
      oval(art, cx + s * hr, hy - hr * 0.5, er, er, toneOf(o.et, BODY));
      if (er > 2) oval(art, cx + s * hr, hy - hr * 0.5, er * 0.4, er * 0.4, ACCENT);
    }
  if (k === "long")
    for (const s of [-1, 2]) stroke(art, cx + s * 1.6, hy - hr + 2, cx + s * 2.5, hy - hr - 6, 3, 2, BODY);
  if (k === "point")
    for (const s of [-1, 1])
      shape(
        art,
        [
          [cx + s * 6, hy - 1],
          [cx + s * 7, hy - hr - 4],
          [cx + s * 1, hy - hr + 1],
        ],
        BODY,
      );
  oval(art, cx, hy, hr * 1.1, hr, toneOf(o.headt, BODY));
  if (o.face) oval(art, cx + (o.fx ?? 0), hy + 1, hr * 0.8, hr * 0.65, toneOf(o.face, ACCENT));
  if (o.snout) oval(art, cx + hr, hy + 1, 3, 2.4, BODY);
  if (o.heart) {
    oval(art, cx - 2.5, hy, 3, 3.4, WHITE);
    oval(art, cx + 2.5, hy, 3, 3.4, WHITE);
  }
  if (o.patches) for (const s of [-1, 1]) oval(art, cx + s * 3, hy, 1.8, 2, DARK);
  if (o.brow) art.flat(art.mask().line(cx - 5, hy - 2, cx + 5, hy - 2, 1), 1);
  eye(art, cx - 4, hy - 1);
  eye(art, cx + 3, hy - 1);
  if (o.nose) oval(art, cx, hy + 2, 1.6, 1.8, DARK);
  if (o.bk)
    shape(
      art,
      [
        [cx - 1.5, hy + 1],
        [cx + 1.5, hy + 1],
        [cx, hy + 4],
      ],
      BEAK,
    );
  if (o.tuftb) {
    shape(
      art,
      [
        [cx - 3, hy - 3],
        [cx - 9, hy - 6],
        [cx - 5, hy - 1],
      ],
      BEAK,
    );
    shape(
      art,
      [
        [cx + 3, hy - 3],
        [cx + 9, hy - 6],
        [cx + 5, hy - 1],
      ],
      BEAK,
    );
  }
  pat(art, o.pat, toneOf(o.pt, ACCENT));
  return { hx: cx, hy, hr, x: cx, y: Math.round(hy - hr + 1) };
});
export const coil = kit("coil", (o: Options) => (art: Canvas): Anchor => {
  const hasHead = o.only !== "body";
  art.part(art.mask().ellipse(18, 40, 14, 4), BODY);
  art.part(art.mask().ellipse(19, 35, 10, 3.6), BODY);
  bend(art, [24, 33], [34, 33], [33, 20], 5, 5, BODY);
  if (o.hood) oval(art, 33, 22, 6, 7, ACCENT);
  if (hasHead) oval(art, 35, 17, 5.5, 4, BODY);
  pat(art, o.pat, toneOf(o.pt, ACCENT));
  if (hasHead) {
    art.flat(art.mask().line(40, 18, 44, 18, 1).line(44, 18, 45, 17, 1), 18);
    eye(art, 36, 16);
  }
  return { hx: 34, hy: 17, hr: 4, x: 16, y: 33 };
});
export const worm = kit("worm", (o: Options) => (art: Canvas): Anchor => {
  const hasHead = o.only !== "body";
  const n = o.n ?? 6;
  for (let i = 0; i < n; i++) {
    const x = 6 + i * (32 / (n - 1)),
      y = 40 - (o.arch ? Math.sin((i / (n - 1)) * Math.PI) * o.arch : 0);
    if (o.legs) for (const d of [-1, 2]) art.flat(art.mask().line(x + d, y + 2, x + d, 44, 1), 18);
    oval(art, x, y, o.r ?? 4.4, o.r ?? 4.4, i % 2 ? BODY : toneOf(o.alt, BODY));
    if (o.fuzz) art.flat(art.mask().line(x, y - 6, x, y - 8, 1), 1);
  }
  const at_ = { hx: 39, hy: (o.hy ?? 35) - 1, hr: 5 };
  if (!hasHead) return { ...at_, x: 20, y: Math.round(36 - (o.arch ?? 0)) };
  oval(art, 40, o.hy ?? 35, 5, 5, toneOf(o.ht, BODY));
  for (const d of [-1, 3])
    art.flat(art.mask().line(40 + d, (o.hy ?? 35) - 5, 40 + d * 2, (o.hy ?? 35) - 9, 1), 1);
  eye(art, 41, (o.hy ?? 35) - 1);
  return { x: 20, y: Math.round(36 - (o.arch ?? 0)) };
});
export const claw = kit("claw", (o: Options) => (art: Canvas): Anchor => {
  const y = 36;
  for (const s of [-1, 1])
    for (const d of [8, 12, 15])
      art.part(
        art
          .mask()
          .line(24 + s * 6, y + 2, 24 + s * (d + 2), y + 1, 1.6)
          .line(24 + s * (d + 2), y + 1, 24 + s * (d + 3), 44, 1.6, 1),
        BODY,
      );
  for (const s of [-1, 1]) {
    stroke(art, 24 + s * 10, y - 2, 24 + s * 17, y - 9, 3, 3, BODY);
    const m = art.mask().ellipse(24 + s * 18, y - 13, 4.4, 5);
    m.polygon(
      [
        [24 + s * 18, y - 13],
        [24 + s * 16, y - 20],
        [24 + s * 21, y - 20],
      ],
      0,
    );
    art.part(m, BODY);
  }
  oval(art, 24, y, 12, 7, BODY);
  pat(art, o.pat, toneOf(o.pt, ACCENT));
  for (const s of [-1, 1]) {
    stroke(art, 24 + s * 4, y - 6, 24 + s * 4, y - 9, 1, 1, BODY);
    oval(art, 24 + s * 4, y - 10, 1.8, 1.8, WHITE);
    art.put(24 + s * 4, y - 10, 8);
  }
  art.flat(art.mask().curve([21, y + 1], [24, y + 3], [27, y + 1], 1), 1);
  return { x: 24, y: y - 7 };
});
export const lobster = kit("lobster", (o: Options) => (art: Canvas): Anchor => {
  for (const x of [20, 24, 28]) art.part(art.mask().line(x, 38, x - 2, 44, 1.4), BODY);
  if (o.sting) {
    bend(art, [12, 37], [-2, 30], [8, 16], 5, 4, BODY);
    bend(art, [8, 16], [12, 11], [17, 16], 3, 1, ACCENT);
  } else {
    for (const x of [14, 10]) oval(art, x, 37, 4, 4, BODY);
    shape(
      art,
      [
        [8, 37],
        [1, 31],
        [2, 43],
      ],
      BODY,
    );
  }
  oval(art, 24, 36, 10, 5, BODY);
  for (const d of [0, 5]) art.flat(art.mask().line(18 + d, 32, 18 + d, 40, 1), 3);
  for (const [x, y] of [
    [39, 38],
    [40, 27],
  ] as const) {
    stroke(art, 31, 35, x - 2, y, 2.4, 2.4, BODY);
    const m = art.mask().ellipse(x + 2, y, 5, 3.6);
    m.polygon(
      [
        [x + 2, y],
        [x + 9, y - 2],
        [x + 9, y + 1],
      ],
      0,
    );
    art.part(m, BODY);
  }
  if (!o.sting)
    for (const d of [0, 3]) art.flat(art.mask().curve([32, 32], [36, 22], [44 - d, 14 + d], 1), 18);
  eye(art, 31, 32);
  return { x: 21, y: 32 };
});
export const arms = kit("arms", (o: Options) => (art: Canvas): Anchor => {
  if (o.squid) {
    for (let i = 0; i < 5; i++)
      bend(art, [18 + i * 3, 32], [16 + i * 4, 38], [13 + i * 5.5, 44], 2.4, 1, BODY);
    shape(
      art,
      [
        [24, 4],
        [14, 14],
        [34, 14],
      ],
      ACCENT,
    );
    art.part(
      art.mask().polygon([
        [24, 5],
        [17, 16],
        [17, 33],
        [31, 33],
        [31, 16],
      ]),
      BODY,
    );
  } else {
    for (let i = 0; i < 6; i++) {
      const s = i < 3 ? -1 : 1,
        k = i < 3 ? 3 - i : i - 2;
      bend(
        art,
        [24 + s * k * 2, 32],
        [24 + s * k * 5.5, 34],
        [24 + s * (k * 6 + 2), 43 - (k === 3 ? 4 : 0)],
        4,
        2,
        BODY,
      );
    }
    oval(art, 24, 22, 11, 11, BODY);
  }
  pat(art, o.pat, ACCENT);
  const y = o.squid ? 27 : 27;
  for (const s of [-1, 1]) {
    oval(art, 24 + s * 4, y, 2.4, 2.4, WHITE);
    art.put(24 + s * 4, y, 8);
    art.put(24 + s * 4 + 1, y, 8);
  }
  return { x: 24, y: o.squid ? 13 : 12 };
});
export const jelly = (art: Canvas): Anchor => {
  for (let i = 0; i < 5; i++)
    bend(art, [14 + i * 5, 26], [11 + i * 5 + (i % 2) * 6, 33], [14 + i * 5, 43], 2, 1, ACCENT);
  art.part(
    art.mask().fill(8, 8, 40, 27, (x, y) => ((x - 24) / 15) ** 2 + ((y - 27) / 17) ** 2 <= 1),
    BODY,
  );
  art.part(art.mask().rect(9, 26, 39, 28), ACCENT);
  eye(art, 18, 21);
  eye(art, 29, 21);
  return { x: 24, y: 11 };
};
export const star = (art: Canvas): Anchor => {
  const p: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      r = i % 2 ? 8 : 19;
    p.push([24 + Math.cos(a) * r, 28 + Math.sin(a) * r]);
  }
  art.part(art.mask().polygon(p), BODY);
  for (const [x, y] of [
    [24, 16],
    [13, 25],
    [35, 25],
    [18, 38],
    [30, 38],
    [24, 34],
  ] as const)
    oval(art, x, y, 1, 1, ACCENT);
  eye(art, 20, 26);
  eye(art, 27, 26);
  return { x: 24, y: 12 };
};
export const horsey = (art: Canvas): Anchor => {
  art.part(
    art.mask().curve([24, 30], [14, 38], [22, 43], 6, 3).curve([22, 43], [30, 45], [28, 38], 3, 1.6),
    BODY,
  );
  shape(
    art,
    [
      [17, 22],
      [9, 20],
      [10, 30],
      [18, 29],
    ],
    ACCENT,
  );
  oval(art, 24, 26, 6, 8, BODY);
  art.mark(
    art.mask().fill(24, 18, 34, 38, (x, y) => y % 3 === 0),
    ACCENT,
  );
  stroke(art, 25, 20, 27, 12, 6, 6, BODY);
  oval(art, 28, 11, 5.5, 4.5, BODY);
  stroke(art, 32, 12, 40, 14, 3, 3, BODY);
  for (const d of [-3, 0, 3])
    shape(
      art,
      [
        [26 + d, 8],
        [26 + d, 3],
        [29 + d, 7],
      ],
      ACCENT,
    );
  eye(art, 29, 10);
  return { x: 16, y: 20 };
};
export const spiral = kit("spiral", (o: Options) => (art: Canvas): Anchor => {
  if (o.crab) {
    for (const x of [26, 31, 36]) art.part(art.mask().line(x, 38, x + 3, 44, 2, 1), BODY);
    oval(art, 34, 36, 6, 4, BODY);
    const m = art.mask().ellipse(43, 36, 4, 4);
    m.polygon(
      [
        [43, 36],
        [48, 33],
        [48, 37],
      ],
      0,
    );
    art.part(m, BODY);
    for (const d of [0, 4]) stroke(art, 34 + d, 33, 35 + d, 28, 1, 1, BODY);
    eye(art, 34, 27);
    eye(art, 38, 27);
  } else
    for (let i = 0; i < 5; i++) bend(art, [33, 32 + i * 2], [40, 30 + i * 3], [44, 29 + i * 4], 2.4, 1, BODY);
  oval(art, 19, o.crab ? 31 : 27, 14, 13, ACCENT);
  const y0 = o.crab ? 31 : 27;
  art.flat(
    art
      .mask()
      .curve([32, y0 + 3], [20, y0 - 14], [10, y0], 1.6)
      .curve([10, y0], [14, y0 + 11], [25, y0 + 4], 1.6)
      .curve([25, y0 + 4], [22, y0 - 6], [16, y0], 1.6),
    6,
  );
  if (!o.crab) {
    art.mark(art.mask().rect(0, 0, 1, 1), ACCENT);
    oval(art, 33, 29, 3, 3, WHITE);
    art.put(34, 29, 8);
    art.put(34, 30, 8);
  }
  return { x: 18, y: y0 - 12 };
});
export const batty = (art: Canvas): Anchor => {
  for (const s of [-1, 1])
    art.part(
      art.mask().polygon([
        [24 + s * 3, 20],
        [24 + s * 12, 10],
        [24 + s * 22, 16],
        [24 + s * 21, 30],
        [24 + s * 16, 25],
        [24 + s * 12, 32],
        [24 + s * 8, 27],
        [24 + s * 3, 32],
      ]),
      ACCENT,
    );
  oval(art, 24, 26, 6, 8, BODY);
  shape(
    art,
    [
      [18, 17],
      [17, 7],
      [23, 13],
    ],
    BODY,
  );
  shape(
    art,
    [
      [30, 17],
      [31, 7],
      [25, 13],
    ],
    BODY,
  );
  oval(art, 24, 17, 6, 5, BODY);
  eye(art, 20, 16);
  eye(art, 27, 16);
  art.put(23, 20, 9);
  art.put(25, 20, 9);
  return { x: 24, y: 47, hang: 33 };
};
export const spidery = (art: Canvas): Anchor => {
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++)
      art.part(
        art
          .mask()
          .line(24 + s * 4, 33, 24 + s * (9 + i * 3), 24 + i * 3, 1.6)
          .line(24 + s * (9 + i * 3), 24 + i * 3, 24 + s * (12 + i * 3), 44 - (3 - i), 1.4, 1),
        BODY,
      );
  oval(art, 24, 28, 9, 8, BODY);
  art.mark(art.mask().ellipse(24, 25, 3, 3).ellipse(24, 31, 2, 2), ACCENT);
  oval(art, 24, 37, 6, 5, BODY);
  for (const x of [20, 23, 26]) art.put(x, 34, 9);
  eye(art, 20, 36);
  eye(art, 27, 36);
  return { x: 24, y: 21 };
};

/** Kinds of body that can lose their own head, and the kinds of head they can wear instead. */
export const KITS: Readonly<Record<string, (options: Options) => Draw>> = {
  four,
  bird,
  swim,
  stand,
  coil,
  worm,
};
export const HEAD_KITS: ReadonlySet<string> = new Set(["four", "bird"]);
