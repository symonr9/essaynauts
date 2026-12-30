import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { present as presentAnswers, readAnswers } from "@/features/answers/server/settings";
import { isDynamic } from "@/features/answers/shared/answers";
import { findBook, summariesOf } from "@/features/library/server/books";
import type { BookPage, BookSummary, Status } from "@/features/library/shared/library";
import type { Medium } from "@/features/library/shared/media";
import { contains, pageOf, readCursor } from "@/server/db/query";
import {
  book,
  creature,
  edition,
  essay,
  essayBook,
  essayCitation,
  milestone,
  planet,
  specimen,
} from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { eventOf } from "./wonders";
import { makePlanet, moonsFor, type Stage } from "../shared/planet";
import { encounter } from "../shared/specimen-words";
import { type Offer } from "../shared/specimens";
import type {
  BookWorld,
  EssayArt,
  EssayWorlds,
  influenceInput,
  JournalEntry,
  JournalPage,
  JournalSort,
  observationInput,
  Slot,
  Specimen,
  SpecimenPage,
  System,
  World,
  WorldBook,
  WorldBookPage,
  WaitingFauna,
} from "../shared/worlds";
import { OBSERVATION_EXCERPT, FORMING_NAME } from "../shared/worlds";
import { hasSource } from "./designs";
import { readContext, readMotif, readPlanet, readSpecimen } from "./settle";

const PAGE_SIZE = 48;
const PREVIEWS = 3;
/** A system shows this many places, so one typing mistake cannot ask for thousands. */
const PLACES = 60;
/** More books than a list of choices can hold comfortably. The search finds the rest by title. */
const HOMES = 2000;
/** Hidden creatures the journal points to. Every draft has one, so the most recent few stand for the rest. */
const WAITING = 6;

const lines = (contents: string | null) =>
  (contents ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, PLACES);

/** Scenery the reader has both earned and revealed. */
const reached = (kind: "started" | "finished") =>
  sql<number>`exists (select 1 from ${milestone} where ${milestone.bookId} = ${book.id} and ${milestone.kind} = ${kind} and ${milestone.revealedAt} is not null)`;
const worldColumns = {
  id: book.id,
  bookId: book.id,
  medium: book.medium,
  title: book.title,
  author: book.author,
  status: book.status,
  series: book.series,
  seriesPlace: book.seriesPlace,
  contents: edition.contents,
  pages: edition.pages,
  recipe: planet.recipe,
  forming: sql<number>`${planet.formingSince} is not null`,
  influence: planet.influence,
  started: reached("started"),
  finished: reached("finished"),
  residents: sql<number>`(select count(*) from ${specimen} where ${specimen.bookId} = ${book.id})`,
};
interface WorldRow {
  bookId: string;
  medium: Medium;
  title: string;
  author: string;
  status: Status;
  series: string | null;
  seriesPlace: number | null;
  contents: string | null;
  pages: number | null;
  recipe: string | null;
  forming: number;
  influence: string | null;
  started: number;
  finished: number;
  residents: number;
}

const stageOf = (row: Pick<WorldRow, "started" | "finished">): Stage =>
  row.finished ? 2 : row.started ? 1 : 0;

/** A hidden book's title stays out of lists, searches and their order. */
const visibleTitle = sql<string | null>`case when ${book.hiddenAt} is null then ${book.title} end`;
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
  recipe: specimen.recipe,
  signature: specimen.signature,
  forming: specimen.forming,
};
type SpecimenRow = Pick<
  typeof specimen.$inferSelect,
  "id" | "kind" | "name" | "nickname" | "tier" | "foundAt" | "bookId" | "recipe" | "signature" | "forming"
> & { bookTitle: string | null };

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
  recipe: readSpecimen(row),
});

