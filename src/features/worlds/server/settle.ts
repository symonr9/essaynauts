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
import {
  book,
  creature,
  milestone,
  planet,
  planetSource,
  plant,
  specimen,
  specimenForm,
} from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import { shapeFrom } from "../shared/fauna";
import { type Keyword, keyword, MOST_KEYWORDS } from "../shared/keywords";
import { MOTIF_KEYS, type MotifKey, readCues, readThemes } from "../shared/motifs";
import { makePlanet, type PlanetRecipe, planetRecipe } from "../shared/planet";
import { planetNameOf } from "../shared/planet-names";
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
import { detailsOf, detailsOfAll } from "./details";
import { notesOf } from "./earning";

/** Designs tried for variety, then designs tried only to be distinct. The work stays bounded either way. */
const VARIED = 8;
const TRIES = 72;
/** A crowded library runs out of names long before it runs out of shapes. Stop looking for an unused one after this. */
const NAMED = 24;
const RECENT = 32;
/** A new creature has another kind of body than this many found before it, when it can. */
const RECENT_BODIES = 5;
/** Traits a discovery can take from the essay or Notes, and from its works. */
const FROM_ESSAY = 2;
const FROM_NOTES = 3;
/** Enough Notes to tell what they dwell on. */
const MOST_NOTES = 40;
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

/** The works a planet comes from, first added first. One the reader hid is left out when it is about to be sent. */
export const sourcesOf = (tx: Db, planetId: string, { isShown = false } = {}) =>
  tx
    .select({ work: book })
    .from(planetSource)
    .innerJoin(book, eq(book.id, planetSource.bookId))
    .where(and(eq(planetSource.planetId, planetId), isShown ? isNull(book.hiddenAt) : undefined))
    .orderBy(asc(planetSource.addedAt), asc(book.createdAt), asc(book.id))
    .all()
    .map(({ work }) => work);

/** A name that no other planet of the reader has. */
export function isPlanetNamed(app: App, tx: Db, name: string, except: string): boolean {
  return !!tx
    .select({ id: planet.id })
    .from(planet)
    .where(
      and(
        eq(planet.ownerId, app.ownerId),
        ne(planet.id, except),
        sql`lower(${name}) in (lower(${planet.name}), lower(iif(json_valid(${planet.recipe}), json_extract(${planet.recipe}, '$.drawn.name'), null)))`,
      ),
    )
    .limit(1)
    .get();
}

/** Choose and save the design of a planet that has none. */
function designPlanet(app: App, tx: Db, row: typeof planet.$inferSelect): void {
  const works = sourcesOf(tx, row.id);
  const recipe = makePlanet(
    row.seed,
    detailsOfAll(
      app,
      tx,
      works.map(({ id }) => id),
    ),
    getSettings(app).worlds,
    { avoid: readMotif(row.influence) },
  );
  let name = row.name;
  if (name === "") {
    name = planetNameOf(row.seed, recipe.motif);
    for (let attempt = 1; attempt < NAMED && isPlanetNamed(app, tx, name, row.id); attempt++)
      name = planetNameOf(row.seed, recipe.motif, attempt);
    const first = name;
    for (let number = 2; isPlanetNamed(app, tx, name, row.id); number++) name = `${first} No. ${number}`;
  }
  tx.update(planet)
    .set({
      recipe: JSON.stringify(recipe),
      name,
      // Nothing about a work the reader hid is sent to a model. Its place in the line is when the reader met it.
      formingSince:
        works.some(({ hiddenAt }) => hiddenAt === null) && mayWait(app)
          ? (row.revealedAt ?? app.timestamp())
          : null,
    })
    .where(eq(planet.id, row.id))
    .run();
}

