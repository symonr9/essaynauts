import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { EssayPage } from "@/features/essays/shared/essays";
import { emptyDocument } from "@/features/essays/shared/document";
import type { Book } from "@/features/library/shared/library";
import { settle } from "@/features/worlds/server/settle";
import { shapeFrom } from "@/features/worlds/shared/fauna";
import { BALANCED } from "@/features/worlds/shared/tuning";
import { drawTier, random } from "@/features/worlds/shared/random";
import { MOTIF_KEYS } from "@/features/worlds/shared/motifs";
import { makeFauna, signatureOf, type SpecimenRecipe } from "@/features/worlds/shared/specimens";
import type { PlanetCard, PlanetDetails, PlanetPage, Related } from "@/features/worlds/shared/planets";
import {
  type EssayWorlds,
  type JournalPage,
  type JournalSpread,
  OBSERVATION_EXCERPT,
  readSeries,
  type Series,
  type Settled,
  type SpecimenPage,
} from "@/features/worlds/shared/worlds";
import {
  book,
  creature,
  essay,
  milestone,
  owner,
  planet,
  planetSource,
  plant,
  specimen,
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
async function settleAll(): Promise<Settled> {
  for (;;) {
    const state: Settled = await ok("POST", "/worlds/settle");
    if (!state.left) return state;
  }
}
const addBook = (title: string, values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title, author: "A. Vale", ...values });
const setStatus = async (id: string, status: string): Promise<Book> => {
  const { revision } = await ok("GET", `/books/${id}`);
  return ok("PATCH", `/books/${id}`, { baseRevision: revision, status });
};
const planets = (query = ""): Promise<PlanetPage> => ok("GET", `/planets?${query}`);
const planetOf = async (id: string) => ((await ok("GET", `/planets/${id}`)) as PlanetDetails).planet;
/** The one planet a work led to. */
const planetFrom = (bookId: string): string =>
  app.db.select().from(planetSource).where(eq(planetSource.bookId, bookId)).get()!.planetId;
/** Save enough Notes about a work for one full-grown plant. */
async function grow(bookId: string): Promise<string> {
  let last = "";
  for (let at = 0; at < 5; at++) {
    const { earned } = await ok("POST", "/notes", { kind: "thought", text: "One thing", books: [bookId] });
    last = earned.plant.id;
  }
  return last;
}
const place = (planetId: string, ids: string[]) =>
  ok("POST", "/planets/place", { moves: ids.map((id) => ({ id, to: planetId })) });
const journal = (query = ""): Promise<JournalPage> => ok("GET", `/journal?${query}`);
const spread = (query = ""): Promise<JournalSpread> => ok("GET", `/spreads?${query}`);

/** Start an essay and unlock its creature, as the editor does at the minimum. */
async function unlock(books: string[], keep = true): Promise<string> {
  const { id } = await ok("POST", "/essays", { books });
  if (keep) {
    app.db
      .update(creature)
      .set({
        unlockedAt: app.timestamp(),
        context: JSON.stringify({ v: 1, type: null, bookIds: books, wordCount: 500 }),
      })
      .where(eq(creature.essayId, id))
      .run();
  }
  return id;
}
/** Save a resident directly, for tests that need exact names, days or gifts. */
function resident(values: Partial<typeof specimen.$inferInsert> & { id: string }): string {
  app.db
    .insert(specimen)
    .values({
      ownerId: app.ownerId,
      kind: "fauna",
      bookId: null,
      tier: "common",
      name: values.id,
      signature: values.id,
      offers: "seed",
      needs: "light",
      recipe: "{}",
      foundAt: app.timestamp(),
      ...values,
    })
    .run();
  return values.id;
}
const creatureOf = (essayId: string) =>
  app.db.select().from(creature).where(eq(creature.essayId, essayId)).get()!;

