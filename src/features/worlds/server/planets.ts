import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { present as presentAnswers, readAnswers } from "@/features/answers/server/settings";
import { isDynamic } from "@/features/answers/shared/answers";
import { getSettings } from "@/features/settings/server/settings";
import type { Db } from "@/server/db/library";
import { checked, contains, pageOf, readCursor } from "@/server/db/query";
import { book, earning, planet, planetSource, plant, specimen } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { most, stageByTime, youthOf } from "../shared/growth";
import {
  FORMING_PLANET,
  type Growing,
  type News,
  type Planet,
  type planetChange,
  type PlanetCard,
  type PlanetDetails,
  type PlanetFilter,
  type PlanetPage,
  type planetsSeen,
  type Preview,
} from "../shared/planets";
import { readMarks } from "../shared/planet-life";
import { homeOf, NOBODY, type Settlers, SHOWN } from "../shared/settlers";
import type { PlanetRecipe } from "../shared/planet";
import { pictureOf } from "../shared/specimens";
import { FORMING_NAME, type influenceInput } from "../shared/worlds";
import { untilPlanet } from "./earning";
import { readMotif, readPlanet, readSpecimen, sourcesOf } from "./settle";

const PAGE_SIZE = 48;
/** Residents that a card shows as small pictures. */
const PREVIEWS = 4;

/** A list of one table drops the table from its columns, and here that would name the wrong one. */
const own = sql.raw('"planet"."id"');
const sources = (what: SQL, more = sql``) =>
  sql`(select ${what} from ${planetSource} join ${book} on ${book.id} = ${planetSource.bookId} where ${planetSource.planetId} = ${own} ${more})`;
/** The first work that is not hidden. */
const firstSource = sources(
  sql`${book.title}`,
  sql`and ${book.hiddenAt} is null order by ${planetSource.addedAt}, ${book.createdAt}, ${book.id} limit 1`,
);
const isForming = sql`${planet.formingSince} is not null and ${planet.name} is not null and iif(json_valid(${planet.recipe}), json_extract(${planet.recipe}, '$.drawn') is null, 1)`;
/** What a planet is called. One that forms keeps its name to itself, and a hidden work never gives it one. */
export const planetName = sql<string>`case when ${planet.nickname} <> '' then ${planet.nickname} when ${isForming} then ${FORMING_PLANET} else coalesce(${planet.name}, ${firstSource}, 'A quiet planet') end`;
export const residentsOf = sql<number>`(select count(*) from ${specimen} where ${sql.raw('"specimen"."planet_id"')} = ${own})`;

export const isOpen = (app: App) => and(eq(planet.ownerId, app.ownerId), isNotNull(planet.revealedAt));
const columns = {
  id: planet.id,
  name: planetName,
  nickname: planet.nickname,
  favorite: planet.favorite,
  seenAt: planet.seenAt,
  recipe: planet.recipe,
  formingSince: planet.formingSince,
  influence: planet.influence,
  stage: planet.stage,
  growsFrom: planet.growsFrom,
  moons: planet.moons,
  marks: planet.marks,
  residents: residentsOf,
  hidesSome: sql<number>`exists ${sources(sql`1`, sql`and ${book.hiddenAt} is not null`)}`,
};
interface PlanetRow {
  id: string;
  name: string;
  nickname: string;
  favorite: boolean;
  seenAt: string | null;
  recipe: string | null;
  formingSince: string | null;
  influence: string | null;
  stage: number;
  growsFrom: string;
  moons: number;
  marks: string;
  residents: number;
  /** One of its works is hidden. */
  hidesSome: number;
}