/** The first few residents of each world, found in one query. */
function previewsOf(app: App, bookIds: string[]): Map<string, Specimen[]> {
  const found = new Map<string, Specimen[]>();
  if (!bookIds.length) return found;
  const place = sql<number>`row_number() over (partition by ${specimen.bookId} order by ${specimen.foundAt}, ${specimen.id})`;
  const ranked = app.db
    .select({ rankedId: sql<string>`${specimen.id}`.as("ranked_id"), place: place.as("place") })
    .from(specimen)
    .where(and(eq(specimen.ownerId, app.ownerId), inArray(specimen.bookId, bookIds)))
    .as("ranked");
  const rows = app.db
    .select(specimenColumns)
    .from(ranked)
    .innerJoin(specimen, eq(specimen.id, ranked.rankedId))
    .innerJoin(book, eq(book.id, specimen.bookId))
    .where(sql`${ranked.place} <= ${PREVIEWS}`)
    .orderBy(asc(ranked.place))
    .all();
  for (const row of rows) found.set(row.bookId!, [...(found.get(row.bookId!) ?? []), present(row)]);
  return found;
}

function presentWorlds(app: App, rows: WorldRow[]): World[] {
  const previews = previewsOf(
    app,
    rows.filter((row) => row.residents).map((row) => row.bookId),
  );
  return rows.map((row) => ({
    bookId: row.bookId,
    medium: row.medium,
    title: row.title,
    author: row.author,
    status: row.status,
    series: row.series,
    seriesPlace: row.seriesPlace,
    works: lines(row.contents).length,
    recipe: readPlanet(row.recipe),
    ...(row.forming && { isForming: true }),
    influence: readMotif(row.influence),
    stage: stageOf(row),
    moons: moonsFor(row.pages),
    residents: row.residents,
    previews: previews.get(row.bookId) ?? [],
  }));
}

/** Worlds the reader owns, has revealed and that have a design. */
const ready = (app: App) =>
  and(eq(book.ownerId, app.ownerId), isNotNull(planet.revealedAt), isNotNull(planet.recipe));
const selectWorlds = (app: App, where: SQL | undefined) =>
  app.db
    .select(worldColumns)
    .from(book)
    .innerJoin(planet, eq(planet.bookId, book.id))
    .leftJoin(edition, eq(edition.id, book.preferredEditionId))
    .where(and(ready(app), where));

/** Add each book's world to a page of books. It is null until the reader has revealed it and it has a design. */
export const withWorlds = (app: App, { books, ...page }: BookPage): WorldBookPage => ({
  ...page,
  books: beside(app, books),
});

export const cardsOf = (app: App, bookIds: string[]): WorldBook[] => beside(app, summariesOf(app, bookIds));

function beside(app: App, books: BookSummary[]): WorldBook[] {
  const worlds = worldsBy(
    app,
    books.map(({ id }) => id),
  );
  return books.map((item) => ({ ...item, world: worlds.get(item.id) ?? null }));
}

function worldsBy(app: App, bookIds: string[]): Map<string, World> {
  if (!bookIds.length) return new Map();
  const rows = selectWorlds(app, inArray(book.id, bookIds)).all();
  return new Map(presentWorlds(app, rows).map((world) => [world.bookId, world]));
}

export function getWorld(app: App, bookId: string): BookWorld {
  const { hiddenAt } = findBook(app, app.db, bookId);
  const row = selectWorlds(app, eq(book.id, bookId)).get();
  const unopened = (table: typeof planet | typeof milestone) =>
    app.db
      .select({ total: sql<number>`count(*)` })
      .from(table)
      .where(and(eq(table.bookId, bookId), isNull(table.revealedAt)))
      .get()!.total;
  return {
    world: row ? presentWorlds(app, [row])[0]! : null,
    waiting: unopened(planet) + unopened(milestone),
    // Nothing about a hidden work is sent.
    isDynamic: hiddenAt === null && canDesign(app),
  };
}

/** Save the one thing that stayed with the reader. It adds to a world and never replaces what is there. */
export async function chooseInfluence(
  app: App,
  bookId: string,
  { motif }: z.output<typeof influenceInput>,
): Promise<BookWorld> {
  await app.write((tx) => {
    findBook(app, tx, bookId);
    const row = tx.select().from(planet).where(eq(planet.bookId, bookId)).get();
    if (!row?.recipe || !row.revealedAt) throw notFound("world");
    if (row.influence === motif) return;
    if (row.influence) {
      throw new AppError("already_chosen", 409, "You’ve already added something to this world.");
    }
    if (readPlanet(row.recipe)?.motif === motif) {
      throw new AppError("already_there", 409, "This world already has that. Choose something else.");
    }
    tx.update(planet).set({ influence: motif }).where(eq(planet.id, row.id)).run();
    app.audit(tx, "world.influence", bookId);
  });
  return getWorld(app, bookId);
}

