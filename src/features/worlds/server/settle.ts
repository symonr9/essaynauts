import "server-only";
import { randomBytes } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notExists,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";
import type { z } from "zod";
import { present, readAnswersSurely } from "@/features/answers/server/settings";
import { isDynamic } from "@/features/answers/shared/answers";
import { getSettings } from "@/features/settings/server/settings";
import type { Db } from "@/server/db/library";
import { book, creature, milestone, planet, specimen } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import { shapeFrom } from "../shared/fauna";
import { type Keyword, keyword, MOST_KEYWORDS } from "../shared/keywords";
import { MOTIF_KEYS, type MotifKey } from "../shared/motifs";
import { makePlanet, type PlanetRecipe, planetRecipe } from "../shared/planet";
import { random } from "../shared/random";
import type { Tuning } from "../shared/tuning";
import {
  type FaunaRecipe,
  makeFauna,
  makeFlora,
  makeKeywordFauna,
  type Neighborhood,
  type Roots,
  signatureOf,
  type SpecimenRecipe,
  specimenRecipe,
} from "../shared/specimens";
import { reworded } from "../shared/specimen-words";
import type { Settled } from "../shared/worlds";
import { detailsOf } from "./details";

/** Designs tried for variety, then designs tried only to be distinct. The work stays bounded either way. */
const VARIED = 8;
const TRIES = 72;
/** A crowded library runs out of names long before it runs out of shapes. Stop looking for an unused one after this. */
const NAMED = 24;
const RECENT = 32;
/** A new creature has another kind of body than this many found before it, when it can. */
const RECENT_BODIES = 5;
/** Traits a discovery can take from the essay and from its books. */
const FROM_ESSAY = 2;
const ROOTS = 4;
/** Small enough that a save never waits long behind one batch. */
const BATCH = 40;
/** A discovery with no free design costs far more than one that finds it, so a batch ends after this many. */
const FAILURES = 4;

function read<Schema extends z.ZodType>(schema: Schema, stored: string | null): z.output<Schema> | null {
  try {
    return schema.safeParse(JSON.parse(stored ?? "null")).data ?? null;
  } catch {
    return null;
  }
}
export const readPlanet = (stored: string | null): PlanetRecipe | null => read(planetRecipe, stored);
/** A saved discovery with today's words. What is saved stays as it was found. */
export const readSpecimen = (row: { recipe: string; signature: string }): SpecimenRecipe | null => {
  const recipe = read(specimenRecipe, row.recipe);
  return recipe && reworded(recipe, row.signature);
};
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
      revealedAt: planet.revealedAt,
      hiddenAt: book.hiddenAt,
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
  const recipe = makePlanet(row.seed, detailsOf(app, tx, bookId), getSettings(app).worlds, {
    avoid: influence,
  });
  tx.update(planet)
    .set({
      recipe: JSON.stringify(recipe),
      // Nothing about a work the reader hid is sent to a model. Its place in the line is when the reader met it.
      formingSince: row.hiddenAt === null && mayWait(app) ? (row.revealedAt ?? app.timestamp()) : null,
    })
    .where(eq(planet.id, row.id))
    .run();
  return { recipe, influence };
}

export interface Found {
  id: string;
  kind: "flora" | "fauna";
  seed: string;
  bookId: string | null;
  foundAt: string;
  /** What the essay dwelt on, for a creature. */
  themes?: MotifKey[];
  /** Its essay's keywords. A creature unlocked before they were kept has none. */
  keywords?: Keyword[];
  /** The other books its essay was about. */
  alsoAbout?: string[];
  /** Its essay is still here and did not choose a preset, or its work is not hidden. */
  canForm?: boolean;
}

const bodyOf = ({ look, outline }: FaunaRecipe): string => look?.body ?? outline.plan;

interface Recent {
  quirks: string[];
  bodies: string[];
}

/** What this discovery grows from: the essay first, then the book it lives with, then the essay's other books. */
function rootsOf(app: App, tx: Db, found: Found, recipe: PlanetRecipe | undefined): Roots {
  const seen = new Set<MotifKey>();
  const roots: Roots = [];
  const add = (motif: MotifKey, from: Roots[number]["from"]) => {
    if (seen.has(motif) || roots.length === ROOTS) return;
    seen.add(motif);
    roots.push({ motif, from });
  };
  for (const theme of found.themes?.slice(0, FROM_ESSAY) ?? []) add(theme, "essay");
  if (recipe) add(recipe.motif, "book");
  const others = found.alsoAbout?.length
    ? tx
        .select({ recipe: planet.recipe })
        .from(planet)
        .where(and(eq(planet.ownerId, app.ownerId), inArray(planet.bookId, found.alsoAbout.slice(0, ROOTS))))
        .orderBy(asc(planet.bookId))
        .all()
    : [];
  for (const other of others) {
    const world = readPlanet(other.recipe);
    if (world) add(world.motif, "book");
  }
  for (const { motif } of [...(recipe?.far ? [recipe.far] : []), ...(recipe?.echoes ?? [])])
    add(motif, "book");
  return roots;
}