export interface Found {
  id: string;
  kind: "flora" | "fauna";
  seed: string;
  bookId: string | null;
  foundAt: string;
  /** What the essay or the Notes dwelt on. */
  themes?: MotifKey[];
  /** Its essay's keywords. A creature unlocked before they were kept has none. */
  keywords?: Keyword[];
  /** The other books its essay was about. */
  alsoAbout?: string[];
  /** Its essay is still here and did not choose a preset, or its work is not hidden. */
  canForm?: boolean;
  /** The planet its work had when it was earned. Only Flora from before plants grew from Notes has one. */
  planetId?: string | null;
}

const bodyOf = ({ look, outline }: FaunaRecipe): string => look?.body ?? outline.plan;

interface Recent {
  quirks: string[];
  bodies: string[];
}

/** What this discovery grows from: the essay or the Notes first, then its work, then the essay's other works. */
function rootsOf(app: App, tx: Db, found: Found): Roots {
  const seen = new Set<MotifKey>();
  const roots: Roots = [];
  const add = (motif: MotifKey, from: Roots[number]["from"]) => {
    if (seen.has(motif) || roots.length === ROOTS) return;
    seen.add(motif);
    roots.push({ motif, from });
  };
  const isFlora = found.kind === "flora";
  for (const theme of found.themes?.slice(0, isFlora ? FROM_NOTES : FROM_ESSAY) ?? [])
    add(theme, isFlora ? "notes" : "essay");
  const cuesOf = (bookId: string) => readCues(detailsOf(app, tx, bookId)).map(({ motif }) => motif);
  const own = found.bookId ? cuesOf(found.bookId) : [];
  if (own[0]) add(own[0], "book");
  for (const other of found.alsoAbout?.slice(0, ROOTS) ?? []) {
    const [motif] = cuesOf(other);
    if (motif) add(motif, "book");
  }
  for (const motif of own.slice(1)) add(motif, "book");
  return roots;
}