describe("BW-04 and BW-15 what a planet and a plant keep", () => {
  it("keeps a planet's design whatever happens to its work", async () => {
    const made = await addBook("The Winter Crossing");
    await settleAll();
    const id = planetFrom(made.id);
    const first = await planetOf(id);
    expect(first).toMatchObject({ stage: 0, residents: 0, recipe: { motif: "winter" } });
    for (const status of ["reading", "finished", "unread"]) await setStatus(made.id, status);
    const { revision } = await ok("GET", `/books/${made.id}`);
    await ok("PATCH", `/books/${made.id}`, { baseRevision: revision, title: "An Orchard", genre: "Desert" });
    await Promise.all([settleAll(), settleAll(), settleAll()]);
    expect(await planetOf(id)).toEqual(first);
    expect((await journal()).total).toBe(0);
  });

  it("grows a different plant each time from the same work", async () => {
    const made = await addBook("The Winter Crossing");
    const ids = [await grow(made.id), await grow(made.id)];
    await settleAll();
    const before = await journal();
    expect(before.specimens.map((item) => item.id).sort()).toEqual([...ids].sort());
    const plans = before.specimens.map((item) => item.recipe?.kind === "flora" && item.recipe.growth.plan);
    expect(new Set(plans).size).toBe(2);
    await settleAll();
    expect(await journal()).toEqual(before);
  });

  it("waits for the reader to reveal what an older import found, and lets it live where it belongs", async () => {
    const made = await addBook("The Harbor", { status: "finished" });
    const id = planetFrom(made.id);
    app.db.update(planet).set({ revealedAt: null }).run();
    for (const kind of ["started", "finished"] as const)
      app.db
        .insert(milestone)
        .values({
          ...{ id: kind, ownerId: app.ownerId, bookId: made.id, kind, seed: kind, source: "import" },
          createdAt: app.timestamp(),
        })
        .run();
    await settleAll();
    expect((await planets()).total).toBe(0);
    expect((await browse("GET", `/planets/${id}`)).status).toBe(404);
    expect((await journal()).total).toBe(0);
    await ok("POST", "/discoveries/reveal");
    await settleAll();
    expect(await planetOf(id)).toMatchObject({ residents: 2 });
    expect((await journal()).specimens.map((item) => item.planet?.id)).toEqual([id, id]);
  });

  it("uses what the reader says about a book when they add it", async () => {
    const made = await addBook("Untitled", { description: "A lighthouse keeper learns to wait." });
    await settleAll();
    expect((await planetOf(planetFrom(made.id))).recipe).toMatchObject({
      motif: "beacon",
      cue: { from: "description" },
    });
  });

  it("finishes designs over several batches without repeating anything", async () => {
    for (let at = 0; at < 60; at++) await unlock([]);
    expect(await ok("POST", "/worlds/settle")).toEqual({ left: 20, unresolved: 0 });
    await settleAll();
    const ids = (await journal()).specimens.map((item) => item.id);
    expect(new Set(ids).size).toBe(48);
    await settleAll();
    expect((await journal()).specimens.map((item) => item.id)).toEqual(ids);
  });
});

