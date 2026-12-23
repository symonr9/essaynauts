import "server-only";
import fs from "node:fs";
import path from "node:path";
import { and, eq, isNotNull } from "drizzle-orm";
import { book, image } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import {
  type CleanImage,
  cleanImage,
  removeUnusedImages,
  storeImage,
  TYPES,
} from "@/features/essays/server/images";
import { lookupCover, MAX_COVER_SIDE } from "@/features/lookup/server/open-library";
import { own } from "./books";

/** An Open Library cover carries its number, so its origin can be found again. */
type Source = "uploaded" | "page" | `openlibrary:${number}`;

const AUDITED: Partial<Record<Source, string>> = {
  uploaded: "book.cover_uploaded",
  page: "book.cover_from_page",
};

async function keepCover(app: App, bookId: string, picture: CleanImage, source: Source) {
  let previous: string | null = null;
  let previousSource: string | null = null;
  const { fileName } = await storeImage(
    app,
    "cover",
    picture,
    (tx, fileName) => {
      const before = tx
        .select({ file: book.coverFile, source: book.coverSource })
        .from(book)
        .where(own(app, bookId))
        .get();
      previous = before?.file ?? null;
      previousSource = before?.source ?? null;
      // A cover is not one of the fields an open form compares, so the revision stays.
      const changed = tx
        .update(book)
        .set({ coverFile: fileName, coverSource: source, updatedAt: app.timestamp() })
        .where(own(app, bookId))
        .run().changes;
      if (!changed) throw notFound("work");
      app.audit(tx, AUDITED[source] ?? "book.cover_from_open_library", bookId);
    },
    (tx, fileName) => {
      // Another upload may already have removed the earlier picture. Then there is nothing to put back.
      const kept =
        previous !== null &&
        tx.select({ fileName: image.fileName }).from(image).where(eq(image.fileName, previous)).get() !==
          undefined;
      // Put back the picture this one was to replace, unless something newer has replaced it since.
      tx.update(book)
        .set({ coverFile: kept ? previous : null, coverSource: kept ? previousSource : null })
        .where(and(own(app, bookId), eq(book.coverFile, fileName)))
        .run();
    },
  );
  // The picture it replaced is no longer used by anything.
  await removeUnusedImages(app).catch(() => {});
  return { cover: fileName };
}

/** Keep a picture the page sent. `fromPage` says it is the one an article's own page named, for the record. */
export const uploadCover = (app: App, bookId: string, bytes: Buffer, fromPage = false) =>
  keepCover(app, bookId, cleanImage(bytes, MAX_COVER_SIDE), fromPage ? "page" : "uploaded");

export async function coverFromOpenLibrary(app: App, bookId: string, coverId: number) {
  // Check the book first, so a missing one never costs a request.
  if (!app.db.select({ id: book.id }).from(book).where(own(app, bookId)).get()) throw notFound("work");
  return keepCover(app, bookId, await lookupCover(app, coverId), `openlibrary:${coverId}`);
}

export async function removeCover(app: App, bookId: string) {
  await app.write((tx) => {
    const changed = tx
      .update(book)
      .set({ coverFile: null, coverSource: null, updatedAt: app.timestamp() })
      .where(own(app, bookId))
      .run().changes;
    if (!changed) throw notFound("work");
    app.audit(tx, "book.cover_removed", bookId);
  });
  await removeUnusedImages(app).catch(() => {});
  return { cover: null };
}

export function coverResponse(app: App, bookId: string): Response {
  const row = app.db
    .select({ fileName: image.fileName })
    .from(book)
    .innerJoin(image, and(eq(image.fileName, book.coverFile), eq(image.ownerId, app.ownerId)))
    .where(and(own(app, bookId), isNotNull(book.coverFile)))
    .get();
  const missing = new AppError("not_found", 404, "This has no cover.");
  if (!row) throw missing;
  let bytes: Buffer;
  try {
    // The name comes from a stored record, never from the request.
    bytes = fs.readFileSync(path.join(app.profile.assets, row.fileName));
  } catch {
    throw missing;
  }
  const type = TYPES[row.fileName.split(".").pop() as keyof typeof TYPES];
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": type, "cache-control": "no-cache" },
  });
}

/** A cover picture as a response, from a recent search. */
export async function lookupCoverResponse(app: App, coverId: number): Promise<Response> {
  const picture = await lookupCover(app, coverId);
  return new Response(new Uint8Array(picture.bytes), {
    headers: { "content-type": TYPES[picture.extension], "cache-control": "no-store" },
  });
}
