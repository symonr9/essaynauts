import type { Book } from "@/features/library/shared/library";
import type { Note } from "@/features/notes/shared/notes";
import { CATALOG, findPrompt, MOVES } from "@/features/prompts/shared/catalog";
import type { Offer, SavedPromptPage } from "@/features/prompts/shared/prompts";
import { book, note, owner } from "@/server/db/schema";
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
const addBook = (title: string, values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title, author: "A. Vale" }).then((made: Book) =>
    ok("PATCH", `/books/${made.id}`, { baseRevision: 1, status: "finished", ...values }),
  );
const addQuote = (text: string, bookId: string | null): Promise<Note> =>
  ok("POST", "/notes", { kind: "quote", text, bookId });
const next = (selection: object = {}, again = false): Promise<Offer> =>
  ok("POST", "/prompts/next", { selection, again });
/** Everything on offer, in order. */
async function all(selection: object = {}) {
  const offers: NonNullable<Offer["prompt"]>[] = [];
  for (;;) {
    const { prompt } = await next(selection);
    if (!prompt) return offers;
    offers.push(prompt);
  }
}

describe("PRM-04 the catalog", () => {
  it("has one key for each prompt, plain wording and every kind of thinking", () => {
    expect(new Set(CATALOG.map((prompt) => prompt.key)).size).toBe(CATALOG.length);
    expect(new Set(CATALOG.map((prompt) => prompt.move))).toEqual(new Set(MOVES));
    const openings = CATALOG.map((prompt) => prompt.text.split(" ").slice(0, 3).join(" "));
    expect(new Set(openings).size).toBe(openings.length);
    for (const { text } of CATALOG) expect(text).toMatch(/^\S.*[.?]$/);
  });

  it("varies the thinking asked for, repeats nothing and stops when it runs out", async () => {
    const one = await addBook("One");
    const two = await addBook("Two");
    await addQuote("The gate stood open. Nobody spoke.", one.id);
    const offers = await all();
    expect(offers).toHaveLength(CATALOG.length);
    expect(new Set(offers.map((item) => item.key)).size).toBe(CATALOG.length);
    const moves = offers.map((item) => findPrompt(item.key)!.move);
    const repeated = moves.slice(0, 30).filter((move, index) => index && move === moves[index - 1]);
    expect(repeated).toEqual([]);
    expect(await next()).toMatchObject({ prompt: null, canRepeat: true, books: 2, quotes: 1 });
    // A deliberate revisit begins with the ones seen longest ago.
    const again = await next({}, true);
    expect(offers.slice(0, CATALOG.length / 2 + 1).map((item) => item.key)).toContain(again.prompt!.key);
    void two;
  });

  it("never offers one that was set aside until the reader allows it", async () => {
    const { prompt } = await next();
    await ok("PATCH", `/prompts/${prompt!.key}`, { dismissed: true });
    expect((await all()).map((item) => item.key)).not.toContain(prompt!.key);
    const { prompt: repeat } = await next({}, true);
    expect(repeat!.key).not.toBe(prompt!.key);
    expect((await browse("PATCH", "/prompts/unknown", { dismissed: true })).status).toBe(404);
  });
});

