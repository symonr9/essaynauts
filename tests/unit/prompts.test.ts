import type { Book } from "@/features/library/shared/library";
import type { Note } from "@/features/notes/shared/notes";
import { CATALOG, findPrompt, MOVES, promptText } from "@/features/prompts/shared/catalog";
import type { OfferPage, SavedPromptPage } from "@/features/prompts/shared/prompts";
import { eq } from "drizzle-orm";
import { auditEvent, book, note, owner, promptState, savedPrompt, savedPromptBook } from "@/server/db/schema";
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
const next = (selection: object = {}, keep: object = {}): Promise<OfferPage> =>
  ok("POST", "/prompts/next", { selection, ...keep });
const NEEDS_A_BOOK = CATALOG.filter((prompt) => prompt.needs !== "nothing");
/** Enough draws to see everything on offer, whichever books come up. */
async function all(selection: object = {}) {
  const offers = new Map<string, NonNullable<OfferPage["prompt"]>>();
  const books = new Set<string>();
  const quotes = new Set<string>();
  for (let turn = 0; turn < 120; turn++) {
    const { prompt } = await next(selection);
    if (!prompt) break;
    offers.set(prompt.key, prompt);
    for (const { title } of prompt.books) books.add(title);
    if (prompt.quote) quotes.add(prompt.quote.text);
  }
  return { prompts: [...offers.values()], books, quotes };
}

describe("PRM-04 the catalog", () => {
  it("has one key for each prompt, plain wording and every kind of thinking", () => {
    expect(new Set(CATALOG.map((prompt) => prompt.key)).size).toBe(CATALOG.length);
    expect(new Set(CATALOG.map((prompt) => prompt.move))).toEqual(new Set(MOVES));
    const openings = CATALOG.map((prompt) => prompt.text.split(" ").slice(0, 3).join(" "));
    expect(new Set(openings).size).toBe(openings.length);
    for (const { text } of CATALOG) expect(text).toMatch(/^\S.*[.?]$/);
  });

  it("varies the thinking asked for and repeats nothing before everything was seen", async () => {
    const one = await addBook("One");
    await addBook("Two");
    await addQuote("The gate stood open. Nobody spoke.", one.id);
    const keys: string[] = [];
    while (keys.length < NEEDS_A_BOOK.length) keys.push((await next({}, { book: one.id })).prompt!.key);
    expect(new Set(keys)).toEqual(new Set(NEEDS_A_BOOK.map((prompt) => prompt.key)));
    const moves = keys.map((key) => findPrompt(key)!.move);
    expect(moves.slice(0, 25).filter((move, index) => index && move === moves[index - 1])).toEqual([]);
    // There is always another. It begins again with the ones seen longest ago.
    const again = await next({}, { book: one.id });
    expect(keys.slice(0, keys.length / 2 + 1)).toContain(again.prompt!.key);
  });

  it("never offers one that was set aside until the reader allows it", async () => {
    const { prompt } = await next();
    await ok("PATCH", `/prompts/${prompt!.key}`, { dismissed: true });
    expect((await all()).prompts.map((item) => item.key)).not.toContain(prompt!.key);
    expect((await next({}, { prompt: prompt!.key })).prompt!.key).not.toBe(prompt!.key);
    expect((await browse("PATCH", "/prompts/unknown", { dismissed: true })).status).toBe(404);
    for (const { key } of CATALOG) await ok("PATCH", `/prompts/${key}`, { dismissed: true });
    // Only those that would fit are counted. A library with no books and Quotes fits the ones that need nothing.
    const open = CATALOG.filter(({ needs }) => needs === "nothing").length;
    expect(await next()).toMatchObject({ prompt: null, aside: open, cards: [] });
    const period = { from: "2020-01-01", to: "2020-12-31" };
    expect(await next({ period })).toMatchObject({ prompt: null, aside: 0 });
  });
});

describe("PRM-05 drawing again", () => {
  it("keeps the book for another prompt, and the prompt for another book", async () => {
    await addBook("One", { rating: 3.5 });
    await addBook("Two");
    const first = await next();
    const shown = first.prompt!.books[0]!;
    const kept = await next({}, { book: shown.id });
    expect(kept.prompt!.books[0]).toEqual(shown);
    expect(kept.prompt!.key).not.toBe(first.prompt!.key);
    const other = await next({}, { prompt: kept.prompt!.key, not: shown.id });
    expect(other.prompt!.key).toBe(kept.prompt!.key);
    expect(other.prompt!.books[0]!.id).not.toBe(shown.id);
    expect((await browse("POST", "/prompts/next", { selection: {}, prompt: "made-up" })).status).toBe(404);
  });

  it("keeps a prompt about saved words only where there are some", async () => {
    const one = await addBook("One");
    const two = await addBook("Two");
    await addBook("Three");
    await addQuote("Here.", one.id);
    await addQuote("There.", two.id);
    const kept = await next({}, { prompt: "missed-word", not: one.id });
    expect(kept.prompt).toMatchObject({ key: "missed-word", quote: { text: "There." } });
    const { prompt } = await next({ books: [one.id] }, { prompt: "doing-nothing" });
    expect(findPrompt(prompt!.key)!.needs).not.toBe("books");
  });

  it("shows each book with its cover, status and world", async () => {
    const one = await addBook("One", { rating: 3.5 });
    await ok("POST", "/worlds/settle");
    const { cards, prompt } = await next();
    expect(prompt!.books).toEqual([{ id: one.id, title: "One", author: "A. Vale", medium: "book" }]);
    expect(cards).toMatchObject([
      { id: one.id, status: "finished", rating: 3.5, cover: null, world: { recipe: expect.any(Object) } },
    ]);
  });
});

