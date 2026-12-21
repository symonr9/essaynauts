import { randomUUID } from "node:crypto";
import type { HomeSummary } from "@/features/home/shared/summary";
import { WEEK_MS, weekBounds } from "@/features/home/shared/summary";
import type { Book } from "@/features/library/shared/library";
import { book, creature, essay, note, owner, specimen } from "@/server/db/schema";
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
const home = (query = ""): Promise<HomeSummary> => ok("GET", `/home${query && `?${query}`}`);
const addBook = (title: string, values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title, author: "A. Vale", ...values });
const addNote = (text: string): Promise<{ id: string }> => ok("POST", "/notes", { kind: "thought", text });
const addEssay = (values: object = {}): Promise<{ id: string }> => ok("POST", "/essays", values);
const DAY = 24 * 60 * 60 * 1000;

/** Save a Note at an exact moment, for the activity weeks. */
function noteAt(createdAt: string, values: Partial<typeof note.$inferInsert> = {}) {
  app.db
    .insert(note)
    .values({
      id: randomUUID(),
      ownerId: app.ownerId,
      kind: "thought",
      revision: 1,
      text: "Synthetic",
      createdAt,
      updatedAt: createdAt,
      ...values,
    })
    .run();
}
function fauna(name: string, foundAt: string, bookId: string | null = null) {
  app.db
    .insert(specimen)
    .values({
      id: randomUUID(),
      ownerId: app.ownerId,
      kind: "fauna",
      bookId,
      tier: "common",
      name,
      signature: name,
      offers: "seed",
      needs: "light",
      recipe: "{}",
      foundAt,
    })
    .run();
}

