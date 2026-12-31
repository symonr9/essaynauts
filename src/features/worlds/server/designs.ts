import "server-only";
import { stopEvolving } from "./forms";
import { and, asc, count, desc, eq, exists, gte, isNotNull, isNull, or, sql } from "drizzle-orm";
import { stopped } from "@/features/answers/server/providers";
import { type Consent, consentOf, readJson, withModel } from "@/features/answers/server/ask";
import { present, readAnswers, turnOf } from "@/features/answers/server/settings";
import { isDynamic } from "@/features/answers/shared/answers";
import { storedKind } from "@/features/library/shared/media";
import { getSettings } from "@/features/settings/server/settings";
import { readCandidates } from "@/features/words/server/keywords";
import type { Db } from "@/server/db/library";
import { auditEvent, book, creature, essay, planet, planetSource, specimen } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { faunaDesign, floraDesign, isPicture } from "../shared/drawn";
import { isWorldPicture, worldDesign } from "../shared/drawn-world";
import { type Keyword, pickKeywords } from "../shared/keywords";
import { motifOf } from "../shared/motifs";
import { featureText, withWorldDesign } from "../shared/planet";
import { withDesign, withPlantDesign } from "../shared/specimens";
import type { DesignHold, DesignLine } from "../shared/worlds";
import {
  changesWaiting,
  endEvolution,
  endFriends,
  findEvolution,
  findFriends,
  hasSource,
  settleChanges,
} from "./changing";
import {
  AGAIN,
  FAUNA_SHAPE,
  FAUNA_SYSTEM,
  FLORA_SHAPE,
  FLORA_SYSTEM,
  WORLD_SHAPE,
  WORLD_SYSTEM,
} from "./design-prompts";
import {
  formingFauna,
  formingFlora,
  formingPlanets,
  readContext,
  readPlanet,
  readSpecimen,
  isPlanetNamed,
  settle,
  settleBuiltIn,
  settleDrawn,
  showPreset,
  showPresetPlanet,
  sourcesOf,
  themesOf,
} from "./settle";

/*
 * One line for every design a model makes. One is made at a time, newest first, and no more than the reader's limit in
 * any hour. The limit counts what was sent, as the activity log has it, so closing the app or opening it twice changes
 * nothing.
 */

const HOUR = 60 * 60_000;
/** Long enough for a busy provider or a lost connection to come back. */
const LATER = 5 * 60_000;
/** Another tab is making one now. */
const SOON = 5_000;
/** A reply that broke off or made no sense. Another try can go better. */
const BROKEN = new Set(["answer_unusable", "answer_too_long"]);
/** A failure in one of these is about this design. Any other failure would meet the next one too. */
const OWN_FAULT = new Set([...BROKEN, "answer_refused"]);
/** Nothing changes for these until the reader does something. */
const NEEDS_READER = new Set(["claude_key", "claude_credit", "ollama_key", "ollama_model"]);
/** Words sent for one essay or work. The strongest come first. */
const MOST_WORDS = 40;
/** A planet names this many of its works, with fewer words for each when there are several. */
const MOST_WORKS = 5;
const WORDS_EACH = 16;
const RECENT_NAMES = 12;
/** A description longer than this says no more about a work. */
const MOST_READ = 20_000;

type Tx = App["db"] | Db;
/** What waits for a model: an essay's creature, a plant from Notes or a planet. */
export interface Waiting {
  kind: "fauna" | "flora" | "planet" | "evolution" | "friends";
  id: string;
  /** The newest goes first. A planet the reader asks for again has another, so an old reply is told apart. */
  since: string;
  /** What a planet is made from now. A reply about works that the reader has hidden meanwhile is thrown away. */
  from?: string;
  system: string;
  schema: Record<string, unknown>;
  /** What the model is told, or null when what is saved cannot be read. */
  input: ((taken: string[]) => object) | null;
  /** Names that a model gave before. */
  taken: () => string[];
  /** Read a reply. Returns null when it cannot be used, and otherwise how to keep it, which can still fail. */
  read: (reply: unknown) => { name: string; keep: (tx: Db) => boolean } | null;
}