/** Where a discovery lives and what it grows from. */
function homeOf(app: App, tx: Db, found: Found): Required<Omit<Neighborhood, "tier">> {
  const world = found.bookId ? planetOf(app, tx, found.bookId) : null;
  const neighbors =
    found.kind === "flora" && found.bookId
      ? tx
          .select({ recipe: specimen.recipe, signature: specimen.signature })
          .from(specimen)
          .where(
            and(eq(specimen.bookId, found.bookId), eq(specimen.kind, "flora"), ne(specimen.id, found.id)),
          )
          .all()
          .map(readSpecimen)
      : [];
  const tuning = getSettings(app).worlds;
  const roots = rootsOf(app, tx, found, world?.recipe);
  return {
    motif: world?.recipe.motif ?? roots[0]?.motif ?? random(found.seed, "motif").pick(MOTIF_KEYS),
    influence: world?.influence ?? null,
    settled: world !== null,
    plants: neighbors.flatMap((recipe) => (recipe?.kind === "flora" ? [recipe.growth.plan] : [])),
    roots,
    tuning,
  };
}

function keep(app: App, tx: Db, found: Found, recipe: SpecimenRecipe, signature: string, forming: boolean) {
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
      forming,
      foundAt: found.foundAt,
    })
    .run();
}

/** Whether another discovery has this look or this name already. */
const isUsed = (app: App, tx: Db, same: SQL) =>
  tx
    .select({ id: specimen.id })
    .from(specimen)
    .where(and(eq(specimen.ownerId, app.ownerId), same))
    .get() !== undefined;

/**
 * Give a discovery another design. Its rarity, its neighbors and what the reader wrote stay. Returns
 * false when it looks or is named like another one.
 */
export function settleDrawn(app: App, tx: Db, id: string, recipe: SpecimenRecipe): boolean {
  const signature = signatureOf(recipe);
  const isTaken = (same: SQL) => isUsed(app, tx, and(ne(specimen.id, id), same)!);
  // Its own last picture counts too, so asking for a new one never brings back the same.
  if (isUsed(app, tx, eq(specimen.signature, signature))) return false;
  if (isTaken(sql`lower(${specimen.name}) = lower(${recipe.name})`)) return false;
  tx.update(specimen)
    .set({ name: recipe.name, signature, recipe: JSON.stringify(recipe), forming: false })
    .where(eq(specimen.id, id))
    .run();
  return true;
}

/** Written out, because SQLite uses the small index only for a value that it can see. */
const isForming = sql`${specimen.forming} = 1`;

/** Show the built-in design behind a silhouette. */
export const showPreset = (app: App, tx: Db, id: string) =>
  tx
    .update(specimen)
    .set({ forming: false })
    .where(and(eq(specimen.ownerId, app.ownerId), isForming, eq(specimen.id, id)))
    .run();

/** Planets that wait for a model. */
export const formingPlanets = (app: App) =>
  and(eq(planet.ownerId, app.ownerId), isNotNull(planet.formingSince));
/** Flora that waits for a model. */
export const formingFlora = (app: App) =>
  and(eq(specimen.ownerId, app.ownerId), isForming, eq(specimen.kind, "flora"));

/** Show the planet a work had before a model was asked, and the built-in Flora on it when `withFlora` is set. */
export function showPresetWorld(app: App, tx: Db, bookId: string, withFlora = false): void {
  tx.update(planet)
    .set({ formingSince: null })
    .where(and(formingPlanets(app), eq(planet.bookId, bookId)))
    .run();
  if (withFlora)
    tx.update(specimen)
      .set({ forming: false })
      .where(and(formingFlora(app), eq(specimen.bookId, bookId)))
      .run();
}

/** Show every built-in design behind a silhouette. */
function showAllPresets(app: App, tx: Db): void {
  tx.update(specimen)
    .set({ forming: false })
    .where(and(eq(specimen.ownerId, app.ownerId), isForming))
    .run();
  tx.update(planet).set({ formingSince: null }).where(formingPlanets(app)).run();
}