/** Order a series from the star outward and keep a place open for each volume that is missing. */
function seriesOf(app: App, bookId: string, name: string): Slot[] {
  const volumes = app.db
    .select({ ...worldColumns, revealedAt: planet.revealedAt, hiddenAt: book.hiddenAt })
    .from(book)
    // An article in a series may have no world yet. It still has its place.
    .leftJoin(planet, eq(planet.bookId, book.id))
    .leftJoin(edition, eq(edition.id, book.preferredEditionId))
    .where(and(eq(book.ownerId, app.ownerId), sql`fold(${book.series}) = fold(${name})`))
    .orderBy(sql`${book.seriesPlace} is null`, asc(book.seriesPlace), asc(book.createdAt), asc(book.id))
    .limit(PLACES)
    .all();
  const slots: Slot[] = [];
  let expected = 1;
  for (const row of volumes) {
    const at = row.seriesPlace;
    while (at !== null && expected < at && slots.length < PLACES) {
      slots.push({
        place: expected++,
        title: null,
        bookId: null,
        recipe: null,
        influence: null,
        stage: 0,
      });
    }
    if (at !== null) expected = Math.max(expected, Math.floor(at) + 1);
    if (row.hiddenAt && row.bookId !== bookId) {
      slots.push({
        place: at,
        title: null,
        bookId: null,
        hidden: true,
        recipe: null,
        influence: null,
        stage: 0,
      });
      continue;
    }
    slots.push({
      place: at,
      title: row.title,
      bookId: row.bookId,
      recipe: row.revealedAt ? readPlanet(row.recipe) : null,
      ...(row.revealedAt && row.forming && { isForming: true }),
      influence: readMotif(row.influence),
      stage: stageOf(row),
    });
  }
  return slots;
}

export function getSystem(app: App, bookId: string): System {
  const own = findBook(app, app.db, bookId);
  const world = selectWorlds(app, eq(book.id, bookId)).get();
  const works = world ? lines(world.contents) : [];
  return {
    series: own.series ? { name: own.series, slots: seriesOf(app, bookId, own.series) } : null,
    contents: works.length
      ? {
          title: own.title,
          slots: works.map((title, at) => ({
            place: at + 1,
            title,
            bookId: null,
            // Small pictures for the works inside. They are scenery, so they have no rarity of their own.
            recipe: {
              ...makePlanet(`${bookId}:${title}`, { title, genre: null, description: null, tags: [] }),
              tier: "common",
              feature: "dust",
            },
            influence: null,
            stage: stageOf(world!),
          })),
        }
      : null,
  };
}

export interface JournalQuery {
  search: string;
  kind: Specimen["kind"] | null;
  /** A book's ID, or "none" for creatures that belong to no book. */
  bookId: string | null;
  /** Found at or after the first moment, and before the second. */
  since: string | null;
  until: string | null;
  sort: JournalSort;
  down?: boolean;
  after: string | null;
}

/** Books that have residents, so the journal can be narrowed to one. */
export function listHomes(app: App): { homes: { id: string; title: string }[] } {
  const homes = app.db
    .select({ id: book.id, title: book.title })
    .from(book)
    .where(
      and(
        eq(book.ownerId, app.ownerId),
        // A hidden book stays out of the tabs and the Home filter, as it stays off the map.
        isNull(book.hiddenAt),
        sql`exists (select 1 from ${specimen} where ${specimen.bookId} = ${book.id})`,
      ),
    )
    .orderBy(sql`fold(${book.title})`, asc(book.id))
    .limit(HOMES)
    .all();
  return { homes };
}