interface Held {
  hold: DesignHold;
  /** A change to the AI settings lets the line go on. */
  turn: number;
}
/** Why the line stopped. It is forgotten when the app closes, and the next try finds out again. */
const helds = new WeakMap<App, Held>();
/** The line is making one now. */
const making = new WeakSet<App>();

const recent = (app: App, tx: Db) =>
  tx
    .select({ at: auditEvent.at })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.action, "answers.design"),
        gte(auditEvent.at, new Date(app.clock.now().getTime() - HOUR).toISOString()),
        eq(auditEvent.outcome, "sent"),
      ),
    )
    .orderBy(asc(auditEvent.at))
    .all();

const later = (app: App, by: number) => new Date(app.clock.now().getTime() + by).toISOString();

export function designLine(app: App, made: string | null = null): DesignLine {
  const settings = readAnswers(app);
  const { hourly, paused } = settings.designs;
  const sent = recent(app, app.db);
  const waiting = isDynamic(present(settings)) ? totalWaiting(app) : 0;
  const held = helds.get(app);
  const isHeld =
    held && held.turn === turnOf(app) && (held.hold.until === null || held.hold.until > app.timestamp());
  const hold: DesignHold | null = paused
    ? {
        why: "paused",
        message: "New designs are paused. This also happens after you restore a backup.",
        until: null,
      }
    : making.has(app)
      ? { why: "busy", message: "Another design is being made.", until: later(app, SOON) }
      : isHeld
        ? held.hold
        : hourly !== null && sent.length >= hourly
          ? {
              why: "limit",
              message: `You’ve reached your limit of ${hourly} an hour.`,
              // The one that has to leave the hour before another fits.
              until: new Date(Date.parse(sent[sent.length - hourly]!.at) + HOUR + 1000).toISOString(),
            }
          : null;
  return { waiting, sent: sent.length, hourly, hold, made };
}

/** Try again after a failure, without waiting. */
export function retryDesigns(app: App): DesignLine {
  helds.delete(app);
  return designLine(app);
}

const total = { total: count() };
/** A work the reader hid is never sent, so nothing of it waits. */
const shown = isNull(book.hiddenAt);
/** A planet the reader has not opened yet waits for that first. */
const openPlanets = (app: App) =>
  and(
    formingPlanets(app),
    isNotNull(planet.revealedAt),
    exists(
      app.db
        .select({ id: book.id })
        .from(planetSource)
        .innerJoin(book, eq(book.id, planetSource.bookId))
        .where(and(eq(planetSource.planetId, planet.id), shown)),
    ),
  );
/** Flora from a work that is not hidden, or from Notes about no work. */
const openFlora = (app: App) => and(formingFlora(app), or(isNull(specimen.bookId), shown));

function totalWaiting(app: App): number {
  const fauna = app.db
    .select(total)
    .from(creature)
    .innerJoin(essay, eq(essay.id, creature.essayId))
    .where(and(formingFauna(app, app.db), isNull(essay.trashedAt)))
    .get()!;
  const flora = app.db
    .select(total)
    .from(specimen)
    .leftJoin(book, eq(book.id, specimen.bookId))
    .where(openFlora(app))
    .get()!;
  const planets = app.db.select(total).from(planet).where(openPlanets(app)).get()!;
  return fauna.total + flora.total + planets.total + changesWaiting(app);
}

/** Only a Rare or Mythical one has a power, whatever the model said. Null when it left out one that is needed. */
export function withPower<Design extends { power: string | null }>(
  base: { power: string | null },
  design: Design,
) {
  const power = base.power === null ? null : design.power;
  return (base.power === null) === (power === null) ? { ...design, v: 1 as const, power } : null;
}
export const hasColors = (parts: { color: number }[], colors: string[]) =>
  parts.every(({ color }) => color < colors.length);