interface Choice {
  recipe: SpecimenRecipe;
  signature: string;
}

/**
 * Choose a built-in design that no other discovery has. The tier comes from the event alone, so looking for something
 * distinct never changes how rare it is. `stays` holds what one that was found before keeps. Returns null when nothing
 * distinct was found.
 */
function chooseBuiltIn(
  app: App,
  tx: Db,
  found: Found,
  recent: Recent,
  stays?: Pick<SpecimenRecipe, "tier" | "offers" | "needs">,
): Choice | null {
  const home: Neighborhood & { tuning: Tuning } = { ...homeOf(app, tx, found), tier: stays?.tier };
  const { tuning, roots = [] } = home;
  const motifs = roots.map(({ motif }) => motif);
  const design = (attempt: number): { recipe: SpecimenRecipe; isNamed?: boolean } => {
    const { seed } = found;
    if (found.kind === "flora") return { recipe: makeFlora(seed, attempt, home) };
    if (found.keywords?.length) return makeKeywordFauna(seed, attempt, home, found.keywords);
    const outline = shapeFrom(seed, attempt, motifs, tuning.fantasy, tuning.source);
    return { recipe: makeFauna(seed, attempt, home, outline) };
  };
  // The look and name it has now count too, so another look is never the same one.
  const isTaken = (same: SQL) => isUsed(app, tx, same);
  let chosen: Choice | null = null;
  /** A distinct species whose name is used. */
  let namesake: Choice | null = null;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if ((chosen && attempt >= VARIED) || (namesake && attempt >= NAMED)) break;
    const { recipe: made, isNamed } = design(attempt);
    const recipe = stays ? { ...made, offers: stays.offers, needs: stays.needs } : made;
    const isFresh =
      !recent.quirks.includes(recipe.quirk) &&
      (recipe.kind === "flora" || isNamed || !recent.bodies.includes(bodyOf(recipe)));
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
  return chosen;
}

/** Give one earned discovery its design and save it. Returns false when nothing distinct was found. */
function settleOne(app: App, tx: Db, found: Found, recent: Recent, waits = false): boolean {
  const chosen = chooseBuiltIn(app, tx, found, recent);
  if (!chosen) return false;
  const { recipe, signature } = chosen;
  keep(app, tx, found, recipe, signature, waits && found.canForm === true);
  recent.quirks = [recipe.quirk, ...recent.quirks].slice(0, RECENT);
  if (recipe.kind === "fauna") recent.bodies = [bodyOf(recipe), ...recent.bodies].slice(0, RECENT_BODIES);
  return true;
}

function recentOf(app: App, tx: Db): Recent {
  const recipes = tx
    .select({ recipe: specimen.recipe, signature: specimen.signature })
    .from(specimen)
    .where(eq(specimen.ownerId, app.ownerId))
    .orderBy(desc(specimen.foundAt), desc(specimen.id))
    .limit(RECENT)
    .all()
    .flatMap((row) => readSpecimen(row) ?? []);
  return {
    quirks: recipes.map(({ quirk }) => quirk),
    bodies: recipes
      .flatMap((recipe) => (recipe.kind === "fauna" ? [bodyOf(recipe)] : []))
      .slice(0, RECENT_BODIES),
  };
}

interface Context {
  bookIds: unknown[];
  themes: MotifKey[];
  keywords: Keyword[];
}
export function readContext(stored: string | null): Context {
  const list = (value: unknown) => (Array.isArray(value) ? (value as unknown[]) : []);
  try {
    const found = JSON.parse(stored ?? "null") as Partial<Record<keyof Context, unknown>> | null;
    return {
      bookIds: list(found?.bookIds),
      themes: list(found?.themes).flatMap((theme) => readMotif(String(theme)) ?? []),
      keywords: list(found?.keywords)
        .slice(0, MOST_KEYWORDS)
        .flatMap((one) => keyword.safeParse(one).data ?? []),
    };
  } catch {
    return { bookIds: [], themes: [], keywords: [] };
  }
}

/** The books an essay was about when its creature was unlocked. */
const booksIn = (app: App, tx: Db, { bookIds }: Context): string[] =>
  [...new Set(bookIds)]
    .filter((id): id is string => typeof id === "string")
    .filter((id) =>
      tx
        .select({ id: book.id })
        .from(book)
        .where(and(eq(book.id, id), eq(book.ownerId, app.ownerId)))
        .get(),
    )
    .sort();

