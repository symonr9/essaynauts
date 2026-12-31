import { eq } from "drizzle-orm";
import { exportWriting } from "@/features/connections/server/export";
import type { JournalOrder, JournalSpread, SpecimenPage } from "@/features/worlds/shared/worlds";
import { makeWonder } from "@/features/worlds/shared/wonders";
import { book, owner, specimen, wonder } from "@/server/db/schema";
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
const spread = (query = ""): Promise<JournalSpread> => ok("GET", `/spreads?${query}`);
const row = (id: string) => app.db.select().from(specimen).where(eq(specimen.id, id)).get()!;

function find(kind: "fauna" | "flora", id: string, more: Partial<typeof specimen.$inferInsert> = {}) {
  app.db
    .insert(specimen)
    .values({
      id,
      ownerId: app.ownerId,
      kind,
      tier: "common",
      name: `Name ${id}`,
      signature: id,
      offers: "light",
      needs: "seed",
      recipe: "{}",
      foundAt: app.timestamp(),
      ...more,
    })
    .run();
}
/** As many of a kind as asked, found together so that only their IDs keep them in order. */
function many(kind: "fauna" | "flora", total: number, more = {}) {
  const ids = Array.from({ length: total }, (_, at) => `${kind}-${String(at).padStart(3, "0")}`);
  for (const id of ids) find(kind, id, more);
  return ids;
}
async function artifacts(total: number) {
  for (let at = 0; at < total; at++) {
    const { id: bookId } = await ok("POST", "/books", { title: `Book ${at}`, author: "A. Vale" });
    const { name, recipe } = makeWonder("artifact", `seed-${at}`, 0);
    app.db
      .insert(wonder)
      .values({
        id: `wonder-${at}`,
        ownerId: app.ownerId,
        kind: "artifact",
        bookId,
        name,
        recipe: JSON.stringify(recipe),
        foundAt: app.timestamp(),
      })
      .run();
  }
}
const idsOf = (list: { id: string }[]) => list.map(({ id }) => id);

describe("BW-23 spreads of the Field Journal", () => {
  it("puts six of each kind on a spread, then artifacts and events, without repeats or gaps", async () => {
    const [fauna, flora] = [many("fauna", 14), many("flora", 3)];
    await artifacts(13);
    const pages: JournalSpread[] = [];
    for (let page = 1; page <= 5; page++) pages.push(await spread(`page=${page}`));
    expect(pages.map((one) => [one.fauna.length, one.flora.length, one.wonders.length])).toEqual([
      [6, 3, 0],
      [6, 0, 0],
      [2, 0, 0],
      [0, 0, 12],
      [0, 0, 1],
    ]);
    expect(pages[0]).toMatchObject({
      page: 1,
      pages: 5,
      totals: { fauna: 14, flora: 3, wonders: 13 },
    });
    // Found last comes first, and equal dates go by ID.
    expect(idsOf(pages.flatMap((one) => one.fauna))).toEqual([...fauna].reverse());
    for (const sort of ["name", "book"]) {
      const sorted = await Promise.all([1, 2, 3].map((page) => spread(`sort=${sort}&page=${page}`)));
      expect(idsOf(sorted.flatMap((one) => one.fauna))).toEqual(fauna);
    }
    expect(idsOf(pages.flatMap((one) => one.flora)).sort()).toEqual(flora);
    expect(new Set(idsOf(pages.flatMap((one) => one.wonders))).size).toBe(13);
  });

  it("fills both sides when one kind is shown", async () => {
    many("fauna", 14);
    many("flora", 3);
    await artifacts(1);
    expect(await spread("kind=fauna&page=2")).toMatchObject({ pages: 2, flora: [], wonders: [] });
    expect((await spread("kind=fauna")).fauna).toHaveLength(12);
    expect((await spread("kind=fauna&page=2")).fauna).toHaveLength(2);
    expect(await spread("kind=wonders")).toMatchObject({ pages: 1, fauna: [], flora: [] });
    // The kinds left out are still counted, so an empty page can point to them.
    expect((await spread("kind=wonders")).totals).toEqual({ fauna: 14, flora: 3, wonders: 1 });
  });

  it("shows the last spread when a later one is gone, and one spread when nothing is there", async () => {
    expect(await spread("page=4")).toMatchObject({ page: 1, pages: 1 });
    many("flora", 7);
    for (const page of ["9", "2"]) expect(await spread(`page=${page}`)).toMatchObject({ page: 2 });
    for (const page of ["0", "-1", "1.5", "last", ""])
      expect(await spread(`page=${page}`)).toMatchObject({ page: 1 });
  });

  it("narrows by rarity, by what has no observation yet and by favorites", async () => {
    find("fauna", "plain");
    find("fauna", "rare", { tier: "rare", observation: "It hums." });
    find("flora", "blank", { tier: "rare", observation: "  \n" });
    await artifacts(2);
    const shown = async (query: string) => {
      const { fauna, flora, wonders } = await spread(query);
      return idsOf([...fauna, ...flora, ...wonders]);
    };
    // Artifacts and events have no rarity and no observations.
    expect((await shown("tier=rare")).sort()).toEqual(["blank", "rare"]);
    expect((await shown("unwritten=1")).sort()).toEqual(["blank", "plain"]);
    expect(await shown("unwritten=1&tier=rare")).toEqual(["blank"]);
    expect(await shown("kind=wonders&tier=rare")).toEqual([]);
    expect(await shown("favorite=1")).toEqual([]);
    for (const id of ["blank", "wonder-1"]) await ok("PUT", `/journal/${id}/favorite`, { favorite: true });
    expect(await spread("favorite=1")).toMatchObject({ totals: { fauna: 0, flora: 1, wonders: 1 } });
    await ok("PUT", "/journal/blank/favorite", { favorite: false });
    expect(await spread("favorite=1")).toMatchObject({ totals: { fauna: 0, flora: 0, wonders: 1 } });
    expect((await browse("GET", "/spreads?dir=sideways")).status).toBe(400);
  });
});