/** The newest residents of several planets, found in one query: who shows on each, and small pictures for its card. */
function newestOf(app: App, ids: string[]): Map<string, { settlers: Settlers; previews: Preview[] }> {
  const found = new Map<string, { settlers: Settlers; previews: Preview[] }>();
  if (!ids.length) return found;
  const place = (order: SQL, by: SQL) =>
    sql<number>`row_number() over (partition by ${specimen.planetId}${by} order by ${order})`;
  const newest = sql`${specimen.placedAt} desc, ${specimen.id} desc`;
  const ranked = app.db
    .select({
      rankedId: sql<string>`${specimen.id}`.as("ranked_id"),
      all: place(newest, sql``).as("place_all"),
      kind: place(newest, sql`, ${specimen.kind}`).as("place_kind"),
      // Counted from the first to arrive, so who comes later never moves the ones that are shown.
      from: place(sql`${specimen.placedAt}, ${specimen.id}`, sql`, ${specimen.kind}`).as("place_from"),
    })
    .from(specimen)
    .where(inArray(specimen.planetId, ids))
    .as("ranked");
  const rows = app.db
    .select({
      id: specimen.id,
      kind: specimen.kind,
      planetId: specimen.planetId,
      name: specimen.name,
      nickname: specimen.nickname,
      recipe: specimen.recipe,
      signature: specimen.signature,
      forming: specimen.forming,
      all: ranked.all,
      place: ranked.kind,
      from: ranked.from,
    })
    .from(ranked)
    .innerJoin(specimen, eq(specimen.id, ranked.rankedId))
    .where(sql`${ranked.all} <= ${PREVIEWS} or ${ranked.kind} <= ${SHOWN}`)
    .orderBy(asc(ranked.all))
    .all();
  for (const row of rows) {
    const one = found.get(row.planetId!) ?? { settlers: { plants: [], homes: [] }, previews: [] };
    found.set(row.planetId!, one);
    const recipe = readSpecimen(row);
    const picture = recipe && pictureOf(recipe);
    const forming = row.forming && { isForming: true };
    if (row.all <= PREVIEWS) {
      one.previews.push({
        id: row.id,
        name: row.nickname || (row.forming ? FORMING_NAME[row.kind] : row.name),
        picture,
        ...forming,
      });
    }
    if (row.place > SHOWN || !recipe) continue;
    const at = (row.from - 1) % SHOWN;
    if (recipe.kind === "flora") one.settlers.plants.push({ id: row.id, at, picture, ...forming });
    else {
      const home = homeOf(row.id, recipe.outline.plan);
      one.settlers.homes.push({ id: row.id, at, home, colors: recipe.colors.slice(0, 7) });
    }
  }
  return found;
}

/** What shaped a planet stays, but not the words. They can be from a hidden work, even its title. */
function withoutWords(recipe: PlanetRecipe): PlanetRecipe {
  const { cue, far, echoes } = recipe;
  return {
    ...recipe,
    cue: cue && { ...cue, word: "" },
    ...(far && { far: { ...far, word: "" } }),
    ...(echoes && { echoes: echoes.map((one) => ({ ...one, word: "" })) }),
  };
}

/** Put back the words `withoutWords` took, where a look the reader kept still has what they describe. */
export function withWords(recipe: PlanetRecipe, stored: PlanetRecipe | null): PlanetRecipe {
  if (!stored) return recipe;
  const bare = withoutWords(stored);
  const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
  return {
    ...recipe,
    ...(stored.cue && isSame(recipe.cue, bare.cue) && { cue: stored.cue }),
    ...(stored.far && isSame(recipe.far, bare.far) && { far: stored.far }),
    ...(stored.echoes && isSame(recipe.echoes, bare.echoes) && { echoes: stored.echoes }),
  };
}

const presentPlanet = (app: App, row: PlanetRow, settlers: Settlers = NOBODY): Planet => {
  const recipe = readPlanet(row.recipe);
  return {
    id: row.id,
    name: row.name,
    nickname: row.nickname,
    isFavorite: row.favorite,
    isNew: row.seenAt === null,
    recipe: recipe && row.hidesSome ? withoutWords(recipe) : recipe,
    ...(row.formingSince && { isForming: true }),
    influence: readMotif(row.influence),
    stage: most(row.stage, stageByTime(row.growsFrom, app.clock.now())),
    moons: row.moons,
    marks: readMarks(row.marks),
    residents: row.residents,
    settlers,
  };
};

/** Planets the reader owns and has opened, in the order asked for. */
export function planetsBy(app: App, where: SQL | undefined, limit: number): Planet[] {
  const rows = app.db
    .select(columns)
    .from(planet)
    .where(and(isOpen(app), where))
    .orderBy(desc(planet.createdAt), desc(planet.id))
    .limit(limit)
    .all();
  const newest = newestOf(
    app,
    rows.filter(({ residents }) => residents).map(({ id }) => id),
  );
  return rows.map((row) => presentPlanet(app, row, newest.get(row.id)?.settlers));
}

