import fs from "node:fs";
import path from "node:path";
import { expireNoteImports } from "@/features/note-import/server/review";
import { importFolder, openerFor, openFolder, safeEnv } from "@/features/note-import/server/folder";
import { auditEvent, noteImportFile, noteImportMark, noteImportRow } from "@/server/db/schema";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";
import { importer, packFiles } from "./support/note-import";

afterAll(removeTemporaryRoots);

const EXAMPLE = `---
book: Dune
author: Frank Herbert
tags: [power, ecology]
---

## Chapter 3

> Fear is the mind-killer.
page: 12
note: Compare with the ending.

Paul is tested before he knows what the test is for.

## Book: Emma

She is wrong about everyone, and happily so.
`;

async function setup(...books: object[]) {
  const app = openTestApp();
  const browse = browserFor(app);
  const ids: string[] = [];
  for (const book of books) ids.push((await browse("POST", "/books", book)).body.id);
  const notes = async (query = "sort=added&dir=asc") => (await browse("GET", `/notes?${query}`)).body.notes;
  return { app, browse, ids, notes, run: importer(browse) };
}
const answerNew = async (run: ReturnType<typeof importer>) =>
  run.answer(...(await run.works()).map(({ id }: { id: string }) => ({ work: id, to: "new" })));
const DUNE = { title: "Dune", author: "Frank Herbert" };
const EMMA = { title: "Emma", author: "Jane Austen" };
const long = (index: number) =>
  `This is the thought with the number ${index}, and it has enough words to tell it apart.`;

describe("NF-01 reading several files", () => {
  it("reads the good ones, names the others and adds nothing yet", async () => {
    const { run, notes } = await setup();
    const review = await run.start(
      ["one.txt", "First.\r\nSecond line."],
      ["bad.txt", new Uint8Array([0xff, 0xfe, 0x41, 0])],
      ["empty.md", "\n\n"],
      ["essay.md", "type: essay\n\nLong"],
      ["two.md", "Another."],
    );
    expect(review).toMatchObject({ state: "preview", files: 5, unreadable: 3, counts: { ready: 2 } });
    expect((await run.rows()).rows).toMatchObject([
      { file: "one.txt", text: "First.\nSecond line.", kind: "thought" },
      { file: "two.md", text: "Another." },
    ]);
    expect((await run.files()).map(({ name, problem }: Record<string, string>) => [name, problem])).toEqual([
      ["bad.txt", expect.stringContaining("UTF-8")],
      ["empty.md", expect.stringContaining("no words")],
      ["essay.md", expect.stringContaining("essay")],
    ]);
    expect(await notes()).toEqual([]);
  });

  it("refuses an upload that does not match its description", async () => {
    const { browse } = await setup();
    const whole = packFiles([["one.txt", "First."]]);
    for (const body of [whole.subarray(0, 3), whole.subarray(0, -1), Buffer.concat([whole, whole])]) {
      expect((await browse("POST", "/note-imports", body)).status).toBe(400);
    }
    expect((await browse("POST", "/note-imports", packFiles([["one.docx", "x"]]))).body.error.code).toBe(
      "unsupported_file",
    );
    expect((await browse("GET", "/note-imports/current")).body.current).toBeNull();
  });

  it("refuses more than 10,000 Notes", async () => {
    const { run } = await setup();
    const answer = await run.tryStart("", ["many.md", "# A\nx\n".repeat(10_001)]);
    expect(answer).toMatchObject({ status: 413, body: { error: { code: "too_many_notes" } } });
  });
});

describe("NF-03 finding the right work", () => {
  const LIBRARY = [
    DUNE,
    EMMA,
    { title: "Stand by Me", author: "Rob Reiner", medium: "film" },
    { title: "Solaris", author: "Stanisław Lem" },
    { title: "Solaris", author: "Andrei Tarkovsky", medium: "film" },
    { title: "The Second Tide (Tides, #2)", author: "Mara Vell" },
    { title: "Sapiens: A Brief History", author: "Y. Harari", edition: { isbn: "9780306406157" } },
  ];
  it.each([
    ["book: Dune\nauthor: frank  HERBERT", 0, "exact"],
    ["book: dune", 0, "title"],
    ["book: Dune by Frank Herbert", 0, "exact"],
    ["movie: Stand by Me", 2, "title"],
    ["source: Stand by Me", 2, "title"],
    ["book: Solaris", 3, "title"],
    ["source: Solaris\nauthor: STANISŁAW LEM", 3, "exact"],
    ["book: The Second Tide", 5, "title"],
    ["isbn: 0-306-40615-2", 6, "exact"],
    ["book: Sapiens\nisbn: 9780306406157", 6, "exact"],
  ])("attaches %j", async (fields, index, match) => {
    const { run, ids } = await setup(...LIBRARY);
    expect((await run.start(["a.md", `${fields}\n\nText.`])).counts.ready).toBe(1);
    expect(await run.works()).toMatchObject([{ match, book: { id: ids[index] } }]);
    expect((await run.rows()).rows[0].work.state).toBe(match === "title" ? "title" : "matched");
  });

  it.each([
    ["source: Solaris", [3, 4]],
    ["book: Dune\nauthor: Someone Else", [0]],
    ["book: Dnue", []],
    ["book: Emmma", [1]],
    ["book: Solariss", [3]],
    ["book: Sapiens", [6]],
    ["book: Emma\nisbn: 9780306406157", [6, 1]],
    ["movie: Dune", []],
  ])("asks about %j", async (fields, candidates) => {
    const { run, ids } = await setup(...LIBRARY);
    const review = await run.start(["a.md", `${fields}\n\nText.\n\n> One more.`]);
    expect(review).toMatchObject({ counts: { ready: 0, choice: 2 }, questions: 1 });
    const [work] = await run.works();
    expect(work).toMatchObject({ book: null, answer: null, notes: 2 });
    expect(work.candidates.map(({ id }: { id: string }) => ids.indexOf(id))).toEqual(candidates);
  });

  it("asks once for a work that many Notes name, and each answer does what it says", async () => {
    const { run, notes, browse } = await setup(DUNE);
    await run.start(
      ["a.md", "book: Emma by Jane Austen\n\n# A\nOne\n# B\nTwo"],
      ["b.md", "book: Lost\n\n> Three"],
    );
    const [emma, lost] = await run.works();
    expect(emma).toMatchObject({ notes: 2, guess: { title: "Emma", author: "Jane Austen" } });
    expect(await run.answer({ work: emma.id, to: "new" })).toMatchObject({
      questions: 1,
      counts: { ready: 2 },
    });
    expect(await run.answer({ work: lost.id, to: "none" })).toMatchObject({
      questions: 0,
      counts: { ready: 3 },
    });
    expect(await run.apply()).toMatchObject({ state: "applied", outcome: { added: 3, worksAdded: 1 } });
    const { books } = (await browse("GET", "/books?q=Emma")).body;
    expect(books).toMatchObject([{ title: "Emma", author: "Jane Austen", status: "unread" }]);
    const sources = (await notes()).map(({ text, source }: Record<string, unknown>) => [text, source]);
    expect(sources).toEqual(
      expect.arrayContaining([
        ["A\n\nOne", expect.objectContaining({ id: books[0].id })],
        ["B\n\nTwo", expect.objectContaining({ id: books[0].id })],
        ["Three", null],
      ]),
    );
  });

  it("adds a new work once when files name it in two ways", async () => {
    const { run, browse } = await setup();
    await run.start(["a.md", "book: Emma\n\nOne"], ["b.md", "book: Emma\nauthor: Jane Austen\n\nTwo"]);
    await answerNew(run);
    await run.apply();
    expect((await browse("GET", "/books")).body.books).toMatchObject([
      { title: "Emma", author: "Jane Austen" },
    ]);
  });

  it("does not take “Me” for an author", async () => {
    const { run } = await setup();
    await run.start(["a.md", "movie: Stand by Me\n\nText."]);
    expect((await run.works())[0].guess).toEqual({ title: "Stand by Me", author: "" });
  });

  it("attaches to a hidden work and leaves it hidden", async () => {
    const { run, ids, browse } = await setup(DUNE);
    await browse("POST", `/books/${ids[0]}/hide`);
    const hidden = (await browse("GET", `/books/${ids[0]}`)).body;
    await run.start(["a.md", "book: Dune\n\nText."]);
    expect((await run.works())[0].book).toMatchObject({ id: ids[0], hidden: true });
    expect((await run.apply()).outcome!.added).toBe(1);
    expect((await browse("GET", `/books/${ids[0]}`)).body).toEqual({ ...hidden, mediumFixed: true });
  });
});

