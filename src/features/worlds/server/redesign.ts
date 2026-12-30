import "server-only";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { getSettings } from "@/features/settings/server/settings";
import type { Db } from "@/server/db/library";
import { planet } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { makePlanet, type PlanetRecipe, tierOfFeature } from "../shared/planet";
import type { PlanetDetails } from "../shared/planets";
import type { draftInput, redesignInput } from "../shared/worlds";
import { detailsOfAll } from "./details";
import { findPlanet, getPlanet, withWords } from "./planets";
import { readMotif, readPlanet, sourcesOf } from "./settle";

function find(app: App, tx: Db, id: string) {
  const row = findPlanet(app, tx, id);
  if (!row.recipe) throw notFound("planet");
  return row;
}

/** Offer another look at a planet. Nothing is saved until the reader keeps one. */
export function draftPlanet(
  app: App,
  id: string,
  { mode, tuning = getSettings(app).worlds }: z.output<typeof draftInput>,
): { recipe: PlanetRecipe } {
  const { influence } = find(app, app.db, id);
  const seed = randomBytes(16).toString("hex");
  const wishes = { avoid: readMotif(influence), shuffled: true };
  if (mode === "book") {
    const works = sourcesOf(app.db, id, { isShown: true }).map((work) => work.id);
    return { recipe: makePlanet(seed, detailsOfAll(app, app.db, works), tuning, wishes) };
  }
  const nothing = { title: "", genre: null, description: null, tags: [] };
  return { recipe: { ...makePlanet(seed, nothing, tuning, wishes), by: "chance" } };
}

/** Keep a look the reader chose. Who already lives on the planet stays exactly as it was. */
export async function redesignPlanet(
  app: App,
  id: string,
  { recipe }: z.output<typeof redesignInput>,
): Promise<PlanetDetails> {
  await app.write((tx) => {
    const row = find(app, tx, id);
    if (readMotif(row.influence) === recipe.motif) {
      throw new AppError(
        "already_there",
        409,
        "You already have that in the distance. Choose another landmark.",
      );
    }
    const kept = { ...withWords(recipe, readPlanet(row.recipe)), tier: tierOfFeature(recipe.feature) };
    tx.update(planet)
      // The reader chose a look, so one that is on its way is not needed any more.
      .set({ recipe: JSON.stringify(kept), formingSince: null })
      .where(eq(planet.id, row.id))
      .run();
    app.audit(tx, "planet.redesign", id);
  });
  return getPlanet(app, id);
}