describe("BW-07 and BW-08 creatures", () => {
  it("gives each essay one creature with an equal chance for every book, and keeps its origin", async () => {
    const [one, two] = [await addBook("The Sea"), await addBook("The Forest")];
    const essays: string[] = [];
    for (let at = 0; at < 40; at++) essays.push(await unlock([one.id, two.id]));
    const alone = await unlock([]);
    await settleAll();
    const found = await journal("kind=fauna");
    expect(found.total).toBe(41);
    const at = (id: string) => found.specimens.filter((item) => item.book?.id === id).length;
    expect(at(one.id) + at(two.id)).toBe(40);
    expect(Math.min(at(one.id), at(two.id))).toBeGreaterThan(8);
    expect(new Set(found.specimens.map((item) => item.name)).size).toBe(41);
    expect(new Set(found.specimens.map((item) => signatureOf(item.recipe!))).size).toBe(41);
    expect(found.specimens.filter((item) => !item.book).map((item) => item.id)).toEqual([
      creatureOf(alone).id,
    ]);

    const id = creatureOf(essays[0]!).id;
    const before: SpecimenPage = await ok("GET", `/journal/${id}`);
    await ok("PUT", `/essays/${essays[0]}/books`, { books: [] });
    await settleAll();
    expect(await ok("GET", `/journal/${id}`)).toEqual(before);
  });

  it("starts without a planet, wherever its book is", async () => {
    const made = await addBook("One");
    await unlock([made.id]);
    await settleAll();
    expect((await journal("planet=none")).specimens).toMatchObject([{ book: { id: made.id }, planet: null }]);
  });

  it("remembers the books of the moment it was unlocked, not the ones chosen later", async () => {
    const [one, two] = [await addBook("The Sea"), await addBook("The Forest")];
    const { id } = await ok("POST", "/essays", { books: [one.id] });
    await ok("PUT", `/essays/${id}`, {
      operationId: "unlock-once",
      baseRevision: 1,
      tab: "tab-one-1",
      title: "",
      document: { v: 1, mode: "source", content: "tide ".repeat(500) },
      action: "unlock",
    });
    await ok("PUT", `/essays/${id}/books`, { books: [two.id] });
    await settleAll();
    expect((await journal()).specimens.map((item) => item.book?.id)).toEqual([one.id]);
  });

  it("keeps an unlocked creature when no design is free, and finds it one later", async () => {
    const id = await unlock([]);
    const { seed, id: creatureId } = creatureOf(id);
    const motif = random(seed, "motif").pick(MOTIF_KEYS);
    const alone = { motif, influence: null, settled: false, plants: [] };
    const tried = Array.from({ length: 72 }, (_, at) =>
      signatureOf(makeFauna(seed, at, alone, shapeFrom(seed, at, []))),
    );
    // Every species this creature could be is already there.
    const taken = [...new Set(tried)].map((signature, at) =>
      resident({ id: `taken-${at}`, name: `Taken ${at}`, signature, bookId: null }),
    );
    expect(await ok("POST", "/worlds/settle")).toEqual({ left: 0, unresolved: 1 });
    expect(creatureOf(id).unlockedAt).not.toBeNull();
    for (const one of taken) app.db.delete(specimen).where(eq(specimen.id, one)).run();
    expect(await settleAll()).toEqual({ left: 0, unresolved: 0 });
    expect((await journal()).specimens).toMatchObject([{ id: creatureId, tier: drawTier(seed) }]);
  });

  it("a full batch of creatures with no free design never holds up a newer one", async () => {
    const alone = {
      motif: random("stuck", "motif").pick(MOTIF_KEYS),
      influence: null,
      settled: false,
      plants: [],
    };
    const tried = Array.from({ length: 72 }, (_, at) =>
      signatureOf(makeFauna("stuck", at, alone, shapeFrom("stuck", at, []))),
    );
    [...new Set(tried)].forEach((signature, at) => resident({ id: `taken-${at}`, signature }));
    const add = (id: string, seed: string, unlockedAt: string) =>
      app.db
        .insert(creature)
        .values({ id, ownerId: app.ownerId, seed, reservedAt: unlockedAt, unlockedAt })
        .run();
    for (let at = 0; at < 5; at++) add(`stuck-${at}`, "stuck", "2026-01-01T00:00:00.000Z");
    add("newer", "another seed", "2026-01-02T00:00:00.000Z");
    let state: Settled;
    do state = await settle(app, 5);
    while (state.left);
    expect(state).toEqual({ left: 0, unresolved: 5 });
    expect(app.db.select().from(specimen).where(eq(specimen.id, "newer")).get()).toBeDefined();
  });

  it("SCALE-03: numbers a new species when a crowded library has used every name", async () => {
    const id = await unlock([]);
    const { seed } = creatureOf(id);
    const motif = random(seed, "motif").pick(MOTIF_KEYS);
    const alone = { motif, influence: null, settled: false, plants: [] };
    const names = new Set(
      Array.from({ length: 72 }, (_, at) => makeFauna(seed, at, alone, shapeFrom(seed, at, [])).name),
    );
    [...names].forEach((name, at) => resident({ id: `taken-${at}`, name, bookId: null }));
    [...names].forEach((name, at) => resident({ id: `second-${at}`, name: `${name} No. 2`, bookId: null }));
    expect(await settleAll()).toEqual({ left: 0, unresolved: 0 });
    const mine = app.db
      .select()
      .from(specimen)
      .where(eq(specimen.id, creatureOf(id).id))
      .get();
    expect(mine!.name).toMatch(/ No\. 3$/);
    expect(names.has(mine!.name.replace(" No. 3", ""))).toBe(true);
  });

  it("BW-14 and BW-18: tells nothing about a creature until its essay is unlocked", async () => {
    const made = await addBook("The Sea");
    const id = await unlock([made.id], false);
    await settleAll();
    const reply = await browse("GET", `/essays/${id}/worlds`);
    expect((reply.body as EssayWorlds).creature).toEqual({
      found: null,
      canDesign: false,
    });
    expect(reply.text).not.toContain(creatureOf(id).seed);
    expect((await journal()).total).toBe(0);
  });

  it("BW-27: a creature grows from what its essay dwells on, then from its books", async () => {
    const [sea, snow] = [await addBook("The Sea"), await addBook("The Winter Crossing")];
    await settleAll();
    const { id } = await ok("POST", "/essays", { books: [sea.id, snow.id] });
    const text = (words: string) => ({ type: "paragraph", content: [{ type: "text", text: words }] });
    const content = {
      type: "doc",
      content: [
        text("The clockmaker winds every clock. ".repeat(40)),
        // Words from a source are not the writer's, so nothing may grow from them.
        { type: "blockquote", content: [text("The desert and its dunes. ".repeat(60))] },
      ],
    };
    const now = await ok("GET", `/essays/${id}`);
    const saved = await browse("PUT", `/essays/${id}`, {
      baseRevision: now.revision,
      operationId: randomUUID(),
      title: "Hours",
      tab: "tab-one-two",
      document: { ...emptyDocument(), content },
      action: "unlock",
    });
    expect(saved.status).toBe(200);
    const { context } = creatureOf(id);
    expect(JSON.parse(context!)).toMatchObject({ themes: ["clock"] });
    await settleAll();
    const { creature: mine }: EssayWorlds = await ok("GET", `/essays/${id}/worlds`);
    const { roots } = mine!.found!.recipe!;
    expect(roots![0]).toEqual({ motif: "clock", from: "essay" });
    expect(
      roots!
        .slice(1)
        .map((root) => root.motif)
        .sort(),
    ).toEqual(["tide", "winter"]);
    expect(roots!.map((root) => root.motif)).not.toContain("desert");
  });

  it("TRASH-02: keeps or removes a creature with its essay, and never keeps the link", async () => {
    const made = await addBook("The Sea");
    const [kept, removed] = [await unlock([made.id]), await unlock([made.id])];
    const ids = [creatureOf(kept).id, creatureOf(removed).id];
    // Nothing has a design yet, so deletion has to choose the home first.
    await ok("POST", `/essays/${kept}/move/trash`);
    await ok("POST", `/essays/${removed}/move/trash`);
    await ok("POST", "/trash/delete", {
      items: [
        { id: kept, keepCreature: true },
        { id: removed, keepCreature: false },
      ],
    });
    await settleAll();
    const left = await journal();
    expect(left.specimens.map((item) => [item.id, item.book?.id])).toEqual([[ids[0], made.id]]);
    expect(await ok("GET", `/journal/${ids[0]}`)).toMatchObject({ essay: null });
    expect((await browse("GET", `/journal/${ids[1]}`)).status).toBe(404);
  });

  it("hides the essay link while the essay is in Trash", async () => {
    const id = await unlock([]);
    await settleAll();
    const path = `/journal/${creatureOf(id).id}`;
    expect((await ok("GET", path)).essay).toEqual({ id, title: "" });
    await ok("POST", `/essays/${id}/move/trash`);
    expect((await ok("GET", path)).essay).toBeNull();
    await ok("POST", `/essays/${id}/move/restore`);
    expect((await ok("GET", path)).essay).toEqual({ id, title: "" });
  });
});

