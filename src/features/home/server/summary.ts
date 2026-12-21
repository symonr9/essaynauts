import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { readMotif, readPlanet, readSpecimen } from "@/features/worlds/server/settle";
import { moonsFor } from "@/features/worlds/shared/planet";
import {
  book,
  creature,
  edition,
  essay,
  essayBook,
  milestone,
  note,
  planet,
  specimen,
} from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import { route } from "@/server/http/api";
import { ACTIVITY_WEEKS, type HomeSummary, type HomeWeek, type HomeWorld, WEEK_MS } from "../shared/summary";

/** Home shows this many worlds, however large the library is. */
const RECENT_WORLDS = 4;

const reached = (kind: "started" | "finished") =>
  sql<number>`exists (select 1 from ${milestone} where ${milestone.bookId} = ${book.id} and ${milestone.kind} = ${kind} and ${milestone.revealedAt} is not null)`;

/** Revealed worlds of books still in the library. A world without a design yet still has its title. */
function worldsOf(app: App, where: ReturnType<typeof and>, limit: number): HomeWorld[] {
  return app.db
    .select({
      bookId: book.id,
      title: book.title,
      recipe: planet.recipe,
      influence: planet.influence,
      started: reached("started"),
      finished: reached("finished"),
      pages: edition.pages,
    })
    .from(book)
    .innerJoin(planet, eq(planet.bookId, book.id))
    .leftJoin(edition, eq(edition.id, book.preferredEditionId))
    .where(and(eq(book.ownerId, app.ownerId), isNull(book.hiddenAt), isNotNull(planet.revealedAt), where))
    .orderBy(desc(book.updatedAt), desc(book.id))
    .limit(limit)
    .all()
    .map((row) => ({
      bookId: row.bookId,
      title: row.title,
      recipe: readPlanet(row.recipe),
      influence: readMotif(row.influence),
      stage: row.finished ? 2 : row.started ? 1 : 0,
      moons: moonsFor(row.pages),
    }));
}

/** The page sends the start of its own first week, so weeks follow the reader's calendar. */
function weeksFrom(app: App, since: Date): HomeWeek[] {
  const from = since.toISOString();
  const until = new Date(since.getTime() + ACTIVITY_WEEKS * WEEK_MS).toISOString();
  // Stored moments are UTC ISO strings, so text comparison orders them and the range stays on the owner's rows.
  const byWeek = (table: typeof note | typeof essay, kept: ReturnType<typeof and>) =>
    new Map(
      app.db
        .select({
          week: sql<number>`cast((strftime('%s', ${table.createdAt}) - strftime('%s', ${from})) / 604800 as integer)`,
          total: sql<number>`count(*)`,
        })
        .from(table)
        .where(
          and(eq(table.ownerId, app.ownerId), gte(table.createdAt, from), lt(table.createdAt, until), kept),
        )
        .groupBy(sql`1`)
        .all()
        .map((row) => [row.week, row.total]),
    );
  // Trashed records are left out. An archived essay was still started that week.
  const notes = byWeek(note, and(isNull(note.trashedAt)));
  const essays = byWeek(essay, and(isNull(essay.trashedAt)));
  return Array.from({ length: ACTIVITY_WEEKS }, (_, week) => ({
    start: new Date(since.getTime() + week * WEEK_MS).toISOString(),
    notes: notes.get(week) ?? 0,
    essays: essays.get(week) ?? 0,
  }));
}

/** Seven weeks before the start of this UTC week, for a request that names no start. */
function defaultStart(now: Date): Date {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7) - (ACTIVITY_WEEKS - 1) * 7);
  return start;
}

/** A full moment with its offset, as the page sends it. Anything else falls back to UTC weeks. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const readStart = (value: string | null): Date | null => {
  if (!value || !MOMENT.test(value)) return null;
  const at = new Date(value);
  const year = at.getUTCFullYear();
  return Number.isNaN(at.getTime()) || year < 1970 || year > 9000 ? null : at;
};

/**
 * Everything Home shows. Each part is a count, a short list with a limit or one grouped range, so the work stays the same
 * size however many books, Notes and essays there are. Only titles and names leave this function, never written text.
 */
