import "server-only";
import { and, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { listBooks } from "@/features/library/server/books";
import { planetsBy } from "@/features/worlds/server/planets";
import { artOf, listed } from "@/features/worlds/server/worlds";
import { book, creature, essay, note, specimen } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import { route } from "@/server/http/api";
import { ACTIVITY_WEEKS, type HomeSummary, type HomeWeek, WEEK_MS } from "../shared/summary";

/** Home shows this many of the newest planets, and as many finds, however large the library is. */
const NEWEST = 4;
/** And this many works in progress. The library lists the rest. */
const READING_NOW = 4;

function readingNow(app: App): HomeSummary["reading"] {
  const { total, books } = listBooks(app, {
    search: "",
    status: "reading",
    tagId: null,
    sort: "recent",
    hidden: false,
    after: null,
    limit: READING_NOW,
  });
  return {
    total,
    books: books.map(({ id, title, author, medium, form, cover, coverCrop }) => ({
      id,
      title,
      author,
      medium,
      form,
      cover,
      coverCrop,
    })),
  };
}

/**
 * Count Notes and essays between the week boundaries. The page names them on its own calendar, so a week that
 * crosses a clock change is still Monday to Monday there.
 */
function weeksBetween(app: App, bounds: Date[]): HomeWeek[] {
  const edges = bounds.map((bound) => bound.toISOString());
  // Stored moments are UTC ISO strings, so text comparison orders them and the range stays on the owner's rows.
  const week = (table: typeof note | typeof essay) =>
    sql<number>`case ${sql.join(
      edges.slice(1, -1).map((edge, index) => sql`when ${table.createdAt} < ${edge} then ${index}`),
      sql` `,
    )} else ${ACTIVITY_WEEKS - 1} end`;
  const byWeek = (table: typeof note | typeof essay, kept: ReturnType<typeof and>) =>
    new Map(
      app.db
        .select({ week: week(table), total: sql<number>`count(*)` })
        .from(table)
        .where(
          and(
            eq(table.ownerId, app.ownerId),
            gte(table.createdAt, edges[0]!),
            lt(table.createdAt, edges.at(-1)!),
            kept,
          ),
        )
        .groupBy(sql`1`)
        .all()
        .map((row) => [row.week, row.total]),
    );
  // Trashed records are left out. An archived essay was still started that week.
  const notes = byWeek(note, and(isNull(note.trashedAt)));
  const essays = byWeek(essay, and(isNull(essay.trashedAt)));
  return Array.from({ length: ACTIVITY_WEEKS }, (_, index) => ({
    start: edges[index]!,
    notes: notes.get(index) ?? 0,
    essays: essays.get(index) ?? 0,
  }));
}

/** Week boundaries seven days apart from one start, for a request that names only a start. */
const stepsFrom = (start: Date) =>
  Array.from({ length: ACTIVITY_WEEKS + 1 }, (_, index) => new Date(start.getTime() + index * WEEK_MS));

/** Seven weeks before the start of this UTC week, for a request that names no start. */
function defaultStart(now: Date): Date {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7) - (ACTIVITY_WEEKS - 1) * 7);
  return start;
}

/** A full moment with its offset, as the page sends it. Anything else falls back to UTC weeks. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const readMoment = (value: string | null): Date | null => {
  if (!value || !MOMENT.test(value)) return null;
  const at = new Date(value);
  const year = at.getUTCFullYear();
  return Number.isNaN(at.getTime()) || year < 1970 || year > 9000 ? null : at;
};

/** A clock change moves a local Monday by at most a couple of hours. */
const SLACK_MS = 3 * 60 * 60 * 1000;
/** Nine boundaries for eight weeks, in order, each about a week after the last. */
function readBounds(value: string | null): Date[] | null {
  const parts = value?.split(",") ?? [];
  if (parts.length !== ACTIVITY_WEEKS + 1) return null;
  const bounds = parts.map(readMoment);
  for (const [index, bound] of bounds.entries()) {
    if (!bound) return null;
    const gap = index ? bound.getTime() - bounds[index - 1]!.getTime() : WEEK_MS;
    if (Math.abs(gap - WEEK_MS) > SLACK_MS) return null;
  }
  return bounds as Date[];
}

/**
 * Everything Home shows. Each part is a count, a short list with a limit or one grouped range, so the work stays the same
 * size however many books, Notes and essays there are. Only titles and names leave this function, never written text.
 */
export function getHomeSummary(app: App, since: string | null, bounds: Date[] | null = null): HomeSummary {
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
  const art = recent && artOf(app, [recent.id]).get(recent.id);
  const newest = app.db
    .select({ id: specimen.id })
    .from(specimen)
    .where(owned(specimen))
    .orderBy(desc(specimen.foundAt), desc(specimen.id))
    .limit(NEWEST)
    .all()
    .map(({ id }) => id);
  const finds = new Map(listed(app, newest).map((find) => [find.id, find]));

  return {
    counts: tally,
    latest: recent
      ? { ...recent, creature: art?.creature?.found ?? null, planet: art?.planet ?? null }
      : null,
    reading: readingNow(app),
    planets: planetsBy(app, undefined, NEWEST),
    journal: {
      fauna: tally.fauna,
      waiting,
      newest: newest.flatMap((id) => finds.get(id) ?? []),
    },
    weeks: weeksBetween(app, bounds ?? stepsFrom(readMoment(since) ?? defaultStart(app.clock.now()))),
  };
}

export const homeRoutes = [
  route("GET /home", {}, ({ app, query }) =>
    getHomeSummary(app, query.get("since"), readBounds(query.get("weeks"))),
  ),
];