describe("BW-16 encounters", () => {
  it("tells the same story from both entries, in any order of arrival, and drops a missing partner", async () => {
    const made = await addBook("The Sea");
    const essays: string[] = [];
    await ok("PATCH", "/settings", { planetCapacity: 24 });
    // Gifts are drawn at random. With this many residents, some always meet.
    for (let at = 0; at < 20; at++) essays.push(await unlock([made.id]));
    await settleAll();
    await place(
      planetFrom(made.id),
      essays.map((id) => creatureOf(id).id),
    );
    const ids = (await journal()).specimens.map((item) => item.id);
    const pages = new Map<string, SpecimenPage>();
    for (const id of ids) pages.set(id, await ok("GET", `/journal/${id}`));
    let pairs = 0;
    for (const [id, page] of pages) {
      for (const { text, partner } of page.encounters) {
        pairs++;
        const back = pages.get(partner.id)!.encounters.filter((item) => item.partner.id === id);
        expect(back.map((item) => item.text)).toContain(text);
        expect(text).toContain(page.name);
        expect(text).toContain(partner.name);
      }
    }
    expect(pairs).toBeGreaterThan(5);
    const met = essays.find((essayId) => pages.get(creatureOf(essayId).id)!.encounters.length)!;
    const gone = creatureOf(met).id;
    await ok("POST", `/essays/${met}/move/trash`);
    await ok("POST", "/trash/delete", { items: [{ id: met, keepCreature: false }] });
    for (const id of ids.filter((other) => other !== gone)) {
      const page: SpecimenPage = await ok("GET", `/journal/${id}`);
      expect(page.encounters.some((item) => item.partner.id === gone)).toBe(false);
      expect(page.recipe).toEqual(pages.get(id)!.recipe);
    }
  });

  it("keeps a pair the reader knows when a newcomer offers the same thing", async () => {
    const planetId = planetFrom((await addBook("The Sea")).id);
    const lives = () => ({ planetId, placedAt: app.timestamp() });
    resident({ id: "m-giver", ...lives(), offers: "light", needs: "heat" });
    resident({ id: "n-guest", ...lives(), offers: "seed", needs: "light" });
    const before: SpecimenPage = await ok("GET", "/journal/n-guest");
    expect(before.encounters.map((item) => item.partner.id)).toEqual(["m-giver"]);
    app.testClock.advance(1000);
    resident({ id: "a-newcomer", ...lives(), offers: "light", needs: "shelter" });
    expect((await ok("GET", "/journal/n-guest")).encounters).toEqual(before.encounters);
  });

  it("shows a few scenes on one crowded planet, not every pair", async () => {
    const made = await addBook("The Sea");
    await settleAll();
    const now = app.timestamp();
    const base = {
      ownerId: app.ownerId,
      kind: "fauna" as const,
      bookId: made.id,
      planetId: planetFrom(made.id),
      placedAt: now,
      tier: "common" as const,
      recipe: "{}",
      foundAt: now,
    };
    app.db.transaction((tx) => {
      for (let at = 0; at < 1000; at++) {
        tx.insert(specimen)
          .values({
            ...base,
            id: randomUUID(),
            name: `N${at}`,
            signature: `S${at}`,
            offers: "seed",
            needs: "light",
          })
          .run();
      }
      tx.insert(specimen)
        .values({ ...base, id: "0", name: "Giver", signature: "G", offers: "light", needs: "seed" })
        .run();
    });
    const page: SpecimenPage = await ok("GET", "/journal/0");
    expect(page.encounters.length).toBeGreaterThan(0);
    expect(page.encounters.length).toBeLessThanOrEqual(4);
    // An unreadable design leaves the entry usable.
    expect(page).toMatchObject({ name: "Giver", recipe: null });
  });
});

describe("BW-32 words written since a discovery", () => {
  it("shows an older entry with new words and leaves what is saved alone", async () => {
    await grow((await addBook("The Sea")).id);
    await settleAll();
    const [found] = (await journal()).specimens;
    const row = () => app.db.select().from(specimen).where(eq(specimen.id, found!.id)).get()!;
    const old = "It rattles before rain and is usually wrong.";
    const saved = JSON.stringify({ ...JSON.parse(row().recipe), quirk: old });
    app.db.update(specimen).set({ recipe: saved }).where(eq(specimen.id, found!.id)).run();
    const before = row();
    const read = (): Promise<SpecimenPage> => ok("GET", `/journal/${found!.id}`);
    const page = await read();
    expect(page.recipe!.quirk).not.toBe(old);
    expect(page.recipe).toEqual({ ...found!.recipe, quirk: page.recipe!.quirk });
    await ok("PUT", `/journal/${found!.id}`, {
      baseRevision: page.revision,
      nickname: "Pip",
      observation: "",
    });
    expect((await read()).recipe).toEqual(page.recipe);
    expect(row()).toMatchObject({ recipe: before.recipe, signature: before.signature, name: before.name });
  });
});

