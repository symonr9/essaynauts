import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { findBook } from "@/features/library/server/books";
import { getSettings } from "@/features/settings/server/settings";
import type { Db } from "@/server/db/library";
import { planet } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { makePlanet, type PlanetRecipe, tierOfFeature } from "../shared/planet";
import type { BookWorld, draftInput, redesignInput } from "../shared/worlds";
import { detailsOf } from "./details";
import { readMotif } from "./settle";
import { getWorld } from "./worlds";

function find(app: App, tx: Db, bookId: string) {
  findBook(app, tx, bookId);
  const row = tx
    .select()
    .from(planet)
    .where(and(eq(planet.bookId, bookId), eq(planet.ownerId, app.ownerId)))
    .get();
  if (!row?.recipe || !row.revealedAt) throw notFound("world");
  return row;
}

/** Offer another look at a world. Nothing is saved until the reader keeps one. */
export function draftPlanet(
  app: App,
  bookId: string,
  { mode, tuning = getSettings(app).worlds }: z.output<typeof draftInput>,
): { recipe: PlanetRecipe } {
  const { influence } = find(app, app.db, bookId);
  const seed = randomBytes(16).toString("hex");
  const wishes = { avoid: readMotif(influence), shuffled: true };
  if (mode === "book") {
    return { recipe: makePlanet(seed, detailsOf(app, app.db, bookId), tuning, wishes) };
  }
  const nothing = { title: "", genre: null, description: null, tags: [] };
  return { recipe: { ...makePlanet(seed, nothing, tuning, wishes), by: "chance" } };
}

/** Keep a look the reader chose. What already lives on the world stays exactly as it was. */
export async function redesignPlanet(
  app: App,
  bookId: string,
  { recipe }: z.output<typeof redesignInput>,
): Promise<BookWorld> {
  await app.write((tx) => {
    const row = find(app, tx, bookId);
    if (readMotif(row.influence) === recipe.motif) {
      throw new AppError(
        "already_there",
        409,
        "You already have that in the distance. Choose another landmark.",
      );
    }
    const kept = { ...recipe, tier: tierOfFeature(recipe.feature) };
    tx.update(planet)
      // The reader chose a look, so one that is on its way is not needed any more.
      .set({ recipe: JSON.stringify(kept), formingSince: null })
      .where(eq(planet.id, row.id))
      .run();
    app.audit(tx, "world.redesign", bookId);
  });
  return getWorld(app, bookId);
}
