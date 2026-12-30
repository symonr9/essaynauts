import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { present as presentAnswers, readAnswers } from "@/features/answers/server/settings";
import { isDynamic } from "@/features/answers/shared/answers";
import { findBook, summariesOf } from "@/features/library/server/books";
import { getSettings } from "@/features/settings/server/settings";
import { checked, contains, pageOf, readCursor } from "@/server/db/query";
import { book, creature, essay, planet, planetSource, plant, specimen, wonder } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { eventOf, wondersFor } from "./wonders";
import type { Related } from "../shared/planets";
import { encounter } from "../shared/specimen-words";
import { type Offer } from "../shared/specimens";
import type {
  EssayArt,
  EssayWorlds,
  favoriteInput,
  JournalEntry,
  JournalFilter,
  JournalOrder,
  JournalPage,
  JournalSpread,
  Kept,
  observationInput,
  seenInput,
  Series,
  SeriesSlot,
  Specimen,
  SpecimenPage,
  WaitingFauna,
} from "../shared/worlds";
import { FORMING_NAME, LEAF, OBSERVATION_EXCERPT } from "../shared/worlds";
import { hasSource } from "./designs";
import { untilPlanet } from "./earning";
import { growingPlants, isOpen, isWaiting, listPlanets, planetName, planetsBy, residentsOf } from "./planets";
import { readContext, readSpecimen } from "./settle";

const PAGE_SIZE = 48;
/** What an observation can hold and still say nothing. */
const BLANK = " \t\r\n\u00a0";
/** More planets than a list of choices can hold comfortably. The search finds the rest by name. */
const HOMES = 2000;
/** Hidden creatures the journal points to. Every draft has one, so the most recent few stand for the rest. */
const WAITING = 6;

/** A hidden book's title stays out of lists, searches and their order. */
export const visibleTitle = sql<string | null>`case when ${book.hiddenAt} is null then ${book.title} end`;
/** A discovery that forms keeps the name behind its silhouette out of searches and their order as well. */
export const shownSpecies = sql<string>`case when not ${specimen.forming} then ${specimen.name} when ${specimen.kind} = 'flora' then ${FORMING_NAME.flora} else ${FORMING_NAME.fauna} end`;
const specimenColumns = {
  id: specimen.id,
  kind: specimen.kind,
  name: specimen.name,
  nickname: specimen.nickname,
  tier: specimen.tier,
  foundAt: specimen.foundAt,
  bookId: specimen.bookId,
  bookTitle: visibleTitle,
  planetId: specimen.planetId,
  // A subquery, so a list of finds needs no other join.
  planetName: sql<
    string | null
  >`(select ${planetName} from ${planet} where ${planet.id} = ${specimen.planetId})`,
  recipe: specimen.recipe,
  signature: specimen.signature,
  forming: specimen.forming,
};
type SpecimenRow = Pick<
  typeof specimen.$inferSelect,
  | "id"
  | "kind"
  | "name"
  | "nickname"
  | "tier"
  | "foundAt"
  | "bookId"
  | "planetId"
  | "recipe"
  | "signature"
  | "forming"
> & { bookTitle: string | null; planetName: string | null };

const present = (row: SpecimenRow): Specimen => ({
  id: row.id,
  kind: row.kind,
  name: row.forming ? FORMING_NAME[row.kind] : row.name,
  nickname: row.nickname,
  tier: row.tier,
  foundAt: row.foundAt,
  ...(row.forming && { isForming: true }),
  book: row.bookId && row.bookTitle !== null ? { id: row.bookId, title: row.bookTitle } : null,
  ...(row.bookId && row.bookTitle === null && { inHidden: true }),
  planet: row.planetId ? { id: row.planetId, name: row.planetName ?? "" } : null,
  recipe: readSpecimen(row),
});

/** These finds, in no particular order. */
export const listed = (app: App, ids: string[]): Specimen[] =>
  ids.length
    ? app.db
        .select(specimenColumns)
        .from(specimen)
        .leftJoin(book, eq(book.id, specimen.bookId))
        .where(and(checked(specimen.ownerId, app.ownerId), inArray(specimen.id, ids)))
        .all()
        .map(present)
    : [];

/** A series shows this many places, so one typing mistake cannot ask for thousands. */
const PLACES = 60;

