import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { visitPlanets } from "@/features/worlds/server/living";
import type { Settings } from "@/features/settings/shared/settings";
import * as words from "@/features/worlds/shared/log-words";
import { MOTIF_KEYS } from "@/features/worlds/shared/motifs";
import {
  DAY,
  friendPath,
  isActive,
  isReady,
  type Lived,
  type LogPage,
  momentsBetween,
  partsOf,
  placePath,
} from "@/features/worlds/shared/planet-life";
import { random } from "@/features/worlds/shared/random";
import { makeFauna, makeFlora, signatureOf } from "@/features/worlds/shared/specimens";
import type { SpecimenPage } from "@/features/worlds/shared/worlds";
import {
  bond,
  creature,
  essay,
  planet,
  planetEvent,
  planetSource,
  specimen,
  specimenForm,
} from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

let app: TestApp;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  return reply.body;
};
const set = (values: Partial<Settings>) => ok("PATCH", "/settings", values);
const visit = (ids: string[], since?: string): Promise<Lived> => ok("POST", "/planets/live", { ids, since });
const log = (id: string, query = ""): Promise<LogPage> => ok("GET", `/planets/${id}/log?${query}`);
const entry = (id: string): Promise<SpecimenPage> => ok("GET", `/journal/${id}`);
const events = (planetId: string) =>
  app.db
    .select()
    .from(planetEvent)
    .where(eq(planetEvent.planetId, planetId))
    .orderBy(planetEvent.at, planetEvent.id)
    .all();
const said = (page: LogPage) =>
  page.entries.map(({ parts }) =>
    parts.map((part) => (typeof part === "string" ? part : part.name)).join(""),
  );

function addPlanet(id: string, values: Partial<typeof planet.$inferInsert> = {}) {
  const now = app.timestamp();
  app.db
    .insert(planet)
    .values({
      ...{ id, ownerId: app.ownerId, seed: id, name: id, growsFrom: now, createdAt: now, revealedAt: now },
      ...{ recipe: JSON.stringify({ motif: "forest" }), ...values },
    })
    .run();
}
const HOME = { motif: "forest", influence: null, settled: true, plants: [] } as const;
/** Someone who has lived on a planet for so many days. */
function addFind(
  id: string,
  planetId: string | null,
  {
    kind = "fauna" as "fauna" | "flora",
    days = 0,
    ...values
  }: Record<string, unknown> & { kind?: "fauna" | "flora"; days?: number } = {},
) {
  const recipe =
    kind === "fauna"
      ? makeFauna(id, 0, HOME, {
          ...{
            v: 1,
            plan: "walker",
            wide: 7,
            tall: 7,
            legs: 4,
            reach: 5,
            tail: "fan",
            crest: "ears",
            lift: 0,
          },
        } as never)
      : makeFlora(id, 0, HOME);
  const at = new Date(app.clock.now().getTime() - days * DAY).toISOString();
  app.db
    .insert(specimen)
    .values({
      ...{ id, ownerId: app.ownerId, kind, tier: recipe.tier, name: `${recipe.name} ${id}` },
      ...{ signature: signatureOf(recipe), offers: recipe.offers, needs: recipe.needs },
      ...{ recipe: JSON.stringify({ ...recipe, name: `${recipe.name} ${id}` }), foundAt: at },
      ...{ planetId, placedAt: planetId ? at : null, ...values },
    })
    .run();
}
async function days(count: number, ids: string[]) {
  for (let day = 0; day < count; day++) {
    app.testClock.advance(DAY);
    await visit(ids);
  }
}
const row = (id: string) => app.db.select().from(specimen).where(eq(specimen.id, id)).get()!;