describe("MED-16 prompts beside other media", () => {
  it("calls nothing but a book a book, and leaves no gap in the words", () => {
    for (const prompt of CATALOG.filter(({ needs }) => needs !== "nothing")) {
      expect(promptText(prompt, ["book", "book"])).toBe(prompt.text);
      // A page the reader writes is still a page.
      for (const medium of ["film", "show", "game"] as const) {
        expect(promptText(prompt, [medium]).replace("one page of their own", "")).not.toMatch(
          /\bbooks?\b|\bread(ing|er)?\b|\bpages?\b|[{}]/i,
        );
        expect(promptText(prompt, ["book", medium])).not.toMatch(/[{}]/);
        if (prompt.needs === "books") {
          expect(promptText(prompt, ["book", medium])).not.toMatch(/\bbooks?\b/i);
        }
      }
    }
  });
});

describe("PRM-01 what a prompt may use", () => {
  it("asks only for what the selection holds", async () => {
    const needs = (offers: { key: string }[]) => new Set(offers.map((item) => findPrompt(item.key)!.needs));
    const one = await addBook("One");
    expect(needs((await all({ books: [one.id] })).prompts)).toEqual(new Set(["book"]));
    expect(needs((await all({ bookless: true })).prompts)).toEqual(new Set(["nothing"]));
    expect(await next({ bookless: true })).toMatchObject({ books: 0, cards: [] });
    expect(
      (await browse("POST", "/prompts/next", { selection: { bookless: true, books: ["x"] } })).status,
    ).toBe(400);
    const empty = openTestApp();
    const blank = browserFor(empty);
    const reply = await blank("POST", "/prompts/next", { selection: {} });
    expect(reply.body).toMatchObject({ books: 0 });
    expect(findPrompt(reply.body.prompt.key)!.needs).toBe("nothing");
    empty.close();
  });

  it("counts a book once the reader has saved its words, whatever its status says", async () => {
    const made: Book = await ok("POST", "/books", { title: "Unmarked", author: "" });
    await ok("POST", "/books", { title: "Waiting", author: "" });
    expect(await next()).toMatchObject({ books: 0, cards: [] });
    await addQuote("The gate stood open.", made.id);
    expect(await next()).toMatchObject({ books: 1, cards: [{ title: "Unmarked" }] });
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
    expect(offers).toMatchObject({ quotes: new Set(["inside"]), books: new Set(["One"]) });
    // Words from no book in the library come up when the reader wants no book.
    expect((await all({ bookless: true })).quotes).toEqual(new Set(["LOOSE"]));
  });

  it("counts both ends of a period and says which books have no dates", async () => {
    await addBook("Before", { finishedOn: "2026-01-31" });
    await addBook("First day", { finishedOn: "2026-02-01" });
    await addBook("Last day", { finishedOn: "2026-02-28" });
    await addBook("Begun", { status: "reading", startedOn: "2026-02-10" });
    // Started inside the period and finished after it.
    await addBook("Later", { startedOn: "2026-02-20", finishedOn: "2026-03-01" });
    await addBook("Undated");
    const february = { period: { from: "2026-02-01", to: "2026-02-28" } };
    expect(await next(february)).toMatchObject({ books: 3, undated: 1 });
    expect((await all(february)).books).toEqual(new Set(["Last day", "Begun", "First day"]));
    const none = await next({ period: { from: "2020-01-01", to: "2020-12-31" } });
    expect(none).toMatchObject({ prompt: null, books: 0 });
    const wrong = { period: { from: "2026-03-01", to: "2026-02-01" } };
    expect((await browse("POST", "/prompts/next", { selection: wrong })).status).toBe(400);
  });

  it("takes in a book whose rough date may fall in the period", async () => {
    await addBook("That year", { finishedOn: "2026" });
    await addBook("That month", { finishedOn: "2026-02" });
    await addBook("Next month", { finishedOn: "2026-03" });
    await addBook("Year before", { finishedOn: "2025" });
    const middle = { period: { from: "2026-02-10", to: "2026-02-20" } };
    expect(await next(middle)).toMatchObject({ books: 2, undated: 0 });
    expect((await all(middle)).books).toEqual(new Set(["That year", "That month"]));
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
    for (const keep of [{}, { book: "theirs" }]) {
      expect(await next({ books: ["theirs"] }, keep)).toMatchObject({ prompt: null, books: 0, cards: [] });
    }
    expect((await next({}, { book: "theirs" })).cards).toEqual([]);
    expect(JSON.stringify((await all()).prompts)).not.toMatch(/Secret|marker/);
    // Their saved prompts and choices stay apart, even when one reaches a book and Quote of mine.
    const mine = await addBook("Mine");
    const quote = await addQuote("My words.", mine.id);
    app.db
      .insert(savedPrompt)
      .values({ id: "their-prompt", ownerId: "stranger", promptKey: "rename", text: "Theirs", createdAt: at })
      .run();
    const state = { ownerId: "stranger", turn: 1, dismissed: true };
    app.db
      .insert(promptState)
      .values(CATALOG.map(({ key }) => ({ ...state, promptKey: key })))
      .run();
    expect(await ok("GET", "/prompts/saved")).toMatchObject({ prompts: [], total: 0 });
    expect((await browse("DELETE", "/prompts/saved/their-prompt")).status).toBe(404);
    expect(app.db.select().from(savedPrompt).all()).toHaveLength(1);
    await ok("DELETE", "/prompts/aside");
    expect(await next()).toMatchObject({ aside: 0, prompt: { key: expect.any(String) } });
    expect(app.db.select().from(promptState).where(eq(promptState.dismissed, true)).all()).toHaveLength(
      CATALOG.length,
    );
    // A damaged library can hold a prompt of mine that points at their records.
    const { id } = await ok("POST", "/prompts/saved", {
      key: "missed-word",
      noteId: quote.id,
      books: [mine.id],
    });
    app.db.update(savedPrompt).set({ noteId: "their-note" }).where(eq(savedPrompt.id, id)).run();
    app.db.update(savedPromptBook).set({ bookId: "theirs" }).where(eq(savedPromptBook.promptId, id)).run();
    expect((await ok("GET", "/prompts/saved")).prompts).toMatchObject([{ quote: null, books: [] }]);
    await ok("DELETE", `/prompts/saved/${id}`);
    const key = "rename";
    expect((await browse("POST", "/prompts/saved", { key, books: ["theirs"] })).status).toBe(404);
    expect((await browse("POST", "/prompts/saved", { key, noteId: "their-note" })).status).toBe(409);
    const essay = await ok("POST", "/essays", { prompt: { key: "missed-word", noteId: "their-note" } });
    expect(essay.prompt).toEqual({ text: findPrompt("missed-word")!.text, quote: null });
  });
});