const unsettledFauna = (app: App, tx: Db) =>
  and(
    eq(creature.ownerId, app.ownerId),
    isNotNull(creature.unlockedAt),
    notExists(tx.select({ id: specimen.id }).from(specimen).where(eq(specimen.id, creature.id))),
  );

/** Creatures that wait for a model. An essay that is gone, or that chose a preset, never waits. */
export const formingFauna = (app: App, tx: Db) =>
  and(
    eq(creature.ownerId, app.ownerId),
    isNotNull(creature.unlockedAt),
    isNotNull(creature.essayId),
    eq(creature.preset, false),
    notExists(
      tx
        .select({ id: specimen.id })
        .from(specimen)
        .where(and(eq(specimen.id, creature.id), eq(specimen.forming, false))),
    ),
  );

export function faunaFrom(app: App, tx: Db, row: typeof creature.$inferSelect): Found {
  const { id, seed, unlockedAt } = row;
  const context = readContext(row.context);
  const books = booksIn(app, tx, context);
  // Each book has the same chance of being its home. An article without a world yet is one only when nothing else is.
  // Only look. Designing a planet here would fix its shape before anyone has seen it.
  const worlds = books.filter((id) =>
    tx.select({ id: planet.bookId }).from(planet).where(eq(planet.bookId, id)).get(),
  );
  const homes = worlds.length ? worlds : books;
  const bookId = homes.length ? random(seed, "origin").pick(homes) : null;
  const alsoAbout = books.filter((other) => other !== bookId);
  return {
    id,
    kind: "fauna",
    seed,
    bookId,
    foundAt: unlockedAt!,
    themes: context.themes,
    keywords: context.keywords,
    alsoAbout,
    canForm: row.essayId !== null && !row.preset,
  };
}

/** Settle one essay's creature now, before its link goes away. It takes a preset. Returns false if one is still owed. */
export function settleCreature(app: App, tx: Db, essayId: string): boolean {
  const row = tx
    .select()
    .from(creature)
    .where(and(eq(creature.ownerId, app.ownerId), eq(creature.essayId, essayId)))
    .get();
  if (row) showPreset(app, tx, row.id);
  if (row && isUsed(app, tx, eq(specimen.id, row.id))) return true;
  return !row || settleOne(app, tx, faunaFrom(app, tx, row), recentOf(app, tx));
}

/**
 * Put another built-in design in place of the one it has. Its rarity, its neighbors and what the reader wrote stay.
 * Returns false when nothing distinct was found.
 */
export function settleBuiltIn(
  app: App,
  tx: Db,
  row: typeof specimen.$inferSelect,
  { isShuffled = false } = {},
): boolean {
  const { id, kind, bookId, foundAt, tier } = row;
  const origin = kind === "fauna" ? tx.select().from(creature).where(eq(creature.id, id)).get() : undefined;
  const grown =
    kind === "flora"
      ? tx.select({ seed: milestone.seed }).from(milestone).where(eq(milestone.id, id)).get()
      : undefined;
  const found: Found = {
    ...(origin?.unlockedAt ? faunaFrom(app, tx, origin) : { seed: grown?.seed ?? id }),
    id,
    kind,
    // It stays where it lives now.
    bookId,
    // The same seed would only go back and forth between a few looks.
    ...(isShuffled && { seed: freshSeed() }),
    foundAt,
  };
  const known = readSpecimen(row);
  if (!known) return false;
  const chosen = chooseBuiltIn(app, tx, found, recentOf(app, tx), {
    tier,
    offers: known.offers,
    needs: known.needs,
  });
  return chosen !== null && settleDrawn(app, tx, id, chosen.recipe);
}

/**
 * Discoveries that found no free design since Essaynauts started. They stay owed, and go behind the others so that they
 * never hold up a newer one.
 */
const stuckIn = new WeakMap<App, Set<string>>();

const blankPlanets = (app: App) =>
  and(eq(planet.ownerId, app.ownerId), isNull(planet.recipe), isNotNull(planet.revealedAt));
const unsettledFlora = (app: App, tx: Db) =>
  and(
    eq(milestone.ownerId, app.ownerId),
    isNotNull(milestone.revealedAt),
    notExists(tx.select({ id: specimen.id }).from(specimen).where(eq(specimen.id, milestone.id))),
  );

