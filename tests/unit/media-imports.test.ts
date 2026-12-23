import { asc } from "drizzle-orm";
import { parseCsv } from "@/features/imports/shared/csv";
import type { ImportSummary } from "@/features/imports/shared/imports";
import { readExport } from "@/features/imports/shared/readers";
import { auditEvent, book } from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const bytes = (text: string) => new TextEncoder().encode(text);
const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  app.testClock.advance(1000);
  return reply.body;
};
const preview = (text: string, exported = "2026-01-01"): Promise<ImportSummary> =>
  ok("POST", `/imports?exported=${exported}`, bytes(text));
async function run(text: string, exported?: string): Promise<ImportSummary> {
  const { id, generation } = await preview(text, exported);
  return ok("POST", `/imports/${id}/apply`, { generation });
}
const rowsOf = async ({ id }: ImportSummary) => (await ok("GET", `/imports/${id}/rows`)).rows;
const works = () => app.db.select().from(book).orderBy(asc(book.title), asc(book.firstYear)).all();

// Every title, link and number here is made up. Column names are those that people report for each service.
const RATINGS = "Date,Name,Year,Letterboxd URI,Rating";
const ratings = (...rows: string[]) => [RATINGS, ...rows].join("\n");
const DIARY = "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date";
const diary = (...rows: string[]) => [DIARY, ...rows].join("\n");
const IMDB =
  "Const,Your Rating,Date Rated,Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors";
const imdb = (...rows: string[]) => [IMDB, ...rows].join("\n");
const goodreads = (...rows: string[]) =>
  ["Book Id,Title,Author,My Rating,Exclusive Shelf", ...rows].join("\n");
const read = (text: string) => readExport(parseCsv(bytes(text)));

describe("MED-14 reading other files", () => {
  it("reads Letterboxd ratings with half stars, and nothing it does not say", () => {
    const { source, rows } = read(
      ratings(
        '2026-01-01,"Harbor, Late",1997,https://boxd.example/a,4.5',
        "2026-01-01,Tidewrack,,https://boxd.example/b,9",
        "2026-01-01,,1999,https://boxd.example/c,3",
        "2026-01-01,Short row,1999",
      ),
    );
    expect(source).toBe("letterboxd");
    expect(rows.map(({ line, incoming }) => [line, incoming?.title])).toEqual([
      [2, "Harbor, Late"],
      [3, "Tidewrack"],
      [4, undefined],
      [5, undefined],
    ]);
    expect(rows[0]!.incoming).toMatchObject({
      medium: "film",
      author: "",
      rating: 4.5,
      firstYear: 1997,
      status: "finished",
      finishedOn: null,
      readCount: null,
    });
    expect(rows[1]!.incoming).toMatchObject({ rating: null, firstYear: null });
  });

  it("makes one movie of its viewings, with the latest date and every tag", () => {
    const { rows } = read(
      diary(
        "2025-03-02,Tidewrack,2001,https://boxd.example/x,3,,cinema,2025-03-01",
        "2026-01-02,Tidewrack,2001,https://boxd.example/y,5,Yes,home,2026-01-01",
        "2024-01-02,Tidewrack,2001,https://boxd.example/z,2,Yes,,2024-01-01",
        "2024-01-02,Tidewrack,1950,https://boxd.example/w,2,,,2024-01-01",
      ),
    );
    expect(rows).toHaveLength(2);
    // The rating of one day may not be the current one, which ratings.csv has.
    expect(rows[0]!.incoming).toMatchObject({
      finishedOn: "2026-01-01",
      readCount: 3,
      tags: ["cinema", "home"],
      rating: null,
    });
  });

  it("reads IMDb kinds, old and new, and halves the rating", () => {
    const { source, rows } = read(
      imdb(
        'tt1,7,2026-01-01,Harbor Light,https://imdb.example/1,Movie,8.1,109,1997,"Drama, Mystery",9,1997-01-01,A. Vale',
        "tt2,10,2026-01-01,The Slow Tide,https://imdb.example/2,tvSeries,8,50,2004,Drama,9,2004-01-01,",
        "tt3,,,Salt Road,https://imdb.example/3,Video Game,8,,2011,,9,2011-01-01,Someone",
        "tt4,8,2026-01-01,Pilot,https://imdb.example/4,TV Episode,8,50,2004,,9,2004-01-01,",
        "tt5,8,2026-01-01,Chat,https://imdb.example/5,Podcast Series,8,50,2004,,9,2004-01-01,",
      ),
    );
    expect(source).toBe("imdb");
    expect(rows.map(({ incoming }) => incoming?.medium)).toEqual([
      "film",
      "show",
      "game",
      undefined,
      undefined,
    ]);
    expect(rows[0]!.incoming).toMatchObject({
      sourceKey: "imdb:tt1",
      author: "A. Vale",
      rating: 3.5,
      facts: { runtime: 109 },
      tags: ["drama", "mystery"].map((name) => expect.stringMatching(new RegExp(name, "i"))),
      // Date Rated is not the day it was watched.
      finishedOn: null,
      shelf: "Movies",
    });
    // A title on a list that nobody rated may not have been played.
    expect(rows[2]!.incoming).toMatchObject({ status: null, rating: null, author: "" });
    expect(rows[3]!.problem).toMatch(/single episode/);
  });

  it("says which file to choose when a file of the export cannot be used", async () => {
    for (const [text, words] of [
      ["Date,Name,Year,Letterboxd URI\n2026-01-01,A,1997,x", /ratings\.csv or diary\.csv/],
      ["Const,Title\ntt1,A", /IMDb export\. Check the Title Type column/],
      ["Name,Year\nA,1997", /Goodreads export/],
    ] as const) {
      const reply = await browse("POST", "/imports?exported=2026-01-01", bytes(text));
      expect(reply).toMatchObject({ status: 400, body: { error: { code: "invalid_file" } } });
      expect(reply.body.error.message).toMatch(words);
    }
  });
});