describe("PRM-02 saving and starting", () => {
  it("saves the same prompt once and shows a grown Quote only in part", async () => {
    const one = await addBook("One");
    const quote = await addQuote("Short.", one.id);
    const wanted = { key: "missed-word", noteId: quote.id, books: [one.id] };
    const first = await ok("POST", "/prompts/saved", wanted);
    expect(await ok("POST", "/prompts/saved", wanted)).toEqual(first);
    await ok("POST", "/prompts/saved", { ...wanted, books: [] });
    expect(await ok("GET", "/prompts/saved")).toMatchObject({ total: 2 });
    const { revision } = await ok("GET", `/notes/${quote.id}`);
    await ok("PATCH", `/notes/${quote.id}`, { baseRevision: revision, text: "word ".repeat(400).trim() });
    const { prompts }: SavedPromptPage = await ok("GET", "/prompts/saved");
    expect(prompts[0]!.quote!.text).toHaveLength(1201);
    expect(prompts[0]!.quote!.text.endsWith("…")).toBe(true);
    // It still counts as saved, but it is too long to offer.
    expect((await all({ books: [one.id] })).quotes).toEqual(new Set());
  });

  it("leaves hidden books out", async () => {
    const one = await addBook("One");
    await addQuote("Hidden words.", one.id);
    await ok("POST", "/prompts/saved", { key: "rename", books: [one.id] });
    app.db.update(book).set({ hiddenAt: "2026-01-01" }).run();
    expect(await next()).toMatchObject({ books: 0, cards: [], prompt: { quote: null } });
    expect(await next({ books: [one.id] })).toMatchObject({ prompt: null, books: 0, cards: [] });
    expect((await ok("GET", "/prompts/saved")).prompts[0].books).toEqual([]);
  });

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
    expect(
      app.db
        .select()
        .from(auditEvent)
        .all()
        .map((event) => event.action),
    ).toContain("prompt.remove");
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
