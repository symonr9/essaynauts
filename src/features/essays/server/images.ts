import "server-only";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { crc32 } from "node:zlib";
import type { Db } from "@/server/db/library";
import { book, essay, essayImage, image } from "@/server/db/schema";
import { AppError, storageError } from "@/server/errors";
import type { App } from "@/server/platform/app";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 8000;

const refuse = (message: string) => new AppError("unsupported_image", 415, message);
const broken = () => refuse("That image is damaged. Choose another one.");

export interface CleanImage {
  bytes: Buffer;
  extension: "png" | "jpg" | "webp";
  width: number;
  height: number;
}

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Chunks that affect the picture. Text, time, location and color profile chunks are left out. */
const PNG_KEEP = new Set(["IHDR", "PLTE", "tRNS", "gAMA", "sRGB", "cHRM", "IDAT", "IEND"]);

function cleanPng(input: Buffer): CleanImage {
  const parts: Buffer[] = [PNG_START];
  let width = 0;
  let height = 0;
  let pixels = false;
  for (let at = 8; ;) {
    if (at + 12 > input.length) throw broken();
    const length = input.readUInt32BE(at);
    const end = at + 12 + length;
    if (end > input.length) throw broken();
    const type = input.toString("latin1", at + 4, at + 8);
    if (crc32(input.subarray(at + 4, end - 4)) !== input.readUInt32BE(end - 4)) throw broken();
    if (at === 8 && (type !== "IHDR" || length !== 13)) throw broken();
    // A second size could make a small picture unpack to a huge one.
    if (type === "IHDR") {
      if (at !== 8) throw broken();
      width = input.readUInt32BE(at + 8);
      height = input.readUInt32BE(at + 12);
    }
    if (type === "IDAT") pixels = true;
    if (PNG_KEEP.has(type)) parts.push(input.subarray(at, end));
    if (type === "IEND") break;
    at = end;
  }
  if (!pixels) throw broken();
  return { bytes: Buffer.concat(parts), extension: "png", width, height };
}

function cleanJpeg(input: Buffer): CleanImage {
  const parts: Buffer[] = [input.subarray(0, 2)];
  let width = 0;
  let height = 0;
  for (let at = 2; ;) {
    if (at + 4 > input.length || input[at] !== 0xff) throw broken();
    const marker = input[at + 1]!;
    if (marker === 0xff) {
      at++;
      continue;
    }
    const end = at + 2 + input.readUInt16BE(at + 2);
    if (end > input.length) throw broken();
    // Start of frame, except the three table markers that share its range.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      // A browser draws the first size it reads. A second one could hide a far larger picture from the limit.
      if (width || height) throw broken();
      height = input.readUInt16BE(at + 5);
      width = input.readUInt16BE(at + 7);
    }
    const isMetadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!isMetadata) parts.push(input.subarray(at, end));
    at = end;
    if (marker === 0xda) {
      // Compressed pixels follow, up to the next real marker. A progressive picture has more segments after them.
      const begin = at;
      for (;;) {
        at = input.indexOf(0xff, at);
        if (at < 0 || at + 1 >= input.length) throw broken();
        const next = input[at + 1]!;
        // A stuffed zero and the restart markers belong to the pixels. Repeated 0xff bytes are padding.
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) at += 2;
        else if (next === 0xff) at++;
        else break;
      }
      parts.push(input.subarray(begin, at));
      if (input[at + 1] === 0xd9) {
        // Anything after the end marker is hidden data, such as a second picture with its own location.
        parts.push(input.subarray(at, at + 2));
        break;
      }
    }
  }
  return { bytes: Buffer.concat(parts), extension: "jpg", width, height };
}