export function listJournal(app: App, query: JournalQuery): JournalPage {
  const down = query.down ?? query.sort === "found";
  const by = {
    found: sql`${specimen.foundAt}`,
    name: sql`fold(case when ${specimen.nickname} = '' then ${shownSpecies} else ${specimen.nickname} end)`,
    book: sql`fold(coalesce(${visibleTitle}, ''))`,
  }[query.sort];
  const atBook = query.bookId === "none" ? isNull(specimen.bookId) : eq(specimen.bookId, query.bookId ?? "");
  const matching = and(
    eq(specimen.ownerId, app.ownerId),
    query.kind ? eq(specimen.kind, query.kind) : undefined,
    query.bookId ? atBook : undefined,
    query.since ? gte(specimen.foundAt, query.since) : undefined,
    query.until ? lt(specimen.foundAt, query.until) : undefined,
    query.search
      ? or(
          contains(shownSpecies, query.search),
          contains(specimen.nickname, query.search),
          contains(specimen.observation, query.search),
          contains(sql`coalesce(${visibleTitle}, '')`, query.search),
        )
      : undefined,
  );
  const rows = app.db
    .select({
      ...specimenColumns,
      // One character past the excerpt tells the page that the observation goes on.
      observation: sql<string>`substr(${specimen.observation}, 1, ${OBSERVATION_EXCERPT + 1})`,
      key: by,
    })
    .from(specimen)
    .leftJoin(book, eq(book.id, specimen.bookId))
    .where(and(matching, readCursor(query.after, by, specimen.id, down)))
    .orderBy(down ? desc(by) : asc(by), down ? desc(specimen.id) : asc(specimen.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const { items, next } = pageOf(rows, PAGE_SIZE);
  const { total } = app.db
    .select({ total: sql<number>`count(*)` })
    .from(specimen)
    .leftJoin(book, eq(book.id, specimen.bookId))
    .where(matching)
    .get()!;
  const unfiltered = !query.search && !query.bookId && !query.since && !query.until;
  const waiting = !query.after && unfiltered && query.kind !== "flora" ? waitingFauna(app) : [];
  const specimens = items.map((row): JournalEntry => ({ ...present(row), observation: row.observation }));
  return { specimens, waiting, total, next };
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
 * name the same pair and a newcomer never replaces a pair the reader already knows. Only indexed lookups in one world are used, however crowded it is.
 */
function encountersOf(app: App, own: typeof specimen.$inferSelect): SpecimenPage["encounters"] {
  if (!own.bookId || own.forming) return [];
  // One that still forms keeps its place in a pair, so its design never replaces a pair the reader knows. Its scene waits.
  const here = and(eq(specimen.ownerId, app.ownerId), eq(specimen.bookId, own.bookId));
  const pick = (where: SQL, limit: number) =>
    app.db
      .select({ ...specimenColumns, offers: specimen.offers })
      .from(specimen)
      .innerJoin(book, eq(book.id, specimen.bookId))
      .where(and(here, where))
      .orderBy(asc(specimen.foundAt), asc(specimen.id))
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
  const world = row.bookId ? selectWorlds(app, eq(book.id, row.bookId)).get() : undefined;
  const home = row.bookId
    ? app.db.select({ title: visibleTitle }).from(book).where(eq(book.id, row.bookId)).get()
    : undefined;
  const recipe = world ? readPlanet(world.recipe) : null;
  const from = app.db
    .select({ id: essay.id, title: essay.title, context: creature.context })
    .from(creature)
    .innerJoin(essay, eq(essay.id, creature.essayId))
    .where(and(eq(creature.id, id), eq(essay.ownerId, app.ownerId), isNull(essay.trashedAt)))
    .get();
  return {
    ...present({ ...row, bookTitle: home?.title ?? null }),
    revision: row.revision,
    observation: row.observation,
    essay: from ? { id: from.id, title: from.title } : null,
    canDesign: canDesign(app) && hasSource(app, app.db, row),
    keywords: from ? readContext(from.context).keywords.map(({ word }) => word) : [],
    // A world that forms keeps its look to itself until it is ready.
    home:
      world && recipe && !world.forming
        ? { recipe, influence: readMotif(world.influence), stage: stageOf(world) }
        : null,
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

/** An essay's card shows this many of its books. The rest are counted. */
const CARD_BOOKS = 2;

/**
 * The books, worlds and creature of each essay on one page of the list. A fixed number of queries serves the page, and
 * a book the reader hid is left out, as it is from every other list.
 */
export function artOf(app: App, essayIds: string[]): Map<string, EssayArt> {
  if (!essayIds.length) return new Map();
  const visible = and(eq(book.ownerId, app.ownerId), isNull(book.hiddenAt));
  const columns = { id: book.id, title: book.title, medium: book.medium, cover: book.coverFile };
  const chosen = app.db
    .select({ essayId: essayBook.essayId, ...columns })
    .from(essayBook)
    .innerJoin(book, eq(book.id, essayBook.bookId))
    .where(and(inArray(essayBook.essayId, essayIds), visible))
    .orderBy(asc(essayBook.addedAt), asc(book.title), asc(book.id))
    .all();
  const cited = app.db
    .selectDistinct({ essayId: essayCitation.essayId, ...columns })
    .from(essayCitation)
    .innerJoin(book, eq(book.id, essayCitation.bookId))
    .where(and(inArray(essayCitation.essayId, essayIds), eq(essayCitation.used, true), visible))
    .orderBy(asc(book.title), asc(book.id))
    .all();
  const linked = new Map<string, Map<string, (typeof chosen)[number]>>(essayIds.map((id) => [id, new Map()]));
  for (const item of [...chosen, ...cited]) {
    const books = linked.get(item.essayId)!;
    if (!books.has(item.id)) books.set(item.id, item);
  }
  const shown = new Map([...linked].map(([id, books]) => [id, [...books.values()].slice(0, CARD_BOOKS)]));
  const worlds = worldsBy(app, [...new Set([...shown.values()].flat().map(({ id }) => id))]);
  const creatures = new Map(
    app.db
      .select({
        essayId: creature.essayId,
        unlockedAt: creature.unlockedAt,
        id: creature.id,
      })
      .from(creature)
      .where(and(eq(creature.ownerId, app.ownerId), inArray(creature.essayId, essayIds)))
      .all()
      .map((row) => [row.essayId, row]),
  );
  const ids = [...creatures.values()].flatMap(({ id, unlockedAt }) => (unlockedAt ? [id] : []));
  const found = new Map(
    (ids.length
      ? app.db
          .select(specimenColumns)
          .from(specimen)
          .leftJoin(book, eq(book.id, specimen.bookId))
          .where(and(eq(specimen.ownerId, app.ownerId), inArray(specimen.id, ids)))
          .all()
      : []
    ).map((row) => [row.id, present(row)]),
  );
  return new Map(
    essayIds.map((essayId) => {
      const own = creatures.get(essayId);
      return [
        essayId,
        {
          books: shown.get(essayId)!.map(({ id, title, medium, cover }) => ({
            id,
            title,
            medium,
            cover,
            world: worlds.get(id) ?? null,
          })),
          more: linked.get(essayId)!.size - shown.get(essayId)!.length,
          creature: own ? { found: found.get(own.id) ?? null } : null,
        },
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
  const reserved = app.db.select().from(creature).where(eq(creature.essayId, essayId)).get();
  const found = reserved?.unlockedAt
    ? app.db
        .select(specimenColumns)
        .from(specimen)
        .leftJoin(book, eq(book.id, specimen.bookId))
        .where(eq(specimen.id, reserved.id))
        .get()
    : undefined;
  const linked = sql`(exists (select 1 from ${essayBook} where ${essayBook.essayId} = ${essayId} and ${essayBook.bookId} = ${book.id})
    or exists (select 1 from ${essayCitation} where ${essayCitation.essayId} = ${essayId} and ${essayCitation.bookId} = ${book.id} and ${essayCitation.used}))`;
  const rows = selectWorlds(app, linked).orderBy(asc(book.title), asc(book.id)).limit(12).all();
  return {
    creature: reserved
      ? {
          found: found ? present(found) : null,
          canDesign: canDesign(app),
        }
      : null,
    event: eventOf(app, essayId),
    worlds: presentWorlds(app, rows),
  };
}