/** How well a planet suits some finds: first the works they share, then the places they take after. */
function suits(app: App, finds: string[]): SQL {
  const rows = finds.length
    ? app.db
        .select({ bookId: specimen.bookId, recipe: specimen.recipe, signature: specimen.signature })
        .from(specimen)
        .where(and(checked(specimen.ownerId, app.ownerId), inArray(specimen.id, finds)))
        .all()
    : [];
  const books = [...new Set(rows.flatMap(({ bookId }) => bookId ?? []))];
  const motifs = [...new Set(rows.flatMap((row) => motifsOf(row)))];
  const among = (values: string[]) =>
    sql`(${sql.join(
      values.map((value) => sql`${value}`),
      sql`, `,
    )})`;
  const shares = books.length
    ? sql`(exists (select 1 from ${planetSource} where ${planetSource.planetId} = ${own} and ${planetSource.bookId} in ${among(books)})) * 2`
    : sql`0`;
  const alike = motifs.length
    ? sql`(iif(json_valid(${planet.recipe}), json_extract(${planet.recipe}, '$.motif'), '') in ${among(motifs)} or coalesce(${planet.influence}, '') in ${among(motifs)})`
    : sql`0`;
  return sql`(${shares} + ${alike})`;
}
/** Whether so many more fit. Whoever lives there already takes no more room, and nobody is offered their own home. */
function hasRoom(finds: string[], room: number, capacity: number): SQL {
  if (!finds.length) return sql`${residentsOf} + ${room} <= ${capacity}`;
  const here = sql`(select count(*) from json_each(${JSON.stringify(finds)}) f join ${specimen} on ${sql.raw('"specimen"."id"')} = f.value where ${sql.raw('"specimen"."planet_id"')} = ${own})`;
  return sql`(${here} < ${finds.length} and ${residentsOf} + ${room} - ${here} <= ${capacity})`;
}
export const motifsOf = (row: Parameters<typeof readSpecimen>[0]): string[] => {
  const recipe = readSpecimen(row);
  return recipe ? [recipe.motif, ...(recipe.roots ?? []).map(({ motif }) => motif)] : [];
};

export function listPlanets(
  app: App,
  query: PlanetFilter & { after: string | null },
  size = PAGE_SIZE,
): PlanetPage {
  const capacity = getSettings(app).planetCapacity;
  const down = query.down ?? query.sort !== "name";
  const by = {
    found: sql`${planet.createdAt}`,
    name: sql`fold(${planetName})`,
    residents: residentsOf,
    match: suits(app, query.finds),
  }[query.sort];
  const matching = and(
    isOpen(app),
    query.favorite ? eq(planet.favorite, true) : undefined,
    query.room ? hasRoom(query.finds, query.room, capacity) : undefined,
    query.search
      ? sql`(${contains(planetName, query.search)} or exists ${sources(sql`1`, sql`and ${book.hiddenAt} is null and ${contains(book.title, query.search)}`)})`
      : undefined,
  );
  const rows = app.db
    .select({
      ...columns,
      key: by.mapWith((value) => value),
      first: sql<string | null>`${firstSource}`,
      works: sql<number>`${sources(sql`count(*)`, sql`and ${book.hiddenAt} is null`)}`,
    })
    .from(planet)
    .where(and(matching, readCursor(query.after, by, planet.id, down)))
    .orderBy(...(down ? [desc(by), desc(planet.id)] : [asc(by), asc(planet.id)]))
    .limit(size + 1)
    .all();
  const { items, next } = pageOf(rows, size);
  const newest = newestOf(
    app,
    items.filter(({ residents }) => residents).map(({ id }) => id),
  );
  const { total } = app.db.select({ total: count() }).from(planet).where(matching).get()!;
  return {
    planets: items.map(({ first, works, ...row }): PlanetCard => ({
      ...presentPlanet(app, row, newest.get(row.id)?.settlers),
      from: first === null ? null : { title: first, more: works - 1 },
      previews: newest.get(row.id)?.previews ?? [],
    })),
    total,
    next,
    capacity,
    until: untilPlanet(app, app.db),
  };
}

export function findPlanet(app: App, tx: Db, id: string): typeof planet.$inferSelect {
  const row = tx
    .select()
    .from(planet)
    .where(and(isOpen(app), eq(planet.id, id)))
    .get();
  if (!row) throw notFound("planet");
  return row;
}

export function getPlanet(app: App, id: string): PlanetDetails {
  const { createdAt } = findPlanet(app, app.db, id);
  const all = sourcesOf(app.db, id);
  const shown = all.filter(({ hiddenAt }) => hiddenAt === null);
  return {
    planet: planetsBy(app, eq(planet.id, id), 1)[0]!,
    sources: shown.map(({ id: bookId, title, medium }) => ({ id: bookId, title, medium })),
    hidden: all.length - shown.length,
    capacity: getSettings(app).planetCapacity,
    foundAt: createdAt,
    // Nothing about a hidden work is sent, so one of them has to be shown.
    isDynamic: shown.length > 0 && isDynamic(presentAnswers(readAnswers(app))),
  };
}