describe("BW-01 and BW-02 a series", () => {
  it("reads a series from a title", () => {
    expect(readSeries("The Second Tide (Tides, #2)")).toEqual({ series: "Tides", seriesPlace: 2 });
    expect(readSeries("Tide (Tides #2.5)")).toEqual({ series: "Tides", seriesPlace: 2.5 });
    expect(readSeries("Tides (A Novel)")).toBeNull();
    expect(readSeries("Making Change (Coins, #36; Harbors, #2)")).toEqual({
      series: "Coins",
      seriesPlace: 36,
    });
  });

  it("keeps a place for a missing volume until it arrives", async () => {
    const [first, third] = [await addBook("Ebb (Tides, #1)"), await addBook("Flow (Tides, #3)")];
    const slots = async () => ((await ok("GET", `/books/${third.id}/series`)) as Series).series!.slots;
    expect((await slots()).map((slot) => [slot.place, slot.work?.id])).toEqual([
      [1, first.id],
      [2, undefined],
      [3, third.id],
    ]);
    const second = await addBook("Slack Water (tides, #2)");
    expect((await slots()).map((slot) => slot.work?.id)).toEqual([first.id, second.id, third.id]);
    await ok("POST", `/books/${second.id}/hide`);
    expect((await slots())[1]).toEqual({ place: 2, work: null, isHidden: true });
    expect(await ok("GET", `/books/${(await addBook("Alone")).id}/series`)).toEqual({ series: null });
  });

  it("filters and sorts the library by series", async () => {
    await addBook("Beta (Set, #1)");
    app.testClock.advance(1000);
    const alone = await addBook("Alpha");
    app.testClock.advance(1000);
    await addBook("Gamma", { status: "finished" });
    const titles = async (query: string) =>
      (await ok("GET", `/books?${query}`)).books.map((item: Book) => item.title);
    expect(await titles("sort=added")).toEqual(["Gamma", "Alpha", "Beta (Set, #1)"]);
    expect(await titles("sort=title")).toEqual(["Alpha", "Beta (Set, #1)", "Gamma"]);
    expect(await titles("sort=title&dir=desc")).toEqual(["Gamma", "Beta (Set, #1)", "Alpha"]);
    expect(await titles("sort=added&dir=asc")).toEqual(["Beta (Set, #1)", "Alpha", "Gamma"]);
    expect(await titles("kind=system")).toEqual(["Beta (Set, #1)"]);
    expect(await titles("kind=planet&sort=title")).toEqual(["Alpha", "Gamma"]);
    expect(await titles("status=finished")).toEqual(["Gamma"]);
    expect(await titles("q=set")).toEqual(["Beta (Set, #1)"]);
    await ok("POST", `/books/${alone.id}/hide`);
    expect(await titles("sort=title")).toEqual(["Beta (Set, #1)", "Gamma"]);
  });
});

describe("BW-25 what an essay's card shows", () => {
  const cards = async (query = ""): Promise<EssayPage> => ok("GET", `/essays?art=1&${query}`);

  it("shows its own creature and where that lives, and never its works", async () => {
    const one = await addBook("One");
    const id = await unlock([one.id]);
    const { id: plain } = await ok("POST", "/essays", {});
    await settleAll();
    const art = async (essayId: string) => (await cards()).essays.find((item) => item.id === essayId)!.art!;
    expect(await art(id)).toMatchObject({ creature: { found: { recipe: {} } }, planet: null });
    expect(await art(plain)).toEqual({ creature: { found: null }, planet: null });
    expect((await ok("GET", "/essays")).essays[0].art).toBeUndefined();
    const home = planetFrom(one.id);
    await place(home, [creatureOf(id).id]);
    expect(await art(id)).toMatchObject({ planet: { id: home, residents: 1 } });
    await ok("POST", `/essays/${id}/move/trash`);
    expect((await cards("view=trash")).essays[0]!.art).toBeUndefined();
  });

  it("keeps an empty place for a creature that is not unlocked", async () => {
    await unlock([(await addBook("One")).id], false);
    await settleAll();
    const [card] = (await cards()).essays;
    expect(card!.art!.creature).toEqual({ found: null });
  });
});

