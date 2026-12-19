import "server-only";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { storageCheck } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import type { App } from "@/server/platform/app";

const saveInput = z.strictObject({
  baseRevision: z.int().nonnegative(),
  marker: z.string().trim().min(1, "Enter a short marker.").max(200),
});

export interface StorageCheck {
  id: string;
  revision: number;
  marker: string;
  updatedAt: string;
}

const find = (app: App) =>
  app.db.select().from(storageCheck).where(eq(storageCheck.ownerId, app.ownerId)).get() ?? null;

const present = (row: typeof storageCheck.$inferSelect): StorageCheck => ({
  id: row.id,
  revision: row.revision,
  marker: row.marker,
  updatedAt: row.updatedAt,
});

export function getStorageCheck(app: App): StorageCheck | null {
  const row = find(app);
  return row && present(row);
}

/** Commit the record only if the caller started from the revision that is stored now. */
export async function saveStorageCheck(app: App, input: z.infer<typeof saveInput>): Promise<StorageCheck> {
  return app.write((tx) => {
    const current = find(app);
    if ((current?.revision ?? 0) !== input.baseRevision) {
      throw new AppError("stale_revision", 409, "A newer version is already saved.", {
        revision: current?.revision ?? 0,
      });
    }
    const now = app.timestamp();
    if (!current) {
      const row = {
        id: randomUUID(),
        ownerId: app.ownerId,
        revision: 1,
        marker: input.marker,
        createdAt: now,
        updatedAt: now,
      };
      tx.insert(storageCheck).values(row).run();
      return present(row);
    }
    const change = { revision: current.revision + 1, marker: input.marker, updatedAt: now };
    tx.update(storageCheck)
      .set(change)
      .where(and(eq(storageCheck.id, current.id), eq(storageCheck.ownerId, app.ownerId)))
      .run();
    return present({ ...current, ...change });
  });
}

export const storageCheckRoutes = [
  route("GET /storage-check", {}, ({ app }) => ({ record: getStorageCheck(app) })),
  route("PUT /storage-check", { input: saveInput }, ({ app, input }) => saveStorageCheck(app, input)),
];