export async function changePlanet(
  app: App,
  id: string,
  values: z.output<typeof planetChange>,
): Promise<PlanetDetails> {
  await app.write((tx) => {
    findPlanet(app, tx, id);
    if (Object.keys(values).length) tx.update(planet).set(values).where(eq(planet.id, id)).run();
  });
  return getPlanet(app, id);
}

/** Planets the reader has now looked at. What they have grown by themselves is saved too, so it never goes back. */
export async function seePlanets(app: App, { ids }: z.output<typeof planetsSeen>): Promise<{ seen: true }> {
  const now = app.clock.now();
  await app.write(
    (tx) => {
      const rows = tx
        .select()
        .from(planet)
        .where(and(isOpen(app), inArray(planet.id, ids)))
        .all();
      for (const row of rows) {
        const stage = most(row.stage, stageByTime(row.growsFrom, now));
        const seenAt = row.seenAt ?? app.timestamp();
        if (stage === row.stage && row.seenAt) continue;
        tx.update(planet).set({ stage, seenAt }).where(eq(planet.id, row.id)).run();
      }
    },
    { isSearched: false },
  );
  return { seen: true };
}

/** Save the one thing that stayed with the reader. It adds to a planet and never replaces what is there. */
export async function chooseInfluence(
  app: App,
  id: string,
  { motif }: z.output<typeof influenceInput>,
): Promise<PlanetDetails> {
  await app.write((tx) => {
    const row = findPlanet(app, tx, id);
    if (!row.recipe) throw notFound("planet");
    if (row.influence === motif) return;
    if (row.influence) {
      throw new AppError("already_chosen", 409, "You’ve already added something to this planet.");
    }
    if (readPlanet(row.recipe)?.motif === motif) {
      throw new AppError("already_there", 409, "This planet already has that. Choose something else.");
    }
    tx.update(planet).set({ influence: motif }).where(eq(planet.id, id)).run();
    app.audit(tx, "planet.influence", id);
  });
  return getPlanet(app, id);
}

/** Plants the journal shows on their way. Each work has one at most, so the newest few stand for the rest. */
const GROWING = 12;

/** Plants on their way, the ones closest to full grown first. Without a condition, all of them. */
export function growingPlants(app: App, where?: SQL, limit = GROWING): Growing[] {
  return app.db
    .select({ row: plant, title: book.title, hiddenAt: book.hiddenAt })
    .from(plant)
    .leftJoin(book, eq(book.id, plant.bookId))
    .where(and(eq(plant.ownerId, app.ownerId), isNull(plant.grownAt), where))
    .orderBy(asc(sql`${plant.goal} - ${plant.notes}`), desc(plant.plantedAt), desc(plant.id))
    .limit(limit)
    .all()
    .map(({ row, title, hiddenAt }) => {
      const recipe = readSpecimen({ recipe: row.recipe ?? "null", signature: "" });
      return {
        id: row.id,
        work: row.bookId && title !== null && !hiddenAt ? { id: row.bookId, title } : null,
        ...(hiddenAt && { inHidden: true }),
        notes: row.notes,
        goal: row.goal,
        youth: youthOf(row.notes, row.goal),
        picture: recipe && pictureOf(recipe),
      };
    });
}
export const getGrowing = (app: App, id: string): Growing => {
  const [found] = growingPlants(app, eq(plant.id, id), 1);
  if (!found) throw notFound("plant");
  return found;
};
/** Whether this work still counts toward the next planet. */
export const isWaiting = (app: App, bookId: string): boolean =>
  !!app.db
    .select({ id: earning.itemId })
    .from(earning)
    .where(and(eq(earning.kind, "work"), eq(earning.itemId, bookId), eq(earning.waits, true)))
    .get();

export function getNews(app: App): News {
  const total = { total: count() };
  return {
    planets: app.db
      .select(total)
      .from(planet)
      .where(and(isOpen(app), isNull(planet.seenAt)))
      .get()!.total,
    finds: app.db
      .select(total)
      .from(specimen)
      .where(and(eq(specimen.ownerId, app.ownerId), isNull(specimen.seenAt)))
      .get()!.total,
  };
}