describe("BW-05 and BW-21 the reader's own words and choices", () => {
  it("saves a nickname and observation beside the species name, and refuses an older copy", async () => {
    await grow((await addBook("The Sea")).id);
    await settleAll();
    const [entry] = (await journal()).specimens;
    const path = `/journal/${entry!.id}`;
    const saved: SpecimenPage = await ok("PUT", path, {
      baseRevision: 1,
      nickname: " Pip ",
      observation: "It hums.",
    });
    expect(saved).toMatchObject({ name: entry!.name, nickname: "Pip", observation: "It hums.", revision: 2 });
    const stale = await browse("PUT", path, { baseRevision: 1, nickname: "", observation: "" });
    expect(stale).toMatchObject({ status: 409, body: { error: { code: "stale_revision" } } });
    expect(await ok("GET", path)).toEqual(saved);
    expect((await journal("q=hums")).total).toBe(1);
    expect((await journal("q=pip&sort=name")).specimens[0]!.name).toBe(entry!.name);
  });

  it("sorts, narrows and pages the journal", async () => {
    const [sea, forest] = [await addBook("The Sea"), await addBook("A Forest")];
    for (const [id, name, nickname, bookId] of [
      ["1", "Cinder Wren", "", sea.id],
      ["2", "Ash Coil", "Zed", forest.id],
      ["3", "Brass Lodge", "", null],
    ] as const) {
      resident({ id, name, nickname, bookId });
      app.testClock.advance(86_400_000);
    }
    const ids = async (query: string) => (await journal(query)).specimens.map((item) => item.id);
    expect(await ids("")).toEqual(["3", "2", "1"]);
    expect(await ids("sort=name")).toEqual(["3", "1", "2"]);
    expect(await ids("sort=book")).toEqual(["3", "2", "1"]);
    expect(await ids("dir=asc")).toEqual(["1", "2", "3"]);
    expect(await ids("sort=name&dir=desc")).toEqual(["2", "1", "3"]);
    expect(await ids(`book=${sea.id}`)).toEqual(["1"]);
    expect(await ids("since=2026-01-06T00:00:00.000Z&until=2026-01-07T00:00:00.000Z")).toEqual(["2"]);
    for (let at = 0; at < 46; at++) resident({ id: `more-${at}` });
    const first = await journal("sort=name");
    const rest = await journal(`sort=name&after=${encodeURIComponent(first.next!)}`);
    const all = [...first.specimens, ...rest.specimens].map((item) => item.id);
    expect([all.length, new Set(all).size, rest.next]).toEqual([49, 49, null]);
  });

  it("adds one choice to a planet and leaves what lives there alone", async () => {
    const made = await addBook("The Sea");
    const id = planetFrom(made.id);
    const plantId = await grow(made.id);
    await settleAll();
    await place(id, [plantId]);
    const [before, entry] = [await planetOf(id), await ok("GET", `/journal/${plantId}`)];
    const choose = (motif: string) => browse("PUT", `/planets/${id}/influence`, { motif });
    expect((await choose(before.recipe!.motif)).status).toBe(409);
    expect((await choose("nonsense")).status).toBe(400);
    expect((await choose("letter")).status).toBe(200);
    expect((await choose("letter")).status).toBe(200);
    expect((await choose("bell")).status).toBe(409);
    expect(await planetOf(id)).toEqual({ ...before, influence: "letter" });
    expect((await ok("GET", `/journal/${plantId}`)).recipe).toEqual(entry.recipe);
  });

  it("finds something distinct when the first choices are taken, and reports when nothing is left", async () => {
    await grow((await addBook("The Sea")).id);
    await settleAll();
    const [entry] = (await journal()).specimens;
    const { seed } = app.db.select().from(plant).get()!;
    // The same event again under another ID asks for the same species.
    const twin = await grow((await addBook("The Sea")).id);
    app.db.update(plant).set({ seed }).where(eq(plant.id, twin)).run();
    await settleAll();
    const both = (await journal()).specimens;
    expect(both).toHaveLength(2);
    expect(new Set(both.map((item) => signatureOf(item.recipe!))).size).toBe(2);
    expect(new Set(both.map((item) => item.tier)).size).toBe(1);
    expect(both.find((item) => item.id === entry!.id)!.recipe).toEqual(entry!.recipe);
  });

  it("refuses another reader's planets, plants, entries and essays", async () => {
    const made = await addBook("The Sea");
    const home = planetFrom(made.id);
    await grow(made.id);
    const { earned } = await ok("POST", "/notes", { kind: "thought", text: "Seed", books: [made.id] });
    const id = await unlock([made.id]);
    await settleAll();
    const entry = (await journal()).specimens[0]!;
    app.db.insert(owner).values({ id: "other", createdAt: app.timestamp() }).run();
    for (const table of [book, essay, planet, plant, creature, specimen]) {
      app.db.update(table).set({ ownerId: "other" }).run();
    }
    for (const [method, url, body] of [
      ["GET", `/planets/${home}`],
      ["PATCH", `/planets/${home}`, { nickname: "x" }],
      ["PUT", `/planets/${home}/influence`, { motif: "bell" }],
      ["POST", `/planets/${home}/draft`, { mode: "book" }],
      ["GET", `/plants/${earned.plant.id}`],
      ["GET", `/books/${made.id}/related`],
      ["GET", `/books/${made.id}/series`],
      ["GET", `/journal/${entry.id}`],
      ["PUT", `/journal/${entry.id}`, { baseRevision: 1, nickname: "x", observation: "x" }],
      ["GET", `/essays/${id}/worlds`],
    ] as const) {
      expect({ url, status: (await browse(method, url, body)).status }).toEqual({ url, status: 404 });
    }
    expect((await planets()).total).toBe(0);
    expect((await spread()).growing).toEqual([]);
    expect(await ok("GET", "/news")).toEqual({ planets: 0, finds: 0 });
    expect((await journal()).total).toBe(0);
    app.db.update(planet).set({ recipe: null, revealedAt: null }).run();
    expect(await settleAll()).toEqual({ left: 0, unresolved: 0 });
    expect(app.db.select().from(planet).get()!.recipe).toBeNull();
    expect(
      app.db
        .select()
        .from(specimen)
        .all()
        .every((row) => !row.nickname),
    ).toBe(true);
  });
});

