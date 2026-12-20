/** A small picture. Each pixel names a color in the palette, and 0 is clear. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
}

/** What a pixel is for. Recipes choose the colors, so one shape can wear any of them. */
export const INK = {
  clear: 0,
  outline: 1,
  base: 2,
  shade: 3,
  light: 4,
  accent: 5,
  accentShade: 6,
  accentLight: 7,
  eye: 8,
  glint: 9,
  extra: 10,
  extraShade: 11,
} as const;

/** Three flat colors that shade one part of a sprite. */
export type Tone = readonly [base: number, shade: number, light: number];
export const BODY: Tone = [INK.base, INK.shade, INK.light];
export const ACCENT: Tone = [INK.accent, INK.accentShade, INK.accentLight];
export const EXTRA: Tone = [INK.extra, INK.extraShade, INK.extra];

export type Point = readonly [x: number, y: number];

/** The pixels one shape covers. */
export class Mask {
  readonly on: Uint8Array;
  /** Where anything may be drawn, so painting skips the rest. */
  readonly box: { left: number; top: number; right: number; bottom: number };
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.on = new Uint8Array(width * height);
    this.box = { left: width, top: height, right: -1, bottom: -1 };
  }
  has(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height && this.on[y * this.width + x] === 1;
  }
  set(x: number, y: number, value = 1): void {
    if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) return;
    this.on[y * this.width + x] = value;
    if (x < this.box.left) this.box.left = x;
    if (y < this.box.top) this.box.top = y;
    if (x > this.box.right) this.box.right = x;
    if (y > this.box.bottom) this.box.bottom = y;
  }
  /** Fill each pixel whose center passes the test, inside a box. */
  fill(x0: number, y0: number, x1: number, y1: number, inside: (x: number, y: number) => boolean, value = 1) {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.height - 1, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.width - 1, Math.ceil(x1)); x++) {
        if (inside(x, y)) this.set(x, y, value);
      }
    }
    return this;
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, value = 1) {
    return this.fill(
      cx - rx,
      cy - ry,
      cx + rx,
      cy + ry,
      (x, y) => ((x - cx) / (rx + 0.25)) ** 2 + ((y - cy) / (ry + 0.25)) ** 2 <= 1,
      value,
    );
  }
  rect(x0: number, y0: number, x1: number, y1: number, value = 1) {
    return this.fill(x0, y0, x1, y1, (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, value);
  }
  /** A straight stroke that can narrow toward its end. Widths are in pixels. */
  line(x0: number, y0: number, x1: number, y1: number, from = 1, to = from) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let step = 0; step <= steps; step++) {
      const at = step / steps;
      this.dot(x0 + (x1 - x0) * at, y0 + (y1 - y0) * at, from + (to - from) * at);
    }
    return this;
  }
  /** A bent stroke that can narrow toward its end. */
  curve(a: Point, b: Point, c: Point, from = 1, to = from) {
    const steps = Math.ceil(
      (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])) * 2,
    );
    for (let step = 0; step <= steps; step++) {
      const t = step / Math.max(1, steps);
      const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2];
      this.dot(p * a[0] + q * b[0] + r * c[0], p * a[1] + q * b[1] + r * c[1], from + (to - from) * t);
    }
    return this;
  }
  dot(x: number, y: number, width: number) {
    if (width <= 1.2) this.set(Math.round(x), Math.round(y));
    else if (width <= 2.2) {
      const [left, top] = [Math.round(x - 0.5), Math.round(y - 0.5)];
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const)
        this.set(left + dx, top + dy);
    } else this.ellipse(x, y, width / 2, width / 2);
    return this;
  }
  polygon(points: readonly Point[], value = 1) {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return this.fill(
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs),
      Math.max(...ys),
      (x, y) => {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [xi, yi] = points[i]!;
          const [xj, yj] = points[j]!;
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
          // Keep the pixels on the edge, so thin shapes stay whole.
          const length = Math.hypot(xj - xi, yj - yi) || 1;
          const off = Math.abs((xj - xi) * (yi - y) - (xi - x) * (yj - yi)) / length;
          const along = ((x - xi) * (xj - xi) + (y - yi) * (yj - yi)) / length;
          if (off < 0.5 && along >= -0.25 && along <= length + 0.25) return true;
        }
        return inside;
      },
      value,
    );
  }
  /** Remove every pixel another mask covers. */
  cut(other: Mask) {
    for (let at = 0; at < this.on.length; at++) if (other.on[at]) this.on[at] = 0;
    return this;
  }
}

