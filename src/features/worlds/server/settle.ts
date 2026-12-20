import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import type { z } from "zod";
import { tagsOf } from "@/features/library/server/tags";
import type { Db } from "@/server/db/library";
import { book, creature, milestone, planet, specimen } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import { drawFauna, outlineOf } from "../shared/fauna";
import { MOTIF_KEYS, type MotifKey } from "../shared/motifs";
import { makePlanet, type PlanetRecipe, planetRecipe } from "../shared/planet";
import { random } from "../shared/random";
import {
  makeFauna,
  makeFlora,
  type Neighborhood,
  shapeKey,
  signatureOf,
  type SpecimenRecipe,
  specimenRecipe,
} from "../shared/specimens";
import type { Settled } from "../shared/worlds";

/** Designs tried for variety, then designs tried only to be distinct. The work stays bounded either way. */
const VARIED = 8;
const TRIES = 72;
/** A crowded library runs out of names long before it runs out of shapes. Stop looking for an unused one after this. */
const NAMED = 24;
const RECENT = 32;
/** Small enough that a save never waits long behind one batch. */
const BATCH = 40;

function read<Schema extends z.ZodType>(schema: Schema, stored: string | null): z.output<Schema> | null {
  try {
    return schema.safeParse(JSON.parse(stored ?? "null")).data ?? null;
  } catch {
    return null;
  }
}
export const readPlanet = (stored: string | null): PlanetRecipe | null => read(planetRecipe, stored);
export const readSpecimen = (stored: string | null): SpecimenRecipe | null => read(specimenRecipe, stored);
export const readMotif = (stored: string | null): MotifKey | null =>
  MOTIF_KEYS.find((key) => key === stored) ?? null;

/** Find a world's design, or choose and save it now. */
function planetOf(app: App, tx: Db, bookId: string) {
  const row = tx
    .select({
      id: planet.id,
      seed: planet.seed,
      recipe: planet.recipe,
      influence: planet.influence,
      title: book.title,
      genre: book.genre,
      description: book.description,
    })
    .from(planet)
    .innerJoin(book, eq(book.id, planet.bookId))
    .where(and(eq(planet.bookId, bookId), eq(planet.ownerId, app.ownerId)))
    .get();
  if (!row) return null;
  const influence = readMotif(row.influence);
  if (row.recipe) {
    const recipe = readPlanet(row.recipe);
    return recipe && { recipe, influence };
  }
  const tags = tagsOf(app, "books", bookId).map((tag) => tag.name);
  const recipe = makePlanet(row.seed, {
    title: row.title,
    genre: row.genre,
    description: row.description,
    tags,
  });
  tx.update(planet)
    .set({ recipe: JSON.stringify(recipe) })
    .where(eq(planet.id, row.id))
    .run();
  return { recipe, influence };
}

interface Found {
  id: string;
  kind: "flora" | "fauna";
  seed: string;
  bookId: string | null;
  foundAt: string;
}

/**
 * Give one earned discovery its design and save it. The tier comes from the event alone, so looking for something
 * distinct never changes how rare it is. Returns false when nothing distinct was found.
 */
function settleOne(app: App, tx: Db, found: Found, recent: string[]): boolean {
  const world = found.bookId ? planetOf(app, tx, found.bookId) : null;
  const neighbors =
    found.kind === "flora" && found.bookId
      ? tx
          .select({ recipe: specimen.recipe })
          .from(specimen)
          .where(and(eq(specimen.bookId, found.bookId), eq(specimen.kind, "flora")))
          .all()
          .map(({ recipe }) => readSpecimen(recipe))
      : [];
  const home: Neighborhood = {
    motif: world?.recipe.motif ?? random(found.seed, "motif").pick(MOTIF_KEYS),
    influence: world?.influence ?? null,
    settled: world !== null,
    plants: neighbors.flatMap((recipe) => (recipe?.kind === "flora" ? [recipe.growth.plan] : [])),
  };
  const outline = outlineOf(found.seed);
  const isTaken = (same: ReturnType<typeof eq>) =>
    tx
      .select({ id: specimen.id })
      .from(specimen)
      .where(and(eq(specimen.ownerId, app.ownerId), same))
      .get() !== undefined;
  type Choice = { recipe: SpecimenRecipe; signature: string };
  let chosen: Choice | null = null;
  /** A distinct species whose name is used. */
  let namesake: Choice | null = null;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if ((chosen && attempt >= VARIED) || (namesake && attempt >= NAMED)) break;
    const recipe =
      found.kind === "flora"
        ? makeFlora(found.seed, attempt, home)
        : makeFauna(found.seed, attempt, home, outline);
    const isFresh = !recent.includes(recipe.quirk);
    if (chosen && !isFresh) continue;
    const isNamesake = isTaken(eq(specimen.name, recipe.name));
    // Comparing shapes means drawing them, so skip it when the result could not be used.
    if (isNamesake && (chosen || namesake)) continue;
    const signature = signatureOf(recipe);
    if (isTaken(eq(specimen.signature, signature))) continue;
    if (isNamesake) {
      namesake = { recipe, signature };
      continue;
    }
    chosen = { recipe, signature };
    if (isFresh) break;
  }
  if (!chosen && namesake) {
    const { name } = namesake.recipe;
    let number = 2;
    while (isTaken(eq(specimen.name, `${name} No. ${number}`))) number++;
    chosen = { ...namesake, recipe: { ...namesake.recipe, name: `${name} No. ${number}` } };
  }
  if (!chosen) return false;
  const { recipe, signature } = chosen;
  tx.insert(specimen)
    .values({
      id: found.id,
      ownerId: app.ownerId,
      kind: found.kind,
      bookId: found.bookId,
      tier: recipe.tier,
      name: recipe.name,
      signature,
      offers: recipe.offers,
      needs: recipe.needs,
      recipe: JSON.stringify(recipe),
      foundAt: found.foundAt,
    })
    .run();
  recent.unshift(recipe.quirk);
  recent.length = Math.min(recent.length, RECENT);
  return true;
}

