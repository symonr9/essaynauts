import "server-only";
import { setImmediate as pause } from "node:timers/promises";
import { and, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { z } from "zod";
import { getSettings, lifeSince } from "@/features/settings/server/settings";
import type { Db } from "@/server/db/library";
import { pageOf, readCursor } from "@/server/db/query";
import {
  bond,
  book,
  creature,
  essay,
  milestone,
  note,
  noteBook,
  planet,
  planetEvent,
  planetSource,
  specimen,
  specimenForm,
} from "@/server/db/schema";
import type { App } from "@/server/platform/app";
import type { FaunaPlan } from "../shared/fauna";
import type { Pace } from "../shared/growth";
import {
  alone,
  ALONE_PLANT,
  ARRIVED,
  ESSAY_BY,
  type EventKind,
  FINISHED_WORK,
  FOUND,
  FRIENDS,
  FRIENDS_WITH_PLANT,
  hasFresh,
  IN_THE_SHADE,
  LAND,
  LASTING,
  NOTE_BY,
  NOTE_WORK,
  pickLine,
  PLANT_FRIENDS,
  PLANTED,
  PRICKLES,
  SIDE_BY_SIDE,
  SKY,
  SQUABBLES,
  TOGETHER,
  WHY_FRIEND,
  WHY_SKY,
} from "../shared/log-words";
import { type MarkMade, MARKS } from "../shared/marks";
import { FORM_PATHS, type FormPath, MOST_FORMS } from "../shared/menagerie/forms";
import { MOTIF_KEYS, type MotifKey } from "../shared/motifs";
import {
  ACQUAINTED,
  type Bond,
  DAY,
  type Evolving,
  FRIENDLY,
  friction,
  friendPath,
  isActive,
  isReady,
  type Lived,
  type liveInput,
  type LogEntry,
  type LogPage,
  type LogPart,
  type Moment,
  momentsBetween,
  MOST_DAYS,
  MOST_MARKS,
  pairKey,
  partsOf,
  placePath,
  type PlanetNews,
  type PlanetsNews,
  pull,
  readMarks,
  type Resident,
} from "../shared/planet-life";
import { type Random, random } from "../shared/random";
import type { Offer } from "../shared/specimens";
import { nameOf } from "../shared/worlds";
import { canDrawFriends, canDrawNext, changesWaiting, settleChanges } from "./changing";
import { changingLine, evolveBuiltIn } from "./forms";
import { findPlanet, isOpen, planetName, residentsOf } from "./planets";
import { readMotif } from "./settle";

/*
 * What happens on planets. Nothing runs in the background. When the reader opens Planets or a planet, the time since the
 * last look is filled in at once, from the planet's own seed and the date. All of it is one transaction.
 */

/** Everyday entries that a planet keeps. Big moments stay for good. */
const KEPT = 200;
/** Lines that a planet has had lately. */
const REMEMBERED = 90;
/** Entries a day that come from what the reader wrote or finished. */
const FROM_READER = 3;
/** Notes and essays looked at in one visit. An import adds thousands, and the newest say enough. */
const MOST_READ = 500;
/** Creatures that change in one visit, over all planets, so a reader who comes back meets them one by one. */
const MOST_CHANGES = 3;
const PAGE = 40;

/** A time that cannot be read is long ago, so a damaged planet goes on. */
const time = (at: string) => Date.parse(at) || 0;
const stamp = (at: number) => new Date(at).toISOString();
const among = (ids: string[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;

interface Living extends Resident {
  planetId: string;
  bookId: string | null;
  /** Its design is not ready, so it has arrived but does nothing yet. */
  isForming: boolean;
  row: {
    form: number;
    held: boolean;
    evolvedAt: string | null;
    evolving: string | null;
    /** How many forms it has. */
    forms: number;
  };
}
const field = (path: string) =>
  sql<string | null>`iif(json_valid(${specimen.recipe}), json_extract(${specimen.recipe}, ${path}), null)`;

function motifsOf(motif: string | null, roots: string | null): MotifKey[] {
  let own: unknown;
  try {
    own = JSON.parse(roots ?? "[]");
  } catch {
    // A restored library can hold anything here.
  }
  const grown = Array.isArray(own) ? own.map((root) => (root as { motif?: unknown } | null)?.motif) : [];
  return [...new Set([motif, ...grown])].filter((key): key is MotifKey =>
    MOTIF_KEYS.includes(key as MotifKey),
  );
}

/** Everyone on these planets. Only what the log needs is read, and no picture. */
function residentsOn(tx: Db, ids: string[]): Living[] {
  return tx
    .select({
      id: specimen.id,
      kind: specimen.kind,
      planetId: specimen.planetId,
      placedAt: specimen.placedAt,
      bookId: specimen.bookId,
      offers: specimen.offers,
      needs: specimen.needs,
      form: specimen.form,
      held: specimen.held,
      evolvedAt: specimen.evolvedAt,
      evolving: specimen.evolving,
      isForming: specimen.forming,
      temperament: field("$.temperament"),
      plan: field("$.outline.plan"),
      motif: field("$.motif"),
      roots: field("$.roots"),
      forms: sql<number>`(select count(*) from ${specimenForm} where ${specimenForm.specimenId} = ${sql.raw('"specimen"."id"')})`,
    })
    .from(specimen)
    .where(sql`${specimen.planetId} in ${among(ids)}`)
    .orderBy(specimen.placedAt, specimen.id)
    .all()
    .map(({ motif, roots, plan, form, held, evolvedAt, evolving, forms, ...one }) => {
      return {
        ...one,
        planetId: one.planetId!,
        placedAt: one.placedAt ?? "",
        offers: one.offers as Offer,
        needs: one.needs as Offer,
        temperament: one.temperament ?? "",
        plan: plan as FaunaPlan | null,
        motifs: motifsOf(motif, roots),
        row: { form, held, evolvedAt, evolving, forms },
      };
    });
}

interface Bonded extends Bond {
  isChanged: boolean;
  lastAt: string;
}
function bondsAmong(tx: Db, residents: Living[]): Map<string, Bonded> {
  const ids = residents.map(({ id }) => id);
  if (!ids.length) return new Map();
  return new Map(
    tx
      .select()
      .from(bond)
      .where(and(sql`${bond.oneId} in ${among(ids)}`, sql`${bond.otherId} in ${among(ids)}`))
      .all()
      .map(({ oneId, otherId, meetings, lastAt, friendsAt }) => [
        pairKey(oneId, otherId),
        { meetings, lastAt, friendsAt, isChanged: false },
      ]),
  );
}

function withFriends(tx: Db, residents: Living[]): Set<string> {
  const ids = residents.map(({ id }) => id);
  if (!ids.length) return new Set();
  const friends = (column: typeof bond.oneId | typeof bond.otherId) =>
    tx
      .selectDistinct({ id: column })
      .from(bond)
      .where(and(isNotNull(bond.friendsAt), sql`${column} in ${among(ids)}`))
      .all()
      .map(({ id }) => id);
  return new Set([...friends(bond.oneId), ...friends(bond.otherId)]);
}

/** Something the reader did that reached a planet. */
interface Deed {
  id: string;
  at: number;
  kind: "note" | "finished" | "essay";
  bookId: string | null;
  /** The creature that came from the essay. */
  fauna: string | null;
}
/** Notes, finished works and essays since a time. Nothing about a hidden work or anything in Trash is among them. */
function deedsSince(app: App, tx: Db, since: string, until: string, residents: Living[]): Deed[] {
  const within = (column: typeof note.createdAt | typeof essay.modifiedAt) =>
    and(gt(column, since), lte(column, until));
  const notes = tx
    .select({ id: note.id, at: note.createdAt, source: note.bookId, about: noteBook.bookId })
    .from(note)
    .leftJoin(noteBook, eq(noteBook.noteId, note.id))
    .innerJoin(book, sql`${book.id} = coalesce(${noteBook.bookId}, ${note.bookId})`)
    .where(
      and(
        eq(note.ownerId, app.ownerId),
        within(note.createdAt),
        isNull(note.trashedAt),
        isNull(book.hiddenAt),
      ),
    )
    .orderBy(desc(note.createdAt))
    .limit(MOST_READ)
    .all()
    .map(({ id, at, source, about }): Deed => ({
      id,
      at: time(at),
      kind: "note",
      bookId: about ?? source,
      fauna: null,
    }));
  const finished = tx
    .select({ id: milestone.id, at: milestone.createdAt, bookId: milestone.bookId })
    .from(milestone)
    .innerJoin(book, eq(book.id, milestone.bookId))
    .where(
      and(
        eq(milestone.ownerId, app.ownerId),
        eq(milestone.kind, "finished"),
        eq(milestone.source, "reader"),
        gt(milestone.createdAt, since),
        lte(milestone.createdAt, until),
        isNull(book.hiddenAt),
      ),
    )
    .limit(MOST_READ)
    .all()
    .map((row): Deed => ({ ...row, at: time(row.at), kind: "finished", fauna: null }));
  const fauna = residents.filter(({ kind }) => kind === "fauna").map(({ id }) => id);
  const essays = fauna.length
    ? tx
        .select({ id: essay.id, at: essay.modifiedAt, fauna: creature.id })
        .from(creature)
        .innerJoin(essay, eq(essay.id, creature.essayId))
        .where(and(sql`${creature.id} in ${among(fauna)}`, within(essay.modifiedAt), isNull(essay.trashedAt)))
        .limit(MOST_READ)
        .all()
        .map((row): Deed => ({ ...row, at: time(row.at), kind: "essay", bookId: null }))
    : [];
  return [...notes, ...finished, ...essays];
}

type PlanetRow = typeof planet.$inferSelect;
type Happening =
  | { what: "arrival"; at: number; who: Living }
  | { what: "deed"; at: number; deed: Deed }
  | { what: "moment"; at: number; moment: Moment };

/** A planet as the missing time is filled in. */
interface Visit {
  app: App;
  tx: Db;
  row: PlanetRow;
  pace: Pace;
  motif: MotifKey;
  residents: Living[];
  bonds: Map<string, Bonded>;
  /** Who has a friend, here or on another planet. */
  friendly: Set<string>;
  recent: string[];
  marks: MarkMade[];
  /** Whether anyone may still change in this visit. */
  mayChange: () => boolean;
  changed: () => void;
}

const isHere = (at: number) => (one: Living) => time(one.placedAt) <= at;

/** Weights go from one to a few dozen, so everybody has some chance. */
function pickWeighted<Item>(choose: Random, items: { item: Item; weight: number }[]): Item {
  let left = choose.next() * items.reduce((sum, { weight }) => sum + weight, 0);
  for (const { item, weight } of items) if ((left -= weight) < 0) return item;
  return items.at(-1)!.item;
}

interface Entry {
  key: string;
  at: number;
  kind: EventKind;
  lines: readonly string[] | string;
  one?: string;
  other?: string;
  bookId?: string | null;
  isBig?: boolean;
  waits?: boolean;
}
/** Write one entry. False when it was written before. */
function write(visit: Visit, { key, at, kind, lines, ...entry }: Entry): boolean {
  const { app, tx, row, motif, recent } = visit;
  const id = `${row.id}:${key}`;
  const line =
    typeof lines === "string" ? lines : pickLine(lines, motif, random(row.seed, `line/${key}`), recent);
  const { changes } = tx
    .insert(planetEvent)
    .values({
      id,
      ownerId: app.ownerId,
      planetId: row.id,
      at: stamp(at),
      kind,
      line,
      big: entry.isBig ?? false,
      oneId: entry.one ?? null,
      otherId: entry.other ?? null,
      bookId: entry.bookId ?? null,
      waits: entry.waits ?? false,
    })
    .onConflictDoNothing()
    .run();
  if (changes) recent.push(line);
  return changes > 0;
}

/** Someone who is ready changes after something that suits it: what the sky did, or a friend. */
function maybeEvolve(
  visit: Visit,
  { at, key }: Moment,
  choose: Random,
  cause: { path: FormPath; who?: Living; friend?: Living },
): void {
  const { app, tx, row, residents, friendly } = visit;
  if (!visit.mayChange()) return;
  const ready = residents.filter(
    (one) =>
      one.kind === "fauna" &&
      (!cause.who || one === cause.who) &&
      isHere(at)(one) &&
      !one.row.held &&
      !one.row.evolving &&
      Math.max(1, one.row.forms) < MOST_FORMS &&
      // It goes on from its latest form, never from an earlier one that the reader chose.
      one.row.form >= one.row.forms &&
      isReady({ placedAt: one.placedAt, evolvedAt: one.row.evolvedAt }, at) &&
      friendly.has(one.id),
  );
  if (!ready.length || residents.some((one) => one.row.evolving) || !choose.chance(0.6)) return;
  const who = choose.pick(ready);
  const eventKey = `${key}:form`;
  const seed = `${row.seed}/${eventKey}/${who.id}`;
  const change: Evolving = {
    path: cause.path,
    event: `${row.id}:${eventKey}`,
    why: random(seed, "why").pick(cause.friend ? WHY_FRIEND : WHY_SKY[cause.path]),
    seed,
  };
  const entry = {
    key: eventKey,
    // Right after what set it off.
    at: at + 1,
    kind: "changing" as const,
    lines: changingLine(seed),
    one: who.id,
    other: cause.friend?.id,
  };
  if (!write(visit, entry)) return;
  visit.changed();
  tx.update(specimen)
    .set({ evolving: JSON.stringify(change) })
    .where(eq(specimen.id, who.id))
    .run();
  who.row.evolving = change.event;
  if (canDrawNext(app, tx, who.id)) return;
  const now = tx.select().from(specimen).where(eq(specimen.id, who.id)).get()!;
  const isDone = evolveBuiltIn(app, tx, now, change, stamp(at + 1));
  who.row.evolving = null;
  if (!isDone) return;
  who.row.forms = Math.max(2, who.row.forms + 1);
  who.row.form = who.row.forms;
  who.row.evolvedAt = stamp(at + 1);
}

/** Pairs are weighed for this many. A planet from before planets had a limit can hold far more. */
const MOST_WEIGHED = 40;
/** Two of them meet. False when there is nothing new to say about it. */
function meet(visit: Visit, moment: Moment, choose: Random, everyone: Living[]): boolean {
  const here =
    everyone.length > MOST_WEIGHED
      ? everyone
          .map((one) => ({ one, at: choose.next() }))
          .sort((a, b) => a.at - b.at)
          .slice(0, MOST_WEIGHED)
          .map(({ one }) => one)
      : everyone;
  const { app, tx, residents, bonds, motif, recent } = visit;
  const { at, key } = moment;
  const pairs = here.flatMap((one, index) =>
    here.slice(index + 1).map((other) => ({
      item: [one, other] as const,
      weight: pull(one, other, bonds.get(pairKey(one.id, other.id))),
    })),
  );
  const [first, second] = pickWeighted(choose, pairs);
  // A creature comes before a plant, and otherwise either may begin.
  const isSwapped = first.kind === second.kind ? choose.chance(0.5) : first.kind === "flora";
  const [a, b] = isSwapped ? [second, first] : [first, second];
  const pair = pairKey(a.id, b.id);
  const known = bonds.get(pair) ?? { meetings: 0, friendsAt: null, isChanged: false, lastAt: "" };
  const who = { one: a.id, other: b.id };
  const mixed = a.kind !== b.kind;
  const quarrels = mixed ? PRICKLES : SQUABBLES;
  if (a.kind === "fauna" && choose.chance(friction(a, b, known)) && hasFresh(quarrels, motif, recent)) {
    write(visit, { key, at, kind: "squabble", lines: quarrels, ...who });
    return true;
  }
  const meetings = known.meetings + 1;
  const isNew = !known.friendsAt && meetings >= FRIENDLY;
  const [scenes, news] =
    a.kind === "flora"
      ? [SIDE_BY_SIDE, PLANT_FRIENDS]
      : mixed
        ? [IN_THE_SHADE, FRIENDS_WITH_PLANT]
        : [TOGETHER, FRIENDS];
  if (!isNew && !hasFresh(scenes, motif, recent)) return false;
  const isWritten = write(visit, {
    key,
    at,
    kind: isNew ? "friends" : "meeting",
    lines: isNew ? news : scenes,
    ...who,
    isBig: isNew,
    waits: isNew && canDrawFriends(app, tx, [a.id, b.id]),
  });
  if (!isWritten) return true;
  bonds.set(pair, {
    meetings,
    lastAt: stamp(at),
    friendsAt: known.friendsAt ?? (isNew ? stamp(at) : null),
    isChanged: true,
  });
  if (isNew) for (const { id } of [a, b]) visit.friendly.add(id);
  if (!bonds.get(pair)!.friendsAt || isNew) return true;
  const [changes, friend] = b.kind === "fauna" && choose.chance(0.5) ? [b, a] : [a, b];
  if (changes.kind === "fauna")
    maybeEvolve(visit, moment, choose, {
      path: friendPath(friend),
      who: residents.find((one) => one === changes),
      friend,
    });
  return true;
}

function passTime(visit: Visit, moment: Moment): void {
  const { row, pace, motif, residents, marks, recent } = visit;
  const { at, key } = moment;
  const here = residents.filter(isHere(at));
  if (!isActive(row.seed, moment, pace, here.length)) return;
  const choose = random(row.seed, `event/${key}`);
  if (here.length && choose.chance(0.78)) {
    // On a small planet the same few would soon do the same things, so the weather takes over.
    if (here.length > 1 && choose.chance(0.68) && meet(visit, moment, choose, here)) return;
    const who = choose.pick(here);
    const lines = who.kind === "flora" ? ALONE_PLANT : alone(who.temperament);
    if (hasFresh(lines, motif, recent)) {
      write(visit, { key, at, kind: "day", lines, one: who.id });
      return;
    }
  }
  const left = MARKS.filter((kind) => !marks.some((mark) => mark.kind === kind));
  if (marks.length < MOST_MARKS && choose.chance(0.05 / (marks.length + 1))) {
    const mark = { kind: choose.pick(left), at: choose.int(0, 99) };
    if (write(visit, { key, at, kind: "mark", lines: LASTING[mark.kind] })) marks.push(mark);
    return;
  }
  if (choose.chance(0.25) && hasFresh(LAND, motif, recent)) {
    write(visit, { key, at, kind: "sky", lines: LAND });
    return;
  }
  // The weather suits the place more often than chance, as long as there is something new to say about it.
  const isNew = (path: FormPath) => hasFresh(SKY[path], motif, recent);
  const fresh = FORM_PATHS.filter(isNew);
  const usual = placePath(motif);
  const path = choose.chance(0.3) && isNew(usual) ? usual : choose.pick(fresh.length ? fresh : FORM_PATHS);
  write(visit, { key, at, kind: "sky", lines: SKY[path] });
  if (here.length) maybeEvolve(visit, moment, choose, { path });
}

function tellDeed(visit: Visit, at: number, { id, kind, bookId, fauna }: Deed): void {
  const { tx, row, residents } = visit;
  const date = stamp(at).slice(0, 10);
  const { total } = tx
    .select({ total: count() })
    .from(planetEvent)
    .where(
      and(
        eq(planetEvent.planetId, row.id),
        gte(planetEvent.at, date),
        lte(planetEvent.at, `${date}~`),
        eq(planetEvent.kind, "work"),
      ),
    )
    .get()!;
  if (total >= FROM_READER) return;
  const choose = random(row.seed, `deed/${id}`);
  const near = residents.filter((one) => one.kind === "fauna" && isHere(at)(one));
  const one =
    fauna ?? (kind === "note" && near.length && choose.chance(0.6) ? choose.pick(near).id : undefined);
  const lines = kind === "essay" ? ESSAY_BY : kind === "finished" ? FINISHED_WORK : one ? NOTE_BY : NOTE_WORK;
  // One entry a day for each work and each essay, however many Notes it got.
  write(visit, { key: `${date}:${kind}:${bookId ?? id}`, at, kind: "work", lines, one, bookId });
}

/** Pairs the journal showed together before planets had a log already know each other. */
function introduce(visit: Visit, at: string): void {
  const { residents, bonds } = visit;
  for (const giver of residents) {
    if (residents.find(({ offers }) => offers === giver.offers) !== giver) continue;
    for (const guest of residents.filter(({ needs }) => needs === giver.offers).slice(0, ACQUAINTED)) {
      if (guest === giver || bonds.has(pairKey(giver.id, guest.id))) continue;
      const known = { meetings: ACQUAINTED, friendsAt: null, lastAt: at, isChanged: true };
      bonds.set(pairKey(giver.id, guest.id), known);
    }
  }
}

/** Where the missing time of a planet begins. */
const startOf = (row: PlanetRow, now: number, resumed: string | null) =>
  Math.max(
    now - MOST_DAYS * DAY,
    time(row.livedTo ?? row.revealedAt ?? row.createdAt),
    // Nothing happened anywhere while Pace was off. A later time comes from a clock that was ahead.
    resumed && time(resumed) <= now ? time(resumed) : 0,
  );

/** Everything that has to be told, first to last. */
function happeningsOf(
  row: PlanetRow,
  now: number,
  everyone: Living[],
  deeds: Deed[],
  sources: Set<string>,
  pace: Pace,
  resumed: string | null,
) {
  const from = startOf(row, now, resumed);
  // Someone who moved in during a long absence is still announced.
  const since = row.livedTo ? time(row.livedTo) : from;
  const found: Happening[] = [];
  for (const who of everyone) {
    const at = time(who.placedAt);
    if (at >= since && at <= now) found.push({ what: "arrival", at, who });
  }
  const residents = everyone.filter(({ isForming }) => !isForming);
  const books = new Set([...sources, ...residents.flatMap(({ bookId }) => bookId ?? [])]);
  const placed = new Map(residents.map(({ id, placedAt }) => [id, time(placedAt)]));
  for (const deed of deeds)
    if (
      deed.at > from &&
      // A creature hears of its essay only once it lives here.
      (deed.fauna ? (placed.get(deed.fauna) ?? Infinity) <= deed.at : books.has(deed.bookId!))
    )
      found.push({ what: "deed", at: deed.at, deed });
  const active = momentsBetween(row.seed, from, now).filter((moment) =>
    isActive(row.seed, moment, pace, residents.filter(isHere(moment.at)).length),
  );
  found.push(...active.map((moment): Happening => ({ what: "moment", at: moment.at, moment })));
  return found.sort((one, other) => one.at - other.at);
}

function planetsToLive(app: App, tx: Db, ids: string[]) {
  const rows = tx
    .select()
    .from(planet)
    .where(and(isOpen(app), inArray(planet.id, ids)))
    .all();
  const known = rows.map(({ id }) => id);
  const { planetLife: pace } = getSettings(app);
  const resumed = lifeSince(app);
  const now = app.clock.now().getTime();
  const everyone = known.length ? residentsOn(tx, known) : [];
  const since = Math.min(now, ...rows.map((row) => startOf(row, now, resumed)));
  const deeds = known.length ? deedsSince(app, tx, stamp(since), stamp(now), everyone) : [];
  const from = known.length
    ? tx.select().from(planetSource).where(inArray(planetSource.planetId, known)).all()
    : [];
  return rows.map((row) => {
    const own = everyone.filter(({ planetId }) => planetId === row.id);
    const sources = new Set(from.flatMap(({ planetId, bookId }) => (planetId === row.id ? bookId : [])));
    return {
      row,
      residents: own.filter(({ isForming }) => !isForming),
      happenings: happeningsOf(row, now, own, deeds, sources, pace, resumed),
      now,
      pace,
    };
  });
}

/** Fill in one planet. */
function live(
  app: App,
  tx: Db,
  due: ReturnType<typeof planetsToLive>[number],
  changes: { left: number },
): void {
  const { row, residents, happenings, now, pace } = due;
  const isFirst = row.livedTo === null;
  let mayChange = !isFirst && getSettings(app).evolves;
  const visit: Visit = {
    app,
    tx,
    row,
    pace,
    motif:
      readMotif(row.influence) ??
      readMotif(motifIn(row.recipe)) ??
      random(row.seed, "motif").pick(MOTIF_KEYS),
    residents,
    bonds: bondsAmong(tx, residents),
    friendly: withFriends(tx, residents),
    recent: tx
      .select({ line: planetEvent.line })
      .from(planetEvent)
      .where(eq(planetEvent.planetId, row.id))
      .orderBy(desc(planetEvent.at), desc(planetEvent.id))
      .limit(REMEMBERED)
      .all()
      .map(({ line }) => line)
      .reverse(),
    marks: readMarks(row.marks),
    mayChange: () => mayChange && changes.left > 0,
    changed: () => {
      mayChange = false;
      changes.left--;
    },
  };
  if (isFirst) {
    write(visit, { key: "found", at: time(row.revealedAt ?? row.createdAt), kind: "found", lines: FOUND });
    introduce(visit, stamp(now));
  }
  for (const happening of happenings) {
    const { at } = happening;
    if (happening.what === "arrival") {
      const { id, kind, placedAt } = happening.who;
      const lines = kind === "flora" ? PLANTED : ARRIVED;
      write(visit, { key: `in:${id}:${placedAt}`, at, kind: "arrival", lines, one: id, isBig: true });
    } else if (happening.what === "deed") tellDeed(visit, at, happening.deed);
    else passTime(visit, happening.moment);
  }
  for (const [pair, { isChanged, ...values }] of visit.bonds) {
    if (!isChanged) continue;
    const [oneId, otherId] = pair.split(" ") as [string, string];
    tx.insert(bond)
      .values({ oneId, otherId, ownerId: app.ownerId, ...values })
      .onConflictDoUpdate({ target: [bond.oneId, bond.otherId], set: values })
      .run();
  }
  tx.update(planet)
    .set({ livedTo: stamp(now), marks: JSON.stringify(visit.marks) })
    .where(eq(planet.id, row.id))
    .run();
  tx.run(
    sql`delete from ${planetEvent} where ${planetEvent.planetId} = ${row.id} and ${planetEvent.big} = 0 and ${planetEvent.kind} <> 'changing' and ${planetEvent.id} not in (select id from ${planetEvent} where ${planetEvent.planetId} = ${row.id} and ${planetEvent.big} = 0 order by ${planetEvent.at} desc, ${planetEvent.id} desc limit ${KEPT})`,
  );
}
function motifIn(recipe: string | null): string | null {
  try {
    return (JSON.parse(recipe ?? "null") as { motif?: string } | null)?.motif ?? null;
  } catch {
    return null;
  }
}

/** A find that was placed or changed by a clock that was far ahead would do nothing until then. */
async function bringBack(app: App, ids: string[]): Promise<void> {
  const [now, late] = [app.timestamp(), stamp(app.clock.now().getTime() + DAY)];
  const isAhead = and(
    sql`${specimen.planetId} in ${among(ids)}`,
    eq(specimen.ownerId, app.ownerId),
    or(gt(specimen.placedAt, late), gt(specimen.evolvedAt, late)),
  );
  if (!app.db.select({ id: specimen.id }).from(specimen).where(isAhead).limit(1).get()) return;
  await app.write(
    (tx) =>
      tx
        .update(specimen)
        .set({
          placedAt: sql`iif(${specimen.placedAt} > ${late}, ${now}, ${specimen.placedAt})`,
          evolvedAt: sql`iif(${specimen.evolvedAt} > ${late}, ${now}, ${specimen.evolvedAt})`,
        })
        .where(isAhead)
        .run(),
    { isSearched: false },
  );
}

/** Planets filled in by one transaction, so a save never waits long. */
const TOGETHER_MOST = 8;

/** Planets that a visit after an absence fills in, those on screen first and then the ones left alone for longest. */
const MOST_VISITED = 100;
function withOthers(app: App, ids: string[]): string[] {
  const others = app.db
    .select({ id: planet.id })
    .from(planet)
    .where(and(isOpen(app), sql`${planet.id} not in ${among(ids)}`))
    .orderBy(planet.livedTo, planet.id)
    .limit(Math.max(0, MOST_VISITED - ids.length))
    .all();
  return [...ids, ...others.map(({ id }) => id)];
}

/** Fill in the time since the last look, on these planets only. Most visits have nothing to write. */
export async function visitPlanets(app: App, input: z.output<typeof liveInput>): Promise<Lived> {
  const since = input.since && isAway(app, input.since) ? input.since : null;
  // What happened while the reader was away is told about every planet, also those a search leaves out.
  const ids = since ? withOthers(app, input.ids) : input.ids;
  await settleChanges(app);
  let changed = false;
  const changes = { left: MOST_CHANGES };
  if (getSettings(app).planetLife !== "off") {
    await bringBack(app, ids);
    for (let from = 0; from < ids.length; from += TOGETHER_MOST) {
      // Other requests go in between.
      if (from) await pause();
      const some = ids.slice(from, from + TOGETHER_MOST);
      const isDue = ({ row, happenings, now }: ReturnType<typeof planetsToLive>[number]) =>
        // A clock that was far ahead once must not keep a planet silent until then.
        row.livedTo === null || happenings.length > 0 || time(row.livedTo) > now + DAY;
      const due = planetsToLive(app, app.db, some)
        .filter(isDue)
        .map(({ row }) => row.id);
      if (!due.length) continue;
      await app.write(
        (tx) => {
          // Read again, because another tab may have been first.
          for (const one of planetsToLive(app, tx, due).filter(isDue)) live(app, tx, one, changes);
        },
        { isSearched: false },
      );
      changed = true;
    }
  }
  return { changed, isWaiting: changesWaiting(app) > 0, away: since ? awaySince(app, since) : null };
}

/** Home looks at a few planets with residents, those not looked at for longest, and says what happened last. */
const ASKED = 8;
export async function visitQuietest(app: App): Promise<PlanetsNews> {
  const ids = app.db
    .select({ id: planet.id })
    .from(planet)
    .where(and(isOpen(app), sql`${residentsOf} > 0`))
    .orderBy(planet.livedTo, planet.id)
    .limit(ASKED)
    .all()
    .map(({ id }) => id);
  const { changed, isWaiting } = await visitPlanets(app, { ids });
  return { changed, isWaiting, news: latestNews(app, 1)[0] ?? null };
}

/* Reading the log. */

const one = alias(specimen, "one");
const other = alias(specimen, "other");
const columns = {
  id: planetEvent.id,
  key: sql<string>`${planetEvent.at}`,
  at: planetEvent.at,
  kind: planetEvent.kind,
  big: planetEvent.big,
  line: planetEvent.line,
  form: planetEvent.form,
  a: {
    id: one.id,
    name: one.name,
    nickname: one.nickname,
    forming: one.forming,
    kind: one.kind,
  },
  b: {
    id: other.id,
    name: other.name,
    nickname: other.nickname,
    forming: other.forming,
    kind: other.kind,
  },
  work: { id: book.id, title: book.title, hiddenAt: book.hiddenAt },
};
type Named = Pick<typeof specimen.$inferSelect, "id" | "name" | "nickname" | "forming" | "kind">;
const linkTo = (find: Named | null): LogPart => (find ? { find: find.id, name: nameOf(find) } : "someone");

const entries = (app: App) =>
  app.db
    .select(columns)
    .from(planetEvent)
    .leftJoin(one, eq(one.id, planetEvent.oneId))
    .leftJoin(other, eq(other.id, planetEvent.otherId))
    .leftJoin(book, eq(book.id, planetEvent.bookId))
    .$dynamic();
type EventRow = Omit<ReturnType<ReturnType<typeof entries>["all"]>[number], "key">;

/** Names are filled in now, so a new nickname shows everywhere and a hidden work is never named. */
function present(app: App, row: EventRow): LogEntry {
  const formName = (number: number) =>
    row.a &&
    app.db
      .select({ name: specimenForm.name })
      .from(specimenForm)
      .where(and(eq(specimenForm.specimenId, row.a.id), eq(specimenForm.number, number)))
      .get()?.name;
  const now = row.form && formName(row.form);
  // What it was called when it changed, so the line does not say that it became itself.
  const was = row.form && row.a && (row.a.nickname || `the ${formName(row.form - 1) ?? row.a.name}`);
  return {
    id: row.id,
    at: row.at,
    kind: row.kind as EventKind,
    isBig: row.big,
    parts: partsOf(row.line, {
      a: was ? { find: row.a!.id, name: was } : linkTo(row.a),
      b: linkTo(row.b),
      work: row.work && !row.work.hiddenAt ? { name: row.work.title, work: row.work.id } : "a work",
      now: now ? `the ${now}` : "something new",
    }),
  };
}

/** One page of a planet's log, newest first. */
export function readLog(
  app: App,
  planetId: string,
  { big, after }: { big: boolean; after: string | null },
): LogPage {
  findPlanet(app, app.db, planetId);
  const rows = entries(app)
    .where(
      and(
        eq(planetEvent.planetId, planetId),
        lte(planetEvent.at, app.timestamp()),
        big ? eq(planetEvent.big, true) : undefined,
        readCursor(after, planetEvent.at, planetEvent.id, true),
      ),
    )
    .orderBy(desc(planetEvent.at), desc(planetEvent.id))
    .limit(PAGE + 1)
    .all();
  const { items, next } = pageOf(rows, PAGE);
  return { entries: items.map((row) => present(app, row)), next };
}

/** The newest big moments of all planets. */
export function latestNews(app: App, limit: number, since = ""): PlanetNews[] {
  return entries(app)
    .where(
      and(
        eq(planetEvent.ownerId, app.ownerId),
        sql`${planetEvent.big} = 1`,
        gt(planetEvent.at, since),
        lte(planetEvent.at, app.timestamp()),
      ),
    )
    .orderBy(desc(planetEvent.at))
    .limit(limit)
    .all()
    .flatMap((row) => {
      const home = app.db
        .select({ id: planet.id, name: planetName })
        .from(planet)
        .innerJoin(planetEvent, eq(planetEvent.planetId, planet.id))
        .where(eq(planetEvent.id, row.id))
        .get();
      return home ? { ...present(app, row), planet: home } : [];
    });
}

/** The latest entry about one find, wherever it happened. */
export function latelyOf(app: App, id: string): LogEntry | null {
  const row = entries(app)
    .where(
      and(or(eq(planetEvent.oneId, id), eq(planetEvent.otherId, id)), lte(planetEvent.at, app.timestamp())),
    )
    .orderBy(desc(planetEvent.at), desc(planetEvent.id))
    .limit(1)
    .get();
  return row ? present(app, row) : null;
}

/** An absence shorter than this is no absence. */
const AWAY = DAY;
const SHOWN_AWAY = 3;
const isAway = (app: App, since: string) => app.clock.now().getTime() - time(since) >= AWAY;
function awaySince(app: App, since: string): Lived["away"] {
  const { total } = app.db
    .select({ total: count() })
    .from(planetEvent)
    .innerJoin(planet, eq(planet.id, planetEvent.planetId))
    .where(and(isOpen(app), gt(planetEvent.at, since), lte(planetEvent.at, app.timestamp())))
    .get()!;
  return total ? { total, big: latestNews(app, SHOWN_AWAY, since) } : null;
}
