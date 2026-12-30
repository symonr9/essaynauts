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
import {
  type BookWorld,
  type EssayWorlds,
  type JournalPage,
  type JournalSpread,
  OBSERVATION_EXCERPT,
  readSeries,
  type Settled,
  type SpecimenPage,
  type System,
  type WorldBookPage,
} from "@/features/worlds/shared/worlds";
import { book, creature, essay, milestone, owner, planet, specimen } from "@/server/db/schema";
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
const world = (id: string): Promise<BookWorld> => ok("GET", `/worlds/${id}`);
const library = (query = ""): Promise<WorldBookPage> => ok("GET", `/books?worlds=1&${query}`);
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

describe("BW-04 and BW-15 a world grows with reading", () => {
  it("keeps one design, two plants and every earned step", async () => {
    const made = await addBook("The Winter Crossing");
    await settleAll();
    const first = (await world(made.id)).world!;
    expect(first).toMatchObject({ stage: 0, residents: 0, recipe: { motif: "winter" } });
    await setStatus(made.id, "reading");
    await settleAll();
    expect((await world(made.id)).world).toMatchObject({ stage: 1, residents: 1, recipe: first.recipe });
    await setStatus(made.id, "finished");
    await settleAll();
    const grown = (await world(made.id)).world!;
    expect(grown).toMatchObject({ stage: 2, residents: 2, recipe: first.recipe });
    const before = await journal();
    for (const status of ["reading", "finished", "unread"]) await setStatus(made.id, status);
    const { revision } = await ok("GET", `/books/${made.id}`);
    await ok("PATCH", `/books/${made.id}`, { baseRevision: revision, title: "An Orchard", genre: "Desert" });
    await Promise.all([settleAll(), settleAll(), settleAll()]);
    expect((await world(made.id)).world).toMatchObject({ stage: 2, residents: 2, recipe: first.recipe });
    expect((await journal()).specimens.map((item) => item.recipe)).toEqual(
      before.specimens.map((item) => item.recipe),
    );
    const plants = before.specimens.map((item) => item.recipe?.kind === "flora" && item.recipe.growth.plan);
    expect(new Set(plants).size).toBe(2);
  });

  it("waits for the reader to reveal what an import found", async () => {
    const made = await addBook("The Harbor", { status: "finished" });
    app.db.update(planet).set({ revealedAt: null, recipe: null }).run();
    app.db.update(milestone).set({ revealedAt: null }).run();
    await settleAll();
    expect(await world(made.id)).toEqual({ world: null, waiting: 3, isDynamic: false });
    expect((await journal()).total).toBe(0);
    expect((await library()).books).toMatchObject([{ id: made.id, world: null }]);
    await ok("POST", "/discoveries/reveal");
    await settleAll();
    expect((await world(made.id)).world).toMatchObject({ stage: 2, residents: 2 });
  });

  it("reveals only what the reader opened, even when a creature moves in", async () => {
    const made = await addBook("The Harbor");
    app.db.update(planet).set({ revealedAt: null }).run();
    const id = await unlock([made.id]);
    await settleAll();
    expect(await world(made.id)).toEqual({ world: null, waiting: 1, isDynamic: false });
    expect((await journal()).specimens[0]).toMatchObject({ id: creatureOf(id).id, book: { id: made.id } });
  });

  it("uses what the reader says about a book when they add it", async () => {
    const made = await addBook("Untitled", { description: "A lighthouse keeper learns to wait." });
    await settleAll();
    expect((await world(made.id)).world!.recipe).toMatchObject({
      motif: "beacon",
      cue: { from: "description" },
    });
  });

  it("finishes designs over several batches without repeating anything", async () => {
    for (let at = 0; at < 20; at++) await addBook(`Book ${at}`, { status: "finished" });
    const first: Settled = await ok("POST", "/worlds/settle");
    expect(first).toEqual({ left: 20, unresolved: 0 });
    await settleAll();
    const ids = (await journal()).specimens.map((item) => item.id);
    expect(new Set(ids).size).toBe(40);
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
    expect((await journal("book=none")).specimens.map((item) => item.id)).toEqual([creatureOf(alone).id]);

    const id = creatureOf(essays[0]!).id;
    const before: SpecimenPage = await ok("GET", `/journal/${id}`);
    await ok("PUT", `/essays/${essays[0]}/books`, { books: [] });
    await settleAll();
    expect(await ok("GET", `/journal/${id}`)).toEqual(before);
  });

  it("lives in a work that has a world when an unread article is among them", async () => {
    const one = await addBook("One");
    const article = await addBook("Two", { medium: "article" });
    for (let at = 0; at < 10; at++) await unlock([one.id, article.id]);
    const essay = await unlock([article.id]);
    const alone = app.db.select().from(creature).where(eq(creature.essayId, essay)).get()!.id;
    await settleAll();
    const homes = app.db.select().from(specimen).where(eq(specimen.kind, "fauna")).all();
    expect(homes).toHaveLength(11);
    for (const { id, bookId } of homes) expect(bookId).toBe(id === alone ? article.id : one.id);
  });

  it("leaves the world of a book that is not its home undesigned", async () => {
    const books = [(await addBook("One")).id, (await addBook("Two")).id];
    app.db.update(planet).set({ recipe: null, revealedAt: null }).run();
    await unlock(books);
    await settleAll();
    const home = app.db.select().from(specimen).get()!.bookId;
    const other = app.db
      .select()
      .from(planet)
      .all()
      .find(({ bookId }) => bookId !== home)!;
    expect(other.recipe).toBeNull();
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
    const made = await addBook("The Sea", { status: "finished" });
    const essays: string[] = [];
    // Gifts are drawn at random. With this many residents, some always meet.
    for (let at = 0; at < 20; at++) essays.push(await unlock([made.id]));
    await settleAll();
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
    const { id: bookId } = await addBook("The Sea");
    resident({ id: "m-giver", bookId, offers: "light", needs: "heat" });
    resident({ id: "n-guest", bookId, offers: "seed", needs: "light" });
    const before: SpecimenPage = await ok("GET", "/journal/n-guest");
    expect(before.encounters.map((item) => item.partner.id)).toEqual(["m-giver"]);
    app.testClock.advance(1000);
    resident({ id: "a-newcomer", bookId, offers: "light", needs: "shelter" });
    expect((await ok("GET", "/journal/n-guest")).encounters).toEqual(before.encounters);
  });

  it("shows a few scenes in one crowded world, not every pair", async () => {
    const made = await addBook("The Sea");
    await settleAll();
    const now = app.timestamp();
    const base = {
      ownerId: app.ownerId,
      kind: "fauna" as const,
      bookId: made.id,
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
    await addBook("The Sea", { status: "reading" });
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

describe("BW-01, BW-02 and BW-03 the map", () => {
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
    await settleAll();
    const before: System = await ok("GET", `/worlds/${third.id}/system`);
    expect(before.series!.slots.map((slot) => [slot.place, slot.bookId])).toEqual([
      [1, first.id],
      [2, null],
      [3, third.id],
    ]);
    const second = await addBook("Slack Water (tides, #2)");
    await settleAll();
    const after: System = await ok("GET", `/worlds/${third.id}/system`);
    expect(after.series!.slots.map((slot) => slot.bookId)).toEqual([first.id, second.id, third.id]);
    expect(after.series!.slots[0]!.recipe).toEqual(before.series!.slots[0]!.recipe);
    await ok("POST", `/books/${second.id}/hide`);
    const hidden: System = await ok("GET", `/worlds/${third.id}/system`);
    expect(hidden.series!.slots[1]).toMatchObject({ place: 2, title: null, bookId: null, hidden: true });
  });

  it("follows the chosen edition for an anthology and for moons", async () => {
    const made = await addBook("Four Letters", {
      edition: { contents: "The Sea\n\nThe Bell\n", pages: 251 },
    });
    await settleAll();
    const { contents }: System = await ok("GET", `/worlds/${made.id}/system`);
    expect(contents!.slots.map((slot) => slot.title)).toEqual(["The Sea", "The Bell"]);
    const before = (await world(made.id)).world!;
    expect(before).toMatchObject({ moons: 2, works: 2 });
    app.testClock.advance(1000);
    const changed: Book = await ok("POST", `/books/${made.id}/editions`, {
      contents: "The Bell\nThe Sea",
      pages: 1501,
    });
    await ok("PATCH", `/books/${made.id}`, {
      baseRevision: changed.revision,
      preferredEditionId: changed.editions.at(-1)!.id,
    });
    const next: System = await ok("GET", `/worlds/${made.id}/system`);
    expect(next.contents!.slots.map((slot) => slot.title)).toEqual(["The Bell", "The Sea"]);
    expect((await world(made.id)).world).toMatchObject({ moons: 6, recipe: before.recipe });
  });

  it("filters and sorts the same books in every view", async () => {
    await addBook("Beta (Set, #1)");
    app.testClock.advance(1000);
    const alone = await addBook("Alpha");
    app.testClock.advance(1000);
    await addBook("Gamma", { status: "finished" });
    await settleAll();
    const titles = async (query: string) => (await library(query)).books.map((item) => item.title);
    expect(await titles("sort=added")).toEqual(["Gamma", "Alpha", "Beta (Set, #1)"]);
    expect(await titles("sort=title")).toEqual(["Alpha", "Beta (Set, #1)", "Gamma"]);
    expect(await titles("sort=title&dir=desc")).toEqual(["Gamma", "Beta (Set, #1)", "Alpha"]);
    expect(await titles("sort=added&dir=asc")).toEqual(["Beta (Set, #1)", "Alpha", "Gamma"]);
    expect(await titles("kind=system")).toEqual(["Beta (Set, #1)"]);
    expect(await titles("kind=planet&sort=title")).toEqual(["Alpha", "Gamma"]);
    expect(await titles("status=finished")).toEqual(["Gamma"]);
    expect((await library("status=finished")).books[0]!.world!.previews).toHaveLength(2);
    expect(await titles("q=set")).toEqual(["Beta (Set, #1)"]);
    await ok("POST", `/books/${alone.id}/hide`);
    expect(await titles("sort=title")).toEqual(["Beta (Set, #1)", "Gamma"]);
  });
});

describe("BW-25 what an essay's card shows", () => {
  const cards = async (query = ""): Promise<EssayPage> => ok("GET", `/essays?art=1&${query}`);

  it("shows its books, their worlds and its own creature", async () => {
    const one = await addBook("One", { status: "finished" });
    const two = await addBook("Two");
    const three = await addBook("Three");
    const id = await unlock([one.id, two.id, three.id]);
    const { id: plain } = await ok("POST", "/essays", {});
    await settleAll();
    const { essays } = await cards();
    const found = essays.find((item) => item.id === id)!.art!;
    expect(found).toMatchObject({
      books: [
        { title: "One", cover: null, world: { bookId: one.id, recipe: expect.any(Object) } },
        // Books added together stand by title, as they do on the essay.
        { title: "Three", world: { bookId: three.id } },
      ],
      more: 1,
      creature: { found: { recipe: expect.any(Object) } },
    });
    expect(essays.find((item) => item.id === plain)!.art).toMatchObject({ books: [], more: 0 });
    expect((await ok("GET", "/essays")).essays[0].art).toBeUndefined();
    await ok("POST", `/books/${one.id}/hide`);
    const after = (await cards()).essays.find((item) => item.id === id)!.art!;
    expect(after).toMatchObject({ books: [{ title: "Three" }, { title: "Two" }], more: 0 });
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
    await addBook("The Sea", { status: "reading" });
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
    expect((await ok("GET", "/homes")).homes.map((home: { title: string }) => home.title)).toEqual([
      "A Forest",
      "The Sea",
    ]);
    for (let at = 0; at < 46; at++) resident({ id: `more-${at}` });
    const first = await journal("sort=name");
    const rest = await journal(`sort=name&after=${encodeURIComponent(first.next!)}`);
    const all = [...first.specimens, ...rest.specimens].map((item) => item.id);
    expect([all.length, new Set(all).size, rest.next]).toEqual([49, 49, null]);
  });

  it("lets later discoveries take after what the reader chose", async () => {
    const made = await addBook("The Sea");
    await settleAll();
    await ok("PUT", `/worlds/${made.id}/influence`, { motif: "letter" });
    for (let at = 0; at < 12; at++) {
      const id = await unlock([made.id]);
      app.db
        .update(creature)
        .set({ seed: `later ${at}` })
        .where(eq(creature.essayId, id))
        .run();
    }
    await settleAll();
    const recipes = (await journal()).specimens.map((item) => item.recipe!);
    expect(new Set(recipes.map((recipe) => recipe.theme))).toEqual(new Set(["tide", "letter"]));
    expect(new Set(recipes.map((recipe) => recipe.motif))).toEqual(new Set(["tide"]));
  });

  it("adds one choice to a world and leaves every earlier discovery alone", async () => {
    const made = await addBook("The Sea", { status: "reading" });
    await settleAll();
    const before = (await world(made.id)).world!;
    const choose = (motif: string) => browse("PUT", `/worlds/${made.id}/influence`, { motif });
    expect((await choose(before.recipe!.motif)).status).toBe(409);
    expect((await choose("nonsense")).status).toBe(400);
    expect((await choose("letter")).status).toBe(200);
    expect((await choose("letter")).status).toBe(200);
    expect((await choose("bell")).status).toBe(409);
    const after = (await world(made.id)).world!;
    expect(after).toEqual({ ...before, influence: "letter" });
  });

  it("finds something distinct when the first choices are taken, and reports when nothing is left", async () => {
    const made = await addBook("The Sea", { status: "reading" });
    await settleAll();
    const [entry] = (await journal()).specimens;
    const seeds = app.db.select().from(milestone).all();
    // The same event again under another ID asks for the same species.
    const twin = await addBook("The Sea", { status: "reading" });
    app.db.update(milestone).set({ seed: seeds[0]!.seed }).where(eq(milestone.bookId, twin.id)).run();
    app.db
      .update(planet)
      .set({ recipe: app.db.select().from(planet).where(eq(planet.bookId, made.id)).get()!.recipe })
      .where(eq(planet.bookId, twin.id))
      .run();
    await settleAll();
    const both = (await journal()).specimens;
    expect(both).toHaveLength(2);
    expect(new Set(both.map((item) => signatureOf(item.recipe!))).size).toBe(2);
    expect(new Set(both.map((item) => item.tier)).size).toBe(1);
    expect(both.find((item) => item.id === entry!.id)!.recipe).toEqual(entry!.recipe);
  });

  it("refuses another reader's worlds, entries and essays", async () => {
    const made = await addBook("The Sea", { status: "reading" });
    const id = await unlock([made.id]);
    await settleAll();
    const entry = (await journal()).specimens[0]!;
    app.db.insert(owner).values({ id: "other", createdAt: app.timestamp() }).run();
    for (const table of [book, essay, planet, milestone, creature, specimen]) {
      app.db.update(table).set({ ownerId: "other" }).run();
    }
    for (const [method, url, body] of [
      ["GET", `/worlds/${made.id}`],
      ["GET", `/worlds/${made.id}/system`],
      ["PUT", `/worlds/${made.id}/influence`, { motif: "bell" }],
      ["GET", `/journal/${entry.id}`],
      ["PUT", `/journal/${entry.id}`, { baseRevision: 1, nickname: "x", observation: "x" }],
      ["GET", `/essays/${id}/worlds`],
    ] as const) {
      expect({ url, status: (await browse(method, url, body)).status }).toEqual({ url, status: 404 });
    }
    expect((await library()).total).toBe(0);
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
    const made = await addBook(title, values);
    await settleAll();
    return made;
  };

  it("offers other looks without saving them, and keeps the one the reader picks", async () => {
    const made = await settle1("The Sea", { description: "A lighthouse in the snow, a clock and a desert." });
    await setStatus(made.id, "reading");
    await settleAll();
    const before = (await world(made.id)).world!;
    const drafts = [];
    for (let at = 0; at < 12; at++) {
      drafts.push((await ok("POST", `/worlds/${made.id}/draft`, { mode: "book" })).recipe);
    }
    expect((await world(made.id)).world!.recipe).toEqual(before.recipe);
    expect(new Set(drafts.map((recipe) => recipe.motif)).size).toBeGreaterThan(1);
    expect(drafts.every((recipe) => recipe.cue && !recipe.by)).toBe(true);
    const kept: BookWorld = await ok("PUT", `/worlds/${made.id}`, { recipe: drafts[0] });
    expect(kept.world!.recipe).toEqual(drafts[0]);
    // What lives there keeps its own story.
    expect(kept.world!.previews).toEqual(before.previews);
    const back: BookWorld = await ok("PUT", `/worlds/${made.id}`, { recipe: before.recipe });
    expect(back.world!.recipe).toEqual(before.recipe);
  });

  it("makes a look from anywhere, and never repeats what stayed with the reader", async () => {
    const made = await settle1("The Winter Crossing");
    await ok("PUT", `/worlds/${made.id}/influence`, { motif: "tide" });
    for (let at = 0; at < 40; at++) {
      const { recipe } = await ok("POST", `/worlds/${made.id}/draft`, { mode: "any" });
      expect(recipe).toMatchObject({ by: "chance", cue: null });
      expect(recipe.motif).not.toBe("tide");
    }
    const { recipe } = (await world(made.id)).world!;
    const refused = await browse("PUT", `/worlds/${made.id}`, { recipe: { ...recipe, motif: "tide" } });
    expect([refused.status, refused.body.error.code]).toEqual([409, "already_there"]);
  });

  it("works out the rarity itself and refuses a design it does not know", async () => {
    const made = await settle1("The Sea");
    const { recipe } = (await world(made.id)).world!;
    const kept: BookWorld = await ok("PUT", `/worlds/${made.id}`, {
      recipe: { ...recipe, tier: "mythical", feature: "ring" },
    });
    expect(kept.world!.recipe!.tier).toBe("rare");
    const odd = await browse("PUT", `/worlds/${made.id}`, { recipe: { ...recipe, shell: "cube" } });
    expect(odd.status).toBe(400);
    expect((await browse("POST", `/worlds/${randomUUID()}/draft`, { mode: "book" })).status).toBe(404);
  });

  it("applies saved tuning to what comes next and leaves the rest alone", async () => {
    const first = await settle1("The Sea");
    const before = (await world(first.id)).world!.recipe;
    const worlds = { ...BALANCED, fantasy: 0, color: 0, detail: 0, planetLuck: 0, faunaLuck: 0 };
    expect((await ok("PATCH", "/settings", { worlds })).worlds).toEqual(worlds);
    expect((await browse("PATCH", "/settings", { worlds: { ...worlds, planetLuck: 11 } })).status).toBe(400);
    for (let at = 0; at < 12; at++) {
      const made = await addBook(`The Snow ${at}`, { description: "A tower, a clock, a desert and a bell." });
      await unlock([made.id]);
    }
    await settleAll();
    const { books } = await library();
    for (const { title, world: own } of books) {
      if (title === "The Sea") continue;
      expect(own!.recipe).toMatchObject({ tier: "common", color: 0 });
      expect(["round", "wide"]).toContain(own!.recipe!.shell);
      expect(own!.recipe!.echoes).toBeUndefined();
    }
    const recipes = (await journal("kind=fauna")).specimens.map((item) => item.recipe as SpecimenRecipe);
    expect(recipes.map((recipe) => recipe.tier)).toEqual(Array(12).fill("common"));
    expect((await world(first.id)).world!.recipe).toEqual(before);
  });

  it("grows a world from saved Quotes and the works inside an edition, and never from Notes", async () => {
    const made = await addBook("Untitled");
    const add = (kind: string, text: string) => ok("POST", "/notes", { kind, text, bookId: made.id });
    await add("quote", "The desert wind buried the caravan.");
    await add("thought", "I remember the lighthouse at home.");
    await settleAll();
    const { recipe } = (await world(made.id)).world!;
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

  it("leaves a hidden book out of the world tabs", async () => {
    const [kept, hidden] = [await addBook("Kept Shore"), await addBook("Hidden Harbor")];
    resident({ id: "f-kept", bookId: kept.id });
    resident({ id: "f-hidden", bookId: hidden.id });
    await ok("POST", `/books/${hidden.id}/hide`);
    const { homes } = await ok("GET", "/homes");
    expect(homes).toEqual([{ id: kept.id, title: "Kept Shore" }]);
  });

  it("BW-24: never names a hidden book beside its discoveries", async () => {
    const [kept, hidden] = [await addBook("Kept Shore"), await addBook("Zephyr Harbor")];
    resident({ id: "f-kept", bookId: kept.id, offers: "light", needs: "seed" });
    resident({ id: "f-hidden", bookId: hidden.id });
    resident({ id: "f-partner", bookId: hidden.id, offers: "light", needs: "seed" });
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

  it("cuts long observations to a short excerpt", async () => {
    const id = resident({ id: "f-long", observation: "a".repeat(2_000) });
    const [entry] = (await journal()).specimens.filter((item) => item.id === id);
    expect(entry!.observation!.length).toBeLessThanOrEqual(OBSERVATION_EXCERPT + 1);
  });
});