describe("UI-04 Home summary", () => {
  it("shows an empty library as nothing yet, with eight empty weeks", async () => {
    const summary = await home();
    expect(summary).toMatchObject({
      counts: { books: 0, notes: 0, essays: 0, fauna: 0 },
      latest: null,
      worlds: [],
      journal: { fauna: 0, waiting: 0, newest: null },
    });
    expect(summary.weeks).toHaveLength(8);
    expect(summary.weeks.every((week) => week.notes === 0 && week.essays === 0)).toBe(true);
    // Without a start from the page, the last week still holds today.
    const now = app.clock.now().getTime();
    const last = Date.parse(summary.weeks[7]!.start);
    expect(last <= now && now < last + WEEK_MS).toBe(true);
    expect(Date.parse(summary.weeks[1]!.start) - Date.parse(summary.weeks[0]!.start)).toBe(WEEK_MS);
  });

  it("counts what the reader sees and continues the newest active essay", async () => {
    const kept = await addBook("The Orchard Gate");
    const hidden = await addBook("Hidden Harbor");
    await ok("POST", `/books/${hidden.id}/hide`);
    await addNote("One");
    await ok("POST", `/notes/${(await addNote("Two")).id}/trash`);
    await addNote("Three");
    const untitled = await addEssay({ books: [kept.id] });
    app.testClock.advance(60_000);
    const archived = await addEssay({ title: "Put away" });
    await ok("POST", `/essays/${archived.id}/move/archive`);
    app.testClock.advance(60_000);
    const trashed = await addEssay({ title: "Thrown out" });
    await ok("POST", `/essays/${trashed.id}/move/trash`);

    const summary = await home();
    expect(summary.counts).toEqual({ books: 1, notes: 2, essays: 1, fauna: 0 });
    // The archived and trashed essays are newer, and neither is offered.
    expect(summary.latest).toMatchObject({
      id: untitled.id,
      title: "",
      wordCount: 0,
      world: { bookId: kept.id, title: "The Orchard Gate" },
    });
    expect(JSON.stringify(summary)).not.toMatch(/One|Three|content/);
    // Each active essay waits for its creature. The trashed one does not.
    expect(summary.journal.waiting).toBe(1);
  });

  it("lists the four most recently changed worlds and the newest discovery", async () => {
    const books: Book[] = [];
    for (const title of ["First", "Second", "Third", "Fourth", "Fifth"]) {
      books.push(await addBook(title));
      app.testClock.advance(60_000);
    }
    const { revision } = await ok("GET", `/books/${books[0]!.id}`);
    await ok("PATCH", `/books/${books[0]!.id}`, { baseRevision: revision, status: "reading" });
    expect((await home()).worlds.map((world) => world.title)).toEqual(["First", "Fifth", "Fourth", "Third"]);

    fauna("Lantern moth", "2026-01-05T10:00:00.000Z", books[1]!.id);
    fauna("Reed heron", "2026-01-05T11:00:00.000Z");
    const { counts, journal } = await home();
    expect(counts.fauna).toBe(2);
    expect(journal).toMatchObject({ fauna: 2, newest: { name: "Reed heron", book: null } });
  });

  it("groups Notes and essays by week from the start the page asks for", async () => {
    const since = "2026-01-05T00:00:00.000Z";
    noteAt("2026-01-04T23:59:59.999Z");
    noteAt(since);
    noteAt("2026-01-05T09:00:00.000Z");
    noteAt("2026-01-13T12:00:00.000Z");
    noteAt("2026-01-13T12:00:00.000Z", { trashedAt: "2026-01-14T00:00:00.000Z" });
    noteAt("2026-01-27T12:00:00.000Z");
    noteAt(new Date(Date.parse(since) + 8 * WEEK_MS).toISOString());
    app.testClock.advance(7 * DAY);
    await addEssay();
    const archived = await addEssay();
    await ok("POST", `/essays/${archived.id}/move/archive`);
    const trashed = await addEssay();
    await ok("POST", `/essays/${trashed.id}/move/trash`);

    const { weeks } = await home(`since=${since}`);
    expect(weeks.map((week) => week.start)).toEqual(
      Array.from({ length: 8 }, (_, index) => new Date(Date.parse(since) + index * WEEK_MS).toISOString()),
    );
    expect(weeks.map((week) => week.notes)).toEqual([2, 1, 0, 1, 0, 0, 0, 0]);
    // An archived essay was still started that week.
    expect(weeks.map((week) => week.essays)).toEqual([0, 2, 0, 0, 0, 0, 0, 0]);
    // A start the page cannot have meant falls back to the usual weeks.
    expect((await home("since=yesterday")).weeks).toHaveLength(8);
  });

  it("keeps the page's own week boundaries across a clock change", async () => {
    // Pacific time: Mondays are 07:00 UTC until the clocks go back on 1 November, then 08:00 UTC.
    const bounds = [
      "2026-10-26T07:00:00.000Z",
      ...Array.from({ length: 8 }, (_, index) =>
        new Date(Date.parse("2026-11-02T08:00:00.000Z") + index * WEEK_MS).toISOString(),
      ),
    ];
    // Sunday 20 December at 23:30 in Pacific time, the last hour of the last week.
    noteAt("2026-12-21T07:30:00.000Z");
    noteAt("2026-11-02T07:30:00.000Z");
    const { weeks } = await home(`weeks=${encodeURIComponent(bounds.join(","))}`);
    expect(weeks.map((week) => week.start)).toEqual(bounds.slice(0, 8));
    expect(weeks.map((week) => week.notes)).toEqual([1, 0, 0, 0, 0, 0, 0, 1]);
    const usual = (await home()).weeks.map((week) => week.start);
    for (const wrong of [
      bounds.slice(1),
      [...bounds].reverse(),
      bounds.map((bound, i) => (i === 4 ? "x" : bound)),
    ]) {
      const { weeks: fallback } = await home(`weeks=${encodeURIComponent(wrong.join(","))}`);
      expect(fallback.map((week) => week.start)).toEqual(usual);
    }
  });

  it("steps the page's weeks by its calendar, so a clock change keeps every Monday at midnight", () => {
    const zone = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      const bounds = weekBounds(new Date("2026-12-21T07:30:00.000Z"));
      expect(bounds.map((bound) => bound.toISOString())).toEqual([
        "2026-10-26T07:00:00.000Z",
        ...Array.from({ length: 8 }, (_, index) =>
          new Date(Date.parse("2026-11-02T08:00:00.000Z") + index * WEEK_MS).toISOString(),
        ),
      ]);
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it("never counts another reader's records and bounds what a large library returns", async () => {
    const shared = { ownerId: "stranger", createdAt: "2026-01-05T09:00:00.000Z" };
    app.db.insert(owner).values({ id: "stranger", createdAt: shared.createdAt }).run();
    app.db
      .insert(book)
      .values({
        ...shared,
        id: "their-book",
        title: "Secret Garden",
        author: "B",
        updatedAt: shared.createdAt,
      })
      .run();
    noteAt(shared.createdAt, { ownerId: "stranger", text: "private marker" });
    app.db
      .insert(essay)
      .values({
        ...shared,
        id: "their-essay",
        title: "Their draft",
        revision: 1,
        content: "{}",
        contentHash: "",
        state: "draft",
        wordCount: 9,
        sidebarOpen: true,
        modifiedAt: "2026-12-01T00:00:00.000Z",
      })
      .run();
    for (let index = 0; index < 30; index++) await addBook(`Book ${index}`);

    const summary = await home("since=2025-12-29T00:00:00.000Z");
    expect(summary.counts).toEqual({ books: 30, notes: 0, essays: 0, fauna: 0 });
    expect(summary.latest).toBeNull();
    expect(summary.worlds).toHaveLength(4);
    expect(summary.weeks.reduce((total, week) => total + week.notes, 0)).toBe(0);
    expect(JSON.stringify(summary)).not.toMatch(/Secret|marker|their-|Their draft/);
  });

  it("keeps another reader's Fauna and creatures out of the journal counts", async () => {
    const at = "2026-01-05T09:00:00.000Z";
    app.db.insert(owner).values({ id: "stranger", createdAt: at }).run();
    app.db
      .insert(essay)
      .values({
        id: "their-essay",
        ownerId: "stranger",
        title: "Their draft",
        revision: 1,
        content: "{}",
        contentHash: "",
        state: "draft",
        wordCount: 9,
        sidebarOpen: true,
        createdAt: at,
        modifiedAt: at,
      })
      .run();
    app.db
      .insert(creature)
      .values({
        id: "their-creature",
        ownerId: "stranger",
        essayId: "their-essay",
        seed: "s",
        reservedAt: at,
      })
      .run();
    app.db
      .insert(specimen)
      .values({
        id: "their-fauna",
        ownerId: "stranger",
        kind: "fauna",
        bookId: null,
        tier: "common",
        name: "Their heron",
        signature: "Their heron",
        offers: "seed",
        needs: "light",
        recipe: "{}",
        foundAt: "2026-12-01T00:00:00.000Z",
      })
      .run();

    const { counts, journal } = await home();
    expect(counts.fauna).toBe(0);
    expect(journal).toMatchObject({ fauna: 0, waiting: 0, newest: null });
  });

  it("leaves a hidden book's name off the newest discovery", async () => {
    const hidden = await addBook("Hidden Harbor");
    fauna("Harbor seal", "2026-01-05T10:00:00.000Z", hidden.id);
    await ok("POST", `/books/${hidden.id}/hide`);
    const summary = await home();
    expect(summary.journal.newest).toMatchObject({ name: "Harbor seal", book: null });
    expect(JSON.stringify(summary)).not.toContain("Hidden Harbor");
  });

  it("falls back to UTC weeks for a start that is not a full moment or is out of range", async () => {
    for (const since of ["2026-01-05T00:00", "9999-12-31T00:00:00.000Z", "0001-01-01T00:00:00.000Z"]) {
      const { weeks } = await home(`since=${encodeURIComponent(since)}`);
      expect(weeks).toHaveLength(8);
      expect(weeks.every((week) => /^\d{4}-/.test(week.start))).toBe(true);
    }
  });
});