/** The volumes of a work's series in order, with a place kept open for each one that is missing. */
export function getSeries(app: App, bookId: string): Series {
  const { series: name } = findBook(app, app.db, bookId);
  if (!name) return { series: null };
  const volumes = app.db
    .select({ id: book.id, seriesPlace: book.seriesPlace, hiddenAt: book.hiddenAt })
    .from(book)
    .where(and(eq(book.ownerId, app.ownerId), sql`fold(${book.series}) = fold(${name})`))
    .orderBy(sql`${book.seriesPlace} is null`, asc(book.seriesPlace), asc(book.createdAt), asc(book.id))
    .limit(PLACES)
    .all();
  const works = new Map(
    summariesOf(
      app,
      volumes.map(({ id }) => id),
    ).map((work) => [work.id, work]),
  );
  const slots: SeriesSlot[] = [];
  let expected = 1;
  for (const { id, seriesPlace: at, hiddenAt } of volumes) {
    while (at !== null && expected < at && slots.length < PLACES) {
      slots.push({ place: expected++, work: null });
    }
    if (at !== null) expected = Math.max(expected, Math.floor(at) + 1);
    if (hiddenAt && id !== bookId) slots.push({ place: at, work: null, isHidden: true });
    else slots.push({ place: at, work: works.get(id) ?? null });
  }
  return { series: { name, slots } };
}

/** The panel of a work shows this many of its plants. The Field Journal has the rest. */
const RELATED = 6;

/** Everything a work has led to, for the panel that opens from its page. */
export function getRelated(app: App, bookId: string): Related {
  findBook(app, app.db, bookId);
  const planets = planetsBy(
    app,
    sql`exists (select 1 from ${planetSource} where ${planetSource.planetId} = ${planet.id} and ${planetSource.bookId} = ${bookId})`,
    RELATED,
  );
  const from = { ...EVERYTHING, bookId };
  const flora = specimensFor(app, { ...from, kind: "flora" });
  return {
    planets,
    growing: growingPlants(app, eq(plant.bookId, bookId), 1)[0] ?? null,
    flora: flora.rows().limit(RELATED).all().map(present),
    total: app.db
      .select({ total: sql<number>`count(*)` })
      .from(specimen)
      .leftJoin(book, eq(book.id, specimen.bookId))
      .where(flora.matching)
      .get()!.total,
    wonders: wondersFor(app, from).list(RELATED, 0),
    left: !planets.length && isWaiting(app, bookId) ? untilPlanet(app, app.db).left : null,
  };
}
const EVERYTHING: JournalFilter = {
  search: "",
  kind: null,
  bookId: null,
  planetId: null,
  since: null,
  until: null,
  tier: null,
  unwritten: false,
  favorite: false,
  sort: "found",
};

/** Planets with residents, so the journal can be narrowed to one. */
export function listHomes(app: App): { homes: { id: string; name: string }[] } {
  const homes = app.db
    .select({ id: planet.id, name: planetName })
    .from(planet)
    .where(and(isOpen(app), sql`${residentsOf} > 0`))
    .orderBy(sql`fold(${planetName})`, asc(planet.id))
    .limit(HOMES)
    .all();
  return { homes };
}

/** What matches, and the order it stands in. */
function specimensFor(app: App, query: JournalFilter) {
  const down = query.down ?? query.sort === "found";
  const by = {
    found: sql`${specimen.foundAt}`,
    name: sql`fold(case when ${specimen.nickname} = '' then ${shownSpecies} else ${specimen.nickname} end)`,
    book: sql`fold(coalesce(${visibleTitle}, ''))`,
  }[query.sort];
  const onPlanet =
    query.planetId === "none" ? isNull(specimen.planetId) : eq(specimen.planetId, query.planetId ?? "");
  const isFew = query.bookId || (query.planetId && query.planetId !== "none");
  const matching = and(
    isFew ? checked(specimen.ownerId, app.ownerId) : eq(specimen.ownerId, app.ownerId),
    query.kind === "fauna" || query.kind === "flora" ? eq(specimen.kind, query.kind) : undefined,
    query.bookId ? eq(specimen.bookId, query.bookId) : undefined,
    query.planetId ? onPlanet : undefined,
    // "is not" also keeps the finds that are on no planet.
    query.notOn ? sql`${specimen.planetId} is not ${query.notOn}` : undefined,
    query.since ? gte(specimen.foundAt, query.since) : undefined,
    query.until ? lt(specimen.foundAt, query.until) : undefined,
    query.tier ? eq(specimen.tier, query.tier) : undefined,
    query.unwritten ? sql`trim(${specimen.observation}, ${BLANK}) = ''` : undefined,
    query.favorite ? eq(specimen.favorite, true) : undefined,
    query.search
      ? or(
          contains(shownSpecies, query.search),
          contains(specimen.nickname, query.search),
          contains(specimen.observation, query.search),
          contains(sql`coalesce(${visibleTitle}, '')`, query.search),
        )
      : undefined,
  );
  const order = down ? [desc(by), desc(specimen.id)] : [asc(by), asc(specimen.id)];
  const rows = (where?: SQL) =>
    app.db
      .select({
        ...specimenColumns,
        // One character past the excerpt tells the page that the observation goes on.
        observation: sql<string>`substr(${specimen.observation}, 1, ${OBSERVATION_EXCERPT + 1})`,
        favorite: specimen.favorite,
        seenAt: specimen.seenAt,
        key: by,
      })
      .from(specimen)
      .leftJoin(book, eq(book.id, specimen.bookId))
      .where(and(matching, where))
      .orderBy(...order);
  return { down, by, matching, order, rows };
}
type EntryRow = SpecimenRow & Pick<typeof specimen.$inferSelect, "observation" | "favorite" | "seenAt">;
const presentEntry = (row: EntryRow): JournalEntry => ({
  ...present(row),
  ...keptOf(row),
  observation: row.observation,
});
const keptOf = ({ favorite, seenAt }: Pick<EntryRow, "favorite" | "seenAt">): Kept => ({
  isFavorite: favorite,
  isNew: seenAt === null,
});

