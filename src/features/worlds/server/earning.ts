import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import type { Medium } from "@/features/library/shared/media";
import type { Status } from "@/features/library/shared/library";
import { getSettings } from "@/features/settings/server/settings";
import type { Db } from "@/server/db/library";
import { book, earning, note, noteBook, planet, planetSource, plant } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import type { Earned } from "../shared/planets";
import { PLANETS_PER_IMPORT, youthOf } from "../shared/growth";
import { random } from "../shared/random";
import { freshSeed } from "./settle";

/*
 * What a work or a Note earns. Both run inside the write that adds them. A work or Note counts once, by its ID, so a
 * retry, a merge or a second tab never earns twice.
 */

/** Links pile up unread, so an article counts once it is started. Anything else counts from the beginning. */
const counts = (medium: Medium, status: Status) => medium !== "article" || status !== "unread";

/** Works that count toward the next planet. One the reader hid waits until it is shown again. */
const waitingWorks = (app: App, tx: Db) =>
  tx
    .select({ id: book.id })
    .from(earning)
    .innerJoin(book, eq(book.id, earning.itemId))
    .where(and(eq(earning.ownerId, app.ownerId), sql`${earning.waits} = 1`, isNull(book.hiddenAt)))
    .orderBy(asc(earning.countedAt), asc(book.id))
    .all()
    .map(({ id }) => id);

const planetsOf = (app: App) => eq(planet.ownerId, app.ownerId);

/** How many more works bring the next planet, and how many each takes. */
export function untilPlanet(app: App, tx: Db): { left: number; every: number } {
  const hasPlanet = tx.select({ id: planet.id }).from(planet).where(planetsOf(app)).limit(1).get();
  const every = hasPlanet ? getSettings(app).worksPerPlanet : 1;
  return { left: Math.max(1, every - waitingWorks(app, tx).length), every };
}

interface Counted {
  /** It counts from now on. */
  isNew: boolean;
  planetId: string | null;
}
const UNCOUNTED: Counted = { isNew: false, planetId: null };
/** What to tell the reader about one work they saved. */
export const earnedBy = (app: App, tx: Db, { isNew, planetId }: Counted): Earned => ({
  ...NOTHING,
  planets: planetId ? [planetId] : [],
  left: isNew ? untilPlanet(app, tx).left : null,
});

/** Count a work toward the next planet, and find that planet once there are enough. */
export function countWork(app: App, tx: Db, bookId: string, importId: string | null = null): Counted {
  const work = tx
    .select({ medium: book.medium, status: book.status, hiddenAt: book.hiddenAt })
    .from(book)
    .where(and(eq(book.id, bookId), eq(book.ownerId, app.ownerId)))
    .get();
  if (!work || work.hiddenAt || !counts(work.medium, work.status)) return UNCOUNTED;
  const isSpent =
    importId !== null &&
    tx.select({ total: count() }).from(planet).where(eq(planet.importId, importId)).get()!.total >=
      PLANETS_PER_IMPORT;
  const now = app.timestamp();
  const { changes } = tx
    .insert(earning)
    .values({ kind: "work", itemId: bookId, ownerId: app.ownerId, waits: !isSpent, countedAt: now })
    .onConflictDoNothing()
    .run();
  const counted = { isNew: changes > 0 && !isSpent, planetId: null };
  const works = waitingWorks(app, tx);
  // One that counted before can wait here again only when it was hidden meanwhile.
  if (!works.includes(bookId)) return counted;
  const hasPlanet = tx.select({ id: planet.id }).from(planet).where(planetsOf(app)).limit(1).get();
  if (hasPlanet && works.length < getSettings(app).worksPerPlanet) return counted;
  const id = randomUUID();
  const seed = freshSeed();
  tx.insert(planet)
    .values({
      id,
      ownerId: app.ownerId,
      seed,
      // It is named together with its design.
      name: "",
      growsFrom: now,
      moons: random(seed, "moons").int(0, 3),
      importId,
      createdAt: now,
      revealedAt: now,
    })
    .run();
  for (const one of works) tx.insert(planetSource).values({ planetId: id, bookId: one, addedAt: now }).run();
  tx.update(earning)
    .set({ waits: false, findId: id })
    .where(and(eq(earning.kind, "work"), inArray(earning.itemId, works)))
    .run();
  return { isNew: true, planetId: id };
}