describe("MED-13 one library, several sources", () => {
  it("counts what a file leaves out only among entries from that service", async () => {
    await run(goodreads("1,One,A,4,read", "2,Two,B,4,read", "3,Three,C,4,read"));
    expect(await preview(ratings("2026-01-01,Tidewrack,2001,x,4"), "2026-02-01")).toMatchObject({
      source: "letterboxd",
      missing: 0,
    });
    expect(await preview(goodreads("1,One,A,4,read"), "2026-02-01")).toMatchObject({ missing: 2 });
  });

  it("compares dates within one service", async () => {
    await run(goodreads("1,One,A,4,read"), "2026-02-01");
    await run(ratings("2026-01-01,Tidewrack,2001,x,4"), "2026-03-01");
    expect(await preview(goodreads("1,One,A,5,read"), "2026-02-15")).toMatchObject({
      careful: false,
      kinds: { update: 1 },
    });
    expect(await preview(ratings("2026-01-01,Tidewrack,2001,x,5"), "2026-02-15")).toMatchObject({
      careful: true,
    });
  });

  it("keeps two movies with one title apart by their year", async () => {
    const file = ratings("2026-01-01,Slow Games,1997,x,4", "2026-01-01,Slow Games,2007,y,2");
    expect(await preview(file)).toMatchObject({ kinds: { new: 2 } });
    await run(file);
    expect(works().map(({ medium, firstYear, rating }) => [medium, firstYear, rating])).toEqual([
      ["film", 1997, 4],
      ["film", 2007, 2],
    ]);
    // The same file again changes nothing.
    expect(await preview(file, "2026-01-02")).toMatchObject({ kinds: { same: 2 }, selected: 0 });
  });

  it("never mistakes a movie for the book it came from", async () => {
    await ok("POST", "/books", { title: "The Dunes", author: "F. Herd", firstYear: 1965 });
    const file = imdb("tt9,8,2026-01-01,The Dunes,u,Movie,8,155,1965,,9,1965-01-01,F. Herd");
    expect(await preview(file)).toMatchObject({ kinds: { new: 1 } });
    await run(file);
    expect(works().map(({ medium }) => medium)).toEqual(["book", "film"]);
    const again = await preview(goodreads("1,The Dunes,F. Herd,4,read"));
    expect((await rowsOf(again))[0].proposal.bookId).toBe(works()[0]!.id);
  });

  it("joins a movie added by hand by year, and asks when no year settles it", async () => {
    await ok("POST", "/books", { medium: "film", title: "Tidewrack", firstYear: 2001, rating: 2 });
    await ok("POST", "/books", { medium: "film", title: "Harbor Light" });
    const summary = await preview(
      ratings("2026-01-01,tidewrack,2001,x,4", "2026-01-01,Harbor Light,1997,y,4"),
    );
    expect(summary.kinds).toEqual({ conflict: 1, choose: 1 });
    const [known, unsure] = await rowsOf(summary);
    // The reader rated it, so their value waits for a choice.
    expect(known.proposal.changes).toMatchObject([
      { field: "status", ask: false },
      { field: "rating", local: 2, incoming: 4, ask: true },
    ]);
    expect(unsure.proposal.reason).not.toMatch(/edition|book/);
    const target = { bookId: unsure.proposal.candidates[0].bookId };
    const chosen = await ok("POST", `/imports/${summary.id}/choices`, {
      generation: summary.generation,
      rows: [{ line: 3, target }],
      all: "keep",
    });
    await ok("POST", `/imports/${summary.id}/apply`, { generation: chosen.generation });
    expect(works().map(({ title, firstYear, rating }) => [title, firstYear, rating])).toEqual([
      ["Harbor Light", 1997, 4],
      ["Tidewrack", 2001, 2],
    ]);
    // A movie keeps the one version it has.
    const { editions } = await ok("GET", `/books/${target.bookId}`);
    expect(editions).toHaveLength(1);
  });

  it("changes nothing when the same file comes again, whatever the reader had typed", async () => {
    await ok("POST", "/books", { medium: "film", title: "Tidewrack", firstYear: 2001 });
    await ok("POST", "/books", { medium: "film", title: "Harbor Light", firstYear: 1997, author: "Vale" });
    const file = imdb(
      "tt1,7,2026-01-01,Tidewrack,u,Movie,6,90,2001,Drama,1,2001-01-01,I. Corvane",
      "tt2,8,2026-01-01,Harbor Light,u,Movie,6,90,1997,Drama,1,1997-01-01,Ada Vale",
    );
    await run(file);
    const kept = works();
    // A missing director is filled in. One the reader typed stays. Finished works were finished once.
    expect(kept.map(({ author, readCount, status }) => [author, readCount, status])).toEqual([
      ["Vale", 1, "finished"],
      ["I. Corvane", 1, "finished"],
    ]);
    expect((await preview(file)).kinds).toEqual({ same: 2 });
    expect(works()).toEqual(kept);
  });

  it("asks before joining two entries that one service keeps apart", async () => {
    const first = "tt1,7,2026-01-01,Tidewrack,u,Movie,6,90,2001,Drama,1,2001-01-01,";
    const second = "tt2,7,2026-01-01,Tidewrack,u,Movie,6,90,2001,Drama,1,2001-01-01,";
    await ok("POST", "/books", { medium: "film", title: "Tidewrack", firstYear: 2001 });
    const kinds = async (text: string) => (await preview(text)).kinds;
    // Both rows fit the one here. Only the first may take it without a question.
    expect(await kinds(imdb(first, second))).toEqual({ update: 1, choose: 1 });
    await run(imdb(first));
    expect(await kinds(imdb(first, second))).toEqual({ same: 1, choose: 1 });
    const summary = await preview(imdb(second));
    const { generation } = await ok("POST", `/imports/${summary.id}/choices`, {
      generation: summary.generation,
      rows: [{ line: 2, target: "new" }],
    });
    await ok("POST", `/imports/${summary.id}/apply`, { generation });
    expect(works()).toHaveLength(2);
    expect(await kinds(imdb(first, second))).toEqual({ same: 2 });
  });

  it("asks although a film of another year with that title comes first", async () => {
    await ok("POST", "/books", { medium: "film", title: "Tidewrack", firstYear: 2007, author: "Ada Vale" });
    const row = (id: string, year: number, rating = "") =>
      `${id},${rating},2026-01-01,Tidewrack,u,Movie,6,90,${year},Drama,1,${year}-01-01,Ada Vale`;
    const summary = await preview(imdb(row("tt1", 1997), row("tt2", 2007, "8"), row("tt3", 2007, "6")));
    expect(summary.kinds).toEqual({ new: 1, update: 1, choose: 1 });
    await ok("POST", `/imports/${summary.id}/apply`, { generation: summary.generation });
    // The third row waits. It never reaches the film that the second one took.
    expect(works().map(({ firstYear, rating }) => [firstYear, rating])).toEqual([
      [1997, null],
      [2007, 4],
    ]);
  });

  it.each([
    ["rated films, one without a year here", "film", null, "Movie", 1997, 2007, "8"],
    ["unrated films, one without a year here", "film", null, "Movie", 1997, 2007, ""],
    ["shows a year either side of the one here", "show", 2004, "TV Series", 2003, 2005, "8"],
  ])(
    "never gives one work to two entries that differ: %s",
    async (_name, medium, here, type, one, two, rating) => {
      await ok("POST", "/books", { medium, title: "Tidewrack", firstYear: here, author: "Ada Vale" });
      const row = (id: string, year: number) =>
        `${id},${rating},2026-01-01,Tidewrack,u,${type},6,90,${year},Drama,1,${year}-01-01,Ada Vale`;
      for (const rows of [
        [row("tt1", one), row("tt2", two)],
        [row("tt2", two), row("tt1", one)],
      ]) {
        const summary = await preview(imdb(...rows));
        const kinds = (await rowsOf(summary)).map(
          (item: { proposal: { kind: string } }) => item.proposal.kind,
        );
        expect(kinds).toEqual([rating ? "update" : expect.stringMatching(/update|connect/), "choose"]);
        await ok("POST", `/imports/${summary.id}/end`);
      }
    },
  );

  it("remembers which film the reader picked while a rating is still open", async () => {
    const [p, q] = ["2026-01-01,Tidewrack,2001,film-p,4", "2026-01-01,Tidewrack,2001,film-q,2"];
    let summary = await preview(ratings(p, q));
    const choose = async (choice: object) => {
      const { generation } = await ok("POST", `/imports/${summary.id}/choices`, {
        generation: summary.generation,
        rows: [{ line: 3, ...choice }],
      });
      summary = await ok("POST", `/imports/${summary.id}/apply`, { generation });
    };
    await choose({ target: { line: 2 } });
    expect(works().map(({ rating }) => rating)).toEqual([4]);
    await choose({ selected: true, fields: { rating: "use" } });
    expect(works().map(({ rating }) => rating)).toEqual([2]);
    expect((await preview(ratings(p, q))).kinds.choose).toBeUndefined();
  });

  it.each(["", "8"])("asks again when the library changed after the preview (rating %j)", async (rating) => {
    const row = (id: string, year: number) =>
      `${id},${rating},2026-01-01,Tidewrack,u,Movie,6,90,${year},Drama,1,${year}-01-01,Ada Vale`;
    let summary = await preview(imdb(row("tt1", 1997), row("tt2", 2007)));
    expect(summary.kinds).toEqual({ new: 2 });
    await ok("POST", "/books", { medium: "film", title: "Tidewrack", author: "Ada Vale" });
    const apply = () => ok("POST", `/imports/${summary.id}/apply`, { generation: summary.generation });
    summary = await apply();
    const rows = await rowsOf(summary);
    expect(rows.map((item: { proposal: { kind: string } }) => item.proposal.kind)).toEqual([
      expect.stringMatching(/update|connect/),
      "choose",
    ]);
  });

  it("keeps one key for a film that a file repeats beside another of its title and year", async () => {
    const [p, q] = ["2026-01-01,Tidewrack,2001,film-p,4", "2026-01-01,Tidewrack,2001,film-q,2"];
    const rows = await rowsOf(await preview(ratings(p, p, q)));
    expect(rows.map((item: { proposal: { kind: string } }) => item.proposal.kind)).toEqual([
      "new",
      "repeat",
      "choose",
    ]);
  });

  it("knows two films of one title and year by their links, whatever their order", async () => {
    const [p, q] = ["2026-01-01,Tidewrack,2001,film-p,4", "2026-01-01,Tidewrack,2001,film-q,2"];
    const summary = await preview(ratings(p, q));
    const { generation } = await ok("POST", `/imports/${summary.id}/choices`, {
      generation: summary.generation,
      rows: [{ line: 3, target: "new" }],
    });
    await ok("POST", `/imports/${summary.id}/apply`, { generation });
    expect(
      works()
        .map(({ rating }) => rating)
        .sort(),
    ).toEqual([2, 4]);
    expect((await preview(ratings(q, p))).kinds).toEqual({ same: 2 });
  });

  it("asks when a show's year is one off, and lets go of research once a year arrives", async () => {
    await ok("POST", "/books", { medium: "show", title: "Slow Tide", firstYear: 2004 });
    const { id } = await ok("POST", "/books", { medium: "film", title: "Harbor Light", author: "Ada Vale" });
    app.db.update(book).set({ research: "a lake" }).run();
    const summary = await preview(
      imdb(
        "tt1,7,2026-01-01,Slow Tide,u,TV Series,6,50,2005,Drama,1,2005-01-01,",
        "tt2,8,2026-01-01,Harbor Light,u,Movie,6,90,1997,Drama,1,1997-01-01,Ada Vale",
      ),
    );
    expect((await rowsOf(summary)).map((row: { proposal: { kind: string } }) => row.proposal.kind)[0]).toBe(
      "choose",
    );
    await ok("POST", `/imports/${summary.id}/apply`, { generation: summary.generation });
    expect(works().find((work) => work.id === id)).toMatchObject({ firstYear: 1997, research: null });
  });

  it.each([
    ["ratings first", [0, 1]],
    ["diary first", [1, 0]],
  ])("brings both Letterboxd files together, %s", async (_name, order) => {
    const files = [
      ratings("2026-01-01,Tidewrack,2001,film-link,4.5"),
      diary(
        "2025-03-02,Tidewrack,2001,viewing-1,3,,cinema,2025-03-01",
        "2026-01-02,Tidewrack,2001,viewing-2,3,Yes,,2026-01-01",
      ),
    ];
    for (const at of order) expect((await run(files[at]!)).state).toBe("applied");
    const [only, ...others] = works();
    expect(others).toEqual([]);
    expect(only).toMatchObject({ rating: 4.5, finishedOn: "2026-01-01", readCount: 2, status: "finished" });
  });

  it("stores what a new work is, earns its discoveries and names nothing in the audit", async () => {
    const done = await run(
      imdb("tt2,10,2026-01-01,The Slow Tide,u,TV Mini Series,8,50,2004,Drama,9,2004-01-01,"),
    );
    expect(done).toMatchObject({ applied: 1, gained: 3 });
    const { id } = works()[0]!;
    expect(await ok("GET", `/books/${id}`)).toMatchObject({
      medium: "show",
      facts: { runtime: 50 },
      firstYear: 2004,
      mediumFixed: true,
      discoveries: { finished: true },
    });
    expect(JSON.stringify(app.db.select().from(auditEvent).all())).not.toContain("Slow Tide");
  });
});