describe("NF-05 importing again", () => {
  it("adds the example with everything it says", async () => {
    const { run, ids, browse } = await setup(DUNE, EMMA);
    expect(await run.start(["dune.md", EXAMPLE])).toMatchObject({ counts: { ready: 3 } });
    await run.apply();
    const { notes } = (await browse("GET", `/note-imports/${run.review.id}/added`)).body;
    const [quote, thought, emma] = await Promise.all(
      notes.map(async ({ id }: { id: string }) => (await browse("GET", `/notes/${id}`)).body),
    );
    expect(quote).toMatchObject({
      kind: "quote",
      text: "Fear is the mind-killer.",
      commentary: "Compare with the ending.",
      source: { id: ids[0] },
      edition: { id: expect.any(String) },
      place: "Chapter 3, p. 12",
      tags: [{ name: "ecology" }, { name: "power" }],
    });
    expect(thought).toMatchObject({ kind: "thought", source: { id: ids[0] }, place: "Chapter 3", books: [] });
    expect(emma).toMatchObject({ source: { id: ids[1] }, place: "" });
  });

  it("skips repeats, even after an edit or a deletion", async () => {
    const { run, browse } = await setup(DUNE, EMMA);
    await run.start(["dune.md", EXAMPLE]);
    await run.apply();
    const { notes } = (await browse("GET", `/note-imports/${run.review.id}/added`)).body;
    await browse("PATCH", `/notes/${notes[0].id}`, { baseRevision: 1, text: "Changed here." });
    await browse("POST", `/notes/${notes[1].id}/trash`);
    await browse("POST", "/notes/delete", { ids: [notes[1].id] });
    // The same words pasted from somewhere else are the same Notes.
    expect(await run.start(["Pasted text", EXAMPLE, true])).toMatchObject({
      counts: { ready: 0, choice: 0, out: 0, already: 3 },
    });
    expect((await run.tryApply()).body.error.code).toBe("nothing_to_import");
    // The reader can still ask for one again.
    expect(await run.change([1], { set: "out", to: false })).toMatchObject({
      counts: { ready: 1, already: 2 },
    });
    expect((await run.apply()).outcome).toMatchObject({ added: 1, already: 2 });
  });

  it("starts a changed Note in Left out and names the earlier one", async () => {
    const { run } = await setup();
    await run.start(["log.md", `# Monday\n${long(1)}\n\n# Tuesday\nShort one here.\n\n# Friday\nLoved it.`]);
    await run.apply();
    await run.start([
      "log.md",
      `# Monday\n${long(1)}\n\n# Tuesday\nShort one here now.\n\n# Friday\nAnother film entirely, seen alone.\n\n# Sunday\nNew.`,
    ]);
    expect(run.review.counts).toEqual({ ready: 2, choice: 0, out: 1, already: 1 });
    expect((await run.rows("out")).rows).toMatchObject([
      {
        text: "Tuesday\n\nShort one here now.",
        reason: expect.stringContaining("newer version"),
        earlier: { title: "Tuesday" },
      },
    ]);
  });

  it("offers a Note once when two files hold it", async () => {
    const { run } = await setup();
    expect(await run.start(["a.md", long(1)], ["b.md", long(1)])).toMatchObject({
      counts: { ready: 1, out: 1 },
    });
    expect((await run.rows("out")).rows[0].reason).toContain("says the same");
  });

  it("undoes an import, except for Notes used since, and can import them again", async () => {
    const { run, browse, notes } = await setup();
    await run.start(["a.md", "# A\nOne\n# B\nTwo\n# C\n> Three"]);
    await run.apply();
    const added = (await browse("GET", `/note-imports/${run.review.id}/added`)).body.notes;
    await browse("PATCH", `/notes/${added[0].id}`, { baseRevision: 1, text: "Mine now." });
    expect(
      await browse("POST", `/notes/${added[2].id}/highlights`, { revision: 1, start: 0, end: 5 }),
    ).toMatchObject({ status: 200 });
    expect(await run.trash()).toMatchObject({ state: "undone", outcome: { trashed: 1, kept: 2 } });
    expect((await notes()).map(({ text }: { text: string }) => text).sort()).toEqual(["Mine now.", "Three"]);
    expect(await browse("POST", `/note-imports/${run.review.id}/trash`, {})).toMatchObject({ status: 409 });
    expect(await run.start(["a.md", "# A\nOne\n# B\nTwo\n# C\n> Three"])).toMatchObject({
      counts: { ready: 1, already: 2 },
    });
  });
});

describe("NF-06 interruptions, changes elsewhere and records", () => {
  const many = Array.from({ length: 120 }, (_, index) => `# ${index}\n${long(index)}`).join("\n\n");

  it("adds every Note once when the app stops partway", async () => {
    const { app, run } = await setup(DUNE);
    await run.start(["a.md", `book: New one\n\n${many}`]);
    await run.answer({ work: (await run.works())[0].id, to: "new" });
    expect(await run.applyOnce()).toMatchObject({ state: "applying", added: 50 });
    app.faults.abortWrites = true;
    expect((await run.tryApply()).status).toBe(507);
    app.faults.abortWrites = false;
    const { id } = run.review;
    app.close();
    const again = openTestApp(app.root);
    const browse = browserFor(again);
    const { current } = (await browse("GET", "/note-imports/current")).body;
    expect(current).toMatchObject({ id, state: "applying", added: 50, counts: { ready: 70 } });
    for (;;) {
      const next = (await browse("POST", `/note-imports/${id}/apply`, { generation: current.generation }))
        .body;
      if (next.state !== "applying") break;
    }
    expect((await browse("GET", "/notes")).body.total).toBe(120);
    expect((await browse("GET", "/books")).body.total).toBe(2);
    again.close();
  });

  it("asks again when a match changed while the review was open", async () => {
    const { run, ids, browse, notes } = await setup(DUNE);
    await run.start(["a.md", "book: Dune\n\n# A\nOne\n\n# Book: Kindred\nTwo"]);
    await run.answer({ work: (await run.works())[0].id, to: "new" });
    const before = run.review.generation;
    await browse("POST", "/books", { title: "Kindred", author: "Octavia E. Butler" });
    await browse("POST", `/books/${ids[0]}/hide`);
    expect(await run.applyOnce()).toMatchObject({
      state: "preview",
      recheck: true,
      generation: before + 1,
      counts: { ready: 0, choice: 2 },
      questions: 2,
    });
    expect(await notes()).toEqual([]);
    const works = await run.works();
    expect(works.map(({ candidates }: { candidates: object[] }) => candidates.length)).toEqual([1, 1]);
  });

  it("goes back to the review when a match changes halfway", async () => {
    const { run, ids, browse } = await setup(DUNE);
    await run.start(["a.md", `${many}\n\n# Book: Dune\nLast.`]);
    await run.applyOnce();
    await browse("POST", `/books/${ids[0]}/hide`);
    expect(await run.apply()).toMatchObject({ state: "preview", added: 120, counts: { choice: 1 } });
    expect(await run.answer({ work: (await run.works())[0].id, to: "none" })).toMatchObject({
      counts: { ready: 1 },
    });
    expect(await run.apply()).toMatchObject({ state: "applied", outcome: { added: 121 } });
  });

  it("refuses an older page", async () => {
    const { run, browse } = await setup();
    await run.start(["a.md", "One"]);
    const { id, generation } = run.review;
    await run.change([0], { set: "tags", add: ["a"] });
    for (const [action, body] of [
      ["apply", {}],
      ["undo", {}],
      ["change", { rows: [0], change: { set: "out", to: true } }],
    ] as const) {
      const answer = await browse("POST", `/note-imports/${id}/${action}`, { generation, ...body });
      expect(answer).toMatchObject({ status: 409, body: { error: { code: "stale_import" } } });
    }
  });

  it("keeps no words after the end, and records only numbers", async () => {
    const { app, run } = await setup(DUNE);
    await run.start([
      "private-name.md",
      `---\nbook: Dune\nmood: secret\n---\n\n# Heading\n${long(1)}\n\n# Empty`,
    ]);
    await run.apply();
    await run.start(["private-name.md", "Something secret and new"]);
    await run.end();
    expect(run.review.state).toBe("cancelled");
    const files = app.db.select().from(noteImportFile).all();
    expect(files.every(({ text, remarks }) => text === null && remarks === null)).toBe(true);
    const rows = app.db.select().from(noteImportRow).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ read: null, draft: null, original: null, before: null });
    const audits = JSON.stringify(
      app.db
        .select()
        .from(auditEvent)
        .all()
        .filter(({ action }) => action.startsWith("note_import")),
    );
    expect(audits).toContain("added 1");
    expect(audits).not.toMatch(/private-name|secret|Heading|Dune/);
    const marks = app.db.select().from(noteImportMark).all();
    expect(marks).toMatchObject([{ noteId: rows[0]!.id, batchId: rows[0]!.batchId }]);
  });

  it("forgets a review that nobody finished", async () => {
    const { app, run, browse } = await setup();
    await run.start(["a.md", "One"]);
    app.testClock.advance(8 * 24 * 60 * 60_000);
    await expireNoteImports(app);
    expect((await browse("GET", "/note-imports/current")).body.current).toBeNull();
    expect(app.db.select().from(noteImportRow).all()).toEqual([]);
  });

  it("asks before it replaces an open review", async () => {
    const { run } = await setup();
    await run.start(["a.md", "One"]);
    expect((await run.tryStart("", ["b.md", "Two"])).body.error.code).toBe("import_open");
    expect((await run.tryStart("?replace=yes", ["b.md", "Two"])).body).toMatchObject({ files: 1 });
  });
});