describe("PRM-01 what a prompt may use", () => {
  it("asks only for what the selection holds", async () => {
    const needs = (offers: { key: string }[]) => new Set(offers.map((item) => findPrompt(item.key)!.needs));
    const one = await addBook("One");
    expect(needs(await all({ books: [one.id] }))).toEqual(new Set(["nothing", "book"]));
    const empty = openTestApp();
    const blank = browserFor(empty);
    const reply = await blank("POST", "/prompts/next", { selection: {} });
    expect(reply.body).toMatchObject({ books: 0, quotes: 0 });
    expect(findPrompt(reply.body.prompt.key)!.needs).toBe("nothing");
    empty.close();
  });

  it("counts a book once the reader has saved its words, whatever its status says", async () => {
    const made: Book = await ok("POST", "/books", { title: "Unmarked", author: "" });
    await ok("POST", "/books", { title: "Waiting", author: "" });
    expect(await next()).toMatchObject({ books: 0, quotes: 0 });
    await addQuote("The gate stood open.", made.id);
    expect(await next()).toMatchObject({ books: 1, quotes: 1 });
  });

  it("shows words only from the chosen books", async () => {
    const one = await addBook("One");
    const two = await addBook("Two");
    await addQuote("inside", one.id);
    await addQuote("OUTSIDE", two.id);
    await addQuote("LOOSE", null);
    const trashed = await addQuote("BINNED", one.id);
    await ok("POST", `/notes/${trashed.id}/trash`);
    const offers = await all({ books: [one.id] });
    const shown = offers.flatMap((item) => item.quote?.text ?? []);
    expect(new Set(shown)).toEqual(new Set(["inside"]));
    expect(new Set(offers.flatMap((item) => item.books.map((entry) => entry.title)))).toEqual(
      new Set(["One"]),
    );
  });

  it("counts both ends of a period and says which books have no dates", async () => {
    await addBook("Before", { finishedOn: "2026-01-31" });
    await addBook("First day", { finishedOn: "2026-02-01" });
    await addBook("Last day", { finishedOn: "2026-02-28" });
    await addBook("Begun", { status: "reading", startedOn: "2026-02-10" });
    // Started inside the period and finished after it.
    await addBook("Later", { startedOn: "2026-02-20", finishedOn: "2026-03-01" });
    await addBook("Undated");
    const offer = await next({ period: { from: "2026-02-01", to: "2026-02-28" } });
    expect(offer).toMatchObject({ books: 3, undated: 1 });
    expect(offer.prompt!.books.map((item) => item.title)).toEqual(["Last day", "Begun", "First day"]);
    const none = await next({ period: { from: "2020-01-01", to: "2020-12-31" } });
    expect(none).toMatchObject({ books: 0, quotes: 0 });
    const wrong = { period: { from: "2026-03-01", to: "2026-02-01" } };
    expect((await browse("POST", "/prompts/next", { selection: wrong })).status).toBe(400);
  });

  it("never uses another reader's records", async () => {
    const at = "2026-01-01";
    app.db.insert(owner).values({ id: "stranger", createdAt: at }).run();
    const shared = { ownerId: "stranger", createdAt: at, updatedAt: at };
    app.db
      .insert(book)
      .values({ ...shared, id: "theirs", title: "Secret", author: "", status: "finished" })
      .run();
    app.db
      .insert(note)
      .values({ ...shared, id: "their-note", kind: "quote", revision: 1, text: "marker" })
      .run();
    expect(await next({ books: ["theirs"] })).toMatchObject({ books: 0, quotes: 0 });
    expect(JSON.stringify(await all())).not.toMatch(/Secret|marker/);
    const key = "rename";
    expect((await browse("POST", "/prompts/saved", { key, books: ["theirs"] })).status).toBe(404);
    expect((await browse("POST", "/prompts/saved", { key, noteId: "their-note" })).status).toBe(409);
    const essay = await ok("POST", "/essays", { prompt: { key: "missed-word", noteId: "their-note" } });
    expect(essay.prompt).toEqual({ text: findPrompt("missed-word")!.text, quote: null });
  });
});

describe("PRM-02 saving and starting", () => {
  it("keeps a prompt with its books and Quote until it is removed", async () => {
    const one = await addBook("One");
    const quote = await addQuote("The gate stood open.", one.id);
    const { id } = await ok("POST", "/prompts/saved", {
      key: "missed-word",
      noteId: quote.id,
      books: [one.id],
    });
    const saved = async (): Promise<SavedPromptPage> => ok("GET", "/prompts/saved");
    expect((await saved()).prompts).toMatchObject([
      {
        id,
        key: "missed-word",
        books: [{ id: one.id }],
        quote: { text: "The gate stood open.", source: "One" },
      },
    ]);
    await ok("POST", `/notes/${quote.id}/trash`);
    expect((await saved()).prompts).toMatchObject([{ id, quote: null }]);
    await ok("DELETE", `/prompts/saved/${id}`);
    expect(await saved()).toMatchObject({ prompts: [], total: 0 });
  });

  it("starts an empty draft that survives the loss of its Quote", async () => {
    const one = await addBook("One");
    const quote = await addQuote("The gate stood open.", one.id);
    const prompt = { key: "missed-word", noteId: quote.id };
    const essay = await ok("POST", "/essays", { prompt, books: [one.id] });
    expect(essay).toMatchObject({ title: "", wordCount: 0, books: [{ id: one.id }] });
    expect(essay.prompt).toMatchObject({ quote: { noteId: quote.id, text: "The gate stood open." } });
    expect(JSON.stringify(essay.content)).not.toContain("miss most");
    await ok("POST", `/notes/${quote.id}/trash`);
    expect((await ok("GET", `/essays/${essay.id}`)).prompt.quote).toBeNull();
    // The Quote can also go between the offer and the first draft.
    expect((await ok("POST", "/essays", { prompt })).prompt.quote).toBeNull();
    await ok("POST", "/notes/delete", { ids: [quote.id] });
    expect((await ok("GET", `/essays/${essay.id}`)).prompt).toMatchObject({ quote: null });
    expect((await browse("POST", "/essays", { prompt: { key: "made-up" } })).status).toBe(404);
  });
});