describe("BW-13 rarity after choosing for variety", () => {
  it("keeps the odds across a large collection of distinct species", async () => {
    const size = 1500;
    app.db.transaction((tx) => {
      for (let at = 0; at < size; at++) {
        tx.insert(creature)
          .values({
            id: randomUUID(),
            ownerId: app.ownerId,
            seed: `sample ${at}`,
            reservedAt: app.timestamp(),
            unlockedAt: app.timestamp(),
          })
          .run();
      }
    });
    const started = Date.now();
    expect(await settleAll()).toEqual({ left: 0, unresolved: 0 });
    const ms = Date.now() - started;
    const rows = app.db.select().from(specimen).all();
    expect(rows).toHaveLength(size);
    const share = (tier: string) => rows.filter((row) => row.tier === tier).length / size;
    expect(Math.abs(share("common") - 0.78)).toBeLessThan(0.045);
    expect(Math.abs(share("rare") - 0.2)).toBeLessThan(0.045);
    expect(Math.abs(share("mythical") - 0.02)).toBeLessThan(0.016);
    if (process.env.SHOW_TIMES) console.log(`${size} creatures settled in ${ms} ms`);
  }, 60_000);
});

describe("BW-28 and BW-29 the reader's own hand", () => {
  const settle1 = async (title: string, values: object = {}) => {
    const { id } = await addBook(title, values);
    await settleAll();
    return planetFrom(id);
  };

  it("offers other looks without saving them, and keeps the one the reader picks", async () => {
    const id = await settle1("The Sea", { description: "A lighthouse in the snow, a clock and a desert." });
    resident({ id: "wren", planetId: id, placedAt: app.timestamp() });
    const before = await planetOf(id);
    const drafts = [];
    for (let at = 0; at < 12; at++) {
      drafts.push((await ok("POST", `/planets/${id}/draft`, { mode: "book" })).recipe);
    }
    expect((await planetOf(id)).recipe).toEqual(before.recipe);
    expect(new Set(drafts.map((recipe) => recipe.motif)).size).toBeGreaterThan(1);
    expect(drafts.every((recipe) => recipe.cue && !recipe.by)).toBe(true);
    await ok("PUT", `/planets/${id}`, { recipe: drafts[0] });
    // Its name and who lives there stay.
    expect(await planetOf(id)).toEqual({ ...before, recipe: drafts[0] });
    await ok("PUT", `/planets/${id}`, { recipe: before.recipe });
    expect(await planetOf(id)).toEqual(before);
  });

  it("makes a look from anywhere, and never repeats what stayed with the reader", async () => {
    const id = await settle1("The Winter Crossing");
    await ok("PUT", `/planets/${id}/influence`, { motif: "tide" });
    for (let at = 0; at < 40; at++) {
      const { recipe } = await ok("POST", `/planets/${id}/draft`, { mode: "any" });
      expect(recipe).toMatchObject({ by: "chance", cue: null });
      expect(recipe.motif).not.toBe("tide");
    }
    const { recipe } = await planetOf(id);
    const refused = await browse("PUT", `/planets/${id}`, { recipe: { ...recipe, motif: "tide" } });
    expect([refused.status, refused.body.error.code]).toEqual([409, "already_there"]);
  });

  it("works out the rarity itself and refuses a design it does not know", async () => {
    const id = await settle1("The Sea");
    const { recipe } = await planetOf(id);
    await ok("PUT", `/planets/${id}`, { recipe: { ...recipe, tier: "mythical", feature: "ring" } });
    expect((await planetOf(id)).recipe!.tier).toBe("rare");
    const odd = await browse("PUT", `/planets/${id}`, { recipe: { ...recipe, shell: "cube" } });
    expect(odd.status).toBe(400);
    expect((await browse("POST", `/planets/${randomUUID()}/draft`, { mode: "book" })).status).toBe(404);
  });

  it("applies saved tuning to what comes next and leaves the rest alone", async () => {
    const first = await settle1("The Sea");
    const before = (await planetOf(first)).recipe;
    const worlds = { ...BALANCED, fantasy: 0, color: 0, detail: 0, planetLuck: 0, faunaLuck: 0 };
    expect((await ok("PATCH", "/settings", { worlds, worksPerPlanet: 1 })).worlds).toEqual(worlds);
    expect((await browse("PATCH", "/settings", { worlds: { ...worlds, planetLuck: 11 } })).status).toBe(400);
    for (let at = 0; at < 12; at++) {
      const made = await addBook(`The Snow ${at}`, { description: "A tower, a clock, a desert and a bell." });
      await unlock([made.id]);
    }
    await settleAll();
    const later = (await planets()).planets.filter((one: PlanetCard) => one.id !== first);
    expect(later).toHaveLength(12);
    for (const { recipe } of later) {
      expect(recipe).toMatchObject({ tier: "common", color: 0 });
      expect(["round", "wide"]).toContain(recipe!.shell);
      expect(recipe!.echoes).toBeUndefined();
    }
    const recipes = (await journal("kind=fauna")).specimens.map((item) => item.recipe as SpecimenRecipe);
    expect(recipes.map((recipe) => recipe.tier)).toEqual(Array(12).fill("common"));
    expect((await planetOf(first)).recipe).toEqual(before);
  });

  it("grows a planet from saved Quotes and the works inside an edition, and never from Notes", async () => {
    const made = await addBook("Untitled");
    const add = (kind: string, text: string) =>
      ok("POST", "/notes", {
        kind,
        text,
        ...(kind === "quote" ? { bookId: made.id } : { books: [made.id] }),
      });
    await add("quote", "The desert wind buried the caravan.");
    await add("thought", "I remember the lighthouse at home.");
    await settleAll();
    const { recipe } = await planetOf(planetFrom(made.id));
    expect(recipe).toMatchObject({ motif: "desert", cue: { from: "quotes" } });
    expect(JSON.stringify(recipe)).not.toContain("beacon");
  });
});

