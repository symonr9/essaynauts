import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Settings } from "@/features/settings/shared/settings";
import type {
  Planet,
  PlanetDetails,
  PlanetPage,
  Related,
  Suggestions,
} from "@/features/worlds/shared/planets";
import type { JournalSpread, Settled } from "@/features/worlds/shared/worlds";
import { notesOf } from "@/features/worlds/server/earning";
import { describePlanet } from "@/features/worlds/shared/planet";
import { earning, owner, planet, planetSource, plant, specimen } from "@/server/db/schema";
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
async function settleAll(): Promise<Settled> {
  for (;;) {
    const state: Settled = await ok("POST", "/worlds/settle");
    if (!state.left) return state;
  }
}
const addWork = (title: string, values: object = {}) => {
  app.testClock.advance(1);
  return ok("POST", "/books", { title, author: "A. Vale", ...values });
};
const addWorks = async (count: number, from = 1) => {
  for (let at = from; at < from + count; at++) await addWork(`Work ${at}`);
};
const addNote = (text: string, bookId: string | null, values: object = {}) =>
  ok("POST", "/notes", { kind: "thought", text, books: bookId ? [bookId] : [], ...values });
const planets = (query = ""): Promise<PlanetPage> => ok("GET", `/planets?${query}`);
const planetOf = (id: string): Promise<PlanetDetails> => ok("GET", `/planets/${id}`);
const set = (values: Partial<Settings>) => ok("PATCH", "/settings", values);

const JAN = "2026-01-01T00:00:00.000Z";
function addPlanet(id: string, values: Partial<typeof planet.$inferInsert> = {}) {
  app.db
    .insert(planet)
    .values({
      ...{ id, ownerId: app.ownerId, seed: id, name: id, growsFrom: app.timestamp() },
      ...{ createdAt: JAN, revealedAt: JAN, recipe: "{}", ...values },
    })
    .run();
}
function addFind(id: string, values: Partial<typeof specimen.$inferInsert> = {}) {
  app.db
    .insert(specimen)
    .values({
      ...{ id, ownerId: app.ownerId, kind: "fauna", tier: "common", name: id, signature: id },
      ...{ offers: "seed", needs: "light", recipe: "{}", foundAt: JAN, ...values },
    })
    .run();
}
const place = (moves: { id: string; to: string | null; from?: string | null }[]) =>
  browse("POST", "/planets/place", { moves });
const homes = () =>
  Object.fromEntries(
    app.db
      .select()
      .from(specimen)
      .all()
      .map((row) => [row.id, row.planetId]),
  );

it("PLANET-03: a Quote whose work is hidden gives a plant no themes", async () => {
  const [plantWork, source] = [await addWork("Shown"), await addWork("Hidden")];
  const quote = await ok("POST", "/notes", {
    kind: "quote",
    text: "The clock struck.",
    bookId: plantWork.id,
  });
  const { id } = app.db.select().from(plant).get()!;
  await ok("PATCH", `/notes/${quote.id}`, { baseRevision: 1, bookId: source.id });
  expect(notesOf(app.db, id, 5)).toHaveLength(1);
  await ok("POST", `/books/${source.id}/hide`);
  expect(notesOf(app.db, id, 5)).toEqual([]);
});

