import { eq } from "drizzle-orm";
import { coverSearchUrl, imageSearch } from "@/features/library/shared/cover-search";
import type { Book, BookPage } from "@/features/library/shared/library";
import { factFields, MEDIA, wordsFor } from "@/features/library/shared/media";
import { describePlace } from "@/features/notes/shared/notes";
import { auditEvent, book } from "@/server/db/schema";
import { png } from "./support/images";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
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
  app.testClock.advance(1000);
  return reply.body;
};
const add = (values: object): Promise<Book> => ok("POST", "/books", { title: "Harbor Light", ...values });
const change = (item: Book, values: object): Promise<Book> =>
  ok("PATCH", `/books/${item.id}`, { baseRevision: item.revision, ...values });
const stored = (id: string) => app.db.select().from(book).where(eq(book.id, id)).get()!;

describe("MED-01 adding other media", () => {
  it("keeps what each medium is, with details only it has", async () => {
    const film = await add({ medium: "film", firstYear: 1997, facts: { runtime: 109, cast: " A. Vale " } });
    expect(film).toMatchObject({ medium: "film", firstYear: 1997, facts: { runtime: 109, cast: "A. Vale" } });
    expect(await add({ medium: "show", facts: { seasons: 3, state: "ended" } })).toMatchObject({
      medium: "show",
      facts: { seasons: 3, state: "ended" },
    });
    expect(await add({ medium: "game", facts: { platforms: "PC, Switch", hours: 12 } })).toMatchObject({
      medium: "game",
      facts: { platforms: "PC, Switch", hours: 12 },
    });
    expect(await add({})).toMatchObject({ medium: "book", facts: {} });
    // Every medium earns the same world and Flora.
    expect(await change(film, { status: "finished" })).toMatchObject({
      discoveries: { planetRevealed: true, started: true, finished: true },
    });
  });

  it("refuses details that do not belong to the medium", async () => {
    for (const values of [
      { medium: "film", facts: { seasons: 2 } },
      { medium: "book", facts: { runtime: 90 } },
      { medium: "show", facts: { state: "maybe" } },
      { medium: "film", facts: { runtime: "long" } },
      { medium: "film", facts: { runtime: -1 } },
      { medium: "podcast" },
    ])
      expect((await browse("POST", "/books", { title: "Wrong", ...values })).status).toBe(400);
    const film = await add({ medium: "film" });
    const reply = await browse("PATCH", `/books/${film.id}`, { baseRevision: 1, facts: { seasons: 2 } });
    expect(reply.status).toBe(400);
  });

  it("opens a work whose stored details are damaged, and leaves them stored", async () => {
    const film = await add({ medium: "film", facts: { runtime: 90 } });
    for (const facts of ["{", '{"v":2,"runtime":90}', '{"v":1,"runtime":"x"}', "[]"]) {
      app.db.update(book).set({ facts }).where(eq(book.id, film.id)).run();
      expect(await ok("GET", `/books/${film.id}`)).toMatchObject({ title: "Harbor Light", facts: {} });
      expect(stored(film.id).facts).toBe(facts);
    }
  });

  it("changes what a work is until something depends on it", async () => {
    const wrong = await add({ facts: {}, edition: { isbn: "0000000010", pages: 200 }, rating: 4 });
    app.db.update(book).set({ research: "a harbor" }).where(eq(book.id, wrong.id)).run();
    const film = await change(wrong, { medium: "film", facts: { runtime: 90 } });
    expect(film).toMatchObject({ medium: "film", rating: 4, mediumFixed: false, facts: { runtime: 90 } });
    expect(film.editions[0]).toMatchObject({ isbn: null, pages: null });
    expect(stored(film.id).research).toBeNull();
    // Details of the old medium go when none are sent for the new one.
    const show = await change(film, { medium: "show" });
    expect(show.facts).toEqual({});
    await ok("POST", "/notes", { kind: "quote", text: "Words", bookId: show.id });
    expect(await ok("GET", `/books/${show.id}`)).toMatchObject({ mediumFixed: true });
    const reply = await browse("PATCH", `/books/${show.id}`, {
      baseRevision: show.revision,
      medium: "book",
    });
    expect(reply).toMatchObject({ status: 409, body: { error: { code: "medium_fixed" } } });
    const twice = await add({ medium: "game" });
    await ok("POST", `/books/${twice.id}/editions`, { binding: "PC" });
    expect(await ok("GET", `/books/${twice.id}`)).toMatchObject({ mediumFixed: true });
  });

  it("forgets research when a movie's year changes, because a remake is another movie", async () => {
    const film = await add({ medium: "film", firstYear: 1997 });
    const novel = await add({ firstYear: 1997 });
    app.db.update(book).set({ research: "a lake" }).run();
    await change(film, { firstYear: 2007 });
    await change(novel, { firstYear: 1996 });
    expect(stored(film.id).research).toBeNull();
    expect(stored(novel.id).research).toBe("a lake");
  });
});