describe("BW-42 the order an entry steps through", () => {
  it("holds every Flora and Fauna once, as the spreads show them", async () => {
    many("fauna", 14);
    many("flora", 7, { observation: "It hums." });
    find("flora", "rare", { tier: "rare" });
    await artifacts(2);
    for (const query of [
      "",
      "kind=fauna",
      "kind=flora",
      "sort=name",
      "unwritten=1",
      "tier=rare",
      "q=fauna",
    ]) {
      const { pages }: JournalOrder = await ok("GET", `/spreads/order?${query}`);
      expect(pages.length).toBeGreaterThan(0);
      for (const [at, ids] of pages.entries()) {
        const { fauna, flora } = await spread(`${query}&page=${at + 1}`);
        expect({ query, at, ids }).toEqual({ query, at, ids: idsOf([...fauna, ...flora]) });
      }
      const { totals } = await spread(query);
      const kinds = query.startsWith("kind=") ? [query.slice(5) as "fauna"] : (["fauna", "flora"] as const);
      expect(pages.flat()).toHaveLength(kinds.reduce((sum, kind) => sum + totals[kind], 0));
    }
    expect(await ok("GET", "/spreads/order?kind=wonders")).toEqual({ pages: [] });
    app.db.insert(owner).values({ id: "other", createdAt: app.timestamp() }).run();
    app.db.update(specimen).set({ ownerId: "other" }).run();
    expect(await ok("GET", "/spreads/order")).toEqual({ pages: [] });
  });
});

describe("BW-41 favorites and new finds", () => {
  it("leaves an observation that is being written alone", async () => {
    find("fauna", "one");
    const before: SpecimenPage = await ok("GET", "/journal/one");
    expect(before).toMatchObject({ isNew: true, isFavorite: false });
    await ok("PUT", "/journal/one/favorite", { favorite: true });
    await ok("POST", "/journal/seen", { ids: ["one"] });
    expect(await ok("GET", "/journal/one")).toMatchObject({
      revision: before.revision,
      isNew: false,
      isFavorite: true,
    });
    const saved = { baseRevision: before.revision, nickname: "Pip", observation: "It hums." };
    expect(await ok("PUT", "/journal/one", saved)).toMatchObject({ isFavorite: true, nickname: "Pip" });
  });

  it("marks a find new until it is seen, once, and waits for one that still forms", async () => {
    find("fauna", "one");
    find("flora", "forming", { forming: true });
    await artifacts(1);
    const news = async () => {
      const { fauna, flora } = await spread();
      const { wonders } = await spread("kind=wonders");
      return idsOf([...fauna, ...flora, ...wonders].filter((one) => one.isNew));
    };
    expect(await news()).toEqual(["one", "forming", "wonder-0"]);
    const ids = ["one", "forming", "wonder-0", "nobody"];
    await ok("POST", "/journal/seen", { ids });
    expect(await news()).toEqual(["forming"]);
    const first = row("one").seenAt;
    app.testClock.advance(60_000);
    await ok("POST", "/journal/seen", { ids });
    expect(row("one").seenAt).toBe(first);
    expect((await browse("POST", "/journal/seen", { ids: Array(13).fill("one") })).status).toBe(400);
  });

  it("gives search nothing to read again, because neither holds words", async () => {
    find("fauna", "one");
    const changed = jest.fn();
    app.onWrite = changed;
    await ok("PUT", "/journal/one/favorite", { favorite: true });
    await ok("POST", "/journal/seen", { ids: ["one"] });
    expect(changed).not.toHaveBeenCalled();
    await ok("PUT", "/journal/one", { baseRevision: 1, nickname: "Pip", observation: "" });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("keeps a favorite in an export", async () => {
    for (const id of ["one", "two"]) find("flora", id);
    await ok("PUT", "/journal/one/favorite", { favorite: true });
    const text = await exportWriting(app).text();
    const favorites = [...text.matchAll(/"id": "(one|two)"[^}]*"favorite": (true|false)/g)];
    expect(favorites.map(([, id, favorite]) => [id, favorite])).toEqual([
      ["one", "true"],
      ["two", "false"],
    ]);
  });

  it("refuses another reader's finds", async () => {
    find("fauna", "one");
    await artifacts(1);
    app.db.insert(owner).values({ id: "other", createdAt: app.timestamp() }).run();
    for (const table of [book, specimen, wonder]) app.db.update(table).set({ ownerId: "other" }).run();
    for (const id of ["one", "wonder-0", "nobody"])
      expect((await browse("PUT", `/journal/${id}/favorite`, { favorite: true })).status).toBe(404);
    await ok("POST", "/journal/seen", { ids: ["one", "wonder-0"] });
    expect(row("one")).toMatchObject({ favorite: false, seenAt: null });
    expect(app.db.select().from(wonder).get()).toMatchObject({ favorite: false, seenAt: null });
    expect(await spread()).toMatchObject({ totals: { fauna: 0, flora: 0, wonders: 0 } });
  });
});