export function getHomeSummary(app: App, since: string | null): HomeSummary {
  const owned = <Table extends typeof book | typeof note | typeof essay | typeof specimen>(table: Table) =>
    eq(table.ownerId, app.ownerId);
  const active = and(owned(essay), isNull(essay.trashedAt), isNull(essay.archivedAt));
  const total = (rows: { total: number } | undefined) => rows?.total ?? 0;
  const tally = {
    books: total(
      app.db
        .select({ total: sql<number>`count(*)` })
        .from(book)
        .where(and(owned(book), isNull(book.hiddenAt)))
        .get(),
    ),
    notes: total(
      app.db
        .select({ total: sql<number>`count(*)` })
        .from(note)
        .where(and(owned(note), isNull(note.trashedAt)))
        .get(),
    ),
    essays: total(
      app.db
        .select({ total: sql<number>`count(*)` })
        .from(essay)
        .where(active)
        .get(),
    ),
    fauna: total(
      app.db
        .select({ total: sql<number>`count(*)` })
        .from(specimen)
        .where(and(owned(specimen), eq(specimen.kind, "fauna")))
        .get(),
    ),
  };
  const waiting = total(
    app.db
      .select({ total: sql<number>`count(*)` })
      .from(creature)
      .innerJoin(essay, eq(essay.id, creature.essayId))
      // The same drafts the Field Journal lists as waiting.
      .where(
        and(eq(creature.ownerId, app.ownerId), isNull(creature.unlockedAt), active, eq(essay.state, "draft")),
      )
      .get(),
  );

  const recent = app.db
    .select({ id: essay.id, title: essay.title, wordCount: essay.wordCount, modifiedAt: essay.modifiedAt })
    .from(essay)
    .where(active)
    .orderBy(desc(essay.modifiedAt), desc(essay.id))
    .limit(1)
    .get();
  const firstBook = recent
    ? app.db
        .select({ bookId: essayBook.bookId })
        .from(essayBook)
        .where(eq(essayBook.essayId, recent.id))
        .orderBy(asc(essayBook.addedAt), asc(essayBook.bookId))
        .limit(1)
        .get()
    : undefined;

  const newest = app.db
    .select({
      id: specimen.id,
      kind: specimen.kind,
      name: specimen.name,
      nickname: specimen.nickname,
      tier: specimen.tier,
      foundAt: specimen.foundAt,
      bookId: specimen.bookId,
      bookTitle: book.title,
      recipe: specimen.recipe,
    })
    .from(specimen)
    // A book the reader hid keeps its name off Home, as it does everywhere else.
    .leftJoin(book, and(eq(book.id, specimen.bookId), isNull(book.hiddenAt)))
    .where(owned(specimen))
    .orderBy(desc(specimen.foundAt), desc(specimen.id))
    .limit(1)
    .get();

  return {
    counts: tally,
    latest: recent
      ? {
          ...recent,
          world: firstBook ? (worldsOf(app, inArray(book.id, [firstBook.bookId]), 1)[0] ?? null) : null,
        }
      : null,
    worlds: worldsOf(app, undefined, RECENT_WORLDS),
    journal: {
      fauna: tally.fauna,
      waiting,
      newest: newest
        ? {
            id: newest.id,
            kind: newest.kind,
            name: newest.name,
            nickname: newest.nickname,
            tier: newest.tier,
            foundAt: newest.foundAt,
            book:
              newest.bookId && newest.bookTitle !== null
                ? { id: newest.bookId, title: newest.bookTitle }
                : null,
            recipe: readSpecimen(newest.recipe),
          }
        : null,
    },
    weeks: weeksFrom(app, readStart(since) ?? defaultStart(app.clock.now())),
  };
}

export const homeRoutes = [
  route("GET /home", {}, ({ app, query }) => getHomeSummary(app, query.get("since"))),
];