describe("NF-13 changing many Notes", () => {
  const SOURCE = "book: Dune\ntags: sand\n\n> First.\n\nMine on it.\n\n> Second.\n\nAnother.\n\nAnd more.";

  it("changes exactly the chosen Notes, and undoes it", async () => {
    const { run, ids } = await setup(DUNE, EMMA);
    await run.start(["a.md", SOURCE], ["b.md", "Loose."]);
    const before = (await run.rows()).rows;
    const same = async () => expect((await run.rows()).rows).toEqual(before);
    for (const [change, expected] of [
      [{ set: "work", to: { book: ids[1] } }, { work: { label: "Emma, Jane Austen", state: "matched" } }],
      [{ set: "work", to: null }, { work: null }],
      [
        { set: "also", to: { book: ids[1] } },
        { also: ["Emma, Jane Austen"], work: { label: "Dune, Frank Herbert" } },
      ],
      [{ set: "tags", add: ["Fear", "SAND"], remove: ["sand"] }, { tags: ["Fear", "SAND"] }],
      [{ set: "place", chapter: "2" }, { place: "Chapter 2" }],
      [{ set: "kind", to: "anecdote" }, { kind: "anecdote" }],
    ] as const) {
      await run.change([0, 2], change);
      const { rows } = await run.rows();
      expect(rows[0]).toMatchObject(expected);
      expect(rows[2]).toMatchObject(expected);
      expect(rows[1]).toEqual(before[1]);
      expect(rows[3]).toEqual(before[3]);
      await run.undo();
      await same();
    }
    expect(run.review.undo).toBeNull();
    expect((await run.tryChange([99], { set: "reset" })).status).toBe(409);
  });

  it("leaves Notes out and puts them back", async () => {
    const { run, notes } = await setup(DUNE);
    await run.start(["a.md", SOURCE]);
    await run.change([0, 1], { set: "out", to: true });
    expect(run.review.counts).toMatchObject({ ready: 2, out: 2 });
    await run.change([1], { set: "out", to: false });
    await run.apply();
    expect(await notes()).toHaveLength(3);
  });

  it("changes all or none, and can change the rest", async () => {
    const { run } = await setup();
    await run.start(["a.md", "# A\nurl: https://example.com/a\ntype: thought\n\nOne\n\n# B\nTwo"]);
    const refused = await run.tryChange([0, 1], { set: "kind", to: "link" });
    expect(refused).toMatchObject({
      status: 409,
      body: {
        error: { code: "cannot_change", details: { refused: 1, others: 1, examples: [{ title: "B" }] } },
      },
    });
    expect((await run.rows()).rows.map(({ kind }: { kind: string }) => kind)).toEqual(["thought", "thought"]);
    await run.change([0, 1], { set: "kind", to: "link" }, { skip: true });
    expect((await run.rows()).rows.map(({ kind }: { kind: string }) => kind)).toEqual(["link", "thought"]);
  });

  it("makes the text under a Quote its comment, and takes it back", async () => {
    const { run, notes } = await setup(DUNE);
    await run.start(["a.md", SOURCE], ["b.md", "Loose."]);
    expect((await run.tryChange([0, 4], { set: "comment" })).body.error.details).toMatchObject({
      refused: 1,
    });
    await run.change([0, 1, 2, 3], { set: "comment" });
    const joined = [
      { position: 0, text: "First.", commentary: "Mine on it." },
      { position: 2, text: "Second.", commentary: "Another.\n\nAnd more." },
      { position: 4, text: "Loose." },
    ];
    expect((await run.rows()).rows).toMatchObject(joined);
    // Starting over with the Quote brings its Thoughts back.
    await run.change([2], { set: "reset" });
    expect((await run.rows()).rows.map(({ text }: { text: string }) => text)).toEqual([
      "First.",
      "Second.",
      "Another.\n\nAnd more.",
      "Loose.",
    ]);
    await run.undo();
    expect((await run.rows()).rows).toMatchObject(joined);
    await run.apply();
    expect(await notes("kind=quote")).toHaveLength(2);
    // The Thoughts came in with their Quotes, so they are not offered again.
    expect(await run.start(["a.md", SOURCE])).toMatchObject({ counts: { ready: 0, already: 4 } });
  });

  it("saves one Note as written, and checks it", async () => {
    const { run } = await setup(DUNE);
    await run.start(["a.md", SOURCE]);
    const { draft, original } = await run.row(0);
    expect(original).toBe("> First.");
    expect(await run.row(1)).toMatchObject({ previous: 0, following: 2 });
    await run.edit(0, { ...draft, text: "Corrected.", page: "9" });
    expect(await run.row(0)).toMatchObject({ text: "Corrected.", place: "p. 9", edited: true });
    await expect(run.edit(0, { ...draft, text: " " })).rejects.toThrow("400");
    await expect(run.edit(0, { ...draft, url: "javascript:alert(1)" })).rejects.toThrow("400");
    await expect(run.edit(0, { ...draft, work: "someone-elses" })).rejects.toThrow("404");
  });

  it("keeps changes when the files are read again, and asks before losing one", async () => {
    const { run } = await setup();
    await run.start(["a.md", "# A\nOne\n\n# B\nTwo"], ["b.md", "Alone."]);
    await run.change([2], { set: "tags", add: ["mine"] });
    expect(await run.settings({ headings: false, quotes: true })).toMatchObject({
      counts: { ready: 2 },
      headings: false,
    });
    expect((await run.rows()).rows[1]).toMatchObject({ text: "Alone.", tags: ["mine"] });
    await run.change([0], { set: "out", to: true });
    const refused = await run.trySettings({ headings: true, quotes: true });
    expect(refused).toMatchObject({
      status: 409,
      body: { error: { code: "would_reset", details: { count: 1 } } },
    });
    expect(await run.settings({ headings: true, quotes: true, reset: true })).toMatchObject({
      counts: { ready: 3, out: 0 },
    });
    expect((await run.rows()).rows[2].tags).toEqual(["mine"]);
  });

  it("finds, groups and pages, and names every match for a selection", async () => {
    const { run, browse } = await setup(DUNE, EMMA);
    const part = (book: string, from: number) =>
      `book: ${book}\n\n${Array.from({ length: 60 }, (_, index) => `# ${from + index}\n${long(from + index)}`).join("\n\n")}`;
    await run.start(["b.md", part("Emma", 0)], ["a.md", part("Dune", 100)], ["c.md", "> Só isto."]);
    const first = await run.rows("ready", "&group=work");
    expect(first).toMatchObject({ total: 121, next: 50 });
    expect(first.groups).toEqual([{ key: expect.any(String), label: "Dune, Frank Herbert", count: 60 }]);
    const second = await run.rows("ready", "&group=work&after=50");
    expect(second.groups.map(({ label }: { label: string }) => label)).toEqual([
      "Dune, Frank Herbert",
      "Emma, Jane Austen",
    ]);
    expect((await run.rows("ready", "&q=so ISTO")).rows).toMatchObject([{ file: "c.md" }]);
    const all = await browse(
      "GET",
      `/note-imports/${run.review.id}/positions?filter=ready&group=work&key=${first.groups[0].key}`,
    );
    expect(all.body.positions).toHaveLength(60);
  });

  it("changes 10,000 Notes in one bounded step", async () => {
    const { run, browse } = await setup(DUNE);
    const source = Array.from({ length: 10_000 }, (_, index) => `# ${index}\n${long(index)}`).join("\n\n");
    const timed = async (work: () => Promise<unknown>) => {
      const began = performance.now();
      await work();
      return performance.now() - began;
    };
    const times = {
      read: await timed(() => run.start(["a.md", `book: Dune\n\n${source}`])),
      list: await timed(() => run.rows("ready", "&group=work")),
      change: 0,
      undo: 0,
      apply: 0,
    };
    const { positions: all } = (await browse("GET", `/note-imports/${run.review.id}/positions?filter=ready`))
      .body;
    expect(all).toHaveLength(10_000);
    times.change = await timed(() => run.change(all, { set: "tags", add: ["old"] }));
    times.undo = await timed(() => run.undo());
    times.apply = await timed(() => run.applyOnce());
    if (process.env.SHOW_TIMES) console.log(times);
    // Generous, so only a step that grows much faster than the list can fail it.
    for (const time of Object.values(times)) expect(time).toBeLessThan(15_000);
  });
});

