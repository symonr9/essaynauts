import { drawWonder, makeWonder, type Wonder } from "@/features/worlds/shared/wonders";
import type { JournalSpread } from "@/features/worlds/shared/worlds";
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
const addBook = async (title: string): Promise<string> =>
  (await ok("POST", "/books", { title, author: "A. Vale" })).id;
const wonders = async (query = ""): Promise<Wonder[]> =>
  ((await ok("GET", `/spreads?kind=wonders&${query}`)) as JournalSpread).wonders;
const WORDS = "Leave the gate open.";
const addNote = async (kind: string, bookId: string | null): Promise<string> =>
  (await ok("POST", "/notes", { kind, text: WORDS, bookId })).id;
const reflect = (noteIds: string[], more: object = {}) =>
  ok("POST", "/reflections", {
    claim: "Patience is a choice.",
    text: "It holds.",
    evidence: noteIds.map((noteId) => ({ noteId, start: 0, end: WORDS.length, words: WORDS })),
    ...more,
  });

let operation = 0;
async function act(id: string, action?: string, more = "") {
  const { revision } = await ok("GET", `/essays/${id}`);
  return ok("PUT", `/essays/${id}`, {
    operationId: `wonder-operation-${++operation}`,
    baseRevision: revision,
    tab: "wonder-tab-one",
    title: "Gates",
    document: { v: 1, mode: "source", content: `${"gate ".repeat(500).trim()}${more}` },
    action,
  });
}
async function complete(books: string[]): Promise<string> {
  const { id } = await ok("POST", "/essays", { books });
  await act(id, "complete");
  return id;
}

describe("DISC-01 an artifact comes from a reflection on a book's Quote", () => {
  it("is found once for each book and names the reflection it came from", async () => {
    const [one, two] = [await addBook("Orchard"), await addBook("Harbor")];
    const [first, second] = [await addNote("quote", one), await addNote("quote", two)];
    const saved = await reflect([first, first, second]);
    expect(saved.artifacts).toHaveLength(2);
    expect((await reflect([first])).artifacts).toEqual([]);
    const found = await wonders();
    expect(found.map(({ kind }) => kind)).toEqual(["artifact", "artifact"]);
    expect(found.map(({ books }) => books[0]!.book!.title).sort()).toEqual(["Harbor", "Orchard"]);
    // Removing the reflection keeps the artifact, and another reflection does not earn a second.
    await ok("DELETE", `/reflections/${saved.id}`);
    await reflect([first, second]);
    expect(await wonders()).toEqual(found);
  });

  it("needs a Quote from a book in the library", async () => {
    const book = await addBook("Orchard");
    await reflect([]);
    await addNote("quote", book);
    await reflect([await addNote("quote", null)]);
    expect(await wonders()).toEqual([]);
  });

  it("is not given twice when a reply is lost and the request is repeated", async () => {
    const quote = await addNote("quote", await addBook("Orchard"));
    const id = "00000000-0000-4000-8000-000000000001";
    const first = await reflect([quote], { id });
    expect((await reflect([quote], { id })).artifacts).toEqual(first.artifacts);
    expect(await wonders()).toHaveLength(1);
  });
});