describe("PLANET-02 works bring planets", () => {
  it("finds one with the first work and then with every fifth", async () => {
    const found: number[] = [];
    const left: number[] = [];
    for (let at = 1; at <= 11; at++) {
      const { earned } = await addWork(`Work ${at}`);
      if (earned.planets.length) found.push(at);
      left.push(earned.left);
    }
    expect(found).toEqual([1, 6, 11]);
    expect(left).toEqual([5, 4, 3, 2, 1, 5, 4, 3, 2, 1, 5]);
    await settleAll();
    const page = await planets();
    expect(page).toMatchObject({ total: 3, capacity: 12, until: { left: 5, every: 5 } });
    const newest = await planetOf(page.planets[0]!.id);
    expect(newest.sources.map(({ title }) => title)).toEqual([7, 8, 9, 10, 11].map((at) => `Work ${at}`));
    expect(page.planets.every(({ recipe, isNew }) => recipe && isNew)).toBe(true);
    expect(new Set(page.planets.map(({ name }) => name)).size).toBe(3);
  });

  it("waits for five in a library that has planets, and counts an article once it is started", async () => {
    addPlanet("old");
    expect((await addWork("First")).earned).toMatchObject({ planets: [], left: 4 });
    const article = await addWork("Link", { medium: "article" });
    expect(article.earned).toMatchObject({ planets: [], left: null });
    const started = await ok("PATCH", `/books/${article.id}`, { baseRevision: 1, status: "reading" });
    expect(started.earned.left).toBe(3);
    const again = await ok("PATCH", `/books/${article.id}`, { baseRevision: 2, status: "finished" });
    expect(again.earned.left).toBeNull();
    expect((await planets()).until.left).toBe(3);
  });

  it("leaves a hidden work out until it is shown again, and names it nowhere", async () => {
    addPlanet("old");
    const { id } = await addWork("Secret");
    await ok("POST", `/books/${id}/hide`);
    await addWorks(4);
    expect((await planets()).total).toBe(1);
    const shown = await ok("POST", `/books/${id}/unhide`);
    expect(shown.earned.planets).toHaveLength(1);
    await settleAll();
    await ok("POST", `/books/${id}/hide`);
    const [found] = shown.earned.planets;
    const details = await planetOf(found);
    expect(details).toMatchObject({ hidden: 1, sources: { length: 4 } });
    expect(JSON.stringify([details, await planets()])).not.toContain("Secret");
    expect((await planets("q=secret")).total).toBe(0);
  });

  it("keeps the words of a hidden work off its planet, even those that shaped it", async () => {
    const { id, earned } = await addWork("Lighthouse");
    await settleAll();
    const [found] = earned.planets;
    const before = (await planetOf(found)).planet;
    expect(before.recipe!.cue).toEqual({ word: "lighthouse", from: "title" });
    await ok("POST", `/books/${id}/hide`);
    const { planet: after } = await planetOf(found);
    expect(after.recipe).toEqual({ ...before.recipe, cue: { word: "", from: "title" } });
    const { recipe } = await ok("POST", `/planets/${found}/draft`, { mode: "book" });
    expect(JSON.stringify([after, recipe, await planets()]).toLowerCase()).not.toContain("lighthouse");
    expect(describePlanet(after.recipe!, 0).why).toBe("Imagined from the works that led to it.");
  });

  it("keeps those words for when the work is shown again, also through a change of look", async () => {
    const { id, earned } = await addWork("Lighthouse");
    await settleAll();
    const [found] = earned.planets;
    const { cue } = (await planetOf(found)).planet.recipe!;
    await ok("POST", `/books/${id}/hide`);
    const { recipe } = (await planetOf(found)).planet;
    app.db.update(planet).set({ influence: null }).where(eq(planet.id, found!)).run();
    const changed = await ok("PUT", `/planets/${found}`, { recipe: { ...recipe, by: "reader" } });
    expect(JSON.stringify(changed).toLowerCase()).not.toContain("lighthouse");
    await ok("POST", `/books/${id}/unhide`);
    expect((await planetOf(found)).planet.recipe).toMatchObject({ cue, by: "reader" });
  });

  it("never counts a work twice, however often or together it is saved", async () => {
    addPlanet("old");
    const id = randomUUID();
    await Promise.all(Array.from({ length: 6 }, () => addWork("Same", { id })));
    expect((await planets()).until.left).toBe(4);
    await Promise.all([2, 3, 4, 5, 6, 7].map((at) => addWork(`Work ${at}`)));
    expect(app.db.select().from(planet).all()).toHaveLength(2);
    expect((await planets()).until.left).toBe(3);
  });

  it("applies a changed number from then on and keeps what is there", async () => {
    await addWorks(4);
    await set({ worksPerPlanet: 2 });
    expect((await planets()).total).toBe(1);
    expect((await addWork("Next")).earned.planets).toHaveLength(1);
    const sources = app.db.select().from(planetSource).all();
    expect(sources).toHaveLength(5);
    expect((await browse("PATCH", "/settings", { worksPerPlanet: 0 })).status).toBe(400);
    expect((await browse("PATCH", "/settings", { worksPerPlanet: 21 })).status).toBe(400);
  });
});

