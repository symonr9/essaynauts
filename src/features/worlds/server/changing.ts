import "server-only";
import { and, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { present, readAnswers } from "@/features/answers/server/settings";
import { isDynamic } from "@/features/answers/shared/answers";
import { getSettings } from "@/features/settings/server/settings";
import type { Db } from "@/server/db/library";
import { book, creature, essay, essayBook, planet, planetEvent, specimen } from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import { faunaDesign, isPicture } from "../shared/drawn";
import { isEvolution } from "../shared/evolution";
import { friendLine } from "../shared/friend-line";
import type { FormPath } from "../shared/menagerie/forms";
import { type MotifKey, motifOf } from "../shared/motifs";
import { type SpecimenRecipe, withDesign } from "../shared/specimens";
import { EVOLUTION_SYSTEM, FAUNA_SHAPE, FRIENDS_SHAPE, FRIENDS_SYSTEM } from "./design-prompts";
import { designLine, hasColors, type Waiting, withPower } from "./designs";
import { evolveBuiltIn, evolvingFauna, finishForm, readEvolving, stopEvolving } from "./forms";
import { readPlanet, readSpecimen, sourcesOf, themesOf } from "./settle";

/*
 * What a model does for life on planets: it draws the next form of a creature that it drew before, and writes the line
 * for a new friendship. It is told species, designs, the kind of place and what happened. It is never told a nickname,
 * an observation, a title or anything the reader wrote.
 */

type Tx = App["db"] | Db;
type Row = typeof specimen.$inferSelect;

const isWorkShown = (app: App, tx: Db, bookId: string): boolean =>
  !!tx
    .select({ id: book.id })
    .from(book)
    .where(and(eq(book.id, bookId), eq(book.ownerId, app.ownerId), isNull(book.hiddenAt)))
    .get();
const hasHiddenWork = (tx: Db, id: string): boolean =>
  !!tx
    .select({ id: book.id })
    .from(creature)
    .innerJoin(essayBook, eq(essayBook.essayId, creature.essayId))
    .innerJoin(book, eq(book.id, essayBook.bookId))
    .where(and(eq(creature.id, id), isNotNull(book.hiddenAt)))
    .limit(1)
    .get();
/** Whether what a design would grow from is still here: an essay that is not in Trash, or a work that is not hidden. */
export function hasSource(
  app: App,
  tx: Db,
  { id, kind, bookId }: Pick<typeof specimen.$inferSelect, "id" | "kind" | "bookId">,
): boolean {
  if (kind === "fauna")
    return !!tx
      .select({ id: essay.id })
      .from(creature)
      .innerJoin(essay, eq(essay.id, creature.essayId))
      .where(and(eq(creature.id, id), eq(essay.ownerId, app.ownerId), isNull(essay.trashedAt)))
      .get();
  // Flora from Notes about no work can still tell what they dwell on.
  return bookId === null ? themesOf(tx, id).length > 0 : isWorkShown(app, tx, bookId);
}

/** Whether a model can help soon. A line that is paused, full or failing would leave a creature waiting. */
function isOn(app: App): boolean {
  if (!isDynamic(present(readAnswers(app)))) return false;
  const { hold } = designLine(app);
  return hold === null || hold.why === "busy";
}

/** The writer chose a preset for this creature, so nothing about it is sent. */
const isPresetChosen = (tx: Db, { id, kind }: Row): boolean =>
  kind === "fauna" &&
  tx.select({ preset: creature.preset }).from(creature).where(eq(creature.id, id)).get()?.preset !== false;
/**
 * Whether a model may be told about a find, to draw its next form or to write about it. It has to have drawn this find
 * itself, so nothing goes out about a preset, and what the find came from must not be hidden or in Trash.
 */
const mayTell = (app: App, tx: Db, row: Row): boolean =>
  !row.forming &&
  readSpecimen(row)?.drawn !== undefined &&
  !isPresetChosen(tx, row) &&
  hasSource(app, tx, row) &&
  // A creature's essay can be about works that were hidden since.
  (row.bookId === null || isWorkShown(app, tx, row.bookId)) &&
  (row.kind === "flora" || !hasHiddenWork(tx, row.id));
export function canDrawNext(app: App, tx: Db, id: string): boolean {
  const row = tx.select().from(specimen).where(eq(specimen.id, id)).get();
  return !!row && isOn(app) && mayTell(app, tx, row);
}
/** Whether a model may write about two finds. */
export function canDrawFriends(app: App, tx: Db, ids: string[]): boolean {
  if (!isOn(app)) return false;
  return ids.every((id) => {
    const row = tx.select().from(specimen).where(eq(specimen.id, id)).get();
    return !!row && mayTell(app, tx, row);
  });
}

const waitingLines = (app: App) => and(eq(planetEvent.ownerId, app.ownerId), sql`${planetEvent.waits} = 1`);
export function changesWaiting(app: App): number {
  const total = { total: count() };
  return (
    app.db.select(total).from(specimen).where(evolvingFauna(app)).get()!.total +
    app.db.select(total).from(planetEvent).where(waitingLines(app)).get()!.total
  );
}

/** Nothing evolves while planets stand still. */
const canEvolve = (app: App): boolean => {
  const { evolves, planetLife } = getSettings(app);
  return evolves && planetLife !== "off";
};
/** What waits for a model that can no longer help is finished on this device. */
export async function settleChanges(app: App): Promise<void> {
  const isDue = (tx: Db) =>
    tx.select({ id: specimen.id }).from(specimen).where(evolvingFauna(app)).limit(1).get() ??
    tx.select({ id: planetEvent.id }).from(planetEvent).where(waitingLines(app)).limit(1).get();
  if (!isDue(app.db)) return;
  const isDynamicNow = isOn(app);
  const evolves = canEvolve(app);
  const isAlive = getSettings(app).planetLife !== "off";
  const stale = (tx: Db) =>
    tx
      .select()
      .from(specimen)
      .where(evolvingFauna(app))
      .all()
      .filter((row) => !evolves || !isDynamicNow || !readEvolving(row.evolving) || !mayTell(app, tx, row));
  if (isDynamicNow && isAlive && !stale(app.db).length) return;
  await app.write((tx) => {
    for (const row of stale(tx)) {
      const change = readEvolving(row.evolving);
      if (evolves && change && !row.forming) evolveBuiltIn(app, tx, row, change, app.timestamp());
      else stopEvolving(tx, row);
    }
    if (!isDynamicNow || !isAlive)
      tx.update(planetEvent).set({ waits: false }).where(waitingLines(app)).run();
  });
}
/** A model could not draw it, so it takes a form drawn on this device. */
export function endEvolution(app: App, tx: Db, id: string): void {
  const row = tx.select().from(specimen).where(eq(specimen.id, id)).get();
  const change = row && readEvolving(row.evolving);
  if (!change) return;
  // The reader may have decided otherwise while the model was asked.
  if (canEvolve(app) && !row.held && !row.forming) evolveBuiltIn(app, tx, row, change, app.timestamp());
  else stopEvolving(tx, row);
}
/** The line that is there stays. */
export const endFriends = (tx: Db, id: string) =>
  void tx.update(planetEvent).set({ waits: false }).where(eq(planetEvent.id, id)).run();

/** What happened, for each kind of change. */
const HAPPENED: Readonly<Record<FormPath, string>> = {
  bloom: "everything around it came into bloom",
  ember: "a thunderstorm and warm ground",
  star: "a comet passed close by",
  tide: "a very high tide",
  wind: "a great windstorm",
  frost: "the first hard frost and northern lights",
  moon: "an eclipse",
  hearth: "a golden evening in good company",
};

/** The kind of place a planet is. One with a hidden work says nothing. */
function placeOf(tx: Db, planetId: string | null): string | null {
  if (!planetId || sourcesOf(tx, planetId).some(({ hiddenAt }) => hiddenAt)) return null;
  const row = tx.select().from(planet).where(eq(planet.id, planetId)).get();
  const motif: MotifKey | undefined = readPlanet(row?.recipe ?? null)?.motif;
  return motif ? motifOf(motif).label : null;
}

export function findEvolution(app: App, tx: Tx, id?: string): Waiting | undefined {
  const db = tx as Db;
  if (!canEvolve(app)) return undefined;
  const row = db
    .select()
    .from(specimen)
    .where(and(evolvingFauna(app), id ? eq(specimen.id, id) : undefined))
    .orderBy(desc(specimen.foundAt), specimen.id)
    .all()
    .find((one) => mayTell(app, db, one));
  const change = row && readEvolving(row.evolving);
  const known = row && readSpecimen(row);
  if (!change || known?.kind !== "fauna" || !known.drawn) return undefined;
  const { name, about, power, size, personality, moves, eats, colors, parts, eyes } = known.drawn;
  const design = { name, about, power, size, personality, moves, eats, colors, parts, eyes };
  return {
    kind: "evolution",
    id: row.id,
    since: row.evolving!,
    system: EVOLUTION_SYSTEM,
    schema: FAUNA_SHAPE,
    input: (taken) => ({
      creature: design,
      form: row.form >= 2 ? "third" : "second",
      happened: HAPPENED[change.path],
      place: placeOf(db, row.planetId),
      rarity: known.tier,
      size: known.size,
      taken,
    }),
    taken: () => [design.name],
    read: (reply) => {
      const { data } = faunaDesign.safeParse(reply);
      const drawn = data && withPower(known, data);
      if (!drawn || !hasColors(drawn.parts, drawn.colors) || !isPicture(drawn)) return null;
      const next = withDesign(known, drawn);
      if (next.kind !== "fauna" || !isEvolution(known, next)) return null;
      return { name: drawn.name, keep: (now) => finishForm(app, now, row, change, next, app.timestamp()) };
    },
  };
}

/** A find as the model that drew it knows it. */
const introduceTo = ({ kind, drawn }: SpecimenRecipe) =>
  drawn && {
    kind: kind === "fauna" ? "creature" : "plant",
    name: drawn.name,
    about: drawn.about,
    personality: "personality" in drawn ? drawn.personality : null,
  };

const one = alias(specimen, "one");
const other = alias(specimen, "other");
/** Friendships told lately, so a model does not write the same scene again. */
const RECENT_LINES = 6;

export function findFriends(app: App, tx: Tx, id?: string): Waiting | undefined {
  const db = tx as Db;
  if (getSettings(app).planetLife === "off") return undefined;
  const found = db
    .select({ event: planetEvent, a: one, b: other })
    .from(planetEvent)
    .innerJoin(one, eq(one.id, planetEvent.oneId))
    .innerJoin(other, eq(other.id, planetEvent.otherId))
    .where(and(waitingLines(app), id ? eq(planetEvent.id, id) : undefined))
    .orderBy(desc(planetEvent.at), planetEvent.id)
    .get();
  if (!found) return undefined;
  const { event } = found;
  const [a, b] = [found.a, found.b].map((row) => ({ row, recipe: readSpecimen(row) })) as [
    { row: Row; recipe: SpecimenRecipe | null },
    { row: Row; recipe: SpecimenRecipe | null },
  ];
  const maySend = [a, b].every(({ row, recipe }) => recipe && mayTell(app, db, row));
  return {
    kind: "friends",
    id: event.id,
    // A line about how one of them looked before must not be kept once it looks different.
    since: [event.at, a.row.signature, b.row.signature].join(" "),
    system: FRIENDS_SYSTEM,
    schema: FRIENDS_SHAPE,
    // Without an input it is never sent, and the line that is there stays.
    input: maySend
      ? (taken) => ({
          a: introduceTo(a.recipe!),
          b: introduceTo(b.recipe!),
          place: placeOf(db, event.planetId),
          taken,
        })
      : null,
    taken: () =>
      app.db
        .select({ line: planetEvent.line, a: one, b: other })
        .from(planetEvent)
        .innerJoin(one, eq(one.id, planetEvent.oneId))
        .innerJoin(other, eq(other.id, planetEvent.otherId))
        .where(
          and(
            eq(planetEvent.ownerId, app.ownerId),
            sql`${planetEvent.big} = 1`,
            eq(planetEvent.kind, "friends"),
          ),
        )
        .orderBy(desc(planetEvent.at))
        .limit(RECENT_LINES)
        .all()
        .filter(({ line }) => friendLine.safeParse({ line }).success)
        // A line can tell what two finds are like, so it stays here once either may not be told about.
        .filter((told) => mayTell(app, db, told.a) && mayTell(app, db, told.b))
        .map(({ line }) => line),
    read: (reply) => {
      const { data } = friendLine.safeParse(reply);
      if (!data) return null;
      return {
        name: data.line,
        keep: (now) => {
          now
            .update(planetEvent)
            .set({ line: data.line, waits: false })
            .where(eq(planetEvent.id, event.id))
            .run();
          return true;
        },
      };
    },
  };
}