/** A picture built from shaded parts, far ones first. Each part gets a dark edge, so overlapping parts stay readable. */
export class Canvas implements Raster {
  readonly data: Uint8Array;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8Array(width * height);
  }
  mask(): Mask {
    return new Mask(this.width, this.height);
  }
  at(x: number, y: number): number {
    return x >= 0 && y >= 0 && x < this.width && y < this.height ? this.data[y * this.width + x]! : 0;
  }
  put(x: number, y: number, ink: number): void {
    const [left, top] = [Math.round(x), Math.round(y)];
    if (left >= 0 && top >= 0 && left < this.width && top < this.height) {
      this.data[top * this.width + left] = ink;
    }
  }
  /** Paint a shape with light from the upper left. `edge` is the ink around it, or null for none. */
  part(mask: Mask, [base, shade, light]: Tone, edge: number | null = INK.outline): this {
    const { left, top, right, bottom } = mask.box;
    for (let y = top - 1; y <= bottom + 1; y++) {
      for (let x = left - 1; x <= right + 1; x++) {
        if (mask.has(x, y)) {
          const isLow = !mask.has(x, y + 1) || !mask.has(x + 1, y + 1);
          const isHigh = !mask.has(x, y - 1) && mask.has(x, y + 2);
          this.put(x, y, isLow && mask.has(x, y - 1) ? shade : isHigh ? light : base);
        } else if (
          edge !== null &&
          (mask.has(x - 1, y) || mask.has(x + 1, y) || mask.has(x, y - 1) || mask.has(x, y + 1))
        ) {
          this.put(x, y, edge);
        }
      }
    }
    return this;
  }
  /** Paint a flat shape with no edge. */
  flat(mask: Mask, ink: number): this {
    for (let at = 0; at < this.data.length; at++) if (mask.on[at]) this.data[at] = ink;
    return this;
  }
  /** Recolor only where something is drawn already, such as a marking on a body. */
  mark(mask: Mask, [base, shade, light]: Tone): this {
    const swap: Record<number, number> = { [INK.base]: base, [INK.shade]: shade, [INK.light]: light };
    for (let at = 0; at < this.data.length; at++) {
      if (mask.on[at]) this.data[at] = swap[this.data[at]!] ?? this.data[at]!;
    }
    return this;
  }
  /** Copy another picture here. Clear pixels leave what is underneath. */
  stamp(other: Raster, left: number, top: number, map: (ink: number) => number = (ink) => ink): this {
    for (let y = 0; y < other.height; y++) {
      for (let x = 0; x < other.width; x++) {
        const ink = other.data[y * other.width + x]!;
        if (ink) this.put(left + x, top + y, map(ink));
      }
    }
    return this;
  }
}

/** Every drawn pixel as one ink. This is all a locked preview may show. */
export const silhouette = (raster: Raster): Raster => ({
  ...raster,
  width: raster.width,
  height: raster.height,
  data: raster.data.map((ink) => (ink ? INK.outline : 0)),
});

/** The same pixels, larger. Whole steps only, so every edge stays hard. */
export function enlarge(raster: Raster, by: number): Raster {
  const [width, height] = [raster.width * by, raster.height * by];
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data[y * width + x] = raster.data[Math.floor(y / by) * raster.width + Math.floor(x / by)]!;
    }
  }
  return { width, height, data };
}

/** Colors as RGBA bytes for a canvas or an image file. Pixels are either solid or clear. */
export function toRgba(raster: Raster, palette: readonly string[]): Uint8ClampedArray<ArrayBuffer> {
  const bytes = new Uint8ClampedArray(raster.data.length * 4);
  const colors = palette.map((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)));
  raster.data.forEach((ink, at) => {
    const color = ink ? colors[ink - 1] : undefined;
    if (color) bytes.set([color[0]!, color[1]!, color[2]!, 255], at * 4);
  });
  return bytes;
}