function findFauna(app: App, tx: Tx, id?: string): Waiting | undefined {
  const found = tx
    .select({ row: creature, title: essay.title, recipe: specimen.recipe, signature: specimen.signature })
    .from(creature)
    .innerJoin(specimen, eq(specimen.id, creature.id))
    .innerJoin(essay, eq(essay.id, creature.essayId))
    .where(and(formingFauna(app, tx as Db), isNull(essay.trashedAt), id ? eq(creature.id, id) : undefined))
    .orderBy(desc(creature.unlockedAt), asc(creature.id))
    .get();
  if (!found) return undefined;
  const { row, title } = found;
  const base = readSpecimen(found);
  const known = base?.kind === "fauna" ? base : null;
  return {
    kind: "fauna",
    id: row.id,
    since: row.unlockedAt!,
    system: FAUNA_SYSTEM,
    schema: FAUNA_SHAPE,
    input:
      known &&
      ((taken) => ({
        title: title.slice(0, 200),
        // Names are left out as well as they can be, and so are words kept before names were looked for.
        words: sendable(readContext(row.context).keywords),
        rarity: known.tier,
        size: known.size,
        taken,
      })),
    // Only names that a model made for an essay that is still here. A preset's name can come from an essay's words.
    taken: () =>
      namesOf(
        drawnSpecimens(app)
          .innerJoin(creature, eq(creature.id, specimen.id))
          .innerJoin(essay, eq(essay.id, creature.essayId))
          .where(and(isDrawn(app, "fauna"), isNull(essay.trashedAt)))
          .orderBy(desc(specimen.foundAt), desc(specimen.id))
          .limit(RECENT_NAMES)
          .all(),
      ),
    read: (reply) => {
      const { data } = faunaDesign.safeParse(reply);
      const drawn = known && data && withPower(known, data);
      if (!drawn || !hasColors(drawn.parts, drawn.colors) || !isPicture(drawn)) return null;
      return { name: drawn.name, keep: (now) => settleDrawn(app, now, row.id, withDesign(known, drawn)) };
    },
  };
}

function findFlora(app: App, tx: Tx, id?: string): Waiting | undefined {
  const found = tx
    .select({ row: specimen, work: book })
    .from(specimen)
    .leftJoin(book, eq(book.id, specimen.bookId))
    .where(and(openFlora(app), id ? eq(specimen.id, id) : undefined))
    .orderBy(desc(specimen.foundAt), asc(specimen.id))
    .get();
  if (!found) return undefined;
  const { row, work } = found;
  const base = readSpecimen(row);
  const known = base?.kind === "flora" ? base : null;
  return {
    kind: "flora",
    id: row.id,
    since: row.foundAt,
    system: FLORA_SYSTEM,
    schema: FLORA_SHAPE,
    input:
      known &&
      ((taken) => ({
        work: work && aboutWork(app, work),
        // Names from the app's own list. What the Notes say is never sent.
        themes: themesOf(tx as Db, row.id).map((theme) => motifOf(theme).label),
        rarity: known.tier,
        size: known.size,
        taken,
      })),
    taken: () =>
      namesOf(
        drawnSpecimens(app)
          .leftJoin(book, eq(book.id, specimen.bookId))
          .where(and(isDrawn(app, "flora"), or(isNull(specimen.bookId), shown)))
          .orderBy(desc(specimen.foundAt), desc(specimen.id))
          .limit(RECENT_NAMES)
          .all(),
      ),
    read: (reply) => {
      const { data } = floraDesign.safeParse(reply);
      const drawn = known && data && withPower(known, data);
      if (!drawn || !hasColors(drawn.parts, drawn.colors) || !isPicture(drawn)) return null;
      return {
        name: drawn.name,
        keep: (now) => settleDrawn(app, now, row.id, withPlantDesign(known, drawn)),
      };
    },
  };
}

/** The name of a planet that a model designed. */
const planetName = sql<string>`iif(json_valid(${planet.recipe}), json_extract(${planet.recipe}, '$.drawn.name'), null)`;