/** Where a discovery lives and what it grows from. */
function homeOf(app: App, tx: Db, found: Found): Required<Omit<Neighborhood, "tier">> {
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
  const roots = rootsOf(app, tx, found);
  // What its work names first is where it was found. Its essay or Notes say what it is like.
  const place = roots.find(({ from }) => from === "book") ?? roots[0];
  return {
    motif: place?.motif ?? random(found.bookId ?? found.seed, "motif").pick(MOTIF_KEYS),
    influence: null,
    settled: found.bookId !== null,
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
      ...(found.planetId && { planetId: found.planetId, placedAt: found.foundAt }),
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

/** Whether a form of an evolved creature has this look or this name. `except` is one whose found form may keep its own. */
const isForm = (app: App, tx: Db, same: SQL, except = "") =>
  tx
    .select({ id: specimenForm.specimenId })
    .from(specimenForm)
    .where(
      and(
        eq(specimenForm.ownerId, app.ownerId),
        same,
        sql`not (${specimenForm.specimenId} = ${except} and ${specimenForm.number} = 1)`,
      ),
    )
    .limit(1)
    .get() !== undefined;
const hasLook = (app: App, tx: Db, signature: string, except?: string) =>
  isUsed(app, tx, eq(specimen.signature, signature)) ||
  isForm(app, tx, eq(specimenForm.signature, signature), except);
const hasName = (app: App, tx: Db, name: string) =>
  isUsed(app, tx, eq(specimen.name, name)) || isForm(app, tx, eq(specimenForm.name, name));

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
  // Its own last picture counts too, so asking for a new one never brings back the same.
  if (hasLook(app, tx, signature)) return false;
  if (isNameTaken(app, tx, id, recipe.name)) return false;
  tx.update(specimen)
    .set({ name: recipe.name, signature, recipe: JSON.stringify(recipe), forming: false })
    .where(eq(specimen.id, id))
    .run();
  // Only the form it was found in gets a new design, and its later forms stay.
  tx.update(specimenForm)
    .set({ name: recipe.name, signature, recipe: JSON.stringify(recipe) })
    .where(and(eq(specimenForm.specimenId, id), eq(specimenForm.number, 1)))
    .run();
  return true;
}

/** Whether another find, or another form of this one, is called this. */
const isNameTaken = (app: App, tx: Db, id: string, name: string) =>
  isUsed(app, tx, and(ne(specimen.id, id), sql`lower(${specimen.name}) = lower(${name})`)!) ||
  isForm(app, tx, sql`lower(${specimenForm.name}) = lower(${name})`, id);

const lastForm = (tx: Db, id: string) =>
  tx
    .select()
    .from(specimenForm)
    .where(eq(specimenForm.specimenId, id))
    .orderBy(desc(specimenForm.number))
    .limit(1)
    .get();

/** The recipe a creature was found with. */
export function firstForm(tx: Db, row: typeof specimen.$inferSelect): SpecimenRecipe | null {
  const first = tx
    .select()
    .from(specimenForm)
    .where(and(eq(specimenForm.specimenId, row.id), eq(specimenForm.number, 1)))
    .get();
  return readSpecimen(first ?? row);
}

/**
 * Give a creature its next form. Every form stays in its entry. Its nickname, observations, rarity and home are not
 * touched. Returns the number of the form, or null when the look or name is taken.
 */
export function settleForm(
  app: App,
  tx: Db,
  row: typeof specimen.$inferSelect,
  recipe: SpecimenRecipe,
  reason: string,
  at: string,
): number | null {
  const signature = signatureOf(recipe);
  if (hasLook(app, tx, signature) || isNameTaken(app, tx, row.id, recipe.name)) return null;
  // Its own names are taken too, or two of its forms would share one.
  const own = tx
    .select({ name: specimenForm.name })
    .from(specimenForm)
    .where(eq(specimenForm.specimenId, row.id))
    .all();
  if ([row, ...own].some(({ name: used }) => used.toLowerCase() === recipe.name.toLowerCase())) return null;
  const last = lastForm(tx, row.id);
  const known = { specimenId: row.id, ownerId: app.ownerId };
  if (!last) {
    const { name, signature: found, recipe: first, foundAt } = row;
    tx.insert(specimenForm)
      .values({ ...known, number: 1, name, signature: found, recipe: first, at: foundAt })
      .run();
  }
  const number = (last?.number ?? 1) + 1;
  const { name } = recipe;
  const next = { name, signature, recipe: JSON.stringify(recipe) };
  tx.insert(specimenForm)
    .values({ ...known, ...next, number, reason, at })
    .run();
  tx.update(specimen)
    .set({ ...next, form: number, evolvedAt: at, evolving: null, seenAt: null })
    .where(eq(specimen.id, row.id))
    .run();
  return number;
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

/** Show the built-in design of a planet, or the one it had before a model was asked. */
export function showPresetPlanet(app: App, tx: Db, id: string): void {
  tx.update(planet)
    .set({ formingSince: null })
    .where(and(formingPlanets(app), eq(planet.id, id)))
    .run();
}

/** A work was hidden, so nothing about it may reach a model. What waits because of it alone takes its built-in design. */
export function showPresetsOf(app: App, tx: Db, bookId: string): void {
  tx.update(specimen)
    .set({ forming: false })
    .where(and(formingFlora(app), eq(specimen.bookId, bookId)))
    .run();
  const planets = tx
    .select({ id: planet.id })
    .from(planet)
    .innerJoin(planetSource, eq(planetSource.planetId, planet.id))
    .where(and(formingPlanets(app), eq(planetSource.bookId, bookId)))
    .all();
  for (const { id } of planets)
    if (!sourcesOf(tx, id, { isShown: true }).length) showPresetPlanet(app, tx, id);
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
    const isNamesake = hasName(app, tx, recipe.name);
    // Comparing shapes means drawing them, so skip it when the result could not be used.
    if (isNamesake && (chosen || namesake)) continue;
    const signature = signatureOf(recipe);
    if (hasLook(app, tx, signature)) continue;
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
    while (hasName(app, tx, `${name} No. ${number}`)) number++;
    chosen = { ...namesake, recipe: { ...namesake.recipe, name: `${name} No. ${number}` } };
  }
  return chosen;
}

/** Give one earned discovery its design and save it. Returns false when nothing distinct was found. */
function settleOne(
  app: App,
  tx: Db,
  found: Found,
  recent: Recent,
  waits = false,
  /** What a plant looked like while it grew. It keeps that, unless another find has taken the look or name since. */
  known: Choice | null = null,
): boolean {
  const isFree = known && !hasLook(app, tx, known.signature) && !hasName(app, tx, known.recipe.name);
  const chosen = isFree ? known : chooseBuiltIn(app, tx, found, recent);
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
  // Each work has the same chance of being where it was found.
  const bookId = books.length ? random(seed, "origin").pick(books) : null;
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
  const grown = kind === "flora" ? tx.select().from(plant).where(eq(plant.id, id)).get() : undefined;
  const earlier =
    kind === "flora"
      ? tx.select({ seed: milestone.seed }).from(milestone).where(eq(milestone.id, id)).get()
      : undefined;
  const found: Found = {
    ...(origin?.unlockedAt
      ? faunaFrom(app, tx, origin)
      : { seed: grown?.seed ?? earlier?.seed ?? id, themes: grown && themesOf(tx, id) }),
    id,
    kind,
    // It stays with the work it has now.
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
/** What the Notes behind a plant dwell on, as names from the app's own list. */
export const themesOf = (tx: Db, plantId: string): MotifKey[] =>
  readThemes(
    notesOf(tx, plantId, MOST_NOTES)
      .map(({ text, commentary }) => `${text.slice(0, 5000)} ${commentary.slice(0, 5000)}`)
      .join(" "),
    FROM_NOTES,
  );
const grownPlants = (app: App, tx: Db) =>
  and(
    eq(plant.ownerId, app.ownerId),
    isNotNull(plant.grownAt),
    notExists(tx.select({ id: specimen.id }).from(specimen).where(eq(specimen.id, plant.id))),
  );
/** Plants that grow and have no look yet. */
const blankPlants = (app: App) =>
  and(eq(plant.ownerId, app.ownerId), isNull(plant.grownAt), isNull(plant.recipe));
const plantFrom = (app: App, tx: Db, row: typeof plant.$inferSelect, hiddenAt: string | null): Found => {
  const themes = themesOf(tx, row.id);
  return {
    id: row.id,
    kind: "flora",
    seed: row.seed,
    bookId: row.bookId,
    foundAt: row.grownAt ?? row.plantedAt,
    themes,
    // Without a work or a theme there is nothing to tell a model.
    canForm: hiddenAt === null && (row.bookId !== null || themes.length > 0),
  };
};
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
    db.select({ id: planet.id }).from(planet).where(blankPlanets(app)).limit(1).get() ||
    db.select({ id: plant.id }).from(plant).where(blankPlants(app)).limit(1).get() ||
    db.select({ id: plant.id }).from(plant).where(grownPlants(app, db)).limit(1).get() ||
    db.select({ id: milestone.id }).from(milestone).where(unsettledFlora(app, db)).limit(1).get() ||
    db.select({ id: creature.id }).from(creature).where(unsettledFauna(app, db)).limit(1).get()
  );
}

/** What a plant looked like while it grew. */
function lookOf(tx: Db, { id, kind }: Found): Choice | null {
  if (kind !== "flora") return null;
  const row = tx.select({ recipe: plant.recipe }).from(plant).where(eq(plant.id, id)).get();
  const recipe = read(specimenRecipe, row?.recipe ?? null);
  return recipe?.kind === "flora" ? { recipe, signature: signatureOf(recipe) } : null;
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
    const earlier = unsettledFlora(app, tx);
    const grown = grownPlants(app, tx);
    const among = (ids: string[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;
    const owed = (ids: string[], isStuck: boolean, room: number): Found[] => {
      if (room <= 0) return [];
      const pick = isStuck ? inArray : notInArray;
      const plants = tx
        .select({ row: plant, hiddenAt: book.hiddenAt })
        .from(plant)
        .leftJoin(book, eq(book.id, plant.bookId))
        .where(and(grown, pick(plant.id, among(ids))))
        .orderBy(asc(plant.grownAt), asc(plant.id))
        .limit(room)
        .all();
      const flora = tx
        .select({
          row: milestone,
          hiddenAt: book.hiddenAt,
          planetId: sql<
            string | null
          >`(select min(${planetSource.planetId}) from ${planetSource} join ${planet} on ${planet.id} = ${planetSource.planetId} where ${planetSource.bookId} = ${milestone.bookId} and ${planet.revealedAt} is not null)`,
        })
        .from(milestone)
        .innerJoin(book, eq(book.id, milestone.bookId))
        .where(and(earlier, pick(milestone.id, among(ids))))
        .orderBy(asc(milestone.createdAt), desc(milestone.kind), asc(milestone.id))
        .limit(room - plants.length)
        .all();
      const fauna = tx
        .select()
        .from(creature)
        .where(and(owedFauna, pick(creature.id, among(ids))))
        .orderBy(asc(creature.unlockedAt), asc(creature.id))
        .limit(room - plants.length - flora.length)
        .all();
      return [
        ...plants.map(({ row, hiddenAt }) => plantFrom(app, tx, row, hiddenAt)),
        ...flora.map(({ row: { id, seed, bookId, createdAt }, hiddenAt, planetId }): Found => {
          // As with a planet, nothing about a hidden work is sent.
          return {
            id,
            kind: "flora",
            seed,
            bookId,
            foundAt: createdAt,
            canForm: hiddenAt === null,
            planetId,
          };
        }),
        ...fauna.map((row) => faunaFrom(app, tx, row)),
      ];
    };
    const planets = tx
      .select()
      .from(planet)
      .where(blank)
      .orderBy(asc(planet.createdAt), asc(planet.id))
      .limit(limit)
      .all();
    for (const row of planets) designPlanet(app, tx, row);
    const seedlings = tx
      .select()
      .from(plant)
      .where(blankPlants(app))
      .limit(limit - planets.length)
      .all();
    const fresh = owed([...stuck], false, limit - planets.length - seedlings.length);
    // Try a few of the stuck ones again only when nothing else waits, the longest untried first.
    const found =
      fresh.length || planets.length || seedlings.length
        ? fresh
        : owed([...stuck].slice(0, FAILURES), true, FAILURES);
    const recent = found.length || seedlings.length ? recentOf(app, tx) : { quirks: [], bodies: [] };
    for (const row of seedlings) {
      const chosen = chooseBuiltIn(app, tx, plantFrom(app, tx, row, null), recent);
      // With no free look now, it tries again full grown. An empty one is only drawn as a seed or sprout.
      tx.update(plant)
        .set({ recipe: JSON.stringify(chosen?.recipe ?? null) })
        .where(eq(plant.id, row.id))
        .run();
    }
    let failures = 0;
    for (const item of found) {
      stuck.delete(item.id);
      if (settleOne(app, tx, item, recent, waits, lookOf(tx, item))) continue;
      stuck.add(item.id);
      if (++failures === FAILURES) break;
    }
    const count = { total: sql<number>`count(*)` };
    const total =
      tx.select(count).from(planet).where(blank).get()!.total +
      tx.select(count).from(plant).where(blankPlants(app)).get()!.total +
      tx.select(count).from(plant).where(grown).get()!.total +
      tx.select(count).from(milestone).where(earlier).get()!.total +
      tx.select(count).from(creature).where(owedFauna).get()!.total;
    const ids = among([...stuck]);
    // Report the stuck ones apart, so nobody waits for them.
    const unresolved =
      tx
        .select(count)
        .from(plant)
        .where(and(grown, inArray(plant.id, ids)))
        .get()!.total +
      tx
        .select(count)
        .from(milestone)
        .where(and(earlier, inArray(milestone.id, ids)))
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