describe("NF-15 the import folder", () => {
  it("lists new, changed and imported files, and changes none of them", async () => {
    const { app, run, browse } = await setup();
    const folder = importFolder(app);
    const list = async () => (await browse("GET", "/note-imports/folder")).body;
    expect(await list()).toEqual({ path: folder, exists: false, problem: null, files: [] });
    expect((await browse("POST", "/note-imports/folder/open", {})).body).toMatchObject({ exists: true });
    const put = (name: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      fs.writeFileSync(path.join(folder, name), text);
    };
    put("one.md", `# A\n${long(1)}\n\n# B\n${long(2)}`);
    put("inside/two.txt", long(3));
    put("picture.png", "x");
    const secret = path.join(app.root, "secret.txt");
    fs.writeFileSync(secret, "Private words elsewhere");
    fs.symlinkSync(secret, path.join(folder, "link.txt"));
    fs.symlinkSync(app.root, path.join(folder, "outside"));
    expect((await list()).files).toEqual([
      { name: "inside/two.txt", state: "new", notes: 1, fresh: 1, reason: null },
      { name: "link.txt", state: "unreadable", notes: 0, fresh: 0, reason: expect.stringContaining("link") },
      { name: "one.md", state: "new", notes: 2, fresh: 2, reason: null },
      { name: "outside", state: "unreadable", notes: 0, fresh: 0, reason: expect.stringContaining("link") },
      {
        name: "picture.png",
        state: "unreadable",
        notes: 0,
        fresh: 0,
        reason: expect.stringContaining(".md"),
      },
    ]);
    expect(await run.folder()).toMatchObject({ files: 2, counts: { ready: 3 } });
    await run.change([0], { set: "out", to: true });
    await run.apply();
    const states = async () =>
      (await list()).files
        .filter(({ state }: { state: string }) => state !== "unreadable")
        .map(({ name, state }: Record<string, string>) => [name, state]);
    // A file stays imported when the reader left some of it out.
    expect(await states()).toEqual([
      ["inside/two.txt", "imported"],
      ["one.md", "imported"],
    ]);
    expect((await browse("POST", "/note-imports/folder/review", {})).body.error.code).toBe("nothing_new");
    put("one.md", `# A\n${long(1)}\n\n# B\n${long(2)}\n\n# C\n${long(4)}`);
    fs.renameSync(path.join(folder, "inside/two.txt"), path.join(folder, "renamed.txt"));
    const before = fs.statSync(path.join(folder, "one.md")).mtimeMs;
    expect(await states()).toEqual([
      ["one.md", "changed"],
      ["renamed.txt", "imported"],
    ]);
    expect(await run.folder()).toMatchObject({ files: 1, counts: { already: 2, ready: 1 } });
    expect(fs.statSync(path.join(folder, "one.md")).mtimeMs).toBe(before);
    expect(fs.readdirSync(folder).sort()).toEqual([
      "inside",
      "link.txt",
      "one.md",
      "outside",
      "picture.png",
      "renamed.txt",
    ]);
  });

  it("tells a file with too many passages from a folder with too many", async () => {
    const { app, run, browse } = await setup();
    await run.start(["z.txt", "Nothing much."]);
    await run.settings({ headings: true, quotes: true, blanks: true, copied: true, titled: false });
    await run.apply();
    await browse("POST", "/note-imports/folder/open", {});
    const put = (name: string, passages: number) =>
      fs.writeFileSync(path.join(importFolder(app), name), `Words of ${name}.\n\n`.repeat(passages));
    for (const name of ["1.txt", "2.txt", "3.txt", "4.txt", "5.txt"]) put(name, 9_950);
    put("6.txt", 10_001);
    put("7.txt", 500);
    const { files } = (await browse("GET", "/note-imports/folder")).body;
    expect(files.slice(4)).toMatchObject([
      { state: "new", notes: 9_950 },
      { state: "new", notes: 1 },
      { state: "unreadable", reason: expect.stringContaining("too many Notes here") },
    ]);
  });

  it("starts one fixed program with the fixed folder", async () => {
    const { app, browse } = await setup();
    const calls: string[][] = [];
    await openFolder(app, async (program, folder) => void calls.push([program, folder]));
    expect(calls).toEqual([[openerFor(process.platform, process.env), importFolder(app)]]);
    expect(openerFor("win32", { SystemRoot: "C:\\Windows" })).toBe("C:\\Windows\\explorer.exe");
    for (const body of [{ path: "/etc" }, { folder: "x" }]) {
      expect((await browse("POST", "/note-imports/folder/open", body)).status).toBe(400);
    }
    await expect(openFolder(app, () => Promise.reject(new Error("blocked")))).rejects.toMatchObject({
      code: "folder_not_opened",
    });
  });

  it("does not use a folder that is a link", async () => {
    const { app, browse } = await setup();
    fs.symlinkSync(app.profile.assets, importFolder(app));
    const calls: string[] = [];
    await expect(openFolder(app, async (_, folder) => void calls.push(folder))).rejects.toMatchObject({
      code: "folder_unavailable",
    });
    expect(calls).toEqual([]);
    expect((await browse("GET", "/note-imports/folder")).body.problem).toContain("link");
    expect((await browse("POST", "/note-imports/folder/review", {})).status).toBe(409);
  });
});