function findPlanet(app: App, tx: Tx, id?: string): Waiting | undefined {
  const row = tx
    .select()
    .from(planet)
    .where(and(openPlanets(app), id ? eq(planet.id, id) : undefined))
    .orderBy(desc(planet.formingSince), asc(planet.id))
    .get();
  if (!row) return undefined;
  // The newest of its works, because those are fresh in the reader's mind.
  const works = sourcesOf(tx as Db, row.id, { isShown: true }).slice(-MOST_WORKS);
  const known = readPlanet(row.recipe);
  return {
    kind: "planet",
    id: row.id,
    since: row.formingSince!,
    from: works.map((work) => work.id).join(),
    system: WORLD_SYSTEM,
    schema: WORLD_SHAPE,
    input:
      known &&
      ((taken) => ({
        works: works.map((work) => aboutWork(app, work, works.length > 1 ? WORDS_EACH : MOST_WORDS)),
        rarity: known.tier,
        remarkable: featureText(known.feature),
        taken,
      })),
    taken: () =>
      app.db
        .select({ recipe: planet.recipe })
        .from(planet)
        .where(
          and(
            eq(planet.ownerId, app.ownerId),
            // A name can say something about a work, so one from a hidden work stays here.
            sql`not exists (select 1 from ${planetSource} join ${book} on ${book.id} = ${planetSource.bookId} where ${planetSource.planetId} = ${planet.id} and ${book.hiddenAt} is not null)`,
            sql`${planetName} is not null`,
          ),
        )
        .orderBy(desc(planet.createdAt), desc(planet.id))
        .limit(RECENT_NAMES)
        .all()
        .flatMap(({ recipe }) => readPlanet(recipe)?.drawn?.name ?? []),
    read: (reply) => {
      const { data } = worldDesign.safeParse(reply);
      const drawn = data && { v: 1 as const, ...data };
      if (!known || !drawn) return null;
      const parts = [...drawn.things.flatMap((thing) => thing.parts), ...drawn.markings];
      if (!hasColors(parts, drawn.colors) || !isWorldPicture(drawn)) return null;
      return {
        name: drawn.name,
        keep: (now) => {
          if (isPlanetNamed(app, now, drawn.name, row.id)) return false;
          now
            .update(planet)
            .set({
              recipe: JSON.stringify(withWorldDesign(known, drawn)),
              formingSince: null,
              // One from before planets had names goes on showing the title of its work.
              ...(row.name !== null && { name: drawn.name }),
            })
            .where(eq(planet.id, row.id))
            .run();
          return true;
        },
      };
    },
  };
}

const FIND = {
  fauna: findFauna,
  flora: findFlora,
  planet: findPlanet,
  evolution: findEvolution,
  friends: findFriends,
};
/** What to design next: the newest find, so what the reader just did never waits behind an import. Life on planets is last. */
const findNext = (app: App): Waiting | undefined =>
  [findFauna, findFlora, findPlanet]
    .flatMap((find) => find(app, app.db) ?? [])
    .sort((one, other) => (one.since < other.since ? 1 : one.since > other.since ? -1 : 0))[0] ??
  findEvolution(app, app.db) ??
  findFriends(app, app.db);

const drawnSpecimens = (app: App) =>
  app.db.select({ recipe: specimen.recipe, signature: specimen.signature }).from(specimen).$dynamic();
const isDrawn = (app: App, kind: "flora" | "fauna") =>
  and(
    eq(specimen.ownerId, app.ownerId),
    eq(specimen.kind, kind),
    sql`iif(json_valid(${specimen.recipe}), json_type(${specimen.recipe}, '$.drawn'), null) is not null`,
  );
/** A name from the design was checked. The one beside it could hold anything in a restored library. */
const namesOf = (rows: { recipe: string; signature: string }[]) =>
  rows.flatMap((row) => readSpecimen(row)?.drawn?.name ?? []);

const sendable = (words: Keyword[], most = MOST_WORDS) =>
  words
    .filter(({ isName }) => isName === false)
    .slice(0, most)
    .map(({ word }) => word);

/**
 * What a model is told about a work: what it is, its title, who made it and some single words from its description,
 * genre and research. The reader's quotes, notes, tags and rating are never read here.
 */