describe("PLANET-03 Notes grow plants", () => {
  it("plants a seed with the first Note, is full grown at the fifth and starts again at the sixth", async () => {
    const { id } = await addWork("The Lighthouse");
    const seen = [];
    for (let at = 1; at <= 6; at++) seen.push((await addNote(`Tide ${at}`, id)).earned.plant);
    expect(seen.map((one) => [one.notes, one.goal, one.isGrown])).toEqual([
      [1, 5, false],
      [2, 5, false],
      [3, 5, false],
      [4, 5, false],
      [5, 5, true],
      [1, 5, false],
    ]);
    expect(new Set(seen.map((one) => one.id)).size).toBe(2);
    await settleAll();
    const related: Related = await ok("GET", `/books/${id}/related`);
    expect(related).toMatchObject({ total: 1, growing: { notes: 1, goal: 5, youth: "seed" } });
    expect(related.flora[0]).toMatchObject({ id: seen[0].id, planet: null, book: { id } });
    const spread: JournalSpread = await ok("GET", "/spreads");
    expect(spread.totals.flora).toBe(1);
    expect(spread.growing).toHaveLength(1);
  });

  it("keeps a plant's name to itself while it grows, and its shape once that shows", async () => {
    const { id } = await addWork("The Lighthouse");
    let last: { id: string } | null = null;
    for (let at = 0; at < 3; at++) last = (await addNote("The storm broke the lamp", id)).earned.plant;
    await settleAll();
    const growing = await ok("GET", `/plants/${last!.id}`);
    expect(growing).toMatchObject({ youth: "young", picture: { kind: "flora" } });
    expect(Object.keys(growing.picture).sort()).toEqual(["colors", "growth", "kind"]);
    await addNote("Four", id);
    await addNote("Five", id);
    await settleAll();
    const grown = await ok("GET", `/journal/${last!.id}`);
    expect(grown.recipe.growth).toEqual(growing.picture.growth);
    expect((await browse("GET", `/plants/${last!.id}`)).status).toBe(404);
  });

  it("grows plants of their own from Notes about no work, and one plant from a quote's own work", async () => {
    const { id } = await addWork("The Lighthouse");
    const alone = (await addNote("A thought", null)).earned.plant;
    const quote = await ok("POST", "/notes", { kind: "quote", text: "Gate", bookId: id });
    expect(quote.earned.plant.id).not.toBe(alone.id);
    expect((await addNote("Another", null)).earned.plant).toMatchObject({ id: alone.id, notes: 2 });
  });

  it("counts a Note once, keeps the plant's goal and never takes a find back", async () => {
    const { id } = await addWork("The Lighthouse");
    const note = randomUUID();
    await Promise.all([1, 2, 3].map(() => addNote("Same", id, { id: note })));
    expect(app.db.select().from(plant).get()).toMatchObject({ notes: 1, goal: 5 });
    await set({ notesPerPlant: 2 });
    expect((await addNote("Two", id)).earned.plant).toMatchObject({ notes: 2, goal: 5, isGrown: false });
    await ok("POST", `/notes/${note}/trash`);
    expect(app.db.select().from(plant).get()).toMatchObject({ notes: 2 });
    for (let at = 3; at <= 5; at++) await addNote(`More ${at}`, id);
    expect((await addNote("New", id)).earned.plant).toMatchObject({ notes: 1, goal: 2 });
  });

  it("gives nothing for starting or finishing a work", async () => {
    const { id } = await addWork("The Lighthouse");
    await ok("PATCH", `/books/${id}`, { baseRevision: 1, status: "finished" });
    await settleAll();
    expect(app.db.select().from(specimen).all()).toEqual([]);
  });
});

describe("PLANET-04 an import brings a few", () => {
  const work = (at: number) => ({
    ...{ title: `Import ${at}`, author: "A. Vale", medium: "book", kind: null, status: "finished" },
    ...{ url: null, bookId: null },
  });
  const line = (at: number, from: number) => ({
    ...{ id: randomUUID(), kind: "thought", text: `Line ${at}`, comment: "", speaker: "" },
    ...{ work: from, chapter: "", page: "", tags: [], written: null },
  });

  it("gives five planets and one plant for each work at most, in one summary", async () => {
    const works = Array.from({ length: 40 }, (_, at) => work(at));
    const notes = works.flatMap((_, at) => Array.from({ length: at === 0 ? 14 : 1 }, (__, n) => line(n, at)));
    const { added, earned } = await ok("POST", "/note-import", {
      ...{ works, notes, sourceId: null, editor: null, isLast: true },
    });
    expect(added).toBe(53);
    expect(earned.planets).toHaveLength(5);
    expect(earned.many).toMatchObject({ works: 40, notes: 53, plants: { length: 1 }, seeds: 39 });
    expect((await planets()).until.left).toBe(5);
    // Every Note has counted, so nothing is owed later.
    expect(app.db.select().from(earning).where(eq(earning.kind, "note")).all()).toHaveLength(53);
  });
});