/** Whether anything needs a design. Pages ask often, and a write would make every save wait and search catch up. */
function isOwed(app: App, waits: boolean): boolean {
  const { db } = app;
  const isMine = and(eq(specimen.ownerId, app.ownerId), isForming);
  return !!(
    (!waits &&
      (db.select({ id: specimen.id }).from(specimen).where(isMine).limit(1).get() ||
        db.select({ id: planet.id }).from(planet).where(formingPlanets(app)).limit(1).get())) ||
    db.select({ id: planet.bookId }).from(planet).where(blankPlanets(app)).limit(1).get() ||
    db.select({ id: milestone.id }).from(milestone).where(unsettledFlora(app, db)).limit(1).get() ||
    db.select({ id: creature.id }).from(creature).where(unsettledFauna(app, db)).limit(1).get()
  );
}

/** Whether a model may design. While the settings cannot be read, what waits goes on waiting. */
function mayWait(app: App): boolean {
  try {
    return isDynamic(present(readAnswersSurely(app)));
  } catch {
    return true;
  }
}

/**
 * Give designs to the next few discoveries. The browser calls this until none are left, so a large import, a save and
 * an export never wait for art. Calling it again changes nothing that is already settled.
 */
export async function settle(app: App, limit = BATCH): Promise<Settled> {
  const stuck = stuckIn.get(app) ?? new Set<string>();
  stuckIn.set(app, stuck);
  const waits = mayWait(app);
  if (!isOwed(app, waits)) return { left: 0, unresolved: 0 };
  return app.write((tx) => {
    // Nothing is on its way any more once the reader turned AI off or chose presets.
    if (!waits) showAllPresets(app, tx);
    const owedFauna = unsettledFauna(app, tx);
    const blank = blankPlanets(app);
    const grown = unsettledFlora(app, tx);
    const among = (ids: string[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;
    const owed = (ids: string[], isStuck: boolean, room: number): Found[] => {
      if (room <= 0) return [];
      const pick = isStuck ? inArray : notInArray;
      const flora = tx
        .select({ row: milestone, hiddenAt: book.hiddenAt })
        .from(milestone)
        .innerJoin(book, eq(book.id, milestone.bookId))
        .where(and(grown, pick(milestone.id, among(ids))))
        .orderBy(asc(milestone.createdAt), desc(milestone.kind), asc(milestone.id))
        .limit(room)
        .all();
      const fauna = tx
        .select()
        .from(creature)
        .where(and(owedFauna, pick(creature.id, among(ids))))
        .orderBy(asc(creature.unlockedAt), asc(creature.id))
        .limit(room - flora.length)
        .all();
      return [
        ...flora.map(({ row: { id, seed, bookId, createdAt }, hiddenAt }): Found => {
          // As with a planet, nothing about a hidden work is sent.
          return { id, kind: "flora", seed, bookId, foundAt: createdAt, canForm: hiddenAt === null };
        }),
        ...fauna.map((row) => faunaFrom(app, tx, row)),
      ];
    };
    const planets = tx.select({ bookId: planet.bookId }).from(planet).where(blank).limit(limit).all();
    for (const { bookId } of planets) planetOf(app, tx, bookId);
    const fresh = owed([...stuck], false, limit - planets.length);
    // Try a few of the stuck ones again only when nothing else waits, the longest untried first.
    const found =
      fresh.length || planets.length ? fresh : owed([...stuck].slice(0, FAILURES), true, FAILURES);
    const recent = found.length ? recentOf(app, tx) : { quirks: [], bodies: [] };
    let failures = 0;
    for (const item of found) {
      stuck.delete(item.id);
      if (settleOne(app, tx, item, recent, waits)) continue;
      stuck.add(item.id);
      if (++failures === FAILURES) break;
    }
    const count = { total: sql<number>`count(*)` };
    const total =
      tx.select(count).from(planet).where(blank).get()!.total +
      tx.select(count).from(milestone).where(grown).get()!.total +
      tx.select(count).from(creature).where(owedFauna).get()!.total;
    const ids = among([...stuck]);
    // Report the stuck ones apart, so nobody waits for them.
    const unresolved =
      tx
        .select(count)
        .from(milestone)
        .where(and(grown, inArray(milestone.id, ids)))
        .get()!.total +
      tx
        .select(count)
        .from(creature)
        .where(and(owedFauna, inArray(creature.id, ids)))
        .get()!.total;
    const isNew = waits && (planets.length > 0 || found.length > 0);
    return { left: total - unresolved, unresolved, ...(isNew && { isForming: true }) };
  });
}

/** A private starting value for a new creature. Its rarity comes from this, and its shape waits for the essay. */
export const freshSeed = (): string => randomBytes(16).toString("hex");