function aboutWork(
  app: App,
  { medium, facts, title, author, description, genre, research }: typeof book.$inferSelect,
  most = MOST_WORDS,
) {
  const about = [description, genre, research].filter(Boolean).join("\n").slice(0, MOST_READ);
  const words = pickKeywords(
    readCandidates(title, about),
    about.split(/\s+/).length,
    getSettings(app).worlds,
  );
  return {
    medium: storedKind(medium, facts),
    title: title.slice(0, 200),
    creator: author.slice(0, 200),
    words: sendable(words, most),
  };
}

/**
 * Make the next design. Returns at once when nothing waits or the line is held. A design that cannot be used is asked
 * for once more. Then a new one takes a preset, and one that had a design keeps it.
 */
export async function makeDesign(app: App): Promise<DesignLine> {
  const before = designLine(app);
  if (before.hold || !before.waiting) return before;
  making.add(app);
  const consent = consentOf(app);
  try {
    // A creature unlocked a moment ago may have no place yet.
    await settle(app);
    await settleChanges(app);
    const found = findNext(app);
    if (!found) return { ...before, waiting: 0 };
    const { id } = found;
    const isMade =
      found.input !== null &&
      (await ask(app, consent, found).catch((error: unknown) => {
        if (error instanceof AppError && OWN_FAULT.has(error.code)) return false;
        throw error;
      }));
    if (!isMade) await app.write((tx) => usePreset(app, tx, found));
    making.delete(app);
    return designLine(app, id);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    // The app is closing, or the reader changed their settings. It waits as before.
    if (!["answer_stopped", "closing"].includes(error.code)) {
      const until = NEEDS_READER.has(error.code) ? null : later(app, LATER);
      helds.set(app, { hold: { why: "failed", message: error.message, until }, turn: consent.turn });
    }
    making.delete(app);
    return designLine(app);
  } finally {
    making.delete(app);
  }
}

/** A design that was paid for is kept even when the tab that asked is closed. Only closing the library stops it. */
const stops = new WeakMap<App, AbortSignal>();
function stopOf(app: App): AbortSignal {
  const known = stops.get(app);
  if (known) return known;
  const stop = new AbortController();
  app.closers.push(() => stop.abort());
  stops.set(app, stop.signal);
  return stop.signal;
}

function usePreset(app: App, tx: Db, { kind, id, since }: Waiting): void {
  if (kind === "evolution") endEvolution(app, tx, id);
  else if (kind === "friends") endFriends(tx, id);
  else if (kind !== "planet") showPreset(app, tx, id);
  // One that was asked for again meanwhile goes on waiting.
  else
    tx.update(planet)
      .set({ formingSince: null })
      .where(and(eq(planet.id, id), eq(planet.formingSince, since)))
      .run();
}

function ask(app: App, consent: Consent, { kind, id, since, from }: Waiting): Promise<boolean> {
  /** The same request as it is now, or nothing once it was deleted, hidden, moved to Trash or decided otherwise. */
  const current = (tx: Tx) => {
    const now = FIND[kind](app, tx, id);
    return now?.since === since && now.from === from ? now : undefined;
  };
  /** How each request ended. It never holds what was sent or what came back. */
  const note = (tx: Db, outcome: string) => app.audit(tx, "answers.design", null, outcome);
  const purpose = { purpose: "design", hits: [], lane: "design" as const };
  return withModel(app, consent, purpose, { signal: stopOf(app) }, async (send) => {
    const tried: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const { paused, hourly } = readAnswers(app).designs;
      // Paused since the first request. It waits, and is asked for again when the line goes on.
      if (attempt && paused) throw stopped();
      if (attempt && hourly !== null && recent(app, app.db).length >= hourly) break;
      // Nothing more is sent for one that is gone.
      const now = current(app.db);
      if (!now?.input) return true;
      const reply = await send({
        system: attempt ? now.system + AGAIN : now.system,
        input: JSON.stringify(now.input([...tried, ...now.taken()])),
        schema: now.schema,
        isOnce: true,
      }).catch((error: unknown) => {
        if (error instanceof AppError && BROKEN.has(error.code)) return null;
        throw error;
      });
      const design = reply && now.read(readJson(reply.text));
      if (!design) {
        await app.write((tx) => note(tx, "unusable"));
        continue;
      }
      const kept = await app.write((tx) => {
        // Gone while it was made. The design is thrown away.
        // So is one that may no longer be told about where it came from.
        const isGone = !current(tx)?.input;
        const outcome = isGone ? "discarded" : design.keep(tx) ? "kept" : "unusable";
        note(tx, outcome);
        return outcome;
      });
      if (kept !== "unusable") return true;
      tried.unshift(design.name);
    }
    return null;
  });
}

