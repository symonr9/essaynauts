import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { contains } from "@/server/db/query";
import type { Db } from "@/server/db/library";
import { book, essay, note, wonder } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import type { JournalFilter } from "../shared/worlds";
import { type Drawn, makeWonder, type Wonder, type WonderKind, wonderRecipe } from "../shared/wonders";

/** Look this many times for a name the reader does not have yet. After that a name may repeat. */
const TRIES = 24;

function draw(app: App, tx: Db, kind: WonderKind, id: string): Drawn {
  let drawn = makeWonder(kind, id, 0);
  for (let attempt = 1; attempt < TRIES; attempt++) {
    const taken = tx
      .select({ id: wonder.id })
      .from(wonder)
      .where(and(eq(wonder.ownerId, app.ownerId), eq(wonder.name, drawn.name)))
      .limit(1)
      .get();
    if (!taken) break;
    drawn = makeWonder(kind, id, attempt);
  }
  return drawn;
}

type Origin = Pick<typeof wonder.$inferInsert, "bookId" | "otherBookId" | "reflectionId" | "essayId">;

function keep(app: App, tx: Db, kind: WonderKind, origin: Origin) {
  const id = randomUUID();
  const { name, recipe } = draw(app, tx, kind, id);
  tx.insert(wonder)
    .values({
      ...origin,
      id,
      ownerId: app.ownerId,
      kind,
      name,
      recipe: JSON.stringify(recipe),
      foundAt: app.timestamp(),
    })
    .onConflictDoNothing()
    .run();
}

/** The first saved reflection that rests on a book's Quote finds that book's artifact. Each book has one. */
export function findArtifacts(app: App, tx: Db, reflectionId: string, noteIds: string[]): void {
  if (!noteIds.length) return;
  const quoted = tx
    .selectDistinct({ bookId: note.bookId })
    .from(note)
    .where(
      and(
        eq(note.ownerId, app.ownerId),
        inArray(note.id, [...new Set(noteIds)]),
        eq(note.kind, "quote"),
        isNotNull(note.bookId),
      ),
    )
    .all();
  for (const { bookId } of quoted) {
    const has = tx
      .select({ id: wonder.id })
      .from(wonder)
      .where(and(eq(wonder.kind, "artifact"), eq(wonder.bookId, bookId!)))
      .get();
    if (!has) keep(app, tx, "artifact", { bookId: bookId!, reflectionId });
  }
}

/**
 * Completing an essay about two or more books finds one celestial event, for the first pair that has none yet. An essay
 * finds one event at most, so linking fifty books does not fill the journal.
 */
export function findEvent(app: App, tx: Db, essayId: string, linked: string[]): void {
  const books = [...new Set(linked)];
  if (books.length < 2) return;
  if (tx.select({ id: wonder.id }).from(wonder).where(eq(wonder.essayId, essayId)).get()) return;
  const known = new Set(
    tx
      .select({ one: wonder.bookId, two: wonder.otherBookId })
      .from(wonder)
      .where(and(eq(wonder.kind, "celestial"), inArray(wonder.bookId, books)))
      .all()
      .map(({ one, two }) => `${one} ${two}`),
  );
  for (const [at, first] of books.entries()) {
    for (const second of books.slice(at + 1)) {
      const [bookId, otherBookId] = [first, second].sort() as [string, string];
      if (known.has(`${bookId} ${otherBookId}`)) continue;
      keep(app, tx, "celestial", { bookId, otherBookId, essayId });
      return;
    }
  }
}

const other = alias(book, "other_book");
const shownTitle = (from: typeof book | typeof other) =>
  sql<string | null>`case when ${from.hiddenAt} is null then ${from.title} end`;

const select = (app: App) =>
  app.db
    .select({
      id: wonder.id,
      kind: wonder.kind,
      name: wonder.name,
      foundAt: wonder.foundAt,
      recipe: wonder.recipe,
      bookId: wonder.bookId,
      title: shownTitle(book),
      otherId: wonder.otherBookId,
      otherTitle: shownTitle(other),
      essayId: wonder.essayId,
      essayTitle: sql<string | null>`case when ${essay.trashedAt} is null then ${essay.title} end`,
      favorite: wonder.favorite,
      seenAt: wonder.seenAt,
    })
    .from(wonder)
    .innerJoin(book, eq(book.id, wonder.bookId))
    .leftJoin(other, eq(other.id, wonder.otherBookId))
    .leftJoin(essay, eq(essay.id, wonder.essayId));

type Row = NonNullable<ReturnType<ReturnType<typeof select>["get"]>>;

function readRecipe(stored: string) {
  try {
    return wonderRecipe.safeParse(JSON.parse(stored)).data ?? null;
  } catch {
    return null;
  }
}

function present(row: Row): Wonder {
  const { id, kind, name, foundAt, bookId, title, otherId, otherTitle, essayId, essayTitle } = row;
  const named = (of: string, as: string | null) =>
    as === null ? { book: null, inHidden: true } : { book: { id: of, title: as } };
  return {
    id,
    kind,
    name,
    foundAt,
    recipe: readRecipe(row.recipe),
    books: [named(bookId, title), ...(otherId ? [named(otherId, otherTitle)] : [])],
    essay: essayId && essayTitle !== null ? { id: essayId, title: essayTitle } : null,
    isFavorite: row.favorite,
    isNew: row.seenAt === null,
  };
}

export const eventOf = (app: App, essayId: string): Wonder | null => {
  const row = select(app)
    .where(and(eq(wonder.essayId, essayId), eq(wonder.ownerId, app.ownerId)))
    .get();
  return row ? present(row) : null;
};

/** Artifacts and events for the end of the Field Journal, a spread at a time. */
export function wondersFor(app: App, query: JournalFilter) {
  const down = query.down ?? query.sort === "found";
  const by = {
    found: sql`${wonder.foundAt}`,
    name: sql`fold(${wonder.name})`,
    book: sql`fold(coalesce(${shownTitle(book)}, ''))`,
  }[query.sort];
  const matching = and(
    eq(wonder.ownerId, app.ownerId),
    // Every one belongs to a book, so "none" finds nothing.
    query.bookId ? or(eq(wonder.bookId, query.bookId), eq(wonder.otherBookId, query.bookId)) : undefined,
    query.since ? gte(wonder.foundAt, query.since) : undefined,
    query.until ? lt(wonder.foundAt, query.until) : undefined,
    query.favorite ? eq(wonder.favorite, true) : undefined,
    query.search
      ? or(
          contains(wonder.name, query.search),
          contains(sql`coalesce(${shownTitle(book)}, '')`, query.search),
          contains(sql`coalesce(${shownTitle(other)}, '')`, query.search),
        )
      : undefined,
  );
  // They have no rarity and nothing is written about them, so a choice about either leaves them out.
  const isLeftOut = query.tier !== null || query.unwritten;
  return {
    count: () =>
      isLeftOut
        ? 0
        : app.db
            .select({ total: sql<number>`count(*)` })
            .from(wonder)
            .innerJoin(book, eq(book.id, wonder.bookId))
            .leftJoin(other, eq(other.id, wonder.otherBookId))
            .where(matching)
            .get()!.total,
    list: (limit: number, offset: number) =>
      isLeftOut
        ? []
        : select(app)
            .where(matching)
            .orderBy(down ? desc(by) : asc(by), down ? desc(wonder.id) : asc(wonder.id))
            .limit(limit)
            .offset(offset)
            .all()
            .map(present),
  };
}