describe("findings of the first reviews", () => {
  it("adds a new work that shares its title with one the reader turned down", async () => {
    const { run, browse } = await setup(DUNE, { title: "Solaris" }, { title: "Solaris", medium: "film" });
    await run.start(["a.md", "book: Dune\n\nOne"], ["b.md", "source: Solaris\n\nTwo"]);
    await answerNew(run);
    expect(await run.apply()).toMatchObject({ state: "applied", outcome: { added: 2, worksAdded: 2 } });
    expect((await browse("GET", "/books")).body.total).toBe(5);
  });

  it("keeps two new works with one title apart", async () => {
    const { run, browse } = await setup();
    await run.start(
      ["a.md", "book: Emma\n\nOne"],
      ["b.md", "book: Emma\nauthor: Jane Austen\n\nTwo"],
      ["c.md", "book: Emma\nauthor: Alexander McCall Smith\n\nThree"],
    );
    await answerNew(run);
    await run.apply();
    const { books } = (await browse("GET", "/books")).body;
    expect(books.map(({ author }: { author: string }) => author).sort()).toEqual([
      "",
      "Alexander McCall Smith",
      "Jane Austen",
    ]);
  });

  it("keeps the comment, address, tags and works of a joined Thought", async () => {
    const { run } = await setup(DUNE, EMMA);
    await run.start(["a.md", "book: Dune\n\n> Q\n\nMine."]);
    const { draft } = await run.row(1);
    const { works } = await run.row(1);
    await run.edit(1, {
      ...draft,
      commentary: "More.",
      url: "https://example.com/a",
      tags: ["b"],
      also: [],
      work: works[0].id,
    });
    await run.change([1], { set: "work", to: { book: (await run.works())[0].book.id } });
    await run.change([1], { set: "comment" });
    expect((await run.rows()).rows).toMatchObject([
      { commentary: "Mine.\n\nMore.\n\nhttps://example.com/a", tags: ["b"] },
    ]);
    // Starting over with the Quote gives the Thought back as it was edited.
    await run.change([0], { set: "reset" });
    expect(await run.row(1)).toMatchObject({ commentary: "More.", tags: ["b"], edited: true });
  });

  it("does not join a Quote that holds other text already", async () => {
    const { run } = await setup();
    await run.start(["a.md", "> One\n\n> Two\n\nMine."]);
    await run.change([2], { set: "comment" });
    await run.change([1], { set: "kind", to: "thought" });
    expect((await run.tryChange([1], { set: "comment" })).body.error.code).toBe("cannot_change");
  });

  it("offers a folder file again until all of it was decided", async () => {
    const { app, run, browse } = await setup();
    const folder = importFolder(app);
    fs.mkdirSync(folder);
    const many = Array.from({ length: 60 }, (_, index) => `# ${index}\n${long(index)}`).join("\n\n");
    fs.writeFileSync(path.join(folder, "many.md"), many);
    fs.writeFileSync(path.join(folder, "ask.md"), "One.\n\n# Book: Lost\nTwo.");
    fs.writeFileSync(path.join(folder, "done.md"), "Done.");
    await run.folder();
    await run.applyOnce();
    await run.end();
    const list = async () =>
      Object.fromEntries(
        (await browse("GET", "/note-imports/folder")).body.files.map(
          ({ name, state, fresh }: Record<string, string>) => [name, [state, fresh]],
        ),
      );
    expect(await list()).toEqual({
      "ask.md": ["changed", 1],
      "done.md": ["imported", 0],
      "many.md": ["changed", 12],
    });
  });

  it("lets the reader choose a work again after it was hidden", async () => {
    const { run, ids, browse } = await setup(EMMA);
    await run.start(["a.md", "One."]);
    await run.change([0], { set: "work", to: { book: ids[0] } });
    await browse("POST", `/books/${ids[0]}/hide`);
    expect(await run.applyOnce()).toMatchObject({ recheck: true, questions: 1 });
    expect(await run.works()).toMatchObject([{ book: null, candidates: [{ id: ids[0] }] }]);
    await run.change([0], { set: "work", to: { book: ids[0] } });
    expect(await run.apply()).toMatchObject({ outcome: { added: 1 } });
  });

  it("recognizes a file that was read with other settings", async () => {
    const { run } = await setup();
    const file = ["a.md", "# A\nOne\n\n# B\nTwo"] as [string, string];
    await run.start(file);
    await run.settings({ headings: false, quotes: true });
    await run.apply();
    expect(await run.start(file)).toMatchObject({ headings: false, counts: { ready: 0, already: 1 } });
    // More was added to the same file.
    expect(await run.tryStart("?replace=yes", ["a.md", `${file[1]}\n\nThree`])).toMatchObject({
      body: { counts: { ready: 0, out: 1 } },
    });
  });

  it("recognizes short Notes and joined comments after a small change", async () => {
    const { run } = await setup();
    await run.start([
      "a.md",
      "# A\n\n> Yes.\n\n> No.\n\n# B\n\n> Words of the source.\n\nMy comment, quite short.",
    ]);
    await run.change([3], { set: "comment" });
    await run.apply();
    await run.start([
      "a.md",
      "tags: new\n\n# A\n\n> Yes.\n\n> No.\n\n# B\n\n> Words of the source.\n\nMy comment, quite short now.",
    ]);
    expect(run.review.counts).toMatchObject({ ready: 0, out: 4 });
  });

  it("undoes only its own import, and keeps a Note that was tagged since", async () => {
    const { run, browse, notes } = await setup();
    await run.start(["a.md", long(1)]);
    await run.apply();
    await run.start(["a.md", long(1)]);
    await run.change([0], { set: "out", to: false });
    await run.apply();
    await run.trash();
    expect(await notes()).toHaveLength(1);
    expect(await run.start(["a.md", long(1)])).toMatchObject({ counts: { already: 1 } });
    await run.end();
    await run.start(["b.md", long(2)]);
    await run.apply();
    const [note] = (await browse("GET", `/note-imports/${run.review.id}/added`)).body.notes;
    expect((await browse("POST", `/tagged/notes/${note.id}`, { name: "mine" })).status).toBe(200);
    expect(await run.trash()).toMatchObject({ outcome: { trashed: 0, kept: 1 } });
  });

  it("asks before it resets a Quote whose comment would be read again", async () => {
    const { run } = await setup();
    await run.start(["a.md", "> Q\n\nMine.\n\n# H\nMore."]);
    await run.change([1], { set: "comment" });
    expect((await run.trySettings({ headings: false, quotes: true })).body.error.details.count).toBe(2);
    await run.settings({ headings: false, quotes: true, reset: true });
    expect((await run.rows()).rows.map(({ commentary }: { commentary: string }) => commentary)).toEqual([
      "",
      "",
    ]);
  });

  it("says when a kind of Note cannot keep something", async () => {
    const { run } = await setup();
    await run.start(["a.md", "date: 2020-05-01\nspeaker: Ana\n\nA day."]);
    expect((await run.rows()).rows[0].unused).toEqual(["The date", "The speaker"]);
    await run.change([0], { set: "kind", to: "anecdote" });
    expect((await run.rows()).rows[0].unused).toEqual(["The speaker"]);
  });

  it("uses the year beside the author, and whole words of a title", async () => {
    const film = { title: "The Man Who Knew Too Much", author: "Alfred Hitchcock", medium: "film" };
    const { run, ids } = await setup(
      { ...film, firstYear: 1956 },
      { title: "Italian Folktales", edition: { isbn: "9780306406157" } },
    );
    const fields = `movie: ${film.title}\nauthor: ${film.author}\nyear:`;
    expect(await run.start(["a.md", `${fields} 1934\n\nOne`])).toMatchObject({ questions: 1 });
    await run.end();
    await run.start(["a.md", `${fields} 1956\n\nOne`]);
    expect(await run.works()).toMatchObject([{ match: "exact", book: { id: ids[0] } }]);
    await run.end();
    expect(await run.start(["a.md", "book: It\nisbn: 9780306406157\n\nOne"])).toMatchObject({ questions: 1 });
  });

  it("limits works, one comment and the description of an upload", async () => {
    const { run, browse } = await setup();
    const names = Array.from({ length: 2_001 }, (_, index) => `# Book: Work ${index}\nx`).join("\n");
    expect((await run.tryStart("", ["a.md", names])).body.error.code).toBe("too_many_works");
    const big = Buffer.alloc(3 * 1024 * 1024 + 4, " ");
    big.writeUInt32BE(3 * 1024 * 1024);
    expect((await browse("POST", "/note-imports", big)).status).toBe(400);
    const part = `# H\n${"word ".repeat(60_000)}\n`;
    await run.start(["b.md", `> Q\n\n${part.repeat(2)}`]);
    expect((await run.tryChange([1, 2], { set: "comment" })).body.error.details.examples[0].reason).toContain(
      "too long",
    );
  });

  it("keeps no file names after an import", async () => {
    const { app, run } = await setup();
    await run.start(["private.md", "One."]);
    await run.end();
    expect(app.db.select().from(noteImportFile).all()).toEqual([]);
    await run.start(["private.md", "One."]);
    await run.apply();
    expect(app.db.select().from(noteImportFile).all()).toMatchObject([{ name: "", text: null }]);
  });

  it("reads around what it cannot open, and gives the file manager no secrets", async () => {
    const { app, browse } = await setup();
    const folder = importFolder(app);
    fs.mkdirSync(path.join(folder, "closed"), { recursive: true });
    fs.writeFileSync(path.join(folder, "one.md"), "One.");
    fs.writeFileSync(path.join(folder, "dense.md"), "> a\n\n".repeat(10_001));
    const real = fs.opendirSync;
    const closed = jest.spyOn(fs, "opendirSync").mockImplementation((target, ...rest) => {
      if (String(target).endsWith("closed")) throw Object.assign(new Error("no"), { code: "EACCES" });
      return real(target, ...rest);
    });
    const { problem, files } = (await browse("GET", "/note-imports/folder")).body;
    closed.mockRestore();
    expect(problem).toBeNull();
    expect(files).toMatchObject([
      { name: "closed", state: "unreadable" },
      { name: "dense.md", state: "unreadable", reason: expect.stringContaining("10,000") },
      { name: "one.md", state: "new" },
    ]);
    // Each variable holds its own name, so nothing here looks like a real value.
    const passed = ["PATH", "DISPLAY", "XDG_RUNTIME_DIR", "SystemRoot"];
    const kept = ["ESSAYNAUTS_CONTROL_SECRET", "ANTHROPIC_API_KEY", "NODE_OPTIONS"];
    const env = safeEnv(Object.fromEntries([...passed, ...kept].map((name) => [name, name])));
    expect(Object.keys(env)).toEqual(passed);
  });
});

