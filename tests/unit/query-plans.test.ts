import { knownNotes } from "@/features/note-import/server/import";
import { stampsOf } from "@/features/search/server/records";
import { detailsOf } from "@/features/worlds/server/details";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

/** How SQLite finds the rows of each statement that `work` runs. */
async function plansOf(work: () => unknown): Promise<string[]> {
  const { sqlite } = app.library;
  const asked = jest.spyOn(sqlite, "prepare");
  await work();
  const statements = asked.mock.calls.map(([text]) => text);
  asked.mockRestore();
  return statements.flatMap((text) => {
    const values = text.includes("@owner")
      ? [{ owner: "", after: "", most: 1 }]
      : text.match(/\?/g)?.map(() => "");
    const steps = sqlite.prepare(`EXPLAIN QUERY PLAN ${text}`).all(...(values ?? [])) as { detail: string }[];
    return steps.map(({ detail }) => detail);
  });
}

// One reader owns every row, so looking records up by owner reads all of them.
const readsAll = /^(SCAN|SEARCH) (note|book|specimen|planet|[nehrb]) .*\(owner_id=\?/;

describe("SCALE-02 find a few records without reading all of them", () => {
  it.each<[string, () => unknown]>([
    ["a page of what search has to compare", () => [...stampsOf(app)]],
    ["the Quotes a world is designed from", () => detailsOf(app, app.db, "book")],
    [
      "the Notes of a long review that are in the library",
      () => knownNotes(app, app.db, Array<string>(50).fill("id")),
    ],
  ])("%s", async (_, work) => {
    const plans = await plansOf(work);
    expect(plans).not.toEqual([]);
    expect(plans.filter((step) => readsAll.test(step))).toEqual([]);
  });

  it("the Notes of one book, their other books and their count", async () => {
    const books: string[] = [];
    for (const title of ["Gate", "Wall"]) books.push((await browse("POST", "/books", { title })).body.id);
    for (let at = 0; at < 51; at++) await browse("POST", "/notes", { kind: "thought", text: `${at}`, books });
    const plans = await plansOf(() => browse("GET", `/notes?book=${books[0]}`));
    expect(plans.filter((step) => readsAll.test(step))).toEqual([]);
    expect((await browse("GET", `/notes?book=${books[0]}`)).body).toMatchObject({ total: 51 });
  });

  it("the finds of one work or planet, those that move, and those that are new", async () => {
    const { id } = (await browse("POST", "/books", { title: "Gate" })).body;
    await browse("PATCH", "/settings", { notesPerPlant: 1 });
    for (let at = 0; at < 3; at++)
      await browse("POST", "/notes", { kind: "thought", text: `${at}`, books: [id] });
    await browse("POST", "/worlds/settle");
    const [planet] = (await browse("GET", "/planets")).body.planets;
    const finds = (await browse("GET", "/journal")).body.specimens as { id: string }[];
    expect(finds).toHaveLength(3);
    const moves = finds.map((find) => ({ id: find.id, to: planet.id }));
    const unseen = /planet_unseen|specimen_unseen/;
    for (const [method, url, body] of [
      ["GET", `/journal?planet=${planet.id}`],
      ["GET", `/journal?book=${id}`],
      ["POST", "/planets/place", { moves }],
      ["GET", "/news"],
    ] as const) {
      const plans = await plansOf(async () => expect((await browse(method, url, body)).status).toBe(200));
      expect([url, plans.filter((step) => readsAll.test(step) && !unseen.test(step))]).toEqual([url, []]);
    }
  });

  it("counts a list that goes on, and one that does not", async () => {
    const one = async (kind: string, text: string) =>
      expect((await browse("POST", "/notes", { kind, text })).status).toBe(200);
    for (let at = 0; at < 51; at++) await one("quote", `Quote ${at}`);
    await one("thought", "Alone");
    for (const [list, all] of [
      ["/notes", 52],
      ["/quotes", 51],
    ] as const) {
      const first = (await browse("GET", list)).body;
      expect(first.total).toBe(all);
      const rest = (await browse("GET", `${list}?after=${encodeURIComponent(first.next)}`)).body;
      expect(rest).toMatchObject({ next: null, total: all });
      expect((await browse("GET", `${list}?q=Quote 50`)).body.total).toBe(1);
    }
  });
});

it("reports a removal that is done when the log cannot be emptied", async () => {
  const { id } = (await browse("POST", "/notes", { kind: "thought", text: "Gone" })).body;
  await browse("POST", `/notes/${id}/trash`);
  const full = jest.spyOn(app.library.sqlite, "pragma").mockImplementation(() => {
    throw Object.assign(new Error("Injected"), { code: "SQLITE_FULL" });
  });
  expect(await browse("POST", "/notes/delete", { ids: [id] })).toMatchObject({
    status: 200,
    body: { removed: 1 },
  });
  full.mockRestore();
  expect((await browse("GET", `/notes/${id}`)).status).toBe(404);
});