describe("PLANET-05 a planet grows", () => {
  const stage = async (id: string) => (await planetOf(id)).planet.stage;
  const later = (days: number) => app.testClock.advance(days * 24 * 60 * 60_000);

  it("fills in with time and never goes back", async () => {
    addPlanet("p");
    expect(await stage("p")).toBe(0);
    later(7);
    expect(await stage("p")).toBe(1);
    later(23);
    expect(await stage("p")).toBe(2);
    await ok("POST", "/planets/seen", { ids: ["p"] });
    later(-30);
    expect(await stage("p")).toBe(2);
  });

  it("fills in with residents and stays when they leave", async () => {
    addPlanet("p");
    for (let at = 0; at < 6; at++) addFind(`f${at}`);
    await place([{ id: "f0", to: "p" }]);
    expect(await stage("p")).toBe(1);
    await place([1, 2, 3, 4].map((at) => ({ id: `f${at}`, to: "p" })));
    expect(await stage("p")).toBe(1);
    await place([{ id: "f5", to: "p" }]);
    expect(await stage("p")).toBe(2);
    await place([0, 1, 2, 3, 4, 5].map((at) => ({ id: `f${at}`, to: null })));
    expect((await planetOf("p")).planet).toMatchObject({ stage: 2, residents: 0 });
  });

  it("does not change when a work is started, finished or edited", async () => {
    const { id, earned } = await addWork("The Lighthouse");
    await settleAll();
    const before = (await planetOf(earned.planets[0])).planet;
    await ok("PATCH", `/books/${id}`, { baseRevision: 1, status: "finished", title: "A Desert" });
    await settleAll();
    expect((await planetOf(earned.planets[0])).planet).toEqual(before);
  });
});

describe("PLANET-06 placing finds", () => {
  it("moves many or none, and puts back exactly what it moved", async () => {
    await set({ planetCapacity: 2 });
    addPlanet("small");
    addPlanet("other");
    addFind("a", { planetId: "other", placedAt: JAN });
    addFind("b");
    addFind("c");
    const full = await place(["a", "b", "c"].map((id) => ({ id, to: "small" })));
    expect(full).toMatchObject({ status: 409, body: { error: { code: "planet_full" } } });
    expect(homes()).toEqual({ a: "other", b: null, c: null });

    const { body } = await place(["a", "b"].map((id) => ({ id, to: "small" })));
    expect(homes()).toEqual({ a: "small", b: "small", c: null });
    expect((await browse("POST", "/planets/place", { moves: body.undo })).status).toBe(200);
    expect(homes()).toEqual({ a: "other", b: null, c: null });
    expect(app.db.select().from(specimen).where(eq(specimen.id, "a")).get()!.placedAt).toBe(JAN);
  });

  it("puts a find back on a planet over its limit, and no more than lived there", async () => {
    addPlanet("p");
    for (const id of ["a", "b", "c"]) addFind(id, { planetId: "p", placedAt: JAN });
    addFind("d");
    await set({ planetCapacity: 1 });
    const { body } = await place([
      { id: "a", to: null },
      { id: "b", to: null },
    ]);
    expect((await browse("POST", "/planets/place", { moves: body.undo })).status).toBe(200);
    expect(homes()).toEqual({ a: "p", b: "p", c: "p", d: null });
    const again = (await place([{ id: "a", to: null }])).body;
    app.db.update(specimen).set({ planetId: "p" }).where(eq(specimen.id, "d")).run();
    expect((await browse("POST", "/planets/place", { moves: again.undo })).status).toBe(409);
  });

  it("refuses another reader's finds and planets, and moves nothing", async () => {
    app.db.insert(owner).values({ id: "other", createdAt: JAN }).run();
    addPlanet("mine");
    addPlanet("theirs", { ownerId: "other" });
    addFind("a", { planetId: "mine" });
    addFind("b", { ownerId: "other", planetId: "theirs" });
    expect((await place([{ id: "a", to: "theirs" }])).status).toBe(404);
    expect((await place([{ id: "b", to: "mine" }])).status).toBe(404);
    expect(homes()).toEqual({ a: "mine", b: "theirs" });
  });

  it("refuses an Undo when someone has moved since or the planet has filled up", async () => {
    await set({ planetCapacity: 1 });
    addPlanet("one");
    addPlanet("two");
    addFind("a", { planetId: "one" });
    addFind("b");
    const { body } = await place([{ id: "a", to: "two" }]);
    await place([{ id: "b", to: "one" }]);
    const filled = await browse("POST", "/planets/place", { moves: body.undo });
    expect(filled.body.error.code).toBe("planet_full");
    await place([{ id: "a", to: null }]);
    const moved = await browse("POST", "/planets/place", { moves: body.undo });
    expect(moved.body.error.code).toBe("moved_since");
    expect(homes()).toEqual({ a: null, b: "one" });
  });

  it("swaps on a full planet, and keeps everyone on one over a lower limit", async () => {
    addPlanet("p");
    for (const id of ["a", "b", "c"]) addFind(id, { planetId: "p" });
    addFind("d");
    await set({ planetCapacity: 1 });
    expect((await planetOf("p")).planet.residents).toBe(3);
    expect((await place([{ id: "d", to: "p" }])).status).toBe(409);
    const swap = [
      { id: "a", to: null },
      { id: "d", to: "p" },
    ];
    expect((await place(swap)).status).toBe(200);
    expect(homes()).toEqual({ a: null, b: "p", c: "p", d: "p" });
  });

  it("holds the limit when two tabs place at once, and refuses what is not the reader's", async () => {
    await set({ planetCapacity: 1 });
    addPlanet("p");
    addPlanet("unopened", { revealedAt: null });
    addFind("a");
    addFind("b");
    const tried = await Promise.all(["a", "b"].map((id) => place([{ id, to: "p" }])));
    expect(tried.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await place([{ id: "a", to: "unopened" }])).status).toBe(404);
    expect((await place([{ id: "nobody", to: "p" }])).status).toBe(404);
    expect(
      (
        await place([
          { id: "a", to: null },
          { id: "a", to: "p" },
        ])
      ).status,
    ).toBe(400);
  });

  it("suggests a planet for everyone there is room for, and moves nobody by itself", async () => {
    await set({ planetCapacity: 2 });
    const { id } = await addWork("The Lighthouse", { genre: "Sea" });
    await settleAll();
    const own = (await planets()).planets[0]!.id;
    addPlanet("far");
    for (const one of ["a", "b", "c", "d", "e"]) addFind(one, { bookId: one < "c" ? id : null });
    const plan: Suggestions = await ok("GET", "/planets/suggest");
    expect(plan).toMatchObject({ moves: { length: 4 }, left: 1 });
    const per = (planetId: string) => plan.moves.filter((move) => move.planetId === planetId);
    expect(per(own)).toHaveLength(2);
    expect(per("far")).toHaveLength(2);
    expect(Object.values(homes()).every((home) => home === null)).toBe(true);
    const moves = plan.moves.map(({ find, planetId }) => ({ id: find.id, to: planetId }));
    expect((await place(moves)).status).toBe(200);
  });
});