describe("NF-T13 imports made to be slow", () => {
  it("keeps one copy of a long heading, however many Notes stand below it", async () => {
    const { run } = await setup();
    const began = performance.now();
    await run.start(["a.md", `# ${"a".repeat(200_000)}\n${"> x\n\n".repeat(2_000)}`]);
    expect(performance.now() - began).toBeLessThan(5_000);
    expect(run.review.counts.ready + run.review.counts.already + run.review.counts.out).toBe(2_000);
  });

  it("looks at a bounded number of Notes in the folder", async () => {
    const { app, browse } = await setup();
    const folder = importFolder(app);
    fs.mkdirSync(folder, { recursive: true });
    for (let file = 1; file <= 6; file++) {
      fs.writeFileSync(path.join(folder, `${file}.md`), `${file}\n\n${"> a\n\n".repeat(9_998)}`);
    }
    const { files } = (await browse("GET", "/note-imports/folder")).body;
    expect(files.slice(0, 5).every(({ state }: { state: string }) => state === "new")).toBe(true);
    expect(files.at(-1)).toMatchObject({ name: "6.md", reason: expect.stringContaining("Move") });
  });

  it("adds many new works without holding up other saves for long", async () => {
    const { run } = await setup();
    const notes = Array.from({ length: 40 }, (_, note) => {
      const names = Array.from({ length: 50 }, (_, index) => `- Work ${note} ${index}`).join("\n");
      return `## Note ${note}\nalso:\n${names}\n\nWords ${note}.`;
    });
    await run.start(["a.md", notes.join("\n\n")]);
    while (run.review.questions) await answerNew(run);
    let slowest = 0;
    do {
      const began = performance.now();
      await run.applyOnce();
      slowest = Math.max(slowest, performance.now() - began);
    } while (run.review.state === "applying");
    expect(run.review.outcome).toMatchObject({ added: 40, worksAdded: 2_000 });
    expect(slowest).toBeLessThan(2_000);
  });
});

describe("findings of the final review", () => {
  it("reads a file the same way again after some of it stayed open", async () => {
    const { run } = await setup();
    const file: [string, string] = ["a.md", "# A\nOne\n\n> Q\nbook: Lost"];
    await run.start(file);
    await run.settings({ headings: false, quotes: true });
    await run.apply();
    expect(run.review.outcome).toMatchObject({ added: 1, unanswered: 1 });
    expect(await run.start(file)).toMatchObject({
      headings: false,
      counts: { ready: 0, already: 1, choice: 1 },
    });
    await run.end();
  });

  it("does not take another letter for an accent", async () => {
    const { run } = await setup({ title: "ハス" }, { title: "Les Misérables" });
    await run.start(["a.md", "book: バス\n\nOne"], ["b.md", "book: les miserables\n\nTwo"]);
    expect(run.review.counts).toMatchObject({ ready: 1, choice: 1 });
  });

  it("does not offer a folder file that holds no Notes", async () => {
    const { app, browse } = await setup();
    const folder = importFolder(app);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "ideas.md"), "# Ideas");
    expect((await browse("GET", "/note-imports/folder")).body.files).toMatchObject([
      { state: "unreadable", reason: expect.stringContaining("no Notes") },
    ]);
  });
});

describe("findings of the second reviews", () => {
  it("settles a work for every Note that uses it when it is chosen again", async () => {
    const { run, ids, browse } = await setup(EMMA);
    await run.start(["a.md", "# A\nOne.\n\n# B\nTwo."]);
    await run.change([0, 1], { set: "work", to: { book: ids[0] } });
    await browse("POST", `/books/${ids[0]}/hide`);
    await run.applyOnce();
    expect(run.review.counts).toMatchObject({ choice: 2 });
    await run.change([0], { set: "work", to: { book: ids[0] } });
    expect(run.review.counts).toMatchObject({ ready: 2, choice: 0 });
  });

  it("imports a few words from another file, and skips them in the same one", async () => {
    const { run } = await setup(EMMA);
    await run.start(["monday.txt", "Loved it."], ["m.md", "book: Emma\n\nLoved it."]);
    await run.apply();
    await run.start(["friday.txt", "Loved it."], ["f.md", "book: Emma\n\nLoved it."]);
    expect(run.review.counts).toMatchObject({ ready: 1, already: 1 });
    await run.tryStart("?replace=yes", ["monday.txt", "Loved it."]);
  });

  it("counts newer versions apart from other Notes left out", async () => {
    const { run } = await setup();
    await run.start(["a.md", `# A\n${long(1)}`]);
    await run.apply();
    expect(await run.start(["a.md", `# A\n${long(1)} More.`])).toMatchObject({
      newer: 1,
      counts: { out: 1 },
    });
    await run.end();
  });

  it("counts only the Notes that become comments, and refuses to drop tags", async () => {
    const { run } = await setup();
    await run.start(["a.md", "> Q\n\nMine.\n\n# H\nMore."]);
    await run.change([2], { set: "kind", to: "anecdote" });
    expect((await run.tryChange([1, 2], { set: "comment" })).body.error.details.others).toBe(1);
    const names = (start: string) => Array.from({ length: 30 }, (_, index) => `${start}${index}`);
    await run.change([0], { set: "tags", add: names("a"), remove: [] });
    await run.change([1], { set: "tags", add: names("b"), remove: [] });
    expect((await run.tryChange([1], { set: "comment" })).body.error.code).toBe("cannot_change");
  });
});