const recentQuirks = (app: App, tx: Db) =>
  tx
    .select({ recipe: specimen.recipe })
    .from(specimen)
    .where(eq(specimen.ownerId, app.ownerId))
    .orderBy(desc(specimen.foundAt), desc(specimen.id))
    .limit(RECENT)
    .all()
    .map(({ recipe }) => readSpecimen(recipe)?.quirk ?? "");

/** One of the books an essay was about when its creature was unlocked. Each distinct book has the same chance. */
function originOf(app: App, tx: Db, seed: string, context: string | null): string | null {
  let ids: unknown;
  try {
    ids = (JSON.parse(context ?? "null") as { bookIds?: unknown } | null)?.bookIds;
  } catch {
    ids = null;
  }
  const mine = (Array.isArray(ids) ? [...new Set<unknown>(ids)] : [])
    .filter((id): id is string => typeof id === "string")
    .filter((id) =>
      tx
        .select({ id: book.id })
        .from(book)
        .where(and(eq(book.id, id), eq(book.ownerId, app.ownerId)))
        .get(),
    )
    .sort();
  return mine.length ? random(seed, "origin").pick(mine) : null;
}

const unsettledFauna = (app: App, tx: Db) =>
  and(
    eq(creature.ownerId, app.ownerId),
    isNotNull(creature.unlockedAt),
    notExists(tx.select({ id: specimen.id }).from(specimen).where(eq(specimen.id, creature.id))),
  );

function faunaFrom(app: App, tx: Db, row: typeof creature.$inferSelect): Found {
  const { id, seed, context, unlockedAt } = row;
  return { id, kind: "fauna", seed, bookId: originOf(app, tx, seed, context), foundAt: unlockedAt! };
}

/** Settle one essay's creature now, before its link goes away. Returns false if its design is still owed. */
export function settleCreature(app: App, tx: Db, essayId: string): boolean {
  const row = tx
    .select()
    .from(creature)
    .where(and(unsettledFauna(app, tx), eq(creature.essayId, essayId)))
    .get();
  return !row || settleOne(app, tx, faunaFrom(app, tx, row), recentQuirks(app, tx));
}

/**
 * Give designs to the next few discoveries. The browser calls this until none are left, so a large import, a save and
 * an export never wait for art. Calling it again changes nothing that is already settled.
 */
export async function settle(app: App, limit = BATCH): Promise<Settled> {
  return app.write((tx) => {
    const blank = and(eq(planet.ownerId, app.ownerId), isNull(planet.recipe), isNotNull(planet.revealedAt));
    const grown = and(
      eq(milestone.ownerId, app.ownerId),
      isNotNull(milestone.revealedAt),
      notExists(tx.select({ id: specimen.id }).from(specimen).where(eq(specimen.id, milestone.id))),
    );
    const planets = tx.select({ bookId: planet.bookId }).from(planet).where(blank).limit(limit).all();
    for (const { bookId } of planets) planetOf(app, tx, bookId);
    const room = limit - planets.length;
    const found: Found[] = [];
    if (room) {
      const flora = tx
        .select()
        .from(milestone)
        .where(grown)
        .orderBy(asc(milestone.createdAt), desc(milestone.kind), asc(milestone.id))
        .limit(room)
        .all();
      const fauna = tx
        .select()
        .from(creature)
        .where(unsettledFauna(app, tx))
        .orderBy(asc(creature.unlockedAt), asc(creature.id))
        .limit(room)
        .all();
      for (const { id, seed, bookId, createdAt } of flora) {
        found.push({ id, kind: "flora", seed, bookId, foundAt: createdAt });
      }
      found.push(...fauna.map((row) => faunaFrom(app, tx, row)));
      found.length = Math.min(found.length, room);
    }
    const recent = found.length ? recentQuirks(app, tx) : [];
    const unresolved = found.filter((item) => !settleOne(app, tx, item, recent)).length;
    const count = { total: sql<number>`count(*)` };
    const left =
      tx.select(count).from(planet).where(blank).get()!.total +
      tx.select(count).from(milestone).where(grown).get()!.total +
      tx.select(count).from(creature).where(unsettledFauna(app, tx)).get()!.total;
    // Designs that failed stay owed. Report them apart, so nobody waits for them. If nothing could be settled, asking
    // again would only repeat the same work.
    if (!planets.length && unresolved === found.length) return { left: 0, unresolved: left };
    return { left: Math.max(0, left - unresolved), unresolved };
  });
}

/**
 * A private starting value for a new creature. A few are compared, so that the next silhouette differs from the last
 * ones. Rarity comes from the same value and is never looked at here.
 */
export function freshSeed(app: App, tx: Db): string {
  const recent = tx
    .select({ seed: creature.seed })
    .from(creature)
    .where(eq(creature.ownerId, app.ownerId))
    .orderBy(desc(creature.reservedAt), desc(creature.id))
    .limit(RECENT)
    .all()
    .map(({ seed }) => outlineOf(seed));
  const shapes = new Set(recent.map((outline) => shapeKey(drawFauna(outline))));
  const plans = new Set(recent.slice(0, 5).map((outline) => outline.plan));
  let seed = "";
  for (let attempt = 0; attempt < VARIED; attempt++) {
    seed = randomBytes(16).toString("hex");
    const outline = outlineOf(seed);
    if (!plans.has(outline.plan) && !shapes.has(shapeKey(drawFauna(outline)))) break;
  }
  return seed;
}