export function listJournal(app: App, query: JournalFilter & { after: string | null }): JournalPage {
  const { down, by, matching, rows } = specimensFor(app, query);
  const { items, next } = pageOf(
    rows(readCursor(query.after, by, specimen.id, down))
      .limit(PAGE_SIZE + 1)
      .all(),
    PAGE_SIZE,
  );
  const { total } = app.db
    .select({ total: sql<number>`count(*)` })
    .from(specimen)
    .leftJoin(book, eq(book.id, specimen.bookId))
    .where(matching)
    .get()!;
  return { specimens: items.map(presentEntry), total, next };
}

/** How many finds of one kind a spread shows. A kind on its own fills both sides. */
const sideOf = ({ kind }: JournalFilter) => (kind ? 2 * LEAF : LEAF);

/** One spread of the Field Journal. A spread past the last one shows the last, because finds can leave a list. */
export function getSpread(app: App, asked: JournalFilter & { page: number }): JournalSpread {
  const wonders = wondersFor(app, asked);
  const { matching, rows } = specimensFor(app, { ...asked, kind: null });
  const found = app.db
    .select({ kind: specimen.kind, total: sql<number>`count(*)` })
    .from(specimen)
    .leftJoin(book, eq(book.id, specimen.bookId))
    .where(matching)
    .groupBy(specimen.kind)
    .all();
  const totalOf = (kind: Specimen["kind"]) => found.find((one) => one.kind === kind)?.total ?? 0;
  const totals = {
    fauna: totalOf("fauna"),
    flora: totalOf("flora"),
    wonders: wonders.count(),
  };
  const shown = (kind: keyof typeof totals) => (!asked.kind || asked.kind === kind ? totals[kind] : 0);
  const each = sideOf(asked);
  const specimenPages = Math.ceil(Math.max(shown("fauna"), shown("flora")) / each);
  const pages = Math.max(1, specimenPages + Math.ceil(shown("wonders") / (2 * LEAF)));
  const page = Math.min(asked.page, pages);
  const leaf = (kind: Specimen["kind"]) =>
    page <= specimenPages && shown(kind)
      ? rows(eq(specimen.kind, kind))
          .limit(each)
          .offset((page - 1) * each)
          .all()
          .map(presentEntry)
      : [];
  const { search, bookId, planetId, since, until, tier, unwritten, favorite } = asked;
  const isWhole = !(search || bookId || planetId || since || until || tier || unwritten || favorite);
  return {
    page,
    pages,
    fauna: leaf("fauna"),
    flora: leaf("flora"),
    wonders:
      page > specimenPages && shown("wonders")
        ? wonders.list(2 * LEAF, (page - specimenPages - 1) * 2 * LEAF)
        : [],
    totals,
    // Plants show where Flora does, and drafts where Fauna does.
    growing: page === 1 && isWhole && (!asked.kind || asked.kind === "flora") ? growingPlants(app) : [],
    waiting: page === 1 && isWhole && (!asked.kind || asked.kind === "fauna") ? waitingFauna(app) : [],
  };
}

/**
 * Every Flora and Fauna that matches, a spread at a time. An open entry steps through this one answer, so nothing that
 * leaves the list or joins it meanwhile can make a step skip or repeat a find.
 */