describe("LIFE-01 a log on every planet", () => {
  it("tells of an empty planet, newest first, and says nothing twice when it is opened again", async () => {
    addPlanet("empty");
    await visit(["empty"]);
    expect(said(await log("empty"))).toEqual(["You found this planet."]);
    app.testClock.advance(5 * DAY);
    expect((await visit(["empty"])).changed).toBe(true);
    const page = await log("empty");
    expect(page.entries.length).toBeGreaterThan(5);
    expect(page.entries.map(({ at }) => at)).toEqual(
      page.entries
        .map(({ at }) => at)
        .sort()
        .reverse(),
    );
    expect(said(page).join(" ")).not.toMatch(/[{}]|undefined/);
    expect((await visit(["empty"])).changed).toBe(false);
    expect(await log("empty")).toEqual(page);
  });

  it("survives a backup and a restore with every kind of entry", async () => {
    await friends();
    const { id: bookId } = await ok("POST", "/books", { title: "The Sea", author: "A. Vale" });
    app.db.insert(planetSource).values({ planetId: "home", bookId, addedAt: app.timestamp() }).run();
    app.testClock.advance(1000);
    await ok("POST", "/notes", { kind: "thought", text: "Salt", books: [bookId] });
    addFind("late", "home");
    await untilForm(2);
    app.db.update(planetEvent).set({ waits: true }).where(eq(planetEvent.kind, "evolved")).run();
    const kinds = new Set(events("home").map(({ kind }) => kind));
    for (const kind of ["found", "work", "arrival", "evolved", "meeting", "sky"])
      expect([...kinds]).toContain(kind);
    const made = await ok("POST", "/backup");
    const file = await browse("GET", `/backup/files/${made.id}`);
    const checked = await browse("POST", "/restore", Buffer.from(await file.response.arrayBuffer()));
    expect(checked).toMatchObject({ status: 200 });
  });

  it("goes on after a clock that was far ahead when Pace was turned on again", async () => {
    addPlanet("ahead");
    await visit(["ahead"]);
    await set({ planetLife: "off" });
    app.testClock.advance(400 * DAY);
    await set({ planetLife: "normal" });
    app.testClock.advance(-398 * DAY);
    await visit(["ahead"]);
    const { length } = events("ahead");
    await days(3, ["ahead"]);
    expect(events("ahead").length).toBeGreaterThan(length);
  });

  it("brings back someone who was placed or changed while the clock was far ahead", async () => {
    addPlanet("home");
    await visit(["home"]);
    addFind("a", null);
    addFind("b", null);
    app.testClock.advance(365 * DAY);
    await ok("POST", "/planets/place", { moves: ["a", "b"].map((id) => ({ id, to: "home" })) });
    app.db.update(specimen).set({ evolvedAt: app.timestamp() }).where(eq(specimen.id, "b")).run();
    app.testClock.advance(-365 * DAY);
    await days(5, ["home"]);
    const own = events("home").filter(({ oneId }) => oneId === "a");
    expect(own.filter(({ kind }) => kind === "arrival")).toHaveLength(1);
    expect(own.length).toBeGreaterThan(1);
    expect(row("b").evolvedAt! <= app.timestamp()).toBe(true);
  });

  it("fills in a planet whose stored values are damaged", async () => {
    addPlanet("odd", { livedTo: "never", marks: "[" });
    addFind("a", "odd", { days: 2 });
    const { recipe } = row("a");
    app.db
      .update(specimen)
      .set({ recipe: JSON.stringify({ ...JSON.parse(recipe), roots: "none" }) })
      .run();
    expect((await visit(["odd"])).changed).toBe(true);
    expect(events("odd").length).toBeGreaterThan(0);
  });

  it("lets other requests through between planets", async () => {
    const ids = Array.from({ length: 24 }, (_, at) => `many${at}`);
    for (const id of ids) addPlanet(id);
    let turns = 0;
    const count = () => void (turns++, (timer = setImmediate(count)));
    let timer = setImmediate(count);
    await visitPlanets(app, { ids });
    clearImmediate(timer);
    expect(turns).toBeGreaterThanOrEqual(2);
  });

  it("gives the same days to one long visit and to many short ones", async () => {
    addPlanet("once");
    addPlanet("often", { seed: "once" });
    await visit(["once", "often"]);
    for (let at = 0; at < 6; at++) {
      app.testClock.advance(DAY / 2);
      await visit(["often"]);
    }
    await visit(["once"]);
    const lines = (id: string) => events(id).map(({ at, line }) => [at, line]);
    expect(lines("once")).toEqual(lines("often"));
  });

  it("fills in seven days at most", async () => {
    addPlanet("left");
    await visit(["left"]);
    const last = app.timestamp();
    app.testClock.advance(60 * DAY);
    await visit(["left"]);
    const since = events("left").filter(({ at }) => at > last);
    expect(since.length).toBeGreaterThan(6);
    expect(since[0]!.at >= new Date(app.clock.now().getTime() - 7 * DAY).toISOString()).toBe(true);
  });

  it("waits when the clock is set back, and goes on after one that was far ahead", async () => {
    addPlanet("clock");
    await visit(["clock"]);
    app.testClock.advance(3 * DAY);
    await visit(["clock"]);
    const before = events("clock");
    app.testClock.advance(-DAY / 2);
    expect((await visit(["clock"])).changed).toBe(false);
    app.testClock.advance(DAY / 2);
    await visit(["clock"]);
    expect(events("clock")).toEqual(before);
    // What was told on a wrong day stays out of sight, and nothing is told twice.
    app.testClock.advance(-2.5 * DAY);
    await visit(["clock"]);
    expect((await log("clock")).entries.every(({ at }) => at <= app.timestamp())).toBe(true);
    app.testClock.advance(3 * DAY);
    await visit(["clock"]);
    const ids = events("clock").map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("writes one log when two tabs open at once", async () => {
    // The twin is opened by one tab only, so both must end the same.
    for (const id of ["tabs", "twin"]) {
      addPlanet(id, { seed: "same" });
      addFind(`${id}-a`, id, { days: 30 });
      addFind(`${id}-b`, id, { days: 30, kind: "flora" });
    }
    for (const one of ["a", "b"]) {
      const { recipe, offers, needs } = row(`tabs-${one}`);
      app.db
        .update(specimen)
        .set({ recipe, offers, needs })
        .where(eq(specimen.id, `twin-${one}`))
        .run();
    }
    await set({ evolves: false });
    const told = (id: string) => events(id).map(({ at, kind, line }) => [at, kind, line]);
    const meetings = () => app.db.select().from(bond).orderBy(bond.oneId).all();
    await visit(["tabs", "twin"]);
    app.testClock.advance(4 * DAY);
    await Promise.all([visit(["tabs"]), visit(["tabs"]), visit(["tabs"])]);
    await visit(["twin"]);
    expect(told("tabs")).toEqual(told("twin"));
    expect(told("tabs").length).toBeGreaterThan(5);
    const [tabs, twin] = meetings();
    expect(tabs!.meetings).toBe(twin!.meetings);
  });

  it("follows the pace, and does nothing while it is off", async () => {
    const perDay = (pace: "quiet" | "normal" | "lively", residents: number) =>
      momentsBetween("pace", 0, 100 * DAY).filter((moment) => isActive("pace", moment, pace, residents))
        .length / 100;
    expect(perDay("quiet", 0)).toBeCloseTo(1, 0);
    expect(perDay("normal", 0)).toBeCloseTo(2, 0);
    expect(perDay("normal", 12)).toBeCloseTo(4, 0);
    expect(perDay("lively", 12)).toBeCloseTo(8, 0);
    addPlanet("off");
    await visit(["off"]);
    await set({ planetLife: "off" });
    app.testClock.advance(5 * DAY);
    expect((await visit(["off"])).changed).toBe(false);
    await set({ planetLife: "lively" });
    await visit(["off"]);
    // The days it stood still are not filled in.
    expect(events("off")).toHaveLength(1);
    app.testClock.advance(DAY);
    await visit(["off"]);
    expect(events("off").length).toBeGreaterThan(1);
  });

  it("fills in nothing from the time Pace was off, also where nobody had looked yet", async () => {
    addPlanet("found");
    await set({ planetLife: "off" });
    app.testClock.advance(20 * DAY);
    await set({ planetLife: "lively" });
    const since = app.timestamp();
    app.testClock.advance(DAY);
    await visit(["found"]);
    const own = events("found").filter(({ kind }) => kind !== "found");
    expect(own.length).toBeGreaterThan(0);
    expect(own.every(({ at }) => at >= since)).toBe(true);
  });

  it("keeps the newest 200 everyday entries and every big moment", async () => {
    addPlanet("old");
    await visit(["old"]);
    const at = (minute: number) => new Date(app.clock.now().getTime() + minute * 60_000).toISOString();
    const base = { ownerId: app.ownerId, planetId: "old", line: "It rained." };
    for (let one = 0; one < 300; one++)
      app.db
        .insert(planetEvent)
        .values({ ...base, id: `x${one}`, at: at(one), kind: "sky", big: one < 5 })
        .run();
    app.testClock.advance(3 * DAY);
    await visit(["old"]);
    const all = events("old");
    expect(all.filter(({ big }) => !big)).toHaveLength(200);
    expect(all.filter(({ big }) => big)).toHaveLength(5);
    const first = await log("old");
    expect(first.entries).toHaveLength(40);
    const second = await log("old", `after=${encodeURIComponent(first.next!)}`);
    expect(second.entries.some(({ id }) => first.entries.some((one) => one.id === id))).toBe(false);
    expect((await log("old", "big=1")).entries).toHaveLength(5);
  });

  it("leaves three lasting marks at most, each once", async () => {
    addPlanet("marked");
    await set({ planetLife: "lively" });
    await visit(["marked"]);
    await days(200, ["marked"]);
    const marks = JSON.parse(app.db.select().from(planet).where(eq(planet.id, "marked")).get()!.marks);
    expect(marks).toHaveLength(3);
    expect(new Set(marks.map(({ kind }: { kind: string }) => kind)).size).toBe(3);
    const { planet: shown } = await ok("GET", "/planets/marked");
    expect(shown.marks).toEqual(marks);
  });
});

describe("LIFE-02 friendships", () => {
  it("announces who moves in, once, and lets nobody act before they came", async () => {
    addPlanet("home");
    addFind("a", "home");
    await visit(["home"]);
    app.testClock.advance(2 * DAY);
    addFind("late", "home");
    const came = app.timestamp();
    app.testClock.advance(4 * DAY);
    await visit(["home"]);
    const own = events("home").filter(({ oneId, otherId }) => [oneId, otherId].includes("late"));
    expect(own[0]).toMatchObject({ kind: "arrival", at: came, big: true });
    expect(own.filter(({ kind }) => kind === "arrival")).toHaveLength(1);
    expect(own.length).toBeGreaterThan(1);
  });

  it("announces someone who was placed before its design was ready", async () => {
    addPlanet("home");
    await visit(["home"]);
    app.testClock.advance(1000);
    addFind("egg", "home", { forming: true });
    app.testClock.advance(1000);
    await visit(["home"]);
    expect(events("home").at(-1)).toMatchObject({ kind: "arrival", oneId: "egg" });
    expect(said(await log("home")).join()).not.toContain(row("egg").name);
    app.testClock.advance(3 * DAY);
    await visit(["home"]);
    // Until it is ready it does nothing.
    expect(events("home").filter(({ oneId, otherId }) => [oneId, otherId].includes("egg"))).toHaveLength(1);
    app.db.update(specimen).set({ forming: false }).run();
    await days(5, ["home"]);
    const own = events("home").filter(({ oneId, otherId }) => [oneId, otherId].includes("egg"));
    expect(own.length).toBeGreaterThan(1);
    expect(own.filter(({ kind }) => kind === "arrival")).toHaveLength(1);
  });

  it("makes friends after five good meetings, and moving away changes nothing", async () => {
    addPlanet("home");
    addPlanet("other");
    addFind("a", "home", { offers: "light", needs: "sound" });
    addFind("b", "home", { offers: "seed", needs: "water" });
    await visit(["home"]);
    const together = () =>
      events("home").filter(
        ({ kind, oneId, otherId }) => ["meeting", "friends"].includes(kind) && oneId && otherId,
      );
    for (let day = 0; day < 40 && !together().some(({ kind }) => kind === "friends"); day++)
      await days(1, ["home"]);
    const met = together();
    const started = app.db.select().from(bond).get()!;
    expect(started.friendsAt).not.toBeNull();
    expect(met.findIndex(({ kind }) => kind === "friends") + 1).toBe(5);
    expect(met.filter(({ kind }) => kind === "friends")).toHaveLength(1);
    expect((await entry("a")).friends.map(({ friend }) => friend.id)).toEqual(["b"]);
    await ok("POST", "/planets/place", { moves: [{ id: "a", to: "other" }] });
    await days(3, ["home", "other"]);
    expect((await entry("b")).friends.map(({ friend }) => friend.id)).toEqual(["a"]);
    const { news } = await ok("POST", "/planets/news");
    expect(news.planet.id).toBe("other");
    expect(news.kind).toBe("arrival");
  });

  it("starts pairs the journal showed together with three meetings", async () => {
    addPlanet("home");
    addFind("giver", "home", { days: 30, offers: "light", needs: "sound" });
    addFind("guest", "home", { days: 29, offers: "seed", needs: "light" });
    addFind("apart", "home", { days: 28, offers: "water", needs: "perch" });
    // Found just now, so nothing has happened yet.
    await visit(["home"]);
    expect(app.db.select().from(bond).all()).toMatchObject([
      { oneId: "giver", otherId: "guest", meetings: 3, friendsAt: null },
    ]);
    app.db.delete(specimen).where(eq(specimen.id, "apart")).run();
    for (let day = 0; day < 40 && !app.db.select().from(bond).get()!.friendsAt; day++)
      await days(1, ["home"]);
    const met = events("home").filter(({ kind }) => ["meeting", "friends"].includes(kind));
    expect(met.findIndex(({ kind }) => kind === "friends") + 1).toBe(2);
  });

  it("shows new names in old entries, hides hidden works and forgets who is gone", async () => {
    addPlanet("home");
    const { id: bookId } = await ok("POST", "/books", { title: "Zephyr Harbor", author: "A. Vale" });
    app.db.insert(planetSource).values({ planetId: "home", bookId, addedAt: app.timestamp() }).run();
    addFind("a", "home");
    await visit(["home"]);
    app.testClock.advance(1000);
    await ok("POST", "/notes", { kind: "thought", text: "A private thought", books: [bookId] });
    app.testClock.advance(DAY);
    await visit(["home"]);
    const works = () => events("home").filter(({ kind }) => kind === "work");
    expect(works()).toHaveLength(1);
    expect(said(await log("home")).join()).toContain("Zephyr Harbor");
    await ok("PUT", "/journal/a", { baseRevision: 1, nickname: "Pip", observation: "" });
    expect(said(await log("home")).join()).toContain("Pip");
    await ok("POST", `/books/${bookId}/hide`);
    const shown = JSON.stringify(await log("home"));
    expect(shown).not.toMatch(/Zephyr|private/);
    app.db.delete(specimen).where(eq(specimen.id, "a")).run();
    expect(events("home").some(({ oneId }) => oneId === "a")).toBe(false);
  });

  it("says nothing about an essay from before its creature moved in", async () => {
    addPlanet("home");
    await visit(["home"]);
    app.testClock.advance(DAY);
    await ok("POST", "/essays", { books: [] });
    app.testClock.advance(1000);
    addFind("a", "home");
    const { id: own } = app.db.select().from(creature).get()!;
    app.db.update(specimen).set({ id: own }).where(eq(specimen.id, "a")).run();
    app.testClock.advance(1000);
    await visit(["home"]);
    expect(events("home").filter(({ kind }) => kind === "work")).toEqual([]);
    app.db.update(essay).set({ modifiedAt: app.timestamp() }).run();
    app.testClock.advance(1000);
    app.db.update(essay).set({ modifiedAt: app.timestamp() }).run();
    await visit(["home"]);
    expect(events("home").filter(({ kind }) => kind === "work")).toHaveLength(1);
  });

  it("adds three entries a day at most from what the reader wrote", async () => {
    addPlanet("home");
    await visit(["home"]);
    for (let at = 0; at < 6; at++) {
      const { id: bookId } = await ok("POST", "/books", { title: `Work ${at}`, author: "A. Vale" });
      app.db.insert(planetSource).values({ planetId: "home", bookId, addedAt: app.timestamp() }).run();
      app.testClock.advance(1000);
      for (let more = 0; more < 3; more++)
        await ok("POST", "/notes", { kind: "thought", text: `Thought ${more}`, books: [bookId] });
    }
    app.testClock.advance(1000);
    await visit(["home"]);
    expect(events("home").filter(({ kind }) => kind === "work")).toHaveLength(3);
  });
});

/** Two friends who have lived together for a while, so one can change. */
async function friends() {
  addPlanet("home");
  addFind("a", "home", { days: 30, nickname: "Pip", observation: "It hums.", favorite: true });
  addFind("b", "home", { days: 30, kind: "flora" });
  app.db
    .insert(bond)
    .values({
      oneId: "a",
      otherId: "b",
      ownerId: app.ownerId,
      meetings: 5,
      lastAt: app.timestamp(),
      friendsAt: app.timestamp(),
    })
    .run();
  await visit(["home"]);
}
async function untilForm(form: number, most = 60) {
  for (let day = 0; day < most && row("a").form < form; day++) await days(1, ["home"]);
}

describe("LIFE-03 evolution", () => {
  it("changes someone who is ready, twice at most, and keeps what the reader gave it", async () => {
    await friends();
    const before = row("a");
    // The first visit after an update changes nobody.
    expect(before.form).toBe(1);
    await untilForm(2);
    const second = row("a");
    expect(second).toMatchObject({
      ...{
        form: 2,
        nickname: "Pip",
        observation: "It hums.",
        favorite: true,
        planetId: "home",
        tier: before.tier,
      },
      ...{
        offers: before.offers,
        needs: before.needs,
        revision: before.revision,
        seenAt: null,
        evolving: null,
      },
    });
    expect(second.name).not.toBe(before.name);
    await ok("PUT", "/journal/a", { baseRevision: 1, nickname: "", observation: "It hums." });
    const [line] = said(await log("home", "big=1")).filter((one) => one.includes(second.name));
    expect(line!.toLowerCase()).toContain(before.name.toLowerCase());
    await ok("PUT", "/journal/a", { baseRevision: 2, nickname: "Pip", observation: "It hums." });
    const told = events("home").find(({ kind }) => kind === "evolved")!;
    expect(told).toMatchObject({ big: true, form: 2, oneId: "a" });
    expect(said(await log("home", "big=1")).join()).toContain(second.name);
    const at = Date.parse(second.evolvedAt!);
    await untilForm(3);
    expect(Date.parse(row("a").evolvedAt!) - at).toBeGreaterThanOrEqual(14 * DAY);
    await days(60, ["home"]);
    const page = await entry("a");
    expect(page).toMatchObject({ form: 3, isHeld: false, isEvolving: false });
    expect(page.forms.map(({ number }) => number)).toEqual([1, 2, 3]);
    expect(new Set(page.forms.map(({ name }) => name)).size).toBe(3);
    expect(page.forms[0]!.why).toBe("");
    expect(page.forms[1]!.why).toMatch(/^Evolved .+\.$/);
    expect(page.recipe && signatureOf(page.recipe)).toBe(row("a").signature);
    expect(row("b").form).toBe(1);
  });

  it.each([
    [7, null, true],
    [6.99, null, false],
    [60, 14, true],
    [60, 13.99, false],
    // Moving in starts the week again, even for someone who changed long ago.
    [6.99, 60, false],
  ])("is ready %p days after moving in and %p days after the last change: %p", (placed, changed, ready) => {
    const now = Date.UTC(2026, 0, 100);
    const ago = (days: number) => new Date(now - days * DAY).toISOString();
    expect(isReady({ placedAt: ago(placed), evolvedAt: changed === null ? null : ago(changed) }, now)).toBe(
      ready,
    );
  });

  it("takes after its friend, and otherwise after its own place", () => {
    const one = { id: "", placedAt: "", offers: "light", needs: "seed", temperament: "" } as const;
    const path = (plan: string | null, motifs: string[], kind = "fauna") =>
      friendPath({ ...one, kind, plan, motifs } as never);
    expect(path("bird", ["winter"], "flora")).toBe("bloom");
    for (const plan of ["bird", "moth", "owl", "cloud"]) expect(path(plan, ["winter"])).toBe("wind");
    for (const plan of ["fish", "ray", "crab", "jelly", "serpent"])
      expect(path(plan, ["winter"])).toBe("tide");
    for (const plan of ["house", "chair", "book", "lantern"]) expect(path(plan, ["winter"])).toBe("hearth");
    expect(path("walker", ["winter", "star"])).toBe("frost");
    expect(path(null, ["star"])).toBe("star");
    expect(path("walker", [])).toBe("hearth");
    expect(
      ["forest", "desert", "clock", "river", "city", "bell"].map((key) => placePath(key as never)),
    ).toEqual(["bloom", "ember", "moon", "tide", "hearth", "wind"]);
  });

  it("changes nobody on the first visit to a planet found long ago", async () => {
    const long = new Date(app.clock.now().getTime() - 40 * DAY).toISOString();
    await set({ planetLife: "lively" });
    for (let at = 0; at < 8; at++) {
      addPlanet(`old${at}`, { revealedAt: long, createdAt: long });
      addFind(`old${at}-a`, `old${at}`, { days: 30 });
      addFind(`old${at}-b`, `old${at}`, { days: 30, kind: "flora" });
      const pair = { oneId: `old${at}-a`, otherId: `old${at}-b`, ownerId: app.ownerId };
      app.db
        .insert(bond)
        .values({ ...pair, meetings: 9, lastAt: long, friendsAt: long })
        .run();
    }
    const ids = Array.from({ length: 8 }, (_, at) => `old${at}`);
    await visit(ids);
    // Seven days were told, so there was reason enough.
    expect(events("old0").length).toBeGreaterThan(10);
    expect(app.db.select().from(specimenForm).all()).toEqual([]);
    app.testClock.advance(7 * DAY);
    await visit(ids);
    expect(app.db.select().from(specimenForm).all().length).toBeGreaterThan(0);
  });

  it("lets someone change whose only friend has moved away", async () => {
    await friends();
    addPlanet("other");
    app.db.update(specimen).set({ planetId: "other" }).where(eq(specimen.id, "b")).run();
    await untilForm(2);
    expect(row("a").form).toBe(2);
  });

  it("goes back to an earlier form, which holds it, and goes on only from the latest", async () => {
    await friends();
    const first = row("a");
    await untilForm(2);
    const second = row("a");
    expect(await ok("PUT", "/journal/a/form", { form: 1 })).toEqual({ held: true });
    expect(row("a")).toMatchObject({ form: 1, held: true, name: first.name, signature: first.signature });
    await days(40, ["home"]);
    expect(row("a").form).toBe(1);
    // Letting it go is not enough while it shows an earlier form.
    await ok("PUT", "/journal/a/hold", { held: false });
    await days(40, ["home"]);
    expect(row("a").form).toBe(1);
    await ok("PUT", "/journal/a/form", { form: 2 });
    expect(row("a")).toMatchObject({ form: 2, name: second.name });
    expect((await browse("PUT", "/journal/a/form", { form: 3 })).status).toBe(404);
    expect((await browse("PUT", "/journal/b/form", { form: 1 })).status).toBe(404);
    // Only the form it was found in gets another design.
    expect((await browse("POST", "/journal/a/shuffle")).body.error.code).toBe("not_first_form");
    await untilForm(3);
    expect(row("a").form).toBe(3);
  });

  it.each([
    ["it is held", async () => void (await ok("PUT", "/journal/a/hold", { held: true }))],
    ["evolving is off", async () => void (await set({ evolves: false }))],
    [
      "it has no friend",
      async () => void app.db.update(specimen).set({ planetId: null }).where(eq(specimen.id, "b")).run(),
    ],
  ])("never changes while %s", async (reason, prepare) => {
    await friends();
    await prepare();
    if (reason === "it has no friend") app.db.delete(bond).run();
    await days(40, ["home"]);
    expect(row("a").form).toBe(1);
    expect(app.db.select().from(specimenForm).all()).toEqual([]);
  });

  it("waits a week again after a move", async () => {
    await friends();
    addPlanet("other");
    await ok("POST", "/planets/place", { moves: [{ id: "a", to: "other" }] });
    const moved = app.clock.now().getTime();
    await set({ planetLife: "lively" });
    for (let day = 0; day < 60 && row("a").form === 1; day++) await days(1, ["other"]);
    expect(row("a").form).toBe(2);
    expect(Date.parse(row("a").evolvedAt!) - moved).toBeGreaterThanOrEqual(7 * DAY);
  });

  it("takes another name when the first is taken", async () => {
    await friends();
    const visits = async () => {
      app.db.update(planet).set({ livedTo: app.timestamp() }).run();
      await untilForm(2);
      return row("a").name;
    };
    const start = app.clock.now().getTime();
    const before = { row: row("a"), events: events("home"), bonds: app.db.select().from(bond).all() };
    const wanted = await visits();
    // The same days again, now with someone who is called that.
    app.testClock.advance(start - app.clock.now().getTime());
    app.db.delete(planetEvent).run();
    app.db.delete(specimenForm).run();
    app.db.delete(bond).run();
    app.db.update(specimen).set(before.row).where(eq(specimen.id, "a")).run();
    app.db.insert(planetEvent).values(before.events).run();
    app.db.insert(bond).values(before.bonds).run();
    addFind("c", null, { name: wanted });
    const other = await visits();
    expect(row("a").form).toBe(2);
    expect(other).not.toBe(wanted);
  });

  it("never gives a form the name or look of another find", async () => {
    await friends();
    await untilForm(2);
    const { name, signature } = row("a");
    await ok("PUT", "/journal/a/form", { form: 1 });
    const second = app.db.select().from(specimenForm).where(eq(specimenForm.number, 2)).get()!;
    expect(second).toMatchObject({ name, signature });
    // The name of a form that is not shown is still taken.
    expect(() =>
      app.db
        .insert(specimenForm)
        .values({
          specimenId: "b",
          number: 1,
          ownerId: app.ownerId,
          name,
          signature: randomUUID(),
          recipe: "{}",
          at: "",
        })
        .run(),
    ).toThrow(/UNIQUE/);
  });

  it("changes three at most in one visit", async () => {
    const ids = Array.from({ length: 12 }, (_, at) => `p${at}`);
    for (const id of ids) {
      addPlanet(id);
      addFind(`${id}-a`, id, { days: 30 });
      addFind(`${id}-b`, id, { days: 30, kind: "flora" });
      const now = app.timestamp();
      app.db
        .insert(bond)
        .values({
          oneId: `${id}-a`,
          otherId: `${id}-b`,
          ownerId: app.ownerId,
          meetings: 9,
          lastAt: now,
          friendsAt: now,
        })
        .run();
    }
    await visit(ids);
    app.testClock.advance(7 * DAY);
    await visit(ids);
    expect(app.db.select().from(specimen).where(eq(specimen.form, 2)).all()).toHaveLength(3);
  });
});

describe("LIFE-04 news", () => {
  it("says what happened while the reader was away, and nothing after a short break", async () => {
    addPlanet("home");
    addFind("a", "home");
    await visit(["home"]);
    const since = app.timestamp();
    app.testClock.advance(DAY / 2);
    expect((await visit(["home"], since)).away).toBeNull();
    addFind("b", "home");
    app.testClock.advance(3 * DAY);
    const { away } = await visit(["home"], since);
    expect(away!.total).toBeGreaterThan(3);
    expect(away!.big.at(-1)).toMatchObject({ kind: "arrival", planet: { id: "home", name: "home" } });
  });

  it("tells about planets that a search left out, and only once someone was away", async () => {
    addPlanet("shown");
    addPlanet("elsewhere");
    await visit(["shown", "elsewhere"]);
    const since = app.timestamp();
    app.testClock.advance(DAY / 2);
    await visit(["shown"], since);
    expect(events("elsewhere")).toHaveLength(1);
    app.testClock.advance(3 * DAY);
    const { away } = await visit(["shown"], since);
    expect(events("elsewhere").length).toBeGreaterThan(1);
    expect(away!.total).toBe(events("shown").length + events("elsewhere").length - 2);
  });

  it("keeps other readers' planets out", async () => {
    app.library.sqlite.prepare("INSERT INTO owner SELECT 'other', created_at FROM owner LIMIT 1").run();
    addPlanet("theirs", { ownerId: "other" });
    addFind("their-a", "theirs", { ownerId: "other" });
    expect((await visit(["theirs"])).changed).toBe(false);
    // Nothing big has happened to this reader, and nobody else's news is told.
    const base = { ownerId: "other", planetId: "theirs", at: app.timestamp(), kind: "arrival", big: true };
    app.db
      .insert(planetEvent)
      .values({ ...base, id: "their-news", line: "{a} moved in.", oneId: "their-a" })
      .run();
    expect(await ok("POST", "/planets/news")).toMatchObject({ news: null });
    app.db.delete(planetEvent).run();
    expect((await browse("PUT", "/journal/their-a/hold", { held: true })).status).toBe(404);
    expect((await browse("PUT", "/journal/their-a/form", { form: 1 })).status).toBe(404);
    expect(row("their-a").held).toBe(false);
    expect((await browse("GET", "/planets/theirs/log")).status).toBe(404);
    expect(events("theirs")).toEqual([]);
  });
});

describe("LIFE-05 the words", () => {
  const pools = Object.entries(words).flatMap(([name, value]): [string, readonly string[]][] => {
    if (Array.isArray(value) && value.every((one) => typeof one === "string" && one.includes(" ")))
      return [[name, value]];
    return typeof value === "object" && !Array.isArray(value)
      ? Object.entries(value as Record<string, readonly string[]>).map(([key, lines]) => [
          `${name} ${key}`,
          lines,
        ])
      : [];
  });
  it("has no line twice and leaves nothing open", () => {
    for (const [name, lines] of pools) {
      expect([name, new Set(lines).size]).toEqual([name, lines.length]);
      for (const line of lines)
        for (const motif of MOTIF_KEYS) {
          const filled = words.pickLine([line], motif, random("a", "b"), []);
          expect(filled.replace(/\{(a|b|work|now|why)\}/g, "")).not.toMatch(/[{}]|\ba [aeiou]/);
        }
    }
  });
  it("starts a sentence with a capital even when a name comes first", () => {
    expect(partsOf("It hid. {b} saw.", { b: "the Owl" })).toEqual(["It hid. ", "The Owl", " saw."]);
    expect(partsOf("{a} slept near {b}.", { a: { name: "the Fern", find: "1" }, b: "the Owl" })).toEqual([
      { name: "The Fern", find: "1" },
      " slept near ",
      "the Owl",
      ".",
    ]);
  });
  it("rarely repeats a line within a month", async () => {
    for (const residents of [0, 2, 12]) {
      const id = `month${residents}`;
      addPlanet(id);
      for (let at = 0; at < residents; at++)
        addFind(`${id}-${at}`, id, { days: 10, kind: at % 3 ? "fauna" : "flora" });
      await visit([id]);
      await days(30, [id]);
      const lines = events(id).map(({ line, oneId, otherId }) => `${line} ${oneId} ${otherId}`);
      expect(new Set(lines).size / lines.length).toBeGreaterThan(0.95);
      // Even about others, the same words stay away for a while.
      const words = events(id)
        .filter(({ kind }) => ["sky", "day", "meeting", "squabble"].includes(kind))
        .map(({ line }) => line);
      words.forEach((line, at) => expect(words.slice(Math.max(0, at - 20), at)).not.toContain(line));
      if (process.env.SHOW_LOG) console.log(said(await log(id)).join("\n"));
    }
  });
});