/**
 * Choose how a plant or creature looks. A preset ends the wait for a design, or takes the place of one that is here.
 * Otherwise a model is asked for a new design, and what is here stays until that is ready.
 */
export async function chooseDesign(app: App, id: string, preset: boolean): Promise<DesignLine> {
  await app.write((tx) => {
    const mine = and(eq(specimen.id, id), eq(specimen.ownerId, app.ownerId));
    const row = tx.select().from(specimen).where(mine).get();
    if (!row) throw notFound("find");
    if (row.form > 1) throw notFirst();
    // Another look now would leave its next form without the picture it was to grow from.
    stopEvolving(tx, row);
    if (preset) {
      if (row.forming) showPreset(app, tx, id);
      else if (readSpecimen(row)?.drawn && !settleBuiltIn(app, tx, row)) throw noPreset();
    } else {
      if (!isDynamic(present(readAnswers(app)))) throw designsOff();
      if (!hasSource(app, tx, row)) {
        const [what, how] = row.kind === "fauna" ? ["essay", "Restore"] : ["work", "Unhide"];
        throw new AppError("source_gone", 409, `${how} its ${what} first, then try again.`);
      }
      tx.update(specimen).set({ forming: true }).where(mine).run();
    }
    if (row.kind === "fauna") tx.update(creature).set({ preset }).where(eq(creature.id, id)).run();
    app.audit(tx, `${row.kind}.${preset ? "preset_on" : "design"}`, id);
  });
  return designLine(app);
}

/** Pick another preset for a plant or creature that has one. A model's design is never dropped here. */
export async function shuffleDesign(app: App, id: string): Promise<DesignLine> {
  await app.write((tx) => {
    const mine = and(eq(specimen.id, id), eq(specimen.ownerId, app.ownerId));
    const row = tx.select().from(specimen).where(mine).get();
    if (!row) throw notFound("find");
    if (row.form > 1) throw notFirst();
    stopEvolving(tx, row);
    if (row.forming || readSpecimen(row)?.drawn)
      throw new AppError("not_preset", 409, "This was changed in another tab. Reload to see it.");
    if (!settleBuiltIn(app, tx, row, { isShuffled: true })) throw noPreset();
    app.audit(tx, `${row.kind}.shuffle`, id);
  });
  return designLine(app);
}

const notFirst = () => new AppError("not_first_form", 409, "Choose its first form, then change its design.");
const noPreset = () =>
  new AppError(
    "no_preset",
    409,
    "Couldn’t find a preset you don’t already have, so nothing changed. Try again.",
  );
const designsOff = () =>
  new AppError("designs_off", 409, "Set up AI and choose Dynamic in Settings, then try again.");

/** Keep the look a planet has, or ask a model for a new one. The one it has stays until the new one is ready. */
export async function choosePlanetPreset(app: App, id: string, preset: boolean): Promise<DesignLine> {
  await app.write((tx) => {
    const mine = and(eq(planet.id, id), eq(planet.ownerId, app.ownerId));
    const row = tx.select().from(planet).where(mine).get();
    if (!row?.recipe || !row.revealedAt) throw notFound("planet");
    if (preset) showPresetPlanet(app, tx, id);
    else {
      if (!sourcesOf(tx, id, { isShown: true }).length)
        throw new AppError("planet_hidden", 409, "Unhide one of its works first, then try again.");
      if (!isDynamic(present(readAnswers(app)))) throw designsOff();
      if (!row.formingSince) tx.update(planet).set({ formingSince: app.timestamp() }).where(mine).run();
    }
    app.audit(tx, preset ? "planet.preset_on" : "planet.design", id);
  });
  return designLine(app);
}