export function getOrder(app: App, asked: JournalFilter): JournalOrder {
  const { matching, order } = specimensFor(app, { ...asked, kind: null });
  const idsOf = (kind: Specimen["kind"]) =>
    !asked.kind || asked.kind === kind
      ? app.db
          .select({ id: specimen.id })
          .from(specimen)
          .leftJoin(book, eq(book.id, specimen.bookId))
          .where(and(matching, eq(specimen.kind, kind)))
          .orderBy(...order)
          .all()
          .map(({ id }) => id)
      : [];
  const sides = [idsOf("fauna"), idsOf("flora")];
  const each = sideOf(asked);
  const pages = Math.ceil(Math.max(...sides.map((side) => side.length)) / each);
  return {
    pages: Array.from({ length: pages }, (_, at) =>
      sides.flatMap((side) => side.slice(at * each, (at + 1) * each)),
    ),
  };
}

/** Hearts and seen marks are not words, so search has nothing to read again. */
const UNSEARCHED = { isSearched: false };

/** Mark any find as a favorite, or stop. It leaves the revision alone, so words being written can still be saved. */
export async function setFavorite(
  app: App,
  id: string,
  { favorite }: z.output<typeof favoriteInput>,
): Promise<{ favorite: boolean }> {
  await app.write((tx) => {
    const changed = [specimen, wonder].some(
      (table) =>
        tx
          .update(table)
          .set({ favorite })
          .where(and(eq(table.id, id), eq(table.ownerId, app.ownerId)))
          .run().changes > 0,
    );
    if (!changed) throw notFound("discovery");
  }, UNSEARCHED);
  return { favorite };
}

/** Finds the reader has now looked at. One that still forms stays new, because its picture is yet to come. */
export async function markSeen(app: App, { ids }: z.output<typeof seenInput>): Promise<{ seen: true }> {
  const seenAt = app.timestamp();
  await app.write((tx) => {
    const unseen = (table: typeof specimen | typeof wonder) =>
      and(checked(table.ownerId, app.ownerId), inArray(table.id, ids), isNull(table.seenAt));
    tx.update(specimen)
      .set({ seenAt })
      .where(and(unseen(specimen), eq(specimen.forming, false)))
      .run();
    tx.update(wonder).set({ seenAt }).where(unseen(wonder)).run();
  }, UNSEARCHED);
  return { seen: true };
}

/** Drafts whose creatures have not taken shape, most recently written first. */
function waitingFauna(app: App): WaitingFauna[] {
  return app.db
    .select({ id: essay.id, title: essay.title })
    .from(essay)
    .innerJoin(creature, eq(creature.essayId, essay.id))
    .where(
      and(
        eq(essay.ownerId, app.ownerId),
        isNull(essay.trashedAt),
        isNull(essay.archivedAt),
        eq(essay.state, "draft"),
        isNull(creature.unlockedAt),
      ),
    )
    .orderBy(desc(essay.modifiedAt), asc(essay.id))
    .limit(WAITING)
    .all()
    .map(({ id, title }) => ({ essay: { id, title } }));
}

/** How many neighbors one giver can have scenes with. */
const GUESTS = 3;

/**
 * Who shares something with this resident. The giver is the first found that offers what another needs, so both entries
 * name the same pair and a newcomer never replaces a pair the reader already knows. Only indexed lookups on one planet are used.
 */
function encountersOf(app: App, own: typeof specimen.$inferSelect): SpecimenPage["encounters"] {
  if (!own.planetId || own.forming) return [];
  // One that still forms keeps its place in a pair, so its design never replaces a pair the reader knows. Its scene waits.
  const here = and(eq(specimen.ownerId, app.ownerId), eq(specimen.planetId, own.planetId));
  const pick = (where: SQL, limit: number) =>
    app.db
      .select({ ...specimenColumns, offers: specimen.offers })
      .from(specimen)
      .leftJoin(book, eq(book.id, specimen.bookId))
      .where(and(here, where))
      .orderBy(asc(specimen.placedAt), asc(specimen.id))
      .limit(limit)
      .all();
  const giverOf = (need: string) => pick(eq(specimen.offers, need), 1)[0];
  const guestsOf = (offer: string) => pick(eq(specimen.needs, offer), GUESTS);
  const found: SpecimenPage["encounters"] = [];
  const giver = giverOf(own.needs);
  if (giver && !giver.forming && guestsOf(own.needs).some((guest) => guest.id === own.id)) {
    found.push({
      text: encounter({ ...giver, offers: giver.offers as Offer }, own),
      partner: present(giver),
    });
  }
  if (giverOf(own.offers)?.id === own.id) {
    for (const guest of guestsOf(own.offers)) {
      if (guest.forming) continue;
      found.push({
        text: encounter({ ...own, offers: own.offers as Offer }, guest),
        partner: present(guest),
      });
    }
  }
  return found;
}

