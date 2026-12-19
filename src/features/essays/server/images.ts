import "server-only";
import { and, eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { crc32 } from "node:zlib";
import { essay, essayImage, image } from "@/server/db/schema";
import { AppError, storageError } from "@/server/errors";
import type { App } from "@/server/platform/app";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 8000;

const refuse = (message: string) => new AppError("unsupported_image", 415, message);
const broken = () => refuse("That image is incomplete or damaged. Choose another file.");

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
    if (type === "IHDR") {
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
      height = input.readUInt16BE(at + 5);
      width = input.readUInt16BE(at + 7);
    }
    const isMetadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!isMetadata) parts.push(input.subarray(at, end));
    at = end;
    if (marker === 0xda) {
      // Compressed pixels follow. Keep them to the end marker and drop anything hidden after it.
      const last = input.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (last < at) throw broken();
      parts.push(input.subarray(at, last + 2));
      break;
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
    if (type === "ANIM" || type === "ANMF") throw refuse("Animated images are not supported.");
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
export function cleanImage(input: Buffer): CleanImage {
  let result: CleanImage;
  if (input.subarray(0, 8).equals(PNG_START)) result = cleanPng(input);
  else if (input[0] === 0xff && input[1] === 0xd8) result = cleanJpeg(input);
  else if (input.toString("latin1", 0, 4) === "RIFF" && input.toString("latin1", 8, 12) === "WEBP") {
    result = cleanWebp(input);
  } else throw refuse("Choose a PNG, JPEG or WebP image.");
  if (!result.width || !result.height) throw broken();
  if (Math.max(result.width, result.height) > MAX_IMAGE_SIDE) {
    throw refuse(`Choose an image no more than ${MAX_IMAGE_SIDE} pixels on each side.`);
  }
  return result;
}

const slug = (name: string) =>
  name
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "image";

const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

export async function attachImage(app: App, essayId: string, name: string, input: Buffer) {
  const clean = cleanImage(input);
  const fileName = `${slug(name)}-${randomBytes(4).toString("hex")}.${clean.extension}`;
  const target = path.join(app.profile.assets, fileName);
  try {
    const file = fs.openSync(target, "wx");
    try {
      fs.writeSync(file, clean.bytes);
      fs.fsyncSync(file);
    } finally {
      fs.closeSync(file);
    }
  } catch (error) {
    fs.rmSync(target, { force: true });
    throw storageError(error);
  }
  try {
    return await app.write((tx) => {
      const owned = tx
        .select({ id: essay.id })
        .from(essay)
        .where(and(eq(essay.id, essayId), eq(essay.ownerId, app.ownerId)))
        .get();
      if (!owned) throw new AppError("not_found", 404, "This essay is not in your library.");
      const { width, height } = clean;
      tx.insert(image)
        .values({
          fileName,
          ownerId: app.ownerId,
          width,
          height,
          bytes: clean.bytes.length,
          createdAt: app.timestamp(),
        })
        .run();
      tx.insert(essayImage).values({ essayId, fileName }).run();
      return { src: `images/${fileName}`, width, height };
    });
  } catch (error) {
    // Without its record the file would never be found again.
    fs.rmSync(target, { force: true });
    throw error;
  }
}

/** The bytes of an attached image, or null when its file is gone. */
export function readImage(app: App, fileName: string): Buffer | null {
  const known = app.db
    .select({ fileName: image.fileName })
    .from(image)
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

export function removeImageFiles(app: App, names: string[]): void {
  for (const name of names) fs.rmSync(path.join(app.profile.assets, name), { force: true, maxRetries: 3 });
}
