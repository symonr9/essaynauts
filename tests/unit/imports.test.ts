import { asc } from "drizzle-orm";
import { applyImport } from "@/features/imports/server/imports";
import { CsvError, parseCsv } from "@/features/imports/shared/csv";
import { readGoodreads } from "@/features/imports/shared/goodreads";
import { type ImportRow, type ImportSummary, shelfLabel } from "@/features/imports/shared/imports";
import type { Book } from "@/features/library/shared/library";
import { auditEvent, book, importBatch, importLink, importRow, milestone, planet } from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

const bytes = (text: string) => new TextEncoder().encode(text);
const cells = (text: string) => parseCsv(bytes(text)).map((row) => row.cells);
const reasonOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return [(error as CsvError).reason, (error as CsvError).line];
  }
  return null;
};

describe("I-01 reading a file", () => {
  it("keeps quoted commas, quotation marks, line breaks and other alphabets", () => {
    expect(cells('a,b\r\n"x, ""y""","one\ntwo"\r\n\r\n潮,🌊\n')).toEqual([
      ["a", "b"],
      ['x, "y"', "one\ntwo"],
      ["潮", "🌊"],
    ]);
    expect(parseCsv(bytes('a\n"1\n2"\nlast')).map((row) => row.line)).toEqual([1, 2, 4]);
    expect(cells("\uFEFFa,b\n1,")).toEqual([
      ["a", "b"],
      ["1", ""],
    ]);
  });

  it("refuses damaged or oversized files and names only the line", () => {
    const limits = { bytes: 100, rows: 2, columns: 2, field: 5 };
    expect(reasonOf(() => parseCsv(bytes("")))).toEqual(["empty", null]);
    expect(reasonOf(() => parseCsv(new Uint8Array([0x61, 0xff])))).toEqual(["encoding", null]);
    expect(reasonOf(() => parseCsv(bytes('a\n"cut short')))).toEqual(["unfinished", 2]);
    expect(reasonOf(() => parseCsv(bytes("a\n1\n2"), limits))).toBeNull();
    expect(reasonOf(() => parseCsv(bytes("a\n1\n2\n3"), limits))).toEqual(["rows", 4]);
    expect(reasonOf(() => parseCsv(bytes("a,b,c"), limits))).toEqual(["columns", 1]);
    expect(reasonOf(() => parseCsv(bytes("a\n12345"), limits))).toBeNull();
    expect(reasonOf(() => parseCsv(bytes("a\n123456"), limits))).toEqual(["field", 2]);
  });

  it("keeps leading zeros and leaves unclear values unknown", () => {
    const [row, odd] = readGoodreads(
      parseCsv(
        bytes(
          "Book Id,Title,Author,ISBN,ISBN13,My Rating,Date Read,Number of Pages,Exclusive Shelf\n" +
            '7,Tide,A,"=""0000000010""","=""9780000000002""",0,2024/05/01,,read\n' +
            "x,Gate,B,12,,9,someday,many,loaned",
        ),
      ),
    );
    expect(row!.incoming).toMatchObject({
      sourceKey: "id:7",
      isbn: "9780000000002",
      otherIsbn: "0000000010",
      rating: null,
      finishedOn: "2024-05-01",
      pages: null,
      status: "finished",
    });
    expect(odd!.incoming).toMatchObject({
      sourceKey: "title:gate|b",
      isbn: null,
      rating: null,
      finishedOn: null,
      pages: null,
      status: null,
      shelf: "loaned",
    });
  });

  it("reads shelves as tags and the year a book first appeared", () => {
    const [row] = readGoodreads(
      parseCsv(
        bytes(
          "Title,Author,Exclusive Shelf,Bookshelves,Original Publication Year\n" +
            'Tide,A,read,"read, sci-fi, Sci-Fi, to-read, sea stories, ,' +
            `${"x".repeat(61)}",1969\n`,
        ),
      ),
    );
    expect(row!.incoming).toMatchObject({
      tags: ["Sci-Fi", "sea stories"],
      firstYear: 1969,
      status: "finished",
    });
  });
});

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
  if (reply.status !== 200)
    throw new Error(`${method} ${url}: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body;
};

interface Line {
  id?: number | string;
  title?: string;
  author?: string;
  shelf?: string;
  rating?: number;
  read?: string;
  isbn?: string;
  count?: number;
  shelves?: string;
  first?: number;
}
const csv = (...lines: Line[]) =>
  [
    "Book Id,Title,Author,ISBN13,My Rating,Date Read,Exclusive Shelf,Read Count,Bookshelves,Original Publication Year",
    ...lines.map((line) =>
      [
        line.id ?? "",
        line.title ?? "The Orchard Gate",
        line.author ?? "A. Vale",
        line.isbn ?? "",
        line.rating ?? 0,
        line.read ?? "",
        line.shelf ?? "read",
        line.count ?? "",
        `"${line.shelves ?? ""}"`,
        line.first ?? "",
      ].join(","),
    ),
  ].join("\n");
const preview = (text: string, exported: string | null = "2026-01-05"): Promise<ImportSummary> =>
  ok("POST", `/imports${exported ? `?exported=${exported}` : ""}`, bytes(text));
const rowsOf = async (batch: ImportSummary): Promise<ImportRow[]> =>
  (await ok("GET", `/imports/${batch.id}/rows`)).rows;
const choose = (batch: ImportSummary, body: object): Promise<ImportSummary> =>
  ok("POST", `/imports/${batch.id}/choices`, { generation: batch.generation, ...body });
/** Select the named shelves and clear the others. */
const onShelves = (batch: ImportSummary, ...names: string[]) =>
  batch.shelves.map(({ name }) => ({ name, selected: names.includes(name) }));
const apply = async (batch: ImportSummary): Promise<ImportSummary> => {
  let next = batch;
  do next = await ok("POST", `/imports/${batch.id}/apply`, { generation: batch.generation });
  while (next.state === "applying");
  return next;
};
const importAll = async (text: string, exported?: string | null) => {
  const batch = await preview(text, exported);
  return apply(
    await choose(batch, { shelves: onShelves(batch, ...batch.shelves.map((shelf) => shelf.name)) }),
  );
};
const books = () => app.db.select().from(book).orderBy(asc(book.title)).all();
const edit = async (id: string, values: object): Promise<Book> => {
  const { revision } = await ok("GET", `/books/${id}`);
  return ok("PATCH", `/books/${id}`, { baseRevision: revision, ...values });
};
const milestones = () => app.db.select().from(milestone).all();

describe("IMP-01 previewing", () => {
  const file = csv(
    { id: 1, title: "Read one" },
    { id: 2, title: "Read two" },
    { id: 3, title: "Later", shelf: "to-read" },
  );
  it("selects the Read shelf and changes nothing before approval", async () => {
    const batch = await preview(file);
    expect(batch).toMatchObject({
      state: "preview",
      total: 3,
      selected: 2,
      kinds: { new: 3 },
      careful: false,
    });
    expect(books()).toEqual([]);
    const ended = await ok("POST", `/imports/${batch.id}/end`);
    expect(ended).toMatchObject({ state: "cancelled", applied: 0 });
    expect(books()).toEqual([]);
    expect(milestones()).toEqual([]);
  });

  it("applies only the approved rows, once, and then forgets the file", async () => {
    let batch = await preview(file);
    batch = await choose(batch, {
      shelves: onShelves(batch, "read", "to-read"),
      rows: [{ line: 3, selected: false }],
    });
    expect(batch).toMatchObject({ selected: 2, generation: 2 });
    const done = await apply(batch);
    expect(done).toMatchObject({ state: "applied", applied: 2, gained: 1 });
    expect(books().map((item) => item.title)).toEqual(["Later", "Read one"]);
    expect((await browse("POST", `/imports/${batch.id}/apply`, { generation: 2 })).status).toBe(409);
    expect(
      app.db
        .select()
        .from(importRow)
        .all()
        .every((row) => !row.incoming && !row.proposal && !row.choice),
    ).toBe(true);
    const again = await preview(file);
    expect(again.kinds).toEqual({ new: 1, same: 2 });
  });

  it("refuses a file without the needed columns and a cut file, with a useful sentence", async () => {
    for (const text of ["Name,Writer\nA,B", "Title,Author\n", 'Title,Author\n"private words', ""]) {
      const reply = await browse("POST", "/imports", bytes(text));
      expect(reply).toMatchObject({ status: 400, body: { error: { code: "invalid_file" } } });
      expect(JSON.stringify(reply.body)).not.toContain("private words");
    }
    expect(app.db.select().from(importBatch).all()).toEqual([]);
  });
});

describe("I-02 matches", () => {
  it("links to the known edition again and keeps the original place of a Quote", async () => {
    await importAll(csv({ id: 81001, isbn: "9780000000002" }));
    const [item] = books();
    const full: Book = await ok("GET", `/books/${item!.id}`);
    expect(full.editions).toMatchObject([{ goodreadsId: "81001", isbn: "9780000000002" }]);
    const { id: quoteId } = await ok("POST", "/notes", {
      ...{ kind: "quote", text: "Gate", bookId: item!.id, page: "17" },
    });
    const quote = await ok("GET", `/notes/${quoteId}`);
    await ok("POST", `/books/${item!.id}/editions`, { binding: "Hardcover" });
    const again = await preview(csv({ id: 81001, title: "The Orchard Gate (2nd)", isbn: "9780000000002" }));
    expect(again.kinds).toEqual({ update: 1 });
    await apply(again);
    expect(books()).toMatchObject([{ title: "The Orchard Gate (2nd)" }]);
    expect(await ok("GET", `/notes/${quote.id}`)).toEqual({
      ...quote,
      source: { ...quote.source, title: "The Orchard Gate (2nd)" },
    });
  });

  it("brings shelves along as tags once, and never puts back one the reader removed", async () => {
    await importAll(csv({ id: 1, shelves: "read, sea stories" }));
    const [saved] = (await ok("GET", "/books")).books;
    const tagsOf = async (): Promise<{ id: string; name: string }[]> =>
      (await ok("GET", `/books/${saved.id}`)).tags;
    expect((await tagsOf()).map((tag) => tag.name)).toEqual(["sea stories"]);
    await ok("DELETE", `/tagged/books/${saved.id}/${(await tagsOf())[0]!.id}`);
    expect((await preview(csv({ id: 1, shelves: "read, sea stories" }))).kinds).toEqual({ same: 1 });

    const more = csv({ id: 1, shelves: "read, sea stories, keepers" });
    const batch = await preview(more);
    expect(batch.kinds).toEqual({ update: 1 });
    expect((await rowsOf(batch))[0]!.proposal.adds).toEqual({ tags: ["keepers"], firstYear: null });
    await importAll(more);
    expect((await tagsOf()).map((tag) => tag.name)).toEqual(["keepers"]);
    expect((await preview(more)).kinds).toEqual({ same: 1 });

    // Another row for the same book does not bring the removed tag back either.
    const other = csv({ id: 2, title: "The Orchard Gate", shelves: "read, sea stories, second" });
    const joined = await preview(other);
    expect((await rowsOf(joined))[0]!.proposal).toMatchObject({
      kind: "connect",
      adds: { tags: ["second"] },
    });
    await importAll(other);
    expect((await tagsOf()).map((tag) => tag.name)).toEqual(["keepers", "second"]);
  });

  it("adds nothing from a file that may be old, and nothing while a question is open", async () => {
    await importAll(csv({ id: 1, rating: 3 }), "2026-02-01");
    const [saved] = books();
    const later = { id: 1, rating: 3, shelves: "keepers", first: 1969 };
    for (const exported of ["2026-01-01", null]) {
      const batch = await preview(csv(later), exported);
      expect(batch.kinds).toEqual({ same: 1 });
      expect((await rowsOf(batch))[0]!.proposal).toMatchObject({
        adds: { tags: [], firstYear: null },
        reason: expect.stringContaining("may be old"),
      });
    }
    await edit(saved!.id, { rating: 5 });
    const revision = books()[0]!.revision;
    const batch = await preview(csv({ ...later, rating: 4 }), "2026-03-01");
    expect(batch.kinds).toEqual({ conflict: 1 });
    await apply(await choose(batch, { rows: [{ line: 2, selected: true, fields: { rating: "later" } }] }));
    expect(await ok("GET", `/books/${saved!.id}`)).toMatchObject({
      rating: 5,
      firstYear: null,
      tags: [],
      revision,
    });

    const next = await preview(csv(later), "2026-04-01");
    expect(next.kinds).toEqual({ update: 1 });
    await apply(next);
    expect(await ok("GET", `/books/${saved!.id}`)).toMatchObject({
      firstYear: 1969,
      tags: [{ name: "keepers" }],
    });
    // Once the reader empties the year, the same file leaves it empty.
    await edit(saved!.id, { firstYear: null });
    expect((await preview(csv(later), "2026-05-01")).kinds).toEqual({ same: 1 });
    expect((await preview(csv({ ...later, first: 1970 }), "2026-05-01")).kinds).toEqual({ same: 1 });
  });

  it("leaves a matching year empty once the reader empties it", async () => {
    const added = await ok("POST", "/books", {
      title: "The Orchard Gate",
      author: "A. Vale",
      firstYear: 1969,
    });
    const file = csv({ id: 1, first: 1969 });
    await importAll(file);
    await edit(added.id, { firstYear: null });
    expect((await preview(file)).kinds).toEqual({ same: 1 });
  });

  it("does not announce a tag the reader already added", async () => {
    await importAll(csv({ id: 1 }));
    const [saved] = books();
    const { tags } = await ok("POST", `/tagged/books/${saved!.id}`, { name: "Keepers" });
    expect((await preview(csv({ id: 1, shelves: "keepers" }))).kinds).toEqual({ same: 1 });
    const more = csv({ id: 1, shelves: "keepers, second" });
    expect((await rowsOf(await preview(more)))[0]!.proposal.adds!.tags).toEqual(["second"]);
    await importAll(more);
    await ok("DELETE", `/tagged/books/${saved!.id}/${tags[0].id}`);
    expect((await preview(more)).kinds).toEqual({ same: 1 });
  });

  it("limits the tags of one book and of one file", async () => {
    const shelves = (from: number, size: number) =>
      Array.from({ length: size }, (_, at) => `shelf ${from + at}`).join();
    await importAll(csv({ id: 1, shelves: shelves(0, 25) }));
    await importAll(csv({ id: 1, shelves: shelves(100, 20) }));
    expect((await ok("GET", `/books/${books()[0]!.id}`)).tags).toHaveLength(20);
    const rows = Array.from({ length: 30 }, (_, at) => ({
      id: at + 10,
      title: `Book ${at}`,
      shelves: `favorites,${shelves(1000 + at * 19, 19)}`,
    }));
    await importAll(csv(...rows));
    const { tags } = await ok("GET", "/tags");
    expect(tags).toHaveLength(220);
    expect(tags.find((tag: { name: string }) => tag.name === "favorites")).toMatchObject({ uses: 30 });
  });

  it("asks before joining editions, and applies the answer", async () => {
    await ok("POST", "/books", {
      title: "The Orchard Gate",
      author: "A. Vale",
      edition: { isbn: "9780000000002" },
    });
    const file = csv({ id: 1, isbn: "9780000000019" }, { id: 2, title: "Other", isbn: "9780000000002" });
    let batch = await preview(file);
    expect(batch).toMatchObject({ kinds: { choose: 2 }, selected: 0 });
    const [first, second] = await rowsOf(batch);
    expect(first!.proposal.candidates).toHaveLength(1);
    expect(second!.proposal.reason).toContain("ISBN");
    const candidate = first!.proposal.candidates[0] as { bookId: string };
    const forged = await browse("POST", `/imports/${batch.id}/choices`, {
      generation: 1,
      rows: [{ line: 2, target: { bookId: "elsewhere" } }],
    });
    expect(forged.status).toBe(404);
    batch = await choose(batch, {
      rows: [
        { line: 2, target: { bookId: candidate.bookId } },
        { line: 3, target: "new" },
      ],
    });
    const done = await apply(batch);
    expect(done).toMatchObject({ state: "applied", applied: 2 });
    expect(books()).toHaveLength(2);
    expect((await ok("GET", `/books/${candidate.bookId}`)).editions).toHaveLength(2);
    expect((await preview(file)).kinds).toEqual({ same: 2 });
  });

  it("asks about a book here whose title or author is written a little differently, once", async () => {
    const here = [
      ["Slow Tide", "Ann B. Vale"],
      ["Low Water", "Ann Vale"],
      ["The Long Pier: A Memoir", "Ann Vale"],
      ["Salt: A History", "Ann Vale"],
      ["Gulls", "Ann Vale"],
      ["Reeds", ""],
      ["Marsh", "Ann Vale"],
      ["Flood: A Novel", "Ann Vale"],
      ["Wharf (Docks #1)", "Ann Vale"],
    ];
    for (const [title, author] of here) await ok("POST", "/books", { title, author });
    const file = [
      ["Slow Tide", "Ann Vale"],
      ["Low Water (Tides #1)", "Ann Vale"],
      ["The Long Pier", "Ann Vale"],
      // Another part of one series, and the same title by someone else.
      ["Salt: A Cookbook", "Ann Vale"],
      ["Gulls", "Bo Reed"],
      ["Reeds", "Ann Vale"],
      ["Marsh", ""],
      ["Flood (Tides #2)", "Ann Vale"],
      ["Wharf (Docks #2)", "Ann Vale"],
    ].map(([title, author], at) => ({ id: at + 1, title, author, read: "2024/05/01" }));
    let batch = await preview(csv(...file));
    const rows = await rowsOf(batch);
    const asked = rows.filter((row) => row.proposal.kind === "choose");
    expect(asked.map((row) => row.incoming!.title)).toEqual([
      "Slow Tide",
      "Low Water (Tides #1)",
      "The Long Pier",
      "Reeds",
      "Marsh",
      "Flood (Tides #2)",
    ]);
    const targets = [0, 1, 2, 5, 6, 7].map((at) => ({
      line: rows[at]!.line,
      target: { bookId: (rows[at]!.proposal.candidates[0] as { bookId: string }).bookId },
    }));
    batch = await choose(batch, { rows: targets });
    await apply(batch);
    expect(books()).toHaveLength(12);
    expect(books().find((one) => one.title === "Reeds")!.author).toBe("Ann Vale");
    const [joined] = books().filter((one) => one.title === "Low Water");
    expect(joined).toMatchObject({ author: "Ann Vale", finishedOn: "2024-05-01" });
    // The reader's own spelling stays, and is not asked about again.
    expect((await preview(csv(...file))).kinds).toEqual({ same: 9 });
    // Goodreads lists each book once, so a new entry is not the one that is already joined.
    const more = await preview(csv({ id: 90, title: "Low Water (Graphic Novel)", author: "Ann Vale" }));
    expect(more.kinds).toEqual({ new: 1 });
  });

  it("leaves out another part of a series and a book that another row names exactly", async () => {
    await ok("POST", "/books", { title: "Salt (Sea #2)", author: "Ann Vale" });
    await ok("POST", "/books", { title: "Low Water", author: "Ann Vale" });
    const part = { id: 1, title: "Salt: A History (Sea #1)", author: "Ann Vale" };
    const near = { id: 2, title: "Low Water (Graphic Novel)", author: "Ann Vale" };
    const exact = { id: 3, title: "Low Water", author: "Ann Vale" };
    for (const rows of [
      [part, near, exact],
      [exact, near, part],
    ]) {
      const batch = await preview(csv(...rows));
      expect(batch.kinds).toMatchObject({ new: 2 });
      expect(batch.kinds).not.toHaveProperty("choose");
    }
  });

  it("asks when nearly the same book was added by hand since the preview", async () => {
    const batch = await preview(
      csv(
        { id: 1, title: "Low Water (Tides #1)", author: "Ann Vale" },
        { id: 2, title: "Low Water", author: "A. Vale" },
      ),
    );
    expect(batch.kinds).toEqual({ new: 2 });
    await ok("POST", "/books", { title: "Low Water: A Novel", author: "Ann Vale" });
    const next = await apply(batch);
    expect(next).toMatchObject({ state: "preview", conflicts: 2 });
    expect((await rowsOf(next)).map((row) => row.proposal.kind)).toEqual(["choose", "choose"]);
    expect(books()).toHaveLength(1);
    const settled = await choose(next, {
      rows: (await rowsOf(next)).map(({ line }) => ({ line, target: "new", selected: true })),
    });
    expect(await apply(settled)).toMatchObject({ state: "applied", applied: 2 });
  });

  it("joins two editions named in one file into one book with one planet", async () => {
    let batch = await preview(csv({ id: 1, count: 1 }, { id: 2, count: 2 }, { id: 2, count: 2 }));
    expect(batch.kinds).toEqual({ new: 1, choose: 1, repeat: 1 });
    batch = await choose(batch, { rows: [{ line: 3, target: { line: 2 } }] });
    expect(await apply(batch)).toMatchObject({ applied: 2, gained: 1 });
    expect(books()).toHaveLength(1);
    expect(app.db.select().from(planet).all()).toHaveLength(1);
  });
});

describe("I-03 and R-03 interruption and stale approvals", () => {
  const file = csv({ id: 1, title: "One" }, { id: 2, title: "Two" }, { id: 3, title: "Three" });

  it("resumes after a stop without repeating a row", async () => {
    const batch = await preview(file);
    await applyImport(app, batch.id, 1, 1);
    expect(books()).toHaveLength(1);
    app.faults.abortWrites = true;
    expect((await browse("POST", `/imports/${batch.id}/apply`, { generation: 1 })).status).toBe(507);
    app.close();
    app = openTestApp(app.root, app.testClock);
    browse = browserFor(app);
    const { current } = await ok("GET", "/imports/current");
    expect(current).toMatchObject({ state: "applying", applied: 1, pending: 2 });
    expect(await apply(current)).toMatchObject({ state: "applied", applied: 3, gained: 1 });
    expect(books()).toHaveLength(3);
    expect(app.db.select().from(importLink).all()).toHaveLength(3);
    const audit = app.db
      .select()
      .from(auditEvent)
      .all()
      .filter((event) => event.action.startsWith("import."));
    expect(audit.map((event) => [event.action, event.outcome])).toEqual([
      ["import.preview", "rows 3"],
      ["import.approve", "generation 1"],
      ["import.applied", "applied 3, conflict 0, failed 0"],
    ]);
    expect(JSON.stringify(audit)).not.toContain("One");
  });

  it("refuses an approval of an earlier preview or an earlier file", async () => {
    const first = await preview(file);
    await choose(first, { rows: [{ line: 2, selected: false }] });
    const late = await browse("POST", `/imports/${first.id}/apply`, { generation: 1 });
    expect(late.body.error.code).toBe("stale_revision");
    await preview(file);
    expect((await browse("POST", `/imports/${first.id}/apply`, { generation: 2 })).body.error.code).toBe(
      "import_closed",
    );
    expect(books()).toEqual([]);
  });

  it("turns a book edited after the preview into a conflict and keeps the edit", async () => {
    await importAll(csv({ id: 1, title: "One", rating: 3 }, { id: 2, title: "Two", rating: 3 }));
    const target = books().find((item) => item.title === "Two")!;
    const batch = await preview(csv({ id: 1, title: "One", rating: 4 }, { id: 2, title: "Two", rating: 4 }));
    await edit(target.id, { rating: 5 });
    const partly = await apply(batch);
    expect(partly).toMatchObject({ state: "preview", applied: 1, conflicts: 1, generation: 2 });
    expect(books().map((item) => item.rating)).toEqual([4, 5]);
    const rows = (await rowsOf(partly)).filter((row) => row.result === "conflict");
    expect(rows).toMatchObject([
      {
        selected: false,
        proposal: { kind: "conflict", changes: [{ field: "rating", local: 5, incoming: 4 }] },
      },
    ]);
    await ok("POST", `/imports/${batch.id}/end`);
    expect(
      app.db
        .select()
        .from(importRow)
        .all()
        .map((row) => row.result),
    ).toContain("conflict");
  });

  it("makes a conflict when the same book was added by hand meanwhile", async () => {
    const batch = await preview(csv({ id: 1 }));
    await ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale" });
    const after = await apply(batch);
    expect(after).toMatchObject({ state: "preview", conflicts: 1 });
    expect(await apply(await choose(after, { rows: [{ line: 2, selected: true }] }))).toMatchObject({
      applied: 1,
    });
    expect(books()).toHaveLength(1);
  });

  it("forgets an abandoned file after a week but not one that is still being applied", async () => {
    const batch = await preview(file);
    app.testClock.advance(6 * 24 * 60 * 60_000);
    await applyImport(app, batch.id, 1, 1);
    app.testClock.advance(6 * 24 * 60 * 60_000);
    expect((await ok("GET", "/imports/current")).current).toMatchObject({ pending: 2 });
    app.testClock.advance(2 * 24 * 60 * 60_000);
    expect((await ok("GET", "/imports/current")).current).toBeNull();
    expect(await ok("GET", `/imports/${batch.id}`)).toMatchObject({ state: "expired", applied: 1 });
    expect(
      app.db
        .select()
        .from(importRow)
        .all()
        .some((row) => row.incoming),
    ).toBe(false);
  });

  it("keeps another reader's import out of reach", async () => {
    const batch = await preview(file);
    app.library.sqlite.pragma("foreign_keys = OFF");
    app.db.update(importBatch).set({ ownerId: "stranger" }).run();
    for (const [method, url, body] of [
      ["GET", ""],
      ["GET", "/rows"],
      ["POST", "/choices", { generation: 1, shelves: [] }],
      ["POST", "/apply", { generation: 1 }],
      ["POST", "/end"],
    ] as const) {
      expect((await browse(method, `/imports/${batch.id}${url}`, body)).status).toBe(404);
    }
    expect((await ok("GET", "/imports/current")).current).toBeNull();
  });
});

describe("I-04 refreshing a file", () => {
  const start = { id: 1, rating: 3, shelf: "read", read: "2024/01/02" };
  const only = () => books()[0]!;
  const changesIn = async (batch: ImportSummary) => (await rowsOf(batch))[0]!.proposal.changes;

  it("updates an untouched rating and asks about one the reader changed", async () => {
    await importAll(csv(start));
    expect((await preview(csv(start))).kinds).toEqual({ same: 1 });
    const update = await preview(csv({ ...start, rating: 4 }));
    expect(await changesIn(update)).toEqual([{ field: "rating", local: 3, incoming: 4, ask: false }]);
    await apply(update);
    expect(only().rating).toBe(4);
    await edit(only().id, { rating: 5 });
    // The file still says what it said before, so there is nothing new to ask.
    expect((await preview(csv({ ...start, rating: 4 }))).kinds).toEqual({ same: 1 });
    expect(await changesIn(await preview(csv({ ...start, rating: 2 })))).toEqual([
      { field: "rating", local: 5, incoming: 2, ask: true },
    ]);
  });

  it("fills in the day of a rough date that agrees, and asks when it does not", async () => {
    for (const [title, finishedOn] of [
      ["A", "2024"],
      ["B", "2024-05"],
      ["C", "2023"],
      ["D", "2024-05-02"],
    ])
      await ok("POST", "/books", { title, author: "A. Vale", status: "finished", finishedOn });
    const file = csv(...["A", "B", "C", "D"].map((title, at) => ({ id: at + 1, title, read: "2024/05/01" })));
    const asked = async (exported: string | null) =>
      (await rowsOf(await preview(file, exported))).map(({ proposal }) => proposal.changes[0]!.ask);
    expect(await asked("2026-01-05")).toEqual([false, false, true, true]);
    await importAll(file);
    expect(books().map((one) => one.finishedOn)).toEqual(["2024-05-01", "2024-05-01", "2023", "2024-05-02"]);
    // A date the reader made rougher after an import is a choice of theirs.
    await edit(books()[0]!.id, { finishedOn: "2024" });
    const later = await preview(csv({ id: 1, title: "A", read: "2024/06/01" }), "2026-02-01");
    expect((await rowsOf(later))[0]!.proposal.changes).toEqual([
      { field: "finishedOn", local: "2024", incoming: "2024-06-01", ask: true },
    ]);
    // So is one beside another entry for the book, or after the reader kept their own date.
    const twin = await preview(csv({ id: 8, title: "A", read: "2024/05/01" }), "2026-02-01");
    expect((await rowsOf(twin))[0]!.proposal.changes[0]).toMatchObject({ field: "finishedOn", ask: true });
    const mine = await preview(csv({ id: 4, title: "D", read: "2024/05/01" }));
    const line = (await rowsOf(mine))[0]!.line;
    await apply(await choose(mine, { rows: [{ line, selected: true, fields: { finishedOn: "keep" } }] }));
    await edit(books()[3]!.id, { finishedOn: "2024" });
    const kept = await preview(csv({ id: 4, title: "D", read: "2024/06/01" }), "2026-02-01");
    expect((await rowsOf(kept))[0]!.proposal.changes[0]).toMatchObject({ field: "finishedOn", ask: true });
  });

  it("settles status apart from rating, and asks again only about what was left for later", async () => {
    await importAll(csv(start));
    await edit(only().id, { rating: 5, status: "stopped" });
    const file = csv({ ...start, rating: 4, shelf: "currently-reading" });
    let batch = await preview(file);
    expect(batch.undecided).toBe(1);
    batch = await choose(batch, {
      rows: [{ line: 2, selected: true, fields: { rating: "keep", status: "later" } }],
    });
    expect(batch.undecided).toBe(0);
    await apply(batch);
    expect(only()).toMatchObject({ rating: 5, status: "stopped" });
    batch = await preview(file);
    expect((await changesIn(batch)).map((change) => change.field)).toEqual(["status"]);
    await apply(
      await choose(batch, { all: "use", shelves: onShelves(batch, "currently-reading") }).then((next) =>
        choose(next, { all: "use" }),
      ),
    );
    expect(only()).toMatchObject({ rating: 5, status: "reading" });
  });

  it("never removes a value because of a blank, a missing row or a cleared field", async () => {
    await importAll(csv(start, { id: 2, title: "Second" }));
    const batch = await preview(csv({ id: 1, shelf: "" }));
    expect(batch).toMatchObject({ kinds: { same: 1 }, missing: 1 });
    expect(books()).toHaveLength(2);
    expect(only()).toMatchObject({ rating: null, title: "Second" });
    expect(books()[1]).toMatchObject({ rating: 3, finishedOn: "2024-01-02", status: "finished" });
    await edit(books()[1]!.id, { rating: null });
    expect((await preview(csv(start))).kinds).toEqual({ same: 1 });
  });

  it("asks about every change when the file is older or has no date", async () => {
    await importAll(csv(start), "2026-01-05");
    for (const exported of ["2025-12-01", null]) {
      const batch = await preview(csv({ ...start, rating: 4 }), exported);
      expect(batch).toMatchObject({ careful: true, kinds: { conflict: 1 } });
      // An unanswered question leaves the value alone.
      await apply(batch);
      expect(only().rating).toBe(3);
    }
  });

  it("keeps a hidden book hidden until the reader brings it back", async () => {
    await importAll(csv(start));
    await ok("POST", `/books/${only().id}/hide`);
    expect((await preview(csv({ ...start, rating: 1 }))).kinds).toEqual({ hidden: 1 });
    await ok("POST", `/books/${only().id}/unhide`);
    expect((await preview(csv({ ...start, rating: 1 }))).kinds).toEqual({ update: 1 });
  });
});

describe("1C review: answers, dates and hostile files", () => {
  const only = () => books()[0]!;

  it("never lets a touched row approve a comparison that is out of date", async () => {
    await importAll(csv({ id: 1, rating: 3 }));
    const batch = await preview(csv({ id: 1, rating: 5 }), "2026-02-01");
    await edit(only().id, { rating: 4 });
    const off = await choose(batch, { rows: [{ line: 2, selected: false }] });
    const on = await choose(off, { rows: [{ line: 2, selected: true }] });
    expect(await apply(on)).toMatchObject({ state: "preview", conflicts: 1 });
    expect(only().rating).toBe(4);
  });

  it("changes one shelf without undoing a choice made on another", async () => {
    let batch = await preview(
      csv({ id: 1, title: "One" }, { id: 2, title: "Two" }, { id: 3, title: "Three", shelf: "to-read" }),
    );
    batch = await choose(batch, { rows: [{ line: 2, selected: false }] });
    batch = await choose(batch, { shelves: [{ name: "to-read", selected: true }] });
    expect((await rowsOf(batch)).map((row) => row.selected)).toEqual([false, true, true]);
  });

  it("remembers that the reader kept their own count of rereads", async () => {
    await importAll(csv({ id: 1, count: 1 }));
    const undated = await preview(csv({ id: 1, count: 2 }), null);
    await apply(
      await choose(undated, { rows: [{ line: 2, selected: true, fields: { readCount: "keep" } }] }),
    );
    expect((await preview(csv({ id: 1, count: 2 }), "2026-03-01")).kinds).toEqual({ same: 1 });
    expect((await rowsOf(await preview(csv({ id: 1, count: 3 }), "2026-03-01")))[0]!.proposal.kind).not.toBe(
      "same",
    );
  });

  it("asks when no earlier file had a date, and never forgets the newest date", async () => {
    await importAll(csv({ id: 1, rating: 3 }), null);
    expect(await preview(csv({ id: 1, rating: 2 }), "2020-01-01")).toMatchObject({
      kinds: { conflict: 1 },
    });
    const june = await preview(csv({ id: 1, rating: 4 }), "2026-06-01");
    await apply(await choose(june, { all: "use" }));
    const january = await preview(csv({ id: 1, rating: 2 }), "2026-01-01");
    await apply(january);
    expect(await preview(csv({ id: 1, rating: 5 }), "2026-03-01")).toMatchObject({ careful: true });
    expect(only().rating).toBe(4);
  });

  it("asks after an undated file, and when a first file has no date", async () => {
    const mine: Book = await ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale" });
    const first = await preview(csv({ id: 1, rating: 4 }), null);
    expect(first).toMatchObject({ careful: true, kinds: { conflict: 1 } });
    expect((await ok("GET", `/books/${mine.id}`)).rating).toBeNull();
    await importAll(csv({ id: 1, rating: 3 }), "2026-01-01");
    const undated = await preview(csv({ id: 1, rating: 4 }), null);
    await apply(await choose(undated, { all: "use" }));
    expect(only().rating).toBe(4);
    expect((await preview(csv({ id: 1, rating: 3 }), "2026-02-01")).kinds).toEqual({ conflict: 1 });
  });

  it("keeps asking about a row whose earlier row was left out, and adds one book", async () => {
    let batch = await preview(csv({ id: 1 }, { id: 2, isbn: "9780000000002" }));
    batch = await choose(batch, {
      rows: [
        { line: 3, selected: true, target: { line: 2 } },
        { line: 2, selected: false },
      ],
    });
    batch = await apply(batch);
    expect(batch).toMatchObject({ state: "preview", conflicts: 1 });
    expect((await rowsOf(batch))[1]!.proposal).toMatchObject({
      kind: "choose",
      candidates: [{ in: "file", line: 2 }],
    });
    batch = await choose(batch, {
      rows: [
        { line: 2, selected: true },
        { line: 3, selected: true, target: { line: 2 } },
      ],
    });
    expect(await apply(batch)).toMatchObject({ state: "applied", applied: 2 });
    expect(books()).toHaveLength(1);
  });

  it("does not stop a row that agrees because another row of its book changed it", async () => {
    let batch = await preview(
      csv({ id: 1, shelf: "to-read" }, { id: 2, shelf: "to-read", isbn: "9780000000002" }),
    );
    batch = await choose(batch, {
      shelves: onShelves(batch, "to-read"),
      rows: [{ line: 3, target: { line: 2 } }],
    });
    await apply(batch);
    const next = await preview(
      csv({ id: 1, rating: 4, shelf: "to-read" }, { id: 3, shelf: "to-read", isbn: "9780000000002" }),
      "2026-02-01",
    );
    const all = await choose(next, { shelves: onShelves(next, "to-read") });
    expect(await apply(all)).toMatchObject({ state: "applied", conflicts: 0 });
  });

  it("reuses one edition for two entries with the same ISBN, and shows it once", async () => {
    let batch = await preview(csv({ id: 1, isbn: "9780000000002" }, { id: 2, isbn: "9780000000002" }));
    batch = await choose(batch, { rows: [{ line: 3, target: { line: 2 } }] });
    await apply(batch);
    expect((await ok("GET", `/books/${only().id}`)).editions).toHaveLength(1);
  });

  it("brings the reading history of a row that joins another", async () => {
    let batch = await preview(
      csv(
        { id: 1, shelf: "to-read" },
        { id: 2, rating: 4, read: "2025/03/01", count: 2, isbn: "9780000000002" },
      ),
    );
    batch = await choose(batch, { rows: [{ line: 3, target: { line: 2 } }] });
    expect(batch.selected).toBe(2);
    expect(await apply(batch)).toMatchObject({ state: "applied", applied: 2, gained: 1 });
    expect(only()).toMatchObject({ status: "finished", rating: 4, finishedOn: "2025-03-01", readCount: 2 });
    const again = await preview(
      csv({ id: 1, shelf: "to-read" }, { id: 3, rating: 2, isbn: "9780000000019" }),
      "2026-02-01",
    );
    expect((await rowsOf(again))[1]!.proposal.candidates).toHaveLength(2);
    const joined = await choose(again, { rows: [{ line: 3, target: { line: 2 } }] });
    expect((await rowsOf(joined))[1]!.proposal).toMatchObject({ bookId: only().id });
  });

  it("fills open questions in bulk and leaves given answers alone", async () => {
    await importAll(csv({ id: 1, title: "One", rating: 3 }, { id: 2, title: "Two", rating: 3 }));
    for (const item of books()) await edit(item.id, { rating: 5 });
    let batch = await preview(
      csv({ id: 1, title: "One", rating: 1 }, { id: 2, title: "Two", rating: 1 }),
      "2026-02-01",
    );
    batch = await choose(batch, { rows: [{ line: 2, fields: { rating: "keep" } }] });
    await apply(await choose(batch, { all: "use" }));
    expect(books().map((item) => item.rating)).toEqual([5, 1]);
  });

  it("adds an edition instead of rewriting one the reader described", async () => {
    const mine: Book = await ok("POST", "/books", {
      title: "The Orchard Gate",
      author: "A. Vale",
      edition: { binding: "Hardcover", year: 1960 },
    });
    await importAll(csv({ id: 1, isbn: "9780000000002" }));
    const { editions }: Book = await ok("GET", `/books/${mine.id}`);
    expect(editions).toHaveLength(2);
    expect(editions.find((item) => item.year === 1960)).toMatchObject({ isbn: null });
  });

  it.each(["__proto__", "constructor", "toString"])(
    "treats a shelf called %s as any other name",
    async (shelf) => {
      const [row] = readGoodreads(parseCsv(bytes(csv({ id: 1, shelf }))));
      expect(row!.incoming).toMatchObject({ shelf, status: null });
      expect(shelfLabel(shelf)).toBe(shelf);
      await importAll(csv({ id: 1, shelf }));
      expect(only().status).toBe("unread");
    },
  );

  it("bounds the work for a file that repeats one title", async () => {
    await ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale" });
    const batch = await preview(csv(...Array.from({ length: 60 }, (_, index) => ({ id: index + 1 }))));
    expect(batch.kinds).toEqual({ update: 20, invalid: 40 });
    const shelves = Array.from({ length: 300 }, (_, index) => ({ id: index + 1, shelf: `s${index}` }));
    expect((await browse("POST", "/imports", bytes(csv(...shelves)))).status).toBe(400);
  });

  it("refuses a title nobody could see and drops control characters", () => {
    const [hidden, clean] = readGoodreads(
      parseCsv(bytes(csv({ title: "\u200b\u202e" }, { title: "The\u0007 Gate" }))),
    );
    expect(hidden!.incoming).toBeNull();
    expect(clean!.incoming!.title).toBe("The Gate");
  });
});

describe("PLANET-04 discoveries from an import", () => {
  const file = csv(
    ...Array.from({ length: 40 }, (_, at) => ({ id: at + 1, title: `Book ${at}`, shelf: "read" })),
  );
  const found = () => app.db.select({ id: planet.id, seed: planet.seed }).from(planet).all();

  it("brings five planets at most, ready to look at, and none for reading or for the same file again", async () => {
    expect(await importAll(file)).toMatchObject({ applied: 40, gained: 5 });
    const planets = found();
    expect(planets).toHaveLength(5);
    expect(milestones()).toEqual([]);
    expect(await ok("GET", "/discoveries")).toEqual({ planets: 0, flora: 0, discoveries: [] });
    expect(await ok("GET", "/news")).toEqual({ planets: 5, finds: 0 });
    await importAll(file);
    expect(found()).toEqual(planets);
    // What the import did not use is spent, so the next work starts the count again.
    expect((await ok("POST", "/books", { title: "Next" })).earned).toMatchObject({ planets: [], left: 4 });
  });

  it("still reveals what an older import left waiting, one at a time or all at once", async () => {
    const { id: bookId } = await ok("POST", "/books", { title: "A" });
    app.db.update(planet).set({ revealedAt: null }).run();
    for (const kind of ["started", "finished"] as const)
      app.db
        .insert(milestone)
        .values({
          ...{ id: kind, ownerId: app.ownerId, bookId, kind, seed: kind, source: "import" },
          createdAt: app.timestamp(),
        })
        .run();
    let waiting = await ok("GET", "/discoveries");
    expect(waiting).toMatchObject({ planets: 1, flora: 2 });
    waiting = await ok("POST", "/discoveries/started/reveal");
    expect(waiting).toMatchObject({ planets: 1, flora: 1 });
    app.close();
    app = openTestApp(app.root, app.testClock);
    browse = browserFor(app);
    expect(await ok("GET", "/discoveries")).toEqual(waiting);
    expect(await ok("POST", "/discoveries/reveal")).toEqual({ planets: 0, flora: 0, discoveries: [] });
  });
});

describe("SCALE import size", () => {
  it("previews and applies thousands of rows in bounded commits", async () => {
    const many = csv(
      ...Array.from({ length: 3000 }, (_, index) => ({ id: index + 1, title: `Book ${index}` })),
    );
    const batch = await preview(many);
    expect(batch).toMatchObject({ total: 3000, selected: 3000 });
    const step: ImportSummary = await ok("POST", `/imports/${batch.id}/apply`, { generation: 1 });
    expect(step).toMatchObject({ applied: 50, pending: 2950, state: "applying" });
    expect(await apply(step)).toMatchObject({ applied: 3000, state: "applied" });
  }, 60_000);
});