describe("NF-16 notes with blank lines between passages", () => {
  const PASSAGES = { headings: true, quotes: true, blanks: true, copied: true, titled: true };
  const BOOK = `Emma\njane austen\n\n${long(1)}\n\n${long(2)}\n\n# Later\n\n${long(3)}\n`;

  it("offers the split, reads the file that way and does so again next time", async () => {
    const { run, ids } = await setup(EMMA);
    await run.start(["a.txt", `${BOOK}\n${"More words. ".repeat(200)}`]);
    expect(await run.settings({ headings: true, quotes: true })).toMatchObject({
      passages: true,
      blanks: false,
      counts: { ready: 2 },
    });
    expect(await run.settings(PASSAGES)).toMatchObject({
      ...PASSAGES,
      passages: false,
      counts: { ready: 4 },
    });
    expect((await run.rows()).rows).toMatchObject([
      { kind: "quote", text: long(1), place: "" },
      { text: long(2) },
      { text: long(3), place: "Later" },
      { place: "Later" },
    ]);
    expect(await run.works()).toMatchObject([{ match: "exact", book: { id: ids[0] }, notes: 4 }]);
    await run.apply();
    expect(await run.start(["b.txt", `${BOOK}\n\nOne that is new.`])).toMatchObject({
      ...PASSAGES,
      counts: { ready: 1, already: 3 },
    });
  });

  it("joins neighbors in the order of the file, and undoes it", async () => {
    const { run, notes } = await setup();
    await run.start(["a.md", "# A\nOne\n# B\nand two\n# C\nThree\n# D\nFour"], ["b.md", "Five"]);
    await run.change([1], { set: "tags", add: ["t"], remove: [] });
    await run.change([0, 1, 2], { set: "join" });
    expect(run.review.counts.ready).toBe(3);
    expect((await run.rows()).rows[0]).toMatchObject({
      text: "A\n\nOne\n\nB\n\nand two\n\nC\n\nThree",
      tags: ["t"],
    });
    await run.undo();
    expect(run.review.counts.ready).toBe(5);
    await run.change([0, 1], { set: "join" });
    await run.change([0], { set: "reset" });
    expect(run.review.counts.ready).toBe(5);
    expect((await run.tryChange([0, 2], { set: "join" })).body.error.message).toContain("not selected");
    expect((await run.tryChange([3, 4], { set: "join" })).status).toBe(409);
    await run.change([0, 1], { set: "join" });
    await run.change([0, 2], { set: "join" });
    await run.apply();
    expect((await notes()).map(({ text }: { text: string }) => text)).toHaveLength(3);
  });

  it("joins only what one person said on one day", async () => {
    const { run } = await setup();
    await run.start(
      ["a.txt", 'First passage.\n\n"So is the shore."\n-Cy Tester'],
      ["b.md", "# A\ntype: anecdote\ndate: 2020-01-01\nOne\n# B\ntype: anecdote\ndate: 2021-01-01\nTwo"],
      ["c.md", "# A\ntype: anecdote\nOne\n# B\ntype: anecdote\ndate: 2021-01-01\nThree"],
    );
    await run.settings({ ...PASSAGES, titled: false });
    const { rows } = await run.rows();
    expect(rows[1]).toMatchObject({ speaker: "Cy Tester" });
    expect((await run.tryChange([0, 1], { set: "join" })).body.error.message).toContain("speaker");
    expect((await run.tryChange([2, 3], { set: "join" })).body.error.message).toContain("date");
    await run.change([4, 5], { set: "join" });
    expect((await run.rows()).rows).toHaveLength(5);
  });

  it("leaves out what is here already but was read another way", async () => {
    const { run } = await setup();
    const thought = `${long(1)}\n\n${long(2)}`;
    await run.start(["a.md", `${thought}\n\n# Kept\n${long(5)}`]);
    await run.apply();
    await run.start(["b.txt", `${long(3)}\n\n${long(4)}`]);
    await run.settings({ ...PASSAGES, titled: false });
    await run.apply();
    // The first file as it was, and changed, next to one that was read the new way.
    for (const more of ["", "\n\n# New\nA new thought."]) {
      await run.start(
        ["a.md", `${thought}\n\n# Kept\n${long(5)}${more}`],
        ["c.txt", `${long(6)}\n\n${long(7)}`],
      );
      await run.settings({ ...PASSAGES, titled: false });
      expect(run.review.counts).toMatchObject({ ready: more ? 3 : 2 });
      expect((await run.rows("out")).rows[0]).toMatchObject({
        reason: "It may be part of something you imported before.",
      });
      await run.end();
    }
  });

  it("holds back only the Notes that came in before", async () => {
    const { run } = await setup();
    await run.start(["z.txt", "Nothing much."]);
    await run.settings({ ...PASSAGES, titled: false });
    await run.apply();
    await run.start(["a.txt", long(1)]);
    await run.apply();
    await run.start(["y.txt", "Nothing more."]);
    await run.settings({ ...PASSAGES, blanks: false, titled: false });
    await run.apply();
    await run.start(["b.md", `${long(1)}\n\n${long(2)}\n\n# X\n${long(3)}\n\n# Y\n${long(4)}`]);
    expect(await run.settings({ ...PASSAGES, blanks: false, titled: false })).toMatchObject({
      counts: { out: 1, ready: 2 },
      newer: 0,
    });
  });

  it.each([
    [
      "starts with empty lines",
      `\n\n\n---\ntitle: T\n---\n${long(1)}\n\n${long(2)}`,
      `\n\n# X\n${long(3)}`,
      2,
      1,
    ],
    ["grew at its end", `${long(1)}\n\n${long(2)}`, `\n\n${long(3)}`, 3, 0],
  ])("holds back the parts of a file that %s", async (_name, text, more, out, ready) => {
    const { run } = await setup();
    await run.start(["a.md", text]);
    await run.apply();
    await run.start(["a.md", text + more]);
    expect(await run.settings({ ...PASSAGES, titled: false })).toMatchObject({ counts: { out, ready } });
    await run.end();
  });

  it("reads a file the usual way when the last way makes too many Notes", async () => {
    const { run } = await setup();
    await run.start(["a.txt", "Nothing much."]);
    await run.settings({ ...PASSAGES, titled: false });
    await run.apply();
    expect(await run.start(["b.txt", "One more.\n\n".repeat(10_001)])).toMatchObject({
      blanks: false,
      counts: { ready: 1 },
    });
  });

  it("goes on with a sentence that a blank line cut", async () => {
    const { run } = await setup();
    await run.start(["a.txt", "We tuck the phones,\n\nby hand, away."]);
    await run.settings({ ...PASSAGES, titled: false });
    await run.change([0, 1], { set: "join" });
    expect((await run.rows()).rows).toMatchObject([{ text: "We tuck the phones, by hand, away." }]);
  });

  it("shows a clean-up first, then makes only what was accepted", async () => {
    const { run, browse } = await setup();
    await run.start(["a.md", "# A\nSo “be it.”24 I's late.\n# B\nNothing here."]);
    const rules = ["marks", "letters"];
    const { id, generation } = run.review;
    const preview = await browse("POST", `/note-imports/${id}/clean-up`, { generation, rows: [0, 1], rules });
    expect(preview.body).toEqual({
      repairs: [
        { rule: "marks", from: "it.”24", to: "it.”", count: 1 },
        { rule: "letters", from: "I's", to: "It's", count: 1 },
      ],
      more: 0,
    });
    expect((await run.rows()).rows[0].text).toContain("24");
    await run.change([0, 1], {
      set: "clean",
      rules,
      only: ["it.”24→it.”"],
    });
    expect((await run.rows()).rows).toMatchObject([
      { text: "A\n\nSo “be it.” I's late.", edited: true },
      { edited: false },
    ]);
    expect(
      (await run.tryChange([1], { set: "clean", rules, only: ["never shown→at all"] })).body.error.code,
    ).toBe("nothing_to_clean");
    await run.undo();
    expect((await run.rows()).rows[0].text).toContain("24");
  });
});

