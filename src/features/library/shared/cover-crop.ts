import { z } from "zod";
import type { Medium } from "./media";

/** The two shapes a cover is drawn in. Tall is a book or a poster. Wide is the picture of a page or a video. */
export const COVER_SHAPES = ["tall", "wide"] as const;
export type CoverShape = (typeof COVER_SHAPES)[number];

/** Width over height. The styles for .cover use the same numbers. */
export const SHAPE_RATIO: Record<CoverShape, number> = { tall: 2 / 3, wide: 2 };

/** What each kind of work usually comes with. Its own crop, when it has one, decides instead. */
const USUAL: Record<Medium, CoverShape> = {
  book: "tall",
  film: "tall",
  show: "tall",
  game: "tall",
  article: "wide",
  talk: "wide",
};

const part = z.number().min(0).max(1);
/** The part of the picture that shows, in fractions of its width and height. The picture itself is never cut. */
export const coverCrop = z
  .strictObject({
    shape: z.enum(COVER_SHAPES),
    x: part,
    y: part,
    width: part.min(0.01),
    height: part.min(0.01),
  })
  // Sums of fractions can end a hair over the edge.
  .refine((crop) => crop.x + crop.width <= 1.0001 && crop.y + crop.height <= 1.0001, {
    error: "That part lies outside the picture.",
  });
export type CoverCrop = z.infer<typeof coverCrop>;
/** Names the picture the crop was chosen for, so it never lands on another. */
export const coverCropChange = z.strictObject({ cover: z.string().min(1).max(200), crop: coverCrop });

/** A stored crop. One that cannot be read leaves the picture as it comes. */
export function readCrop(text: string | null): CoverCrop | null {
  if (!text) return null;
  try {
    return coverCrop.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

export const shapeOf = (crop: CoverCrop | null, medium: Medium): CoverShape => crop?.shape ?? USUAL[medium];

/** How a crop is set by hand: how close, and how far along the part that is cut off, each way from 0 to 1. */
export interface Framing {
  shape: CoverShape;
  zoom: number;
  across: number;
  down: number;
}
export const MAX_ZOOM = 4;
export const centered = (shape: CoverShape): Framing => ({ shape, zoom: 1, across: 0.5, down: 0.5 });

/** The largest part of a picture that has this shape. */
function largest(shape: CoverShape, pictureRatio: number) {
  const ratio = SHAPE_RATIO[shape] / pictureRatio;
  return ratio < 1 ? { width: ratio, height: 1 } : { width: 1, height: 1 / ratio };
}

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const tidy = (value: number) => Math.round(value * 10_000) / 10_000;

export function cropOf({ shape, zoom, across, down }: Framing, pictureRatio: number): CoverCrop {
  const most = largest(shape, pictureRatio);
  // A very long picture shows no thinner part than a crop can hold.
  const width = Math.max(0.01, tidy(most.width / zoom));
  const height = Math.max(0.01, tidy(most.height / zoom));
  return { shape, x: tidy(across * (1 - width)), y: tidy(down * (1 - height)), width, height };
}

/** The settings that give a crop, to go on from where it was left. */
export function framingOf(crop: CoverCrop, pictureRatio: number): Framing {
  const most = largest(crop.shape, pictureRatio);
  // Nothing is cut off this way, so any place is the same one.
  const along = (start: number, size: number) => (size > 0.999 ? 0.5 : within(start / (1 - size), 0, 1));
  return {
    shape: crop.shape,
    zoom: within(Math.max(most.width / crop.width, most.height / crop.height), 1, MAX_ZOOM),
    across: along(crop.x, crop.width),
    down: along(crop.y, crop.height),
  };
}

/** Drag the picture by a share of the frame's own width and height. It stops at its edges. */
export function dragged(framing: Framing, pictureRatio: number, right: number, below: number): Framing {
  const { width, height } = cropOf(framing, pictureRatio);
  const along = (now: number, size: number, by: number) =>
    size > 0.999 ? now : within(now - (by * size) / (1 - size), 0, 1);
  return {
    ...framing,
    across: along(framing.across, width, right),
    down: along(framing.down, height, below),
  };
}
