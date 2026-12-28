import { eq } from "drizzle-orm";
import type { Book, BookPage } from "@/features/library/shared/library";
import type { Note, NotePage, QuotePage } from "@/features/notes/shared/notes";
import {
  book,
  connection,
  essay as essayTable,
  essayBook,
  milestone,
  note,
  owner,
  planet,
  subject,
  tag,
} from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const reopen = () => {
  app.close();
  app = openTestApp(app.root, app.testClock);
  browse = browserFor(app);
};
const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200)
    throw new Error(`${method} ${url}: ${reply.status} ${JSON.stringify(reply.body)}`);
  app.testClock.advance(1000);
  return reply.body;
};
const addBook = (values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale", ...values });
const change = (item: Book, values: object): Promise<Book> =>
  ok("PATCH", `/books/${item.id}`, { baseRevision: item.revision, ...values });
const addNote = (values: object): Promise<Note> => ok("POST", "/notes", { kind: "thought", ...values });
const titles = async (query: string) =>
  ((await ok("GET", `/books?${query}`)) as BookPage).books.map((item) => item.title);

/** A second reader in the same library file, as a later shared installation could have. */
function strangerRecords() {
  const shared = { ownerId: "stranger", createdAt: "2026-01-01", updatedAt: "2026-01-01" };
  app.db.insert(owner).values({ id: "stranger", createdAt: "2026-01-01" }).run();
  app.db
    .insert(book)
    .values({ ...shared, id: "their-book", title: "Secret Garden", author: "B" })
    .run();
  app.db
    .insert(note)
    .values({ ...shared, id: "their-note", kind: "quote", revision: 1, text: "private marker" })
    .run();
  app.db.insert(tag).values({ id: "their-tag", ownerId: "stranger", name: "memory", key: "memory" }).run();
}

describe("LIB-01 books and editions", () => {
  it("keeps a book without an ISBN, its rating and its reading date", async () => {
    const added = await addBook();
    await change(added, { rating: 4, finishedOn: "2026-02-18" });
    reopen();
    expect(await ok("GET", `/books/${added.id}`)).toMatchObject({ rating: 4, finishedOn: "2026-02-18" });
    expect(await titles("q=orchard")).toEqual(["The Orchard Gate"]);
    expect(await titles("q=VALE")).toEqual(["The Orchard Gate"]);
    expect(await titles("q=moths")).toEqual([]);
  });

  it("keeps what the reader already knows about a new book, down to half a star", async () => {
    const reading = { rating: 3.5, startedOn: "2026-01-02", finishedOn: "2026-02-18", reflection: "Slow." };
    const added = await addBook({ status: "finished", ...reading });
    reopen();
    expect(await ok("GET", `/books/${added.id}`)).toMatchObject({ ...reading, readCount: 1 });
    expect(await addBook({ status: "finished", readCount: 3 })).toMatchObject({ readCount: 3 });
    expect(await titles("sort=rating")).toHaveLength(2);
    for (const rating of [0, 0.25, 3.3, 5.5]) {
      expect((await browse("POST", "/books", { title: "Wrong", rating })).status).toBe(400);
    }
  });

  it("keeps a reading date as exactly as the reader knows it", async () => {
    for (const day of ["2026", "2026-02", "2026-02-18"]) {
      const added = await addBook({ startedOn: day, finishedOn: day });
      expect(added).toMatchObject({ startedOn: day, finishedOn: day });
      expect(await change(added, { finishedOn: null })).toMatchObject({ startedOn: day, finishedOn: null });
    }
    for (const startedOn of ["26", "2026-13", "2026-00", "2026-2", "2026-02-30", "-02", "2026-", ""]) {
      expect((await browse("POST", "/books", { title: "Wrong", startedOn })).status).toBe(400);
    }
  });

  it("finds accented names and ISBNs however they are typed", async () => {
    await addBook({ title: "Été", author: "Zoë", edition: { isbn: "0-00-000001-0" } });
    expect(await titles("q=ete")).toEqual(["Été"]);
    expect(await titles("q=ZOE")).toEqual(["Été"]);
    expect(await titles("q=0000000010")).toEqual(["Été"]);
  });

  it("switches editions without touching personal details or an earlier source", async () => {
    let item = await addBook({ edition: { binding: "Paperback" } });
    const first = item.preferredEditionId;
    item = await change(item, { rating: 5 });
    const quote = await addNote({
      kind: "quote",
      text: "I left the gate open.",
      bookId: item.id,
      page: "17",
    });
    item = await ok("POST", `/books/${item.id}/editions`, { binding: "Hardcover", isbn: "9780000000002" });
    item = await change(item, { preferredEditionId: item.editions[1]!.id });
    expect(item).toMatchObject({ rating: 5 });
    expect(item.preferredEditionId).not.toBe(first);
    expect((await ok("GET", `/notes/${quote.id}`)).edition).toEqual({ id: first, label: "Paperback" });
  });

  it("gives each book one world and each milestone one Flora", async () => {
    let item = await addBook();
    const world = app.db.select().from(planet).all();
    expect(world).toHaveLength(1);
    expect(item.discoveries).toEqual({ planetRevealed: true, started: false, finished: false });
    item = await change(item, { status: "reading" });
    item = await change(item, { status: "finished" });
    const earned = app.db.select().from(milestone).all();
    expect(earned.map((entry) => entry.kind).sort()).toEqual(["finished", "started"]);
    // Rereading and correcting the status never add, replace or remove a discovery.
    item = await change(item, { status: "reading" });
    item = await change(item, { status: "finished" });
    item = await change(item, { status: "unread" });
    expect(item.readCount).toBe(2);
    expect(app.db.select().from(milestone).all()).toEqual(earned);
    expect(app.db.select().from(planet).all()).toEqual(world);
  });

  it("refuses a stale change and an impossible date", async () => {
    const item = await addBook();
    await change(item, { rating: 3 });
    const stale = await browse("PATCH", `/books/${item.id}`, { baseRevision: 1, rating: 1 });
    expect(stale.status).toBe(409);
    const wrong = await browse("PATCH", `/books/${item.id}`, { baseRevision: 2, finishedOn: "2026-02-30" });
    expect(wrong.status).toBe(400);
    expect(await ok("GET", `/books/${item.id}`)).toMatchObject({ rating: 3, finishedOn: null });
  });

  it("pages through equal titles once in every order", async () => {
    for (let index = 0; index < 120; index++) await addBook({ title: "Same" });
    for (let index = 0; index < 60; index++) {
      await ok("POST", "/notes", { kind: "thought", text: "Same" });
      await ok("POST", "/essays", { title: "Same" });
    }
    const all = async (list: string, query: string) => {
      const seen: string[] = [];
      let after: string | null = null;
      do {
        const from = after ? `&after=${encodeURIComponent(after)}` : "";
        const page = await ok("GET", `/${list}?${query}${from}`);
        seen.push(...page[list].map((item: { id: string }) => item.id));
        after = page.next;
      } while (after);
      return seen;
    };
    const lists = {
      books: ["title", "author", "recent", "added", "rating"],
      notes: ["recent", "added"],
      essays: ["title", "recent"],
    };
    for (const [list, sorts] of Object.entries(lists)) {
      for (const sort of sorts) {
        const up = await all(list, `sort=${sort}&dir=asc`);
        expect([list, sort, new Set(up).size]).toEqual([list, sort, list === "books" ? 120 : 60]);
        expect(await all(list, `sort=${sort}&dir=desc`)).toEqual(up.toReversed());
      }
    }
    for (const list of ["books", "notes", "essays", "journal", "wonders"])
      for (const dir of ["sideways", "constructor"])
        expect((await browse("GET", `/${list}?dir=${dir}`)).status).toBe(400);
  });
});

describe("LIB-02 exact words and locations", () => {
  it("returns a passage character for character with whatever location is known", async () => {
    const item = await addBook();
    const text = "  First line,\n\n\tsecond “line”. 🌊 ";
    const variants = [
      [{ page: "17" }, "p. 17"],
      [{ chapter: "3" }, "Chapter 3"],
      [{ chapter: "The Tide", page: "17-19" }, "The Tide, pp. 17-19"],
      [{}, ""],
    ] as const;
    for (const [place, shown] of variants) {
      const { id } = await addNote({ kind: "quote", text, bookId: item.id, commentary: "Mine", ...place });
      expect(await ok("GET", `/notes/${id}`)).toMatchObject({ text, place: shown, commentary: "Mine" });
    }
    expect(((await ok("GET", `/notes?book=${item.id}`)) as NotePage).notes).toHaveLength(4);
  });

  it("cites the highlighted words with their original location", async () => {
    const item = await addBook();
    const quote = await addNote({
      kind: "quote",
      text: "I left the gate open.",
      bookId: item.id,
      page: "17",
    });
    const essay = await ok("POST", "/essays", {});
    const citation = await ok("POST", `/essays/${essay.id}/citations`, {
      noteId: quote.id,
      label: "gate",
      start: 7,
      end: 15,
    });
    expect(citation).toMatchObject({ text: "the gate", source: "A. Vale, The Orchard Gate, p. 17." });
    await ok("PATCH", `/notes/${quote.id}`, { baseRevision: 1, text: "Replaced.", page: "99" });
    const { citations, books } = await ok("GET", `/essays/${essay.id}`);
    expect(citations[0]).toMatchObject({ text: "the gate", source: "A. Vale, The Orchard Gate, p. 17." });
    expect(books).toEqual([
      {
        id: item.id,
        title: "The Orchard Gate",
        author: "A. Vale",
        medium: "book",
        cover: null,
        coverCrop: null,
        chosen: false,
        cited: true,
      },
    ]);
  });
});

describe("1C review: changes made in another tab", () => {
  it("cites only the words the reader saw, and names the edition they came from", async () => {
    const item: Book = await ok("POST", "/books", {
      title: "The Orchard Gate",
      author: "A. Vale",
      edition: { binding: "Paperback", year: 2001 },
    });
    const quote = await addNote({ kind: "quote", text: "The gate stood open.", bookId: item.id, page: "3" });
    const { id } = await ok("POST", "/essays", {});
    const words = { noteId: quote.id, start: 4, end: 8, words: "gate" };
    const first = await ok("POST", `/essays/${id}/citations`, { ...words, label: "a" });
    expect(first.source).toBe("A. Vale, The Orchard Gate (Paperback, 2001), p. 3.");
    await ok("PATCH", `/notes/${quote.id}`, { baseRevision: 1, text: "Now the gate stood open." });
    expect((await browse("POST", `/essays/${id}/citations`, { ...words, label: "b" })).status).toBe(409);
  });

  it("keeps the edition of a Quote when its book is chosen again", async () => {
    const item = await addBook({ edition: { binding: "Paperback" } });
    const quote = await ok("POST", "/notes", { kind: "quote", text: "Words.", bookId: item.id });
    const more = await ok("POST", `/books/${item.id}/editions`, { binding: "Hardcover" });
    await change(more, { preferredEditionId: more.editions[1]!.id });
    const body = { baseRevision: 1, bookId: item.id, editionId: null };
    const again = await ok("PATCH", `/notes/${quote.id}`, body);
    expect(again.edition).toEqual({ id: quote.edition.id, label: "Paperback" });
  });

  it("refuses thoughts and edition details based on an older version", async () => {
    const item = await addBook();
    const quote = await addNote({ kind: "quote", text: "The gate" });
    const marked: Note = await ok("POST", `/notes/${quote.id}/highlights`, {
      revision: 1,
      start: 4,
      end: 8,
      comment: "One",
    });
    const path = `/highlights/${marked.highlights[0]!.id}`;
    await ok("PATCH", path, { comment: "Two", baseComment: "One" });
    expect((await browse("PATCH", path, { comment: "Three", baseComment: "One" })).status).toBe(409);
    expect((await browse("PATCH", path, { comment: "Three" })).status).toBe(400);

    const edition = `/editions/${item.editions[0]!.id}`;
    await ok("PUT", edition, { binding: "Paperback", base: {} });
    expect((await browse("PUT", edition, { binding: "Hardcover", base: {} })).status).toBe(409);
  });

  it("sorts Notes and essays, and says how many match", async () => {
    for (const title of ["Zeal", "apple", "Émile"]) await ok("POST", "/essays", { title });
    const { essays } = await ok("GET", "/essays?sort=title");
    expect(essays.map((item: { title: string }) => item.title)).toEqual(["apple", "Émile", "Zeal"]);
    const first = await addNote({ kind: "thought", text: "First" });
    await addNote({ kind: "quote", text: "Second" });
    await ok("PATCH", `/notes/${first.id}`, { baseRevision: 1, text: "First, changed" });
    const oldest: NotePage = await ok("GET", "/notes?sort=added&dir=asc");
    expect(oldest.notes.map((item) => item.text)).toEqual(["First, changed", "Second"]);
    expect(oldest.total).toBe(2);
    // Each order reads both ways, and pages follow the same direction.
    const down = await ok("GET", "/essays?sort=title&dir=desc");
    expect(down.essays.map((item: { title: string }) => item.title)).toEqual(["Zeal", "Émile", "apple"]);
    const newest: NotePage = await ok("GET", "/notes?sort=added&dir=desc");
    expect(newest.notes.map((item) => item.text)).toEqual(["Second", "First, changed"]);
    expect((await ok("GET", "/quotes")).total).toBe(1);
    expect((await ok("GET", "/books?q=nothing")).total).toBe(0);
  });
});

describe("LIB-03 tags", () => {
  it("filters, renames everywhere and detaches from one item only", async () => {
    const item = await addBook();
    const quote = await addNote({ kind: "quote", text: "Gate", tags: ["Memory"] });
    const essay = await ok("POST", "/essays", { title: "Trust" });
    await ok("POST", `/tagged/books/${item.id}`, { name: " memory " });
    await ok("POST", `/tagged/essays/${essay.id}`, { name: "MEMORY" });
    const { tags } = await ok("GET", "/tags");
    expect(tags).toEqual([{ id: expect.any(String), name: "Memory", uses: 3 }]);
    const id = tags[0].id;
    await ok("PATCH", `/tags/${id}`, { name: "Recall" });
    await ok("DELETE", `/tagged/notes/${quote.id}/${id}`);
    expect(await titles(`tag=${id}`)).toEqual(["The Orchard Gate"]);
    expect((await ok("GET", `/essays?tag=${id}`)).essays).toHaveLength(1);
    expect((await ok("GET", `/notes?tag=${id}`)).notes).toEqual([]);
    expect((await ok("GET", `/notes/${quote.id}`)).tags).toEqual([]);
    expect((await ok("GET", `/books/${item.id}`)).tags).toEqual([{ id, name: "Recall" }]);
    await ok("DELETE", `/tags/${id}`);
    expect(await ok("GET", `/books/${item.id}`)).toMatchObject({ title: "The Orchard Gate", tags: [] });
  });

  it("refuses to give two tags one name", async () => {
    await addNote({ text: "Thought", tags: ["tide", "gate"] });
    const { tags } = await ok("GET", "/tags");
    const reply = await browse("PATCH", `/tags/${tags[0].id}`, { name: "TIDE" });
    expect(reply).toMatchObject({ status: 409, body: { error: { code: "name_taken" } } });
  });
});

describe("LIB-04 another reader's records", () => {
  it("never lists, opens, changes or links them", async () => {
    strangerRecords();
    const mine = await addBook();
    const own = await addNote({ kind: "quote", text: "Mine" });
    const essay = await ok("POST", "/essays", {});
    const lists = [
      "/books",
      "/notes",
      "/quotes",
      "/tags",
      "/books?q=secret",
      "/quotes?q=marker",
      "/notes?book=their-book",
    ];
    for (const list of lists)
      expect(JSON.stringify(await ok("GET", list))).not.toMatch(/Secret|marker|their-/);
    // Their essay and subject reach a Quote and a book of mine, as a damaged library might.
    const shared = { ownerId: "stranger", createdAt: "2026-01-01" };
    const about = await addBook({ title: "Shared" });
    const quoted = await addNote({ kind: "quote", text: "Reached", bookId: about.id });
    app.db
      .insert(essayTable)
      .values({
        ...shared,
        id: "their-essay",
        title: "",
        revision: 1,
        content: "{}",
        contentHash: "",
        state: "draft",
        wordCount: 0,
        sidebarOpen: true,
        modifiedAt: "2026-01-01",
      })
      .run();
    app.db
      .insert(subject)
      .values({ ...shared, id: "their-subject", name: "S", key: "s" })
      .run();
    app.db
      .insert(essayBook)
      .values({ essayId: "their-essay", bookId: about.id, addedAt: "2026-01-01" })
      .run();
    app.db
      .insert(connection)
      .values([
        { ...shared, id: "one", pair: "one", essayId: "their-essay", noteId: quoted.id },
        { ...shared, id: "two", pair: "two", subjectId: "their-subject", noteId: quoted.id },
        { ...shared, id: "three", pair: "three", noteId: "their-note", otherNoteId: quoted.id },
      ])
      .run();
    for (const scope of [
      "essay=their-essay&from=books",
      "essay=their-essay&from=links",
      "subject=their-subject",
      "note=their-note",
    ]) {
      expect([scope, await ok("GET", `/quotes?${scope}`)]).toMatchObject([scope, { quotes: [], total: 0 }]);
    }
    const attempts: [string, string, unknown?][] = [
      ["GET", "/books/their-book"],
      ["PATCH", "/books/their-book", { baseRevision: 1, rating: 1 }],
      ["POST", "/books/their-book/hide"],
      ["POST", "/books/their-book/editions", {}],
      ["GET", "/notes/their-note"],
      ["PATCH", "/notes/their-note", { baseRevision: 1, text: "x" }],
      ["POST", "/notes/their-note/trash"],
      ["POST", "/notes/their-note/highlights", { revision: 1, start: 0, end: 7 }],
      ["POST", "/notes/delete", { ids: ["their-note"] }],
      ["PATCH", "/tags/their-tag", { name: "taken" }],
      ["DELETE", "/tags/their-tag"],
      ["POST", "/tagged/books/their-book", { name: "mine" }],
      ["DELETE", "/tagged/books/their-book/their-tag"],
      ["POST", "/notes", { kind: "thought", text: "x", books: ["their-book"] }],
      ["POST", "/notes", { kind: "quote", text: "x", bookId: "their-book" }],
      ["PUT", `/essays/${essay.id}/books`, { books: ["their-book"] }],
      ["POST", "/essays", { noteId: "their-note" }],
      ["POST", `/essays/${essay.id}/citations`, { noteId: "their-note", label: "x" }],
    ];
    for (const [method, url, body] of attempts) {
      expect([method, url, (await browse(method, url, body)).status]).toEqual([method, url, 404]);
    }
    // A tag with the same name belongs to each reader separately.
    await ok("POST", `/tagged/books/${mine.id}`, { name: "memory" });
    await ok("POST", `/tagged/notes/${own.id}`, { name: "memory" });
    expect((await ok("GET", "/tags")).tags).toEqual([
      { id: expect.not.stringMatching("their"), name: "memory", uses: 2 },
    ]);
    expect(app.db.select().from(tag).where(eq(tag.ownerId, "stranger")).all()).toHaveLength(1);
  });
});

describe("LIB-05 Notes without a source book", () => {
  it("keeps every kind, its attribution and its other links", async () => {
    const [one, two] = [await addBook({ title: "One" }), await addBook({ title: "Two" })];
    const books = [one.id, two.id];
    const kinds = [
      { kind: "thought", text: "Who waits?" },
      { kind: "quote", text: "Wait here.", attribution: "A sign on the pier" },
      { kind: "anecdote", text: "We missed the boat.", happenedOn: "2019-07-01" },
      { kind: "anecdote", text: "We moved to the coast.", happenedOn: "2019" },
      { kind: "link", url: "https://example.test/tides", commentary: "Check the map" },
    ];
    for (const values of kinds) {
      const { id } = await addNote({ ...values, books });
      const kept = await ok("PATCH", `/notes/${id}`, { baseRevision: 1, books: [two.id] });
      expect(kept).toMatchObject({ ...values, books: [{ id: two.id }] });
    }
    expect((await ok("GET", `/notes?book=${one.id}`)).notes).toEqual([]);
    expect((await ok("GET", `/notes?book=${two.id}`)).notes).toHaveLength(5);
    expect((await browse("POST", "/notes", { ...kinds[2], happenedOn: "2019-13" })).status).toBe(400);
    // Saving an address alone stores no article text.
    const link = (await ok("GET", "/notes?kind=link")).notes[0];
    expect(link).toMatchObject({ text: "", url: "https://example.test/tides" });
    expect((await browse("POST", "/notes", { kind: "link", url: "javascript:alert(1)" })).status).toBe(400);
  });

  it("starts an essay that links back to the Note and leaves it unchanged", async () => {
    const item = await addBook();
    const thought = await addNote({ text: "Who waits?" });
    const essay = await ok("POST", "/essays", { noteId: thought.id, books: [item.id] });
    expect(essay).toMatchObject({
      startedFrom: [{ id: thought.id, text: "Who waits?" }],
      books: [{ id: item.id }],
    });
    expect(await ok("GET", `/notes/${thought.id}`)).toMatchObject({
      text: "Who waits?",
      revision: 1,
      essays: [{ id: essay.id, cites: false }],
    });
  });
});

describe("HL-01 and HL-02 highlights and All quotes", () => {
  const text = "🌊 The gate stays open. The gate waits.";
  it("finds a sentence and a phrase inside it separately, with exact words", async () => {
    const quote = await addNote({ kind: "quote", text, page: "4" });
    const mark = (start: number, end: number, comment = "") =>
      browse("POST", `/notes/${quote.id}/highlights`, { revision: 1, start, end, comment });
    expect((await mark(3, 23, "My comment")).status).toBe(200);
    const { body } = await mark(7, 11);
    expect(body.highlights.map((item: { text: string }) => item.text)).toEqual([
      "The gate stays open.",
      "gate",
    ]);
    expect((await mark(1, 5)).status).toBe(400);
    const found: QuotePage = await ok("GET", "/quotes?q=my%20comment");
    expect(found.quotes).toMatchObject([
      { text: "The gate stays open.", noteId: quote.id, highlighted: true },
    ]);
    expect((await ok("GET", "/quotes?q=waits")).quotes).toMatchObject([{ id: quote.id, highlighted: false }]);
  });

  it("asks the reader to place a highlight whose words changed, and keeps it out of the bank until then", async () => {
    const quote = await addNote({ kind: "quote", text: "gate gate" });
    await ok("POST", `/notes/${quote.id}/highlights`, { revision: 1, start: 5, end: 9 });
    const edited: Note = await ok("PATCH", `/notes/${quote.id}`, { baseRevision: 1, text: "gate" });
    expect(edited.highlights).toMatchObject([{ text: "gate", unplaced: true }]);
    expect((await ok("GET", "/quotes")).quotes).toHaveLength(1);
    const late = await browse("PATCH", `/highlights/${edited.highlights[0]!.id}`, {
      place: { revision: 1, start: 0, end: 4 },
    });
    expect(late.status).toBe(409);
    const placed: Note = await ok("PATCH", `/highlights/${edited.highlights[0]!.id}`, {
      place: { revision: 2, start: 0, end: 4 },
    });
    expect(placed.highlights).toMatchObject([{ start: 0, end: 4, unplaced: false }]);
    expect((await ok("GET", "/quotes")).quotes).toHaveLength(2);
  });

  it("shows every eligible quote once while one is edited between pages", async () => {
    for (let index = 0; index < 70; index++) {
      const { id } = await addNote({ kind: "quote", text: `Passage ${index} here` });
      if (index % 7 === 0) await ok("POST", `/notes/${id}/highlights`, { revision: 1, start: 0, end: 7 });
    }
    const first: QuotePage = await ok("GET", "/quotes");
    const oldest = (await ok("GET", "/notes?q=Passage%203%20here")).notes[0];
    await ok("PATCH", `/notes/${oldest.id}`, { baseRevision: 1, commentary: "Edited between pages" });
    const second: QuotePage = await ok("GET", `/quotes?after=${encodeURIComponent(first.next!)}`);
    const ids = [...first.quotes, ...second.quotes].map((item) => item.id);
    expect([ids.length, new Set(ids).size, second.next]).toEqual([80, 80, null]);
    for (const wrong of [
      "after=nonsense",
      "from=nowhere",
      "from=links",
      "note=",
      "essay=one",
      "essay=one&from=links&subject=two",
      `note=${"x".repeat(65)}`,
    ]) {
      expect([wrong, (await browse("GET", `/quotes?${wrong}`)).status]).toEqual([wrong, 400]);
    }
  });
});

describe("TRASH-01 Notes", () => {
  it("hides a Note everywhere, restores it whole and deletes it only from Trash", async () => {
    const item = await addBook();
    const quote = await addNote({
      kind: "quote",
      text: "Unique marker words",
      bookId: item.id,
      tags: ["tide"],
    });
    await ok("POST", `/notes/${quote.id}/highlights`, { revision: 1, start: 0, end: 6 });
    const essay = await ok("POST", "/essays", { noteId: quote.id });
    await ok("POST", `/essays/${essay.id}/citations`, { noteId: quote.id, label: "m" });
    const before = await ok("GET", `/notes/${quote.id}`);

    expect((await browse("POST", "/notes/delete", { ids: [quote.id] })).status).toBe(409);
    await ok("POST", `/notes/${quote.id}/trash`);
    for (const list of ["/notes", "/quotes", `/notes?book=${item.id}`, "/quotes?q=marker"]) {
      expect(JSON.stringify(await ok("GET", list))).not.toContain("arker");
    }
    expect((await ok("GET", `/essays/${essay.id}`)).startedFrom).toEqual([]);
    expect((await browse("PATCH", `/notes/${quote.id}`, { baseRevision: 1, text: "x" })).status).toBe(409);
    await ok("POST", `/notes/${quote.id}/restore`);
    expect(await ok("GET", `/notes/${quote.id}`)).toEqual(before);

    await ok("POST", `/notes/${quote.id}/trash`);
    expect(await ok("POST", "/notes/delete", { ids: [quote.id] })).toEqual({ removed: 1 });
    expect((await browse("GET", `/notes/${quote.id}`)).status).toBe(404);
    // The essay keeps the words it already cites, and the book stays.
    const after = await ok("GET", `/essays/${essay.id}`);
    expect(after.citations[0]).toMatchObject({ text: "Unique marker words" });
    expect((await ok("GET", `/books/${item.id}`)).title).toBe("The Orchard Gate");
  });

  it("TRASH-04: empties the Notes Trash and leaves what arrived later", async () => {
    const add = async () => (await ok("POST", "/notes", { kind: "thought", text: "Gate" })).id as string;
    const [old, late, kept] = [await add(), await add(), await add()];
    await ok("POST", `/notes/${old}/trash`);
    const asked = await ok("GET", `/trash/notes?drafts=${old}`);
    expect(asked).toMatchObject({ total: 1, fauna: [], hasDraft: true });
    expect((await ok("GET", `/trash/notes?drafts=${kept}`)).hasDraft).toBe(false);
    app.testClock.advance(1000);
    await ok("POST", `/notes/${late}/trash`);
    expect(await ok("POST", "/trash/notes/empty", { before: asked.at })).toMatchObject({
      removed: [old],
      left: 0,
    });
    expect((await ok("GET", "/trash/notes")).total).toBe(1);
    expect((await ok("GET", `/notes/${kept}`)).id).toBe(kept);
  });
});

describe("E01 scoped exact search", () => {
  it("keeps to an essay's books, its links or one subject", async () => {
    const [near, far] = [await addBook({ title: "Near" }), await addBook({ title: "Far" })];
    const quote = (text: string, bookId: string | null) =>
      ok("POST", "/notes", { kind: "quote", text, bookId });
    await quote("from the near book", near.id);
    await quote("from the far book", far.id);
    const loose = await quote("from nowhere", null);
    const essay = await ok("POST", "/essays", { title: "One" });
    const subject = await ok("POST", "/subjects", { name: "Trust" });
    await ok("PUT", `/essays/${essay.id}/books`, { books: [near.id] });
    await ok("POST", `/linked/essay/${essay.id}`, { kind: "note", id: loose.id });
    await ok("POST", `/linked/note/${loose.id}`, { kind: "subject", id: subject.id });
    const texts = async (query: string) => {
      const page = await ok("GET", `/quotes?${query}`);
      expect(page.total).toBe(page.quotes.length);
      return page.quotes.map((item: { text: string }) => item.text);
    };
    expect(await texts("q=from")).toHaveLength(3);
    expect(await texts(`q=from&from=books&essay=${essay.id}`)).toEqual(["from the near book"]);
    expect(await texts(`from=links&essay=${essay.id}`)).toEqual(["from nowhere"]);
    expect(await texts(`subject=${subject.id}`)).toEqual(["from nowhere"]);
    expect(await texts(`q=near&subject=${subject.id}`)).toEqual([]);
  });
});