describe("NF-18 NF-19 reading by the look of a file, and what is left to the reader", () => {
  const wide = (index: number) => `${long(index)} `.repeat(5).trim();
  const MORE = [3, 4, 5].map(wide).join("\n");
  const BOOK = `Emma\njane austen\n\n${long(1)}\n\n# from Mara Example\n\n${long(2)}\n\n${MORE}\n`;
  const PLAIN = { auto: false, headings: true, quotes: true };

  it("decides for each file, shows what it chose and lets the reader choose instead", async () => {
    const { run } = await setup(EMMA);
    await run.start(["a.txt", BOOK], ["b.txt", `${long(6)}\n\n${long(7)}`]);
    expect(run.review).toMatchObject({
      auto: true,
      blanks: true,
      copied: true,
      titled: true,
      counts: { ready: 4 },
    });
    expect((await run.rows()).rows.map(({ kind }: { kind: string }) => kind)).toEqual([
      "quote",
      "quote",
      "quote",
      "thought",
    ]);
    expect(await run.settings(PLAIN)).toMatchObject({ auto: false, blanks: false });
    expect(await run.settings({ ...PLAIN, auto: true })).toMatchObject({ auto: true, blanks: true });
  });

  it("does not offer a file again after it grew into another shape", async () => {
    const { run } = await setup();
    await run.start(["a.txt", `${long(1)}\n\n${long(2)}`]);
    await run.apply();
    await run.start(["a.txt", `Emma\nJane Austen\n\n${long(1)}\n\n${long(2)}\n\n${long(3)}`]);
    expect(run.review.counts).toMatchObject({ ready: 0, choice: 0 });
  });

  it("makes one Quote of each paragraph only where the reader asks", async () => {
    const { run, browse, notes } = await setup(EMMA);
    await run.start(["a.txt", BOOK]);
    const looks = async () => (await browse("GET", `/note-imports/${run.review.id}/looks`)).body;
    expect((await looks()).paragraphs).toEqual([
      {
        position: 2,
        starts: [3, 4, 5].map((n) => expect.stringContaining(`number ${n}`)),
        count: 3,
        split: false,
      },
    ]);
    expect((await run.tryChange([0], { set: "split", to: true })).body.error.message).toContain(
      "one paragraph",
    );
    await run.change([2], { set: "split", to: true });
    expect(run.review).toMatchObject({ extra: 2, counts: { ready: 3 } });
    expect((await run.rows()).rows[2]).toMatchObject({ makes: 3 });
    const { draft } = await run.row(2);
    await run.edit(2, { ...draft, commentary: "Mine", tags: ["t"] });
    expect((await looks()).paragraphs[0].split).toBe(true);
    const done = await run.apply();
    expect(done.outcome).toMatchObject({ added: 5 });
    const added = (await browse("GET", `/note-imports/${run.review.id}/added`)).body;
    expect(added.total).toBe(5);
    const all = await notes();
    expect(all.map(({ text }: { text: string }) => text).sort()).toEqual([
      long(1),
      long(2),
      ...[3, 4, 5].map(wide),
    ]);
    await run.start(["a.txt", BOOK]);
    expect(run.review.counts).toMatchObject({ ready: 0, already: 3 });
    await run.end();
  });

  it("gives each paragraph what the Quote has, in small steps, and keeps nothing of the file", async () => {
    const { app, run, browse } = await setup(EMMA);
    await run.start(["a.txt", BOOK]);
    const { draft } = await run.row(2);
    await run.edit(2, { ...draft, commentary: "Mine", tags: ["t"], speaker: "Mara Example", page: "9" });
    await run.change([2], { set: "split", to: true });
    await run.apply();
    const added = (await browse("GET", `/note-imports/${run.review.id}/added`)).body.notes;
    const all = await Promise.all(
      added.map(async ({ id }: { id: string }) => (await browse("GET", `/notes/${id}`)).body),
    );
    const three = all.filter(({ page }) => page === "9");
    expect(three.map(({ commentary }) => commentary)).toEqual(["Mine", "", ""]);
    for (const one of three) {
      expect(one).toMatchObject({ kind: "quote", chapter: "from Mara Example", attribution: "Mara Example" });
      expect(one.tags).toHaveLength(1);
      expect(one.source).toMatchObject({ title: "Emma" });
    }
    const rows = app.library.sqlite
      .prepare("SELECT read, draft, original, before FROM note_import_row")
      .all();
    expect(rows).toEqual(Array(5).fill({ read: null, draft: null, original: null, before: null }));
  });

  it("adds divided Quotes a few at a time, and no more than one import holds", async () => {
    const { run } = await setup();
    const many = (count: number, parts: number) =>
      Array.from({ length: count }, (_, row) =>
        Array.from({ length: parts }, (_, part) => `> Line ${row} ${part} is done.`).join("\n"),
      ).join("\n\n");
    await run.start(["a.md", many(10, 30)]);
    await run.change(
      Array.from({ length: 10 }, (_, row) => row),
      { set: "split", to: true },
    );
    expect(run.review.extra).toBe(290);
    expect(await run.applyOnce()).toMatchObject({ state: "applying", added: 60, extra: 232 });
    expect((await run.apply()).outcome).toMatchObject({ added: 300 });
    await run.start(["b.md", many(60, 180)]);
    const all = Array.from({ length: 60 }, (_, row) => row);
    expect((await run.tryChange(all, { set: "split", to: true })).body.error.code).toBe("too_many_notes");
    expect((await run.rows()).rows[0]).toMatchObject({ makes: 1 });
    // Divided while they are left out, they count once they come back.
    await run.change(all, { set: "out", to: true });
    await run.change(all, { set: "split", to: true });
    expect((await run.tryChange(all, { set: "out", to: false })).body.error.code).toBe("too_many_notes");
    await run.change(all.slice(0, 50), { set: "out", to: false });
    await run.end();
  });

  it("keeps the fingerprint while a part of the Quote stays", async () => {
    const { run, browse } = await setup(EMMA);
    await run.start(["a.txt", BOOK]);
    await run.change([2], { set: "split", to: true });
    await run.apply();
    const added = (await browse("GET", `/note-imports/${run.review.id}/added`)).body.notes;
    const later = added.find(({ title }: { title: string }) => title.includes("number 4"));
    await browse("PATCH", `/notes/${later.id}`, { baseRevision: 1, text: "Mine now." });
    expect((await run.trash()).outcome).toMatchObject({ trashed: 4, kept: 1 });
    expect(await run.start(["a.txt", BOOK])).toMatchObject({ counts: { ready: 2, already: 1 } });
  });

  it("knows a divided Quote whose last paragraph was mended", async () => {
    const { run } = await setup(EMMA);
    const words = [
      "harbor boats quiet evening lantern sailors",
      "winter orchard apples ladder basket frost",
    ].map((some) => `The ${some} were all that anybody here ever spoke about.`);
    const file = (last: string) =>
      `Emma\nJane Austen\n\n# One\n\n${words.join("\n")}\nLetters arrive ${last}, and nobody opens them before supper is over.\n\n# Two\n\n${long(1)}`;
    await run.start(["a.txt", file("wekly")]);
    await run.change([0], { set: "split", to: true });
    await run.apply();
    await run.start(["a.txt", file("weekly")]);
    expect(run.review.counts).toMatchObject({ ready: 0, out: 1, already: 1 });
  });

  it("offers a divided Quote again when none of it stays", async () => {
    const { run, browse } = await setup(EMMA);
    await run.start(["a.txt", BOOK]);
    await run.change([2], { set: "split", to: true });
    await run.apply();
    const added = (await browse("GET", `/note-imports/${run.review.id}/added`)).body.notes;
    const first = added.find(({ title }: { title: string }) => title.includes("number 3"));
    await browse("POST", `/notes/${first.id}/trash`);
    await run.trash();
    expect(await run.start(["a.txt", BOOK])).toMatchObject({ counts: { ready: 3 } });
  });

  it("joins onto a divided Quote as one, and offers a new line between old Quotes", async () => {
    const { run } = await setup(EMMA);
    await run.start(["a.txt", BOOK]);
    await run.change([2], { set: "split", to: true });
    await run.change([1, 2], { set: "join" });
    expect((await run.rows()).rows[1]).toMatchObject({ makes: 1 });
    await run.end();
    await run.start(["b.md", `> ${long(8)}\n\n> ${long(9)}`]);
    await run.apply();
    await run.start(["b.md", `> ${long(8)}\n\nLoved this\n\n> ${long(9)}`]);
    expect(run.review.counts).toMatchObject({ ready: 1, already: 2 });
  });

  it("moves every Quote of a divided one to Trash when the import is undone", async () => {
    const { run, notes } = await setup(EMMA);
    await run.start(["a.txt", BOOK]);
    await run.change([2], { set: "split", to: true });
    await run.apply();
    expect((await run.trash()).outcome).toMatchObject({ trashed: 5, kept: 0 });
    expect(await notes()).toHaveLength(0);
    expect(await run.start(["a.txt", BOOK])).toMatchObject({ counts: { ready: 3 } });
  });

  it("asks whose words stand below a person's name", async () => {
    const { run, browse } = await setup(EMMA);
    await run.start(["a.txt", BOOK]);
    const looks = async () => (await browse("GET", `/note-imports/${run.review.id}/looks`)).body.speakers;
    const one = { chapter: "from Mara Example", name: "Mara Example", author: "Jane Austen", rows: [1, 2] };
    expect(await looks()).toEqual([{ ...one, said: "" }]);
    await run.change([1, 2], { set: "speaker", to: "Mara Example" });
    expect(await looks()).toEqual([{ ...one, said: "Mara Example" }]);
    await run.change([1], { set: "speaker", to: "" });
    expect(await looks()).toEqual([{ ...one, said: null }]);
  });
});