function cleanWebp(input: Buffer): CleanImage {
  if (input.length < 30 || input.readUInt32LE(4) + 8 > input.length) throw broken();
  const parts: Buffer[] = [];
  let width = 0;
  let height = 0;
  for (let at = 12; at + 8 <= input.readUInt32LE(4) + 8;) {
    const type = input.toString("latin1", at, at + 4);
    const size = input.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2);
    if (end > input.length) throw broken();
    if (type === "ANIM" || type === "ANMF")
      throw refuse("Animated images aren’t supported. Choose a still image.");
    if (type === "VP8 ") {
      width ||= input.readUInt16LE(at + 14) & 0x3fff;
      height ||= input.readUInt16LE(at + 16) & 0x3fff;
    }
    if (type === "VP8L") {
      const bits = input.readUInt32LE(at + 9);
      width ||= (bits & 0x3fff) + 1;
      height ||= ((bits >> 14) & 0x3fff) + 1;
    }
    if (type === "VP8X") {
      // The extended header must come first, before any size it could contradict.
      if (at !== 12) throw broken();
      const chunk = Buffer.from(input.subarray(at, end));
      width = chunk.readUIntLE(12, 3) + 1;
      height = chunk.readUIntLE(15, 3) + 1;
      // Keep only the transparency flag. The others announce chunks that are removed here.
      chunk[8] = chunk[8]! & 0x10;
      parts.push(chunk);
    }
    if (["VP8 ", "VP8L", "ALPH"].includes(type)) parts.push(input.subarray(at, end));
    at = end;
  }
  const body = Buffer.concat([Buffer.from("WEBP"), ...parts]);
  const head = Buffer.alloc(8);
  head.write("RIFF");
  head.writeUInt32LE(body.length, 4);
  return { bytes: Buffer.concat([head, body]), extension: "webp", width, height };
}

/** Rebuild an image from the parts that draw it. Camera, location and author details are not copied. */
export function cleanImage(input: Buffer, maxSide = MAX_IMAGE_SIDE): CleanImage {
  let result: CleanImage;
  if (input.subarray(0, 8).equals(PNG_START)) result = cleanPng(input);
  else if (input[0] === 0xff && input[1] === 0xd8) result = cleanJpeg(input);
  else if (input.toString("latin1", 0, 4) === "RIFF" && input.toString("latin1", 8, 12) === "WEBP") {
    result = cleanWebp(input);
  } else throw refuse("Choose a PNG, JPEG or WebP image.");
  if (!result.width || !result.height) throw broken();
  if (Math.max(result.width, result.height) > maxSide) {
    throw refuse(`That image is too large. Choose one up to ${maxSide} pixels on each side.`);
  }
  return result;
}

/** A stored picture's size, or null when its file is no longer a picture. */
export function pictureSize(bytes: Buffer): { width: number; height: number } | null {
  try {
    const { width, height } = cleanImage(bytes);
    return { width, height };
  } catch {
    return null;
  }
}

const slug = (name: string) =>
  name
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 40)
    // Cutting the name short can leave a dash at its end.
    .replace(/-$/, "") || "image";

export const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/**
 * Keep a cleaned picture. The record and its use are written before the file, so if the application stops in
 * between, the clean-up at the next start still finds it. If the file cannot be written, the use is undone.
 */
export async function storeImage<T>(
  app: App,
  name: string,
  { bytes, extension, width, height }: CleanImage,
  use: (tx: Db, fileName: string) => T,
  undo: (tx: Db, fileName: string) => void,
): Promise<{ fileName: string; result: T; width: number; height: number }> {
  const fileName = `${slug(name)}-${randomBytes(4).toString("hex")}.${extension}`;
  const result = await app.write((tx) => {
    const createdAt = app.timestamp();
    tx.insert(image)
      .values({ fileName, ownerId: app.ownerId, width, height, bytes: bytes.length, createdAt })
      .run();
    return use(tx, fileName);
  });
  try {
    writeAsset(app, fileName, bytes);
  } catch (error) {
    await app
      .write((tx) => undo(tx, fileName))
      .then(() => removeUnusedImages(app))
      .catch(() => {});
    throw storageError(error);
  }
  return { fileName, result, width, height };
}

function writeAsset(app: App, fileName: string, bytes: Buffer) {
  const file = fs.openSync(path.join(app.profile.assets, fileName), "wx");
  try {
    // This repeats until every byte is written, which one writeSync call does not promise.
    fs.writeFileSync(file, bytes);
    fs.fsyncSync(file);
  } finally {
    fs.closeSync(file);
  }
}

export async function attachImage(app: App, essayId: string, name: string, input: Buffer) {
  const { fileName, width, height } = await storeImage(
    app,
    name,
    cleanImage(input),
    (tx, fileName) => {
      const owned = tx
        .select({ id: essay.id })
        .from(essay)
        .where(and(eq(essay.id, essayId), eq(essay.ownerId, app.ownerId)))
        .get();
      if (!owned) throw new AppError("not_found", 404, "Couldn’t find this essay.");
      tx.insert(essayImage).values({ essayId, fileName }).run();
    },
    (tx, fileName) => void tx.delete(essayImage).where(eq(essayImage.fileName, fileName)).run(),
  );
  return { src: `images/${fileName}`, width, height };
}