describe("PLANET-07 finding a planet", () => {
  it("searches by name and work, narrows by room and favorites, and pages without gaps", async () => {
    const { id } = await addWork("Moby-Dick");
    const own = app.db.select().from(planet).get()!.id;
    await settleAll();
    for (let at = 0; at < 60; at++)
      addPlanet(`p${String(at).padStart(2, "0")}`, { name: `Quiet ${at}`, createdAt: JAN });
    expect((await planets("q=moby")).planets.map((one: Planet) => one.id)).toEqual([own]);
    await ok("PATCH", "/planets/p07", { nickname: "Home" });
    await ok("PATCH", "/planets/p07", { favorite: true });
    expect((await planets("q=home")).planets).toMatchObject([{ id: "p07", name: "Home", isFavorite: true }]);
    expect((await planets("favorite=1")).total).toBe(1);
    await set({ planetCapacity: 1 });
    addFind("a", { planetId: "p07", bookId: id });
    expect((await planets("room=1")).total).toBe(60);
    for (const sort of ["found", "name", "residents", "match"]) {
      const first = await planets(`sort=${sort}&for=a`);
      const second = await planets(`sort=${sort}&for=a&after=${encodeURIComponent(first.next!)}`);
      const ids = [...first.planets, ...second.planets].map((one) => one.id);
      expect(new Set(ids).size).toBe(61);
      if (sort === "match") expect(ids[0]).toBe(own);
    }
  });

  it("counts what is new until it is seen", async () => {
    addPlanet("p");
    addFind("a");
    expect(await ok("GET", "/news")).toEqual({ planets: 1, finds: 1 });
    await ok("POST", "/planets/seen", { ids: ["p"] });
    expect(await ok("GET", "/news")).toEqual({ planets: 0, finds: 1 });
  });

  it("sorts by date, name and residents in both directions", async () => {
    addPlanet("p1", { nickname: "Cove", createdAt: "2026-01-03T00:00:00.000Z" });
    addPlanet("p2", { nickname: "Atoll", createdAt: "2026-01-01T00:00:00.000Z" });
    addPlanet("p3", { nickname: "Bight", createdAt: "2026-01-02T00:00:00.000Z" });
    for (const id of ["a", "b"]) addFind(id, { planetId: "p3" });
    addFind("c", { planetId: "p2" });
    const order = async (sort: string, dir: string) =>
      (await planets(`sort=${sort}&dir=${dir}`)).planets.map(({ name }) => name);
    for (const [sort, first] of [
      ["found", ["Atoll", "Bight", "Cove"]],
      ["name", ["Atoll", "Bight", "Cove"]],
      ["residents", ["Cove", "Atoll", "Bight"]],
    ] as const) {
      expect(await order(sort, "asc")).toEqual(first);
      expect(await order(sort, "desc")).toEqual([...first].reverse());
    }
  });

  it("counts only the room that newcomers need, and never offers a find its own home", async () => {
    await set({ planetCapacity: 3 });
    addPlanet("home");
    addPlanet("away");
    for (const id of ["a", "b"]) addFind(id, { planetId: "home" });
    addFind("c");
    const fits = async (ids: string[]) =>
      (await planets(`room=${ids.length}&for=${ids}&sort=name&dir=asc`)).planets.map(({ id }) => id);
    expect(await fits(["a", "b", "c"])).toEqual(["away", "home"]);
    expect(await fits(["a"])).toEqual(["away"]);
  });

  it("shows the three newest plants that live there", async () => {
    await set({ notesPerPlant: 1 });
    await addNote("A tide", (await addWork("Sea")).id);
    await settleAll();
    const { id } = (await planets()).planets[0]!;
    const { recipe } = app.db.select().from(specimen).get()!;
    [3, 1, 4, 2].forEach((day) =>
      addFind(`f${day}`, {
        ...{ kind: "flora", planetId: id, placedAt: `2026-01-0${day}T00:00:00.000Z` },
        recipe,
      }),
    );
    const { settlers } = (await planetOf(id)).planet;
    expect(settlers.plants.map((one) => one.id).sort()).toEqual(["f2", "f3", "f4"]);
  });

  it("counts two entries of one work once after they are merged, and grows the plant that shows", async () => {
    await set({ worksPerPlanet: 1 });
    const read = await addWork("Tide", { medium: "article", status: "reading" });
    expect(read.earned.planets).toHaveLength(1);
    const copy = await addWork("Tide", { medium: "article" });
    await addNote("Old", copy.id);
    for (const text of ["One", "Two", "Three"]) await addNote(text, read.id);
    const { revision } = (await ok("GET", `/books/${read.id}`)) as { revision: number };
    const kept = await ok("POST", `/books/${copy.id}/merge`, {
      ...{ from: read.id, baseRevision: 1, fromRevision: revision },
    });
    const next = await ok("PATCH", `/books/${copy.id}`, { baseRevision: kept.revision ?? 2, rating: 4 });
    expect(next.earned).toMatchObject({ planets: [], left: null });
    const related: Related = await ok("GET", `/books/${copy.id}/related`);
    expect(related.growing).toMatchObject({ notes: 3 });
    expect((await addNote("Four", copy.id)).earned.plant).toMatchObject({
      id: related.growing!.id,
      notes: 4,
    });
  });

  it("keeps both planets when two works become one entry", async () => {
    addPlanet("old", { name: null });
    const [one, two] = [await addWork("Kept"), await addWork("Gone")];
    app.db.insert(planetSource).values({ planetId: "old", bookId: two.id, addedAt: JAN }).run();
    const grown = (await addNote("A tide", two.id)).earned.plant;
    await ok("POST", `/books/${one.id}/merge`, { from: two.id, baseRevision: 1, fromRevision: 1 });
    expect(await planetOf("old")).toMatchObject({ planet: { name: "Kept" }, sources: [{ id: one.id }] });
    // Known by the title of its work, so hiding that takes the name too.
    await ok("POST", `/books/${one.id}/hide`);
    expect(JSON.stringify([await planetOf("old"), await planets()])).not.toMatch(/Kept|Gone/);
    expect(app.db.select().from(plant).where(eq(plant.id, grown.id)).get()!.bookId).toBe(one.id);
  });
});