describe("DISC-02 a celestial event comes from an essay about two books", () => {
  it("is found on completion, once for the essay and once for the pair", async () => {
    const books = [await addBook("Orchard"), await addBook("Harbor")];
    const { id } = await ok("POST", "/essays", { books });
    await act(id, "unlock");
    expect(await wonders()).toEqual([]);
    await act(id, "complete");
    const [event] = await wonders();
    expect(event).toMatchObject({ kind: "celestial", essay: { id } });
    expect((await ok("GET", `/essays/${id}/worlds`)).event).toEqual(event);
    await act(id, "draft");
    await act(id, "complete");
    // The other order is the same pair.
    await complete([...books].reverse());
    expect(await wonders()).toEqual([event]);
  });

  it("counts a cited book only while the text still quotes it", async () => {
    const [mine, quoted] = [await addBook("Orchard"), await addBook("Harbor")];
    const noteId = await addNote("quote", quoted);
    const { id } = await ok("POST", "/essays", { books: [mine] });
    await ok("POST", `/essays/${id}/citations`, { noteId, label: "gate" });
    const QUOTED = `\n\n> ${WORDS}[^gate]\n\n[^gate]: Harbor.`;
    const titles = async () => {
      const { books, citations } = await ok("GET", `/essays/${id}`);
      expect(citations).toHaveLength(1);
      return books.map(({ title }: { title: string }) => title);
    };
    const quotedBy = async () => (await ok("GET", `/notes/${noteId}`)).essays.length;
    await act(id, undefined, QUOTED);
    expect([await titles(), await quotedBy()]).toEqual([["Orchard", "Harbor"], 1]);
    // The quotation is taken out, and then the essay is completed.
    await act(id, "complete");
    expect([await titles(), await quotedBy()]).toEqual([["Orchard"], 0]);
    expect(await wonders()).toEqual([]);
    // Undo brings it back.
    await act(id, "draft", QUOTED);
    expect([await titles(), await quotedBy()]).toEqual([["Orchard", "Harbor"], 1]);
    await act(id, "complete", QUOTED);
    expect(await wonders()).toHaveLength(1);
  });

  it("gives one event for many books, and the next pair to the next essay", async () => {
    const books = [await addBook("One"), await addBook("Two"), await addBook("Three")];
    for (const total of [1, 2, 3, 3]) {
      await complete(books);
      expect(await wonders()).toHaveLength(total);
    }
    await complete([books[0]!]);
    expect(await wonders()).toHaveLength(3);
  });

  it("stays without its essay and never names a hidden book", async () => {
    const [shown, hidden] = [await addBook("Orchard"), await addBook("Zephyr Harbor")];
    const id = await complete([shown, hidden]);
    await ok("POST", `/essays/${id}/move/trash`);
    expect((await wonders())[0]!.essay).toBeNull();
    await ok("POST", "/trash/delete", { items: [{ id, keepCreature: false }] });
    await ok("POST", `/books/${hidden}/hide`);
    const [event] = await wonders();
    expect(event!.books).toHaveLength(2);
    expect(JSON.stringify(event)).not.toContain("Zephyr");
    expect(await wonders("q=zephyr")).toEqual([]);
    expect(await wonders("q=orchard")).toHaveLength(1);
    expect(await wonders(`book=${shown}`)).toHaveLength(1);
    expect(await wonders("book=none")).toEqual([]);
    for (const sort of ["name", "book", "found"]) expect(await wonders(`sort=${sort}`)).toHaveLength(1);
  });

  it("pages through many in every order without losing or repeating one", async () => {
    const quotes: string[] = [];
    for (let at = 0; at < 30; at++) quotes.push(await addNote("quote", await addBook(`Book ${at}`)));
    for (const quote of quotes) await reflect([quote]);
    for (const sort of [
      "found&dir=asc",
      "found&dir=desc",
      "name&dir=desc",
      "book&dir=desc",
      "name",
      "book",
    ]) {
      const pages = await Promise.all([1, 2, 3].map((page) => wonders(`sort=${sort}&page=${page}`)));
      expect(pages.map(({ length }) => length)).toEqual([12, 12, 6]);
      expect(new Set(pages.flat().map(({ id }) => id)).size).toBe(30);
    }
  });
});

it("DISC-03 the same seed draws the same picture, and every shape fills its frame", () => {
  const shapes = new Set<string>();
  for (let at = 0; at < 200; at++) {
    const kind = at % 2 ? "artifact" : "celestial";
    const made = makeWonder(kind, `seed-${at}`, 0);
    expect(makeWonder(kind, `seed-${at}`, 0)).toEqual(made);
    shapes.add(made.recipe.shape);
    const { data } = drawWonder(made.recipe);
    expect(data.filter(Boolean).length).toBeGreaterThan(60);
    expect(Math.max(...data)).toBeLessThanOrEqual(made.recipe.colors.length);
  }
  expect(shapes.size).toBe(12);
});