function findSpecimen(app: App, id: string) {
  const row = app.db
    .select()
    .from(specimen)
    .where(and(eq(specimen.id, id), eq(specimen.ownerId, app.ownerId)))
    .get();
  if (!row) throw notFound("discovery");
  return row;
}

/** Whether a model may design something new. */
const canDesign = (app: App) => isDynamic(presentAnswers(readAnswers(app)));

export function getSpecimen(app: App, id: string): SpecimenPage {
  const row = findSpecimen(app, id);
  const [home] = row.planetId ? planetsBy(app, eq(planet.id, row.planetId), 1) : [];
  const [shown] = listed(app, [id]);
  const from = app.db
    .select({ id: essay.id, title: essay.title, context: creature.context })
    .from(creature)
    .innerJoin(essay, eq(essay.id, creature.essayId))
    .where(and(eq(creature.id, id), eq(essay.ownerId, app.ownerId), isNull(essay.trashedAt)))
    .get();
  return {
    ...shown!,
    revision: row.revision,
    observation: row.observation,
    ...keptOf(row),
    essay: from ? { id: from.id, title: from.title } : null,
    canDesign: canDesign(app) && hasSource(app, app.db, row),
    keywords: from ? readContext(from.context).keywords.map(({ word }) => word) : [],
    home: home ?? null,
    encounters: encountersOf(app, row),
  };
}

export async function observe(
  app: App,
  id: string,
  { baseRevision, ...values }: z.output<typeof observationInput>,
): Promise<SpecimenPage> {
  await app.write((tx) => {
    const { revision } = findSpecimen(app, id);
    if (revision !== baseRevision) {
      throw new AppError(
        "stale_revision",
        409,
        "This was changed in another tab. Reload to see the latest version.",
      );
    }
    tx.update(specimen)
      .set({ ...values, revision: revision + 1 })
      .where(and(eq(specimen.id, id), eq(specimen.ownerId, app.ownerId)))
      .run();
  });
  return getSpecimen(app, id);
}

/** Suggested planets beside an essay whose creature has none. */
const SUGGESTED = 2;

/** The creature of each essay on one page of the list, with the planet it lives on. */
export function artOf(app: App, essayIds: string[]): Map<string, EssayArt> {
  if (!essayIds.length) return new Map();
  const creatures = app.db
    .select({ essayId: creature.essayId, unlockedAt: creature.unlockedAt, id: creature.id })
    .from(creature)
    .where(and(eq(creature.ownerId, app.ownerId), inArray(creature.essayId, essayIds)))
    .all();
  const found = new Map(
    listed(
      app,
      creatures.flatMap(({ id, unlockedAt }) => (unlockedAt ? [id] : [])),
    ).map((one) => [one.id, one]),
  );
  const homes = [...new Set([...found.values()].flatMap(({ planet: home }) => home?.id ?? []))];
  const planets = new Map(
    (homes.length ? planetsBy(app, inArray(planet.id, homes), homes.length) : []).map((one) => [one.id, one]),
  );
  const own = new Map(creatures.map((row) => [row.essayId, row]));
  return new Map(
    essayIds.map((essayId) => {
      const row = own.get(essayId);
      const one = row && (found.get(row.id) ?? null);
      return [
        essayId,
        { creature: row ? { found: one ?? null } : null, planet: planets.get(one?.planet?.id ?? "") ?? null },
      ];
    }),
  );
}

/** What the writer sees above an essay. A creature that is not unlocked yet shares nothing but its place. */
export function getEssayWorlds(app: App, essayId: string): EssayWorlds {
  const own = app.db
    .select({ id: essay.id })
    .from(essay)
    .where(and(eq(essay.id, essayId), eq(essay.ownerId, app.ownerId), isNull(essay.trashedAt)))
    .get();
  if (!own) throw notFound("essay");
  const { creature: reserved, planet: home } = artOf(app, [essayId]).get(essayId)!;
  const found = reserved?.found ?? null;
  const isFavorite =
    found !== null &&
    app.db.select({ favorite: specimen.favorite }).from(specimen).where(eq(specimen.id, found.id)).get()!
      .favorite;
  return {
    creature: reserved && { found: found && { ...found, isFavorite }, canDesign: canDesign(app) },
    event: eventOf(app, essayId),
    planet: home,
    suggested:
      found && !home
        ? listPlanets(
            app,
            { search: "", favorite: false, room: 1, sort: "match", finds: [found.id], after: null },
            SUGGESTED,
          ).planets
        : [],
    capacity: getSettings(app).planetCapacity,
  };
}
