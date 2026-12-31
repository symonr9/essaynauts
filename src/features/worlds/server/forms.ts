import "server-only";
import { and, asc, desc, eq, isNotNull, or, sql } from "drizzle-orm";
import type { Db } from "@/server/db/library";
import { bond, planetEvent, specimen, specimenForm } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { evolved } from "../shared/evolution";
import { evolving, type Evolving, partsOf } from "../shared/planet-life";
import { type FormEntry, nameOf } from "../shared/worlds";
import { CHANGING, EVOLVED } from "../shared/log-words";
import { random } from "../shared/random";
import type { FaunaRecipe } from "../shared/specimens";
import { firstForm, readSpecimen, settleForm } from "./settle";

/* The forms of a creature: how it gets the next one, and which one the reader wants to see. */

type Row = typeof specimen.$inferSelect;
/** Names and looks tried before a change is given up. */
const TRIES = 40;

export function readEvolving(stored: string | null): Evolving | null {
  try {
    return evolving.safeParse(JSON.parse(stored ?? "null")).data ?? null;
  } catch {
    return null;
  }
}

/** Save its next form and tell its planet's log. False when the look or the name is taken. */
export function finishForm(app: App, tx: Db, row: Row, change: Evolving, recipe: FaunaRecipe, at: string) {
  const form = settleForm(app, tx, row, recipe, change.why, at);
  if (form === null) return false;
  const told = {
    kind: "evolved",
    big: true,
    form,
    at,
    line: random(change.seed, "evolved").pick(EVOLVED).replace("{why}", change.why),
  };
  const { changes } = tx.update(planetEvent).set(told).where(eq(planetEvent.id, change.event)).run();
  // The line that waited goes with a friend that was deleted meanwhile.
  if (!changes && row.planetId)
    tx.insert(planetEvent)
      .values({ ...told, id: change.event, ownerId: app.ownerId, planetId: row.planetId, oneId: row.id })
      .run();
  app.audit(tx, "fauna.evolve", row.id);
  return true;
}

/** Draw its next form on this device. */
export function evolveBuiltIn(app: App, tx: Db, row: Row, change: Evolving, at: string): boolean {
  const now = readSpecimen(row);
  const first = firstForm(tx, row);
  if (now?.kind === "fauna" && first?.kind === "fauna") {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const { recipe } = evolved(now, first, change.path, change.seed, attempt);
      if (finishForm(app, tx, row, change, recipe, at)) return true;
    }
  }
  stopEvolving(tx, row);
  return false;
}

/** It stays as it is, and its log says nothing about it. */
export function stopEvolving(tx: Db, row: Pick<Row, "id" | "evolving">): void {
  const change = readEvolving(row.evolving);
  tx.update(specimen).set({ evolving: null }).where(eq(specimen.id, row.id)).run();
  if (change)
    tx.delete(planetEvent)
      .where(and(eq(planetEvent.id, change.event), eq(planetEvent.kind, "changing")))
      .run();
}

/** Written out, because SQLite uses the small index only for a condition it can see. */
const isEvolving = isNotNull(specimen.evolving);
export const evolvingFauna = (app: App) => and(eq(specimen.ownerId, app.ownerId), isEvolving);

/** The line that stands in the log until its next form is ready. */
export const changingLine = (seed: string): string => random(seed, "changing").pick(CHANGING);

/** Every form of a creature, first to last. One that never evolved has none. */
export function formsOf(app: App, id: string): FormEntry[] {
  return app.db
    .select({ form: specimenForm, by: planetEvent.otherId })
    .from(specimenForm)
    .leftJoin(planetEvent, and(eq(planetEvent.oneId, id), eq(planetEvent.form, specimenForm.number)))
    .where(and(eq(specimenForm.specimenId, id), eq(specimenForm.ownerId, app.ownerId)))
    .orderBy(asc(specimenForm.number))
    .all()
    .map(({ form, by }) => {
      const friend = by ? app.db.select().from(specimen).where(eq(specimen.id, by)).get() : undefined;
      return {
        number: form.number,
        name: form.name,
        at: form.at,
        recipe: readSpecimen(form),
        why: form.reason
          ? partsOf(`Evolved ${form.reason}.`, {
              b: friend ? nameOf(friend) : "a friend",
            }).join("")
          : "",
      };
    });
}

const mine = (app: App, id: string) => and(eq(specimen.id, id), eq(specimen.ownerId, app.ownerId));
function find(app: App, tx: Db, id: string): Row {
  const row = tx.select().from(specimen).where(mine(app, id)).get();
  if (row?.kind !== "fauna") throw notFound("creature");
  return row;
}

/** Show one of its forms. An earlier one is held, so it does not evolve away from what the reader chose. */
export async function chooseForm(app: App, id: string, number: number): Promise<{ held: boolean }> {
  return app.write((tx) => {
    const row = find(app, tx, id);
    if (row.form === number) return { held: row.held };
    if (row.forming)
      throw new AppError("still_forming", 409, "Its new design isn’t ready yet. Try again in a moment.");
    const forms = tx
      .select()
      .from(specimenForm)
      .where(eq(specimenForm.specimenId, id))
      .orderBy(desc(specimenForm.number))
      .all();
    const form = forms.find((one) => one.number === number);
    if (!form) throw notFound("form");
    stopEvolving(tx, row);
    const held = number < forms[0]!.number || row.held;
    const { name, signature, recipe } = form;
    tx.update(specimen).set({ name, signature, recipe, form: number, held }).where(mine(app, id)).run();
    app.audit(tx, "fauna.form", id);
    return { held };
  });
}

export async function holdForm(app: App, id: string, held: boolean): Promise<{ held: boolean }> {
  return app.write(
    (tx) => {
      const row = find(app, tx, id);
      if (held) stopEvolving(tx, row);
      tx.update(specimen).set({ held }).where(mine(app, id)).run();
      app.audit(tx, held ? "fauna.hold" : "fauna.release", id);
      return { held };
    },
    { isSearched: false },
  );
}

/** An entry shows this many friends, the oldest friendship first. */
const FRIENDS = 24;
/** Who a find is friends with, wherever they live now. */
export const friendsOf = (app: App, id: string): { id: string; since: string }[] =>
  app.db
    .select({ one: bond.oneId, other: bond.otherId, since: bond.friendsAt })
    .from(bond)
    .where(and(or(eq(bond.oneId, id), eq(bond.otherId, id)), isNotNull(bond.friendsAt)))
    .orderBy(asc(bond.friendsAt), sql`${bond.oneId} || ${bond.otherId}`)
    .limit(FRIENDS)
    .all()
    .map(({ one, other, since }) => ({ id: one === id ? other : one, since: since! }));
