import "server-only";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { getSettings } from "@/features/settings/server/settings";
import { book, planet, planetSource, specimen } from "@/server/db/schema";
import { checked } from "@/server/db/query";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { most, stageByResidents, stageByTime } from "../shared/growth";
import { MOST_MOVES, type placeInput, type Placed, type Suggestions } from "../shared/planets";
import { isOpen, motifsOf, planetName, residentsOf } from "./planets";
import { readMotif, readPlanet } from "./settle";
import { listed } from "./worlds";

/** Whether an earlier Undo no longer fits what is there. */
const moved = () =>
  new AppError("moved_since", 409, "One of these has moved since, so nothing was changed. Reload the page.");

/**
 * Move finds onto planets, between them or off them, all at once or not at all. The reply holds the moves that put
 * everything back.
 */
export async function placeFinds(app: App, { moves }: z.output<typeof placeInput>): Promise<Placed> {
  return app.write(
    (tx) => {
      const now = app.timestamp();
      const { planetCapacity: capacity } = getSettings(app);
      const ids = moves.map(({ id }) => id);
      const finds = new Map(
        tx
          .select({ id: specimen.id, planetId: specimen.planetId, placedAt: specimen.placedAt })
          .from(specimen)
          .where(and(checked(specimen.ownerId, app.ownerId), inArray(specimen.id, ids)))
          .all()
          .map((row) => [row.id, row]),
      );
      if (finds.size !== ids.length) throw notFound("find");
      for (const { id, from } of moves)
        if (from !== undefined && finds.get(id)!.planetId !== from) throw moved();
      const targets = [...new Set(moves.flatMap(({ to }) => to ?? []))];
      const planets = tx
        .select()
        .from(planet)
        .where(and(isOpen(app), inArray(planet.id, targets)))
        .all();
      if (planets.length !== targets.length) throw notFound("planet");
      const living = (planetId: string) =>
        tx.select({ total: count() }).from(specimen).where(eq(specimen.planetId, planetId)).get()!.total;
      const before = new Map(targets.map((id) => [id, living(id)]));
      const leaving = [...new Set([...finds.values()].flatMap(({ planetId }) => planetId ?? []))];
      const holding = new Map(leaving.map((id) => [id, living(id)]));
      const held = (id: string) => holding.get(id)!;
      const undo: Placed["undo"] = [];
      for (const { id, to, placedAt } of moves) {
        const was = finds.get(id)!;
        // Staying where it is changes nothing, so it does not count as the newest there.
        if (was.planetId === to) continue;
        undo.push({
          ...{ id, to: was.planetId, from: to, placedAt: was.placedAt },
          ...(was.planetId && { held: held(was.planetId) }),
        });
        const since = placedAt && placedAt < now ? placedAt : now;
        tx.update(specimen)
          .set({ planetId: to, placedAt: to === null ? null : since })
          .where(eq(specimen.id, id))
          .run();
      }
      for (const row of planets) {
        const residents = living(row.id);
        // A planet that already holds more than the limit keeps everyone and takes nobody new.
        // An Undo can bring it back to what it held before the move, which may be over a limit that was lowered.
        const had = Math.max(
          before.get(row.id)!,
          ...moves.map((one) => (one.to === row.id && one.held) || 0),
        );
        if (residents > capacity && residents > had) {
          const room = capacity - before.get(row.id)!;
          throw new AppError(
            "planet_full",
            409,
            room > 0
              ? `That planet only has room for ${room} more. Choose fewer, or another planet.`
              : "That planet is full. Move someone out first, or choose another planet.",
          );
        }
        const stage = most(
          row.stage,
          stageByTime(row.growsFrom, app.clock.now()),
          stageByResidents(residents, capacity),
        );
        if (stage !== row.stage) tx.update(planet).set({ stage }).where(eq(planet.id, row.id)).run();
      }
      return { undo };
    },
    { isSearched: false },
  );
}

/** Planets that can be suggested. More than this and the ones with the most room come first. */
const PLANETS = 2000;

/** A planet for each find that has none, by the works and places they share. Nothing moves until the reader says so. */
export function suggestPlaces(app: App): Suggestions {
  const { planetCapacity: capacity } = getSettings(app);
  const homeless = and(eq(specimen.ownerId, app.ownerId), isNull(specimen.planetId));
  const finds = app.db
    .select({
      id: specimen.id,
      bookId: specimen.bookId,
      recipe: specimen.recipe,
      signature: specimen.signature,
    })
    .from(specimen)
    .where(homeless)
    .orderBy(desc(specimen.foundAt), desc(specimen.id))
    .limit(MOST_MOVES)
    .all();
  const planets = app.db
    .select({
      id: planet.id,
      name: planetName,
      recipe: planet.recipe,
      influence: planet.influence,
      residents: residentsOf,
    })
    .from(planet)
    .where(isOpen(app))
    .orderBy(sql`${residentsOf}`, desc(planet.createdAt), desc(planet.id))
    .limit(PLANETS)
    .all()
    .flatMap(({ recipe, influence, residents, ...row }) =>
      residents < capacity
        ? {
            ...row,
            room: capacity - residents,
            left: capacity - residents,
            motifs: [readPlanet(recipe)?.motif, readMotif(influence)],
          }
        : [],
    );
  const books = [...new Set(finds.flatMap(({ bookId }) => bookId ?? []))];
  const led = new Set(
    app.db
      .select()
      .from(planetSource)
      .innerJoin(book, eq(book.id, planetSource.bookId))
      .where(and(eq(book.ownerId, app.ownerId), inArray(planetSource.bookId, books)))
      .all()
      .map(({ planet_source: { planetId, bookId } }) => `${planetId} ${bookId}`),
  );
  const chosen = new Map<string, string>();
  for (const find of finds) {
    const motifs = motifsOf(find);
    let best: { score: number; planet: (typeof planets)[number] } | null = null;
    for (const one of planets) {
      if (!one.left) continue;
      const score =
        (find.bookId && led.has(`${one.id} ${find.bookId}`) ? 4 : 0) +
        (motifs[0] === one.motifs[0]
          ? 2
          : motifs.some((motif) => one.motifs.includes(motif as never))
            ? 1
            : 0) +
        // Between two that suit it as well, the emptier one.
        one.left / (capacity + 1);
      if (!best || score > best.score) best = { score, planet: one };
    }
    if (!best) break;
    best.planet.left--;
    chosen.set(find.id, best.planet.id);
  }
  const shown = new Map(listed(app, [...chosen.keys()]).map((find) => [find.id, find]));
  const { total } = app.db.select({ total: count() }).from(specimen).where(homeless).get()!;
  return {
    moves: [...chosen].flatMap(([id, planetId]) => {
      const find = shown.get(id);
      return find ? { find, planetId } : [];
    }),
    planets: planets.map(({ id, name, room }) => ({ id, name, room })),
    left: total - chosen.size,
  };
}