describe("BW-23 the Field Journal's waiting Fauna", () => {
  it("lists at most six locked drafts, newest first, and drops them once unlocked, archived or filtered", async () => {
    const drafts: string[] = [];
    for (let at = 0; at < 8; at++) {
      drafts.push(await unlock([], false));
      app.testClock.advance(60_000);
    }
    const newestFirst = [...drafts].reverse();
    const first = await spread();
    expect(first.waiting.map((item) => item.essay.id)).toEqual(newestFirst.slice(0, 6));
    expect(first.waiting.every((item) => Object.keys(item).join() === "essay")).toBe(true);
    // A draft's words never come back with its creature.
    expect(Object.keys(first.waiting[0]!.essay).sort()).toEqual(["id", "title"]);

    // Put away one of the newest, so only the filter can keep it out.
    await ok("POST", `/essays/${newestFirst[1]}/move/archive`);
    app.db
      .update(creature)
      .set({ unlockedAt: app.timestamp() })
      .where(eq(creature.essayId, newestFirst[0]!))
      .run();
    expect((await spread()).waiting.map((item) => item.essay.id)).toEqual(newestFirst.slice(2, 8));
    expect((await spread("kind=flora")).waiting).toEqual([]);
    for (const query of ["q=anything", "favorite=1", "tier=rare", "unwritten=1"])
      expect((await spread(query)).waiting).toEqual([]);
    // They stand under the first spread, and not under a later one.
    expect((await spread("page=2")).page).toBe(1);
    for (let at = 0; at < 7; at++) resident({ id: `f-late-${at}`, bookId: null, kind: "fauna" });
    expect(await spread("page=2")).toMatchObject({ page: 2, waiting: [] });
  });

  it("names the planets with residents on the tabs, and never one that is called after a hidden book", async () => {
    const [one, two] = [await addBook("Kept Shore"), await addBook("Hidden Harbor")];
    const named = (id: string, name: string | null, bookId: string) => {
      const day = app.timestamp();
      const values = { id, ownerId: app.ownerId, seed: id, name, recipe: "{}", growsFrom: day };
      app.db
        .insert(planet)
        .values({ ...values, createdAt: day, revealedAt: day })
        .run();
      app.db.insert(planetSource).values({ planetId: id, bookId, addedAt: day }).run();
      resident({ id: `on-${id}`, planetId: id, placedAt: day });
    };
    named("a", "Pell", one.id);
    // From before planets had names, so it goes by the title of its work.
    named("b", null, two.id);
    await ok("POST", `/books/${two.id}/hide`);
    const { homes } = await ok("GET", "/homes");
    expect(homes).toHaveLength(2);
    expect(homes).toContainEqual({ id: "a", name: "Pell" });
    expect(JSON.stringify([homes, await planets(), await journal()])).not.toContain("Hidden Harbor");
  });

  it("BW-24: never names a hidden book beside its discoveries", async () => {
    const [kept, hidden] = [await addBook("Kept Shore"), await addBook("Zephyr Harbor")];
    const lives = { planetId: planetFrom(kept.id), placedAt: app.timestamp() };
    resident({ id: "f-kept", bookId: kept.id, offers: "light", needs: "seed" });
    resident({ id: "f-hidden", bookId: hidden.id, ...lives });
    resident({ id: "f-partner", bookId: hidden.id, ...lives, offers: "light", needs: "seed" });
    await ok("POST", `/books/${hidden.id}/hide`);
    const page = await journal();
    expect(page.specimens.find((item) => item.id === "f-hidden")).toMatchObject({
      book: null,
      inHidden: true,
    });
    expect(page.specimens.find((item) => item.id === "f-kept")).toMatchObject({
      book: { title: "Kept Shore" },
    });
    expect((await journal("q=zephyr")).total).toBe(0);
    // Nor does its place in the list give the title away.
    expect((await journal("sort=book")).specimens.at(-1)!.id).toBe("f-kept");
    const entry: SpecimenPage = await ok("GET", "/journal/f-hidden");
    expect(entry).toMatchObject({ book: null, inHidden: true });
    expect(entry.encounters).toHaveLength(2);
    expect(JSON.stringify([page, entry])).not.toMatch(/Zephyr/);
    await ok("POST", `/books/${hidden.id}/unhide`);
    expect(await ok("GET", "/journal/f-hidden")).toMatchObject({ book: { title: "Zephyr Harbor" } });
  });

  it("shows what a work has led to", async () => {
    const made = await addBook("Kept Shore");
    const id = await grow(made.id);
    await settleAll();
    const related: Related = await ok("GET", `/books/${made.id}/related`);
    expect(related).toMatchObject({
      planets: [{ id: planetFrom(made.id) }],
      flora: [{ id }],
      ...{ total: 1, growing: null, wonders: [], left: null },
    });
  });

  it("cuts long observations to a short excerpt", async () => {
    const id = resident({ id: "f-long", observation: "a".repeat(2_000) });
    const [entry] = (await journal()).specimens.filter((item) => item.id === id);
    expect(entry!.observation!.length).toBeLessThanOrEqual(OBSERVATION_EXCERPT + 1);
  });
});