export const NOTHING: Earned = { planets: [], left: null, plant: null, many: null };
type Fed = NonNullable<Earned["plant"]>;

/**
 * Let a Note feed the plant of its work, or of the Notes about no work. The first one plants a seed. Its words are not
 * kept here.
 */
export function countNote(
  app: App,
  tx: Db,
  noteId: string,
  bookId: string | null,
  importId: string | null = null,
): Fed | null {
  const now = app.timestamp();
  const counted = tx
    .insert(earning)
    .values({ kind: "note", itemId: noteId, ownerId: app.ownerId, countedAt: now })
    .onConflictDoNothing()
    .run().changes;
  if (!counted) return null;
  const same = and(
    eq(plant.ownerId, app.ownerId),
    bookId === null ? isNull(plant.bookId) : eq(plant.bookId, bookId),
  );
  const growing = tx
    .select()
    .from(plant)
    .where(and(same, isNull(plant.grownAt)))
    // After a merge a work can have two. The one that is shown grows first, the one closest to full grown.
    .orderBy(asc(sql`${plant.goal} - ${plant.notes}`), desc(plant.plantedAt), desc(plant.id))
    .limit(1)
    .get();
  if (!growing && importId !== null) {
    const isDone = tx
      .select({ id: plant.id })
      .from(plant)
      .where(and(same, isNotNull(plant.grownAt), eq(plant.importId, importId)))
      .limit(1)
      .get();
    if (isDone) return null;
  }
  const goal = growing?.goal ?? getSettings(app).notesPerPlant;
  const notes = (growing?.notes ?? 0) + 1;
  const isGrown = notes >= goal;
  const next = { notes, ...(isGrown && { grownAt: now, importId }) };
  const id = growing?.id ?? randomUUID();
  if (!growing) {
    tx.insert(plant)
      .values({ id, ownerId: app.ownerId, bookId, seed: freshSeed(), goal, plantedAt: now, ...next })
      .run();
  } else {
    // Its shape first shows now, so it is chosen again from what the Notes have dwelt on by this time.
    const takesShape = youthOf(notes, goal) === "young" && youthOf(growing.notes, goal) !== "young";
    tx.update(plant)
      .set({ ...next, ...(takesShape && !isGrown && { recipe: null }) })
      .where(eq(plant.id, id))
      .run();
  }
  tx.update(earning)
    .set({ findId: id })
    .where(and(eq(earning.kind, "note"), eq(earning.itemId, noteId)))
    .run();
  return { id, notes, goal, isGrown };
}

/** A Quote names the work it is from, and any Note can be about others. */
const isAboutShown = (tx: Db) =>
  and(
    notExists(
      tx
        .select({ id: book.id })
        .from(noteBook)
        .innerJoin(book, eq(book.id, noteBook.bookId))
        .where(and(eq(noteBook.noteId, note.id), isNotNull(book.hiddenAt))),
    ),
    notExists(
      tx
        .select({ id: book.id })
        .from(book)
        .where(and(eq(book.id, note.bookId), isNotNull(book.hiddenAt))),
    ),
  );
/** Some of the Notes that fed a plant, without those in Trash or on a hidden work. */
export const notesOf = (tx: Db, plantId: string, limit: number): { text: string; commentary: string }[] =>
  tx
    .select({ text: note.text, commentary: note.commentary })
    .from(earning)
    .innerJoin(note, eq(note.id, earning.itemId))
    .where(
      and(eq(earning.findId, plantId), eq(earning.kind, "note"), isNull(note.trashedAt), isAboutShown(tx)),
    )
    .limit(limit)
    .all();

/** Keep count of what many saves in one go bring, for one summary. */
export function tallyOf() {
  const planets: string[] = [];
  const plants = new Map<string, Fed>();
  let [works, notes] = [0, 0];
  return {
    work: (planetId: string | null) => {
      works++;
      if (planetId) planets.push(planetId);
    },
    note: (fed: Fed | null) => {
      notes++;
      if (fed) plants.set(fed.id, fed);
    },
    sum: (app: App, tx: Db): Earned => ({
      planets,
      left: works ? untilPlanet(app, tx).left : null,
      plant: null,
      many: {
        works,
        notes,
        plants: [...plants.values()].filter(({ isGrown }) => isGrown).map(({ id }) => id),
        seeds: [...plants.values()].filter(({ isGrown }) => !isGrown).length,
      },
    }),
  };
}