/** The bytes of an attached image, or null when its file is gone. */
export function readImage(app: App, fileName: string): Buffer | null {
  const known = app.db
    .select({ fileName: image.fileName })
    .from(image)
    .innerJoin(essayImage, eq(essayImage.fileName, image.fileName))
    .where(and(eq(image.fileName, fileName), eq(image.ownerId, app.ownerId)))
    .get();
  if (!known) return null;
  try {
    // The name comes from a stored record, never from the request.
    return fs.readFileSync(path.join(app.profile.assets, known.fileName));
  } catch {
    return null;
  }
}

export function imageResponse(app: App, fileName: string): Response {
  const bytes = readImage(app, fileName);
  if (!bytes) throw new AppError("not_found", 404, "This image is missing.");
  const type = TYPES[fileName.split(".").pop() as keyof typeof TYPES];
  return new Response(new Uint8Array(bytes), { headers: { "content-type": type } });
}

/**
 * Remove images that no essay uses. A record stays until its file is really gone, so a file that another program
 * holds open is tried again after the next deletion and at the next start. Returns how many are still waiting.
 */
export async function removeUnusedImages(app: App): Promise<number> {
  const unused = app.db
    .select({ fileName: image.fileName })
    .from(image)
    .leftJoin(essayImage, eq(essayImage.fileName, image.fileName))
    // A book's cover is a use too. Without this the clean-up at each start would delete every cover.
    .leftJoin(book, and(eq(book.coverFile, image.fileName), eq(book.ownerId, app.ownerId)))
    .where(and(eq(image.ownerId, app.ownerId), isNull(essayImage.essayId), isNull(book.id)))
    .all()
    .map((row) => row.fileName);
  // A running backup still needs them. The next deletion or start removes them instead.
  if (app.keepFiles) return unused.length;
  const gone = unused.filter((fileName) => {
    try {
      fs.rmSync(path.join(app.profile.assets, fileName), { force: true });
      return true;
    } catch {
      return false;
    }
  });
  if (gone.length) {
    await app.write((tx) => void tx.delete(image).where(inArray(image.fileName, gone)).run());
  }
  return unused.length - gone.length;
}

/**
 * Finish image work that a sudden stop interrupted. An attachment that was never completely written, and that the
 * essay does not mention, is dropped. A missing image that the essay does mention stays listed as missing.
 */
export async function tidyImages(app: App): Promise<void> {
  const linked = app.db
    .select({ fileName: image.fileName, bytes: image.bytes, content: essay.content })
    .from(image)
    .innerJoin(essayImage, eq(essayImage.fileName, image.fileName))
    .innerJoin(essay, eq(essay.id, essayImage.essayId))
    .where(eq(image.ownerId, app.ownerId))
    .all();
  const unfinished = linked
    .filter(({ fileName, content }) => !content.includes(fileName))
    .filter(({ fileName, bytes }) => {
      const file = fs.statSync(path.join(app.profile.assets, fileName), { throwIfNoEntry: false });
      return file?.size !== bytes;
    })
    .map(({ fileName }) => fileName);
  if (unfinished.length) {
    await app.write((tx) => void tx.delete(essayImage).where(inArray(essayImage.fileName, unfinished)).run());
  }
  // A cover whose file never finished is dropped from its book, so no part of a picture is shown.
  const brokenCovers = app.db
    .select({ fileName: image.fileName, bytes: image.bytes })
    .from(image)
    .innerJoin(book, and(eq(book.coverFile, image.fileName), eq(book.ownerId, app.ownerId)))
    .where(eq(image.ownerId, app.ownerId))
    .all()
    .filter(({ fileName, bytes }) => {
      const file = fs.statSync(path.join(app.profile.assets, fileName), { throwIfNoEntry: false });
      return file?.size !== bytes;
    })
    .map(({ fileName }) => fileName);
  // A cover whose picture record is gone points at nothing. Clear it as well.
  const lost = app.db
    .select({ fileName: book.coverFile })
    .from(book)
    .leftJoin(image, eq(image.fileName, book.coverFile))
    .where(and(eq(book.ownerId, app.ownerId), isNotNull(book.coverFile), isNull(image.fileName)))
    .all()
    .map(({ fileName }) => fileName!);
  brokenCovers.push(...lost);
  if (brokenCovers.length) {
    await app.write(
      (tx) =>
        void tx
          .update(book)
          .set({ coverFile: null, coverSource: null, coverCrop: null })
          .where(inArray(book.coverFile, brokenCovers))
          .run(),
    );
  }
  await removeUnusedImages(app);
}