describe("MED-03 places in a work", () => {
  it.each([
    ["book", "2", "5", "Chapter 2, p. 5"],
    ["book", "V", "", "Chapter V"],
    ["film", "The Citadel", "0:14", "The Citadel, 0:14"],
    ["film", "", "42", "42"],
    ["show", "S2E5", "12:40", "S2E5, 12:40"],
    ["show", "2", "5", "2, 5"],
    ["game", "V", "", "V"],
  ] as const)("describes %s %s %s", (medium, chapter, page, expected) => {
    expect(describePlace(chapter, page, medium)).toBe(expected);
  });

  it("uses the same place in Notes, the sidebar, essays, links and search", async () => {
    const show = await add({ medium: "show", author: "A. Vale" });
    const note = await ok("POST", "/notes", {
      kind: "quote",
      text: "The lamp was already lit.",
      bookId: show.id,
      chapter: "2",
      page: "5",
    });
    expect(note).toMatchObject({ place: "2, 5", source: { medium: "show" } });
    // One version with nothing recorded says nothing.
    expect(note.edition?.label ?? "").toBe("");
    const listed = await ok("GET", `/notes?book=${show.id}`);
    expect(listed.notes[0].place).toBe("2, 5");
    const essay = await ok("POST", "/essays", { books: [show.id] });
    const { quotes } = await ok("GET", `/quotes?essay=${essay.id}&from=books`);
    expect(quotes[0]).toMatchObject({ place: "2, 5", edition: null });
    const found = await ok("POST", "/search", { text: "lamp", style: "exact" });
    expect(found.results[0].source).toBe("A. Vale, Harbor Light, 2, 5");
    const work = await ok("POST", "/search", { text: "Harbor Light", style: "exact", place: "book" });
    expect(work.results[0].label).toBe("TV show");
  });
});

describe("MED-04 finishing again", () => {
  it("counts a new season as catching up, and a book as another reading", async () => {
    for (const [medium, count] of [
      ["show", 1],
      ["book", 2],
      ["film", 2],
      ["game", 2],
    ] as const) {
      let item = await add({ medium, status: "reading" });
      item = await change(item, { status: "finished" });
      item = await change(item, { status: "reading" });
      item = await change(item, { status: "finished" });
      expect(item).toMatchObject({ readCount: count, discoveries: { finished: true } });
      expect(await change(item, { readCount: 5 })).toMatchObject({ readCount: 5 });
    }
  });
});

describe("MED-06 finding other media", () => {
  it("filters by medium together with a status, and names each in a list", async () => {
    for (const medium of MEDIA) {
      await add({ medium, title: `${medium} one`, status: "reading" });
      await add({ medium, title: `${medium} two` });
    }
    const titles = async (query: string) =>
      ((await ok("GET", `/books?sort=title&${query}`)) as BookPage).books.map((item) => item.title);
    expect(await titles("medium=film")).toEqual(["film one", "film two"]);
    expect(await titles("medium=game&status=reading")).toEqual(["game one"]);
    expect(await titles("medium=nonsense")).toHaveLength(MEDIA.length * 2);
    expect(await titles("")).toHaveLength(MEDIA.length * 2);
  });
});

describe("MED-11 looking for a cover on the web", () => {
  const subject = {
    title: "Dune & $& “Sand”",
    creator: "Frank Herbert",
    year: "2021",
    medium: "film" as const,
  };

  it("names a movie by its year and a book by its author, with every character encoded", () => {
    expect(coverSearchUrl("google", subject)).toBe(
      `https://www.google.com/search?udm=2&q=${encodeURIComponent("Dune & $& “Sand” 2021 movie poster")}`,
    );
    const asBook = new URL(coverSearchUrl("duckduckgo", { ...subject, medium: "book" }));
    expect(asBook.searchParams.get("q")).toBe("Dune & $& “Sand” Frank Herbert book cover");
    const other = { title: "千と千尋の神隠し", creator: "", year: "", medium: "game" as const };
    expect(new URL(coverSearchUrl("https://example.com/i?q=%s", other)).searchParams.get("q")).toBe(
      "千と千尋の神隠し game cover",
    );
    // Half a character cannot be encoded.
    expect(() => coverSearchUrl("bing", { ...other, title: "\ud83d" })).not.toThrow();
  });

  it("accepts a known engine or a safe address, and remembers it without recording it", async () => {
    for (const bad of [
      "javascript:alert('%s')",
      "http://example.com/?q=%s",
      "https://example.com/",
      "https://%s/",
      "https://%s.example.com/",
      "https://reader@example.com/?q=%s",
      "https://example.com/?q=%s&again=%s",
      "",
    ]) {
      expect(imageSearch.safeParse(bad).success).toBe(false);
      expect((await browse("PATCH", "/settings", { imageSearch: bad })).status).toBe(400);
    }
    const mine = "https://pictures.example.com/find?words=%s";
    expect(await ok("PATCH", "/settings", { imageSearch: mine })).toMatchObject({ imageSearch: mine });
    expect(await ok("GET", "/settings")).toMatchObject({ imageSearch: mine });
    expect(JSON.stringify(app.db.select().from(auditEvent).all())).not.toContain("example.com");
    // A stored address that is no longer safe falls back instead of opening.
    expect(coverSearchUrl("javascript:alert('%s')", subject)).toMatch(/^https:\/\/www\.google\.com\//);
  });

  it("remembers where a cover came from until it is removed", async () => {
    const film = await add({ medium: "film" });
    await ok("PUT", `/books/${film.id}/cover`, png(5));
    expect(stored(film.id).coverSource).toBe("uploaded");
    await ok("DELETE", `/books/${film.id}/cover`);
    expect(stored(film.id)).toMatchObject({ coverFile: null, coverSource: null });
  });
});

describe("wording for each medium", () => {
  it("never calls anything else a book", () => {
    for (const medium of MEDIA.filter((one) => one !== "book")) {
      const { status, chapter, page, ...words } = wordsFor(medium);
      const said = [status, chapter, page, words].flatMap((part) => Object.values(part)).join(" ");
      // An article is read, like a book, and has no editions.
      expect(said).not.toMatch(
        medium === "article" ? /\b(book|edition)\b/i : /\b(book|read|reading|edition|author)\b/i,
      );
      const names = factFields(medium).map(({ name }) => name);
      expect(new Set(names).size).toBe(names.length);
    }
  });
});
