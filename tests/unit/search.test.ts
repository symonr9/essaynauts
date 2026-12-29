import { createHash } from "node:crypto";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { Embedder, type ModelFile } from "@/features/search/server/embedder";
import { finderOf } from "@/features/search/server/finder";
import { Store } from "@/features/search/server/store";
import { likeness, passagesOf, scoreOf, termsOf, WEIGHTS } from "@/features/search/shared/ranking";
import type { BesideReply, Found, SearchInput, SearchReply } from "@/features/search/shared/search";
import { explain, grouped } from "@/features/search/shared/search";
import cases from "../fixtures/search/cases.json";
import { RecordedEmbedder } from "./support/embedder";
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
const search = (input: SearchInput): Promise<SearchReply> => ok("POST", "/search", input);
const texts = async (input: SearchInput) => (await search(input)).results.map((found) => found.text);
const quote = (text: string, more: object = {}) => ok("POST", "/notes", { kind: "quote", text, ...more });
const thought = (text: string, more: object = {}) => ok("POST", "/notes", { kind: "thought", text, ...more });
const indexFile = () => path.join(app.root, "search", "index.sqlite");

describe("SEARCH-01 finding words", () => {
  it("finds every kind of record, and shows a Quote once with its thoughts and highlights", async () => {
    const book = await ok("POST", "/books", {
      title: "The Orchard Gate",
      author: "A. Vale",
      description: "A lantern maker leaves the valley.",
    });
    const passage = await quote("The lantern burned all night at the gate.", {
      bookId: book.id,
      commentary: "A lantern again, always beside a door.",
    });
    await ok("POST", `/notes/${passage.id}/highlights`, {
      revision: passage.revision,
      start: 0,
      end: 41,
      comment: "",
    });
    await thought("Lanterns stand for being waited for.");
    await ok("POST", "/essays", { title: "On lanterns" });
    const { results, byMeaning } = await search({ text: "lantern" });
    expect(byMeaning).toBe(false);
    expect(results.map((found) => found.root.kind).sort()).toEqual(["book", "essay", "note", "note"]);
    const shown = results.find((found) => found.root.id === passage.id)!;
    expect(shown).toMatchObject({ label: "Highlight", source: "A. Vale, The Orchard Gate", more: 2 });
    expect(explain(shown.why)).toBe("It contains “lantern” and you highlighted it.");
    // The author leads to the Quote although the words are not in it.
    expect(await texts({ text: "Vale", place: "quote" })).toEqual([
      "The lantern burned all night at the gate.",
    ]);
  });

  it("SEARCH-03 groups results by whose words they are and names words that nothing holds", async () => {
    const book = await ok("POST", "/books", { title: "The Lantern", author: "A. Vale" });
    await quote("A lantern burned.", { bookId: book.id });
    await quote("Here is a door.", { commentary: "Like the lantern." });
    await thought("Lantern light is patient.");
    await ok("POST", "/essays", { title: "On the lantern" });
    const { results, unmatched } = await search({ text: "What about a lantern and photosynthesis?" });
    expect(unmatched).toEqual(["photosynthesis"]);
    const groups = grouped(results);
    expect(groups.map(({ label, results }) => [label, results.length]).sort()).toEqual([
      ["From your essays", 1],
      ["From your library", 2],
      ["What you thought", 2],
    ]);
    expect(groups[0]!.results[0]).toBe(results[0]);
    expect((await search({ text: "vale", style: "exact" })).unmatched).toEqual([]);
  });

  it("SIDE-07 searches beside an essay, without it, and says which results can be cited", async () => {
    const cited = await quote("Here is a door.", { commentary: "Like the lantern." });
    const own = await thought("Lantern light is patient.");
    const essay = await ok("POST", "/essays", { title: "On the lantern" });
    const { results, quotes } = (await ok("POST", "/search/beside", {
      text: "lantern",
      essay: essay.id,
    })) as BesideReply;
    expect(results.map(({ root }) => root.id).sort()).toEqual([cited.id, own.id].sort());
    expect(Object.values(quotes)).toMatchObject([{ noteId: cited.id, text: "Here is a door." }]);
    expect(results.find(({ id }) => id in quotes)).toMatchObject({ isThought: true });
  });

  it("follows edits, Trash and deletion, and leaves no removed words in its file", async () => {
    const note = await thought("The zanzibar clock struck twice.");
    expect(await texts({ text: "zanzibar" })).toHaveLength(1);
    const changed = await ok("PATCH", `/notes/${note.id}`, {
      baseRevision: 1,
      text: "The hall clock struck.",
    });
    expect(changed.revision).toBe(2);
    expect(await texts({ text: "zanzibar" })).toEqual([]);
    expect(await texts({ text: "hall clock" })).toEqual(["The hall clock struck."]);
    await ok("POST", `/notes/${note.id}/trash`);
    expect(await texts({ text: "hall clock" })).toEqual([]);
    const held = [indexFile(), `${indexFile()}-wal`]
      .filter((file) => fs.existsSync(file))
      .map((file) => fs.readFileSync(file, "latin1"))
      .join("");
    expect(held).not.toContain("zanzibar");
    expect(held).not.toContain("struck");
    await ok("POST", `/notes/${note.id}/restore`);
    expect(await texts({ text: "hall clock" })).toHaveLength(1);
  });

  it("keeps to the chosen place, book and way of looking", async () => {
    const [one, two] = await Promise.all(
      ["Harbor", "Mountain"].map((title) => ok("POST", "/books", { title, author: "B. Reed" })),
    );
    await quote("Silence is a kind of answer.", { bookId: one.id });
    await quote("Silence fell on the ridge.", { bookId: two.id });
    await thought("Silence in both books is chosen.");
    expect(await texts({ text: "silence", book: one.id })).toEqual(["Silence is a kind of answer."]);
    await ok("POST", "/notes", { kind: "anecdote", text: "Silence met me on the stairs." });
    expect(await texts({ text: "silence", place: "thought" })).toEqual(["Silence in both books is chosen."]);
    expect(await texts({ text: "silence", place: "anecdote" })).toEqual(["Silence met me on the stairs."]);
    expect(await texts({ text: "silence", place: "link" })).toEqual([]);
    expect(await texts({ text: "silence", place: "quote" })).toHaveLength(2);
    expect(await texts({ text: "silence answer", style: "exact" })).toEqual(["Silence is a kind of answer."]);
    await ok("POST", "/notes", { kind: "thought", text: `"silence" OR 1=1 NEAR(answer) *` });
    // Signs that mean something to the index are only words here.
    expect(await texts({ text: `" OR text:* ) NEAR(` })).toEqual([`"silence" OR 1=1 NEAR(answer) *`]);
    expect((await browse("POST", "/search", { text: "  " })).status).toBe(400);
    expect((await browse("POST", "/search", { text: "a", owner: "someone" })).status).toBe(400);
  });

  it("follows a book that is linked to an essay or renamed", async () => {
    const { id: book } = await ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale" });
    const { id: essay } = await ok("POST", "/essays", { title: "On leaving" });
    const kinds = async (text: string) =>
      (await search({ text, style: "exact" })).results.map(({ root }) => root.kind).sort();
    expect(await kinds("orchard")).toEqual(["book"]);
    app.library.sqlite
      .prepare("INSERT INTO essay_book (essay_id, book_id, added_at) VALUES (?, ?, '2026-01-01')")
      .run(essay, book);
    await thought("Something else, so the index looks again.");
    expect(await kinds("orchard")).toEqual(["book", "essay"]);
    await ok("PATCH", `/books/${book}`, { baseRevision: 1, title: "The River Gate" });
    expect(await kinds("river")).toEqual(["book", "essay"]);
  });

  it.each([
    ["정원에는 인내가 필요하다", "인내가"],
    ["がまん は ちから", "がまん"],
    ["किताब पढ़ना", "किताब"],
    ["Émile était prêt", "emile pret"],
    ["cafe\u0301 noir", "café"],
  ])("finds %s by its own words", async (text, words) => {
    await thought(text);
    expect(await texts({ text: words, style: "exact" })).toEqual([text]);
  });

  it("waits for a catch-up that has begun, so no search sees half a library", async () => {
    for (let at = 0; at < 60; at++) await thought(`Note ${at}. ${"Long words about a harbor. ".repeat(60)}`);
    await thought("The very last lantern.");
    const finder = finderOf(app);
    const first = finder.sync();
    await new Promise((resolve) => setImmediate(resolve));
    expect(await texts({ text: "lantern" })).toEqual(["The very last lantern."]);
    expect(await texts({ text: "harbor" })).toHaveLength(20);
    await first;
  });

  it("ends a catch-up although the reader never stops writing", async () => {
    for (let at = 0; at < 30; at++) await thought(`Note ${at}. ${"A harbor in winter. ".repeat(80)}`);
    const finder = finderOf(app);
    let isDone = false;
    const syncing = finder.sync().then(() => (isDone = true));
    for (let at = 0; at < 400 && !isDone; at++) {
      await thought(`Meanwhile ${at}.`);
      // Real requests come between turns of the event loop.
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(isDone).toBe(true);
    await syncing;
  });

  it("follows a Quote's new source in its highlights", async () => {
    const { id } = await quote("Bread and salt.", { attribution: "Smith" });
    await ok("POST", `/notes/${id}/highlights`, { revision: 1, start: 0, end: 5, comment: "" });
    expect((await search({ text: "smith", style: "exact" })).results[0]!.more).toBe(1);
    await ok("PATCH", `/notes/${id}`, { baseRevision: 1, attribution: "Jones" });
    expect(await texts({ text: "smith", style: "exact" })).toEqual([]);
    expect((await search({ text: "jones", style: "exact" })).results[0]!.more).toBe(1);
  });

  it("says when a passage that a page kept no longer reads the same", async () => {
    const { id } = await thought("Bread is patience.");
    const { results } = await search({ text: "bread" });
    const passages = results.map(({ id, text, quote }) => ({ id, text, quote }));
    const current = async () => (await ok("POST", "/search/kept", { passages })).current;
    expect(await current()).toBe(true);
    await ok("POST", `/notes/${id}/trash`);
    expect(await current()).toBe(false);
  });

  it("makes a damaged index again from the library", async () => {
    await thought("A kept thought.");
    expect(await texts({ text: "kept" })).toHaveLength(1);
    app.close();
    for (const end of ["-wal", "-shm"]) fs.rmSync(`${indexFile()}${end}`, { force: true });
    fs.writeFileSync(indexFile(), "not a database at all, only words");
    app = openTestApp(app.root);
    browse = browserFor(app);
    expect(await texts({ text: "kept" })).toEqual(["A kept thought."]);
  });
});

describe("SEARCH-02 finding meaning", () => {
  /** Save the evaluation passages and read them with the recorded numbers. */
  async function prepared() {
    const embedder = new RecordedEmbedder(app);
    const finder = finderOf(app, embedder);
    const ids = new Map<string, string>();
    for (const [name, text] of Object.entries(cases.passages)) ids.set((await thought(text)).id, name);
    await finder.sync();
    await finder.readPassages();
    expect(finder.status().waiting).toBe(0);
    return { embedder, finder, ids };
  }

  it("finds exact words first, most paraphrases, and little for what the library does not hold", async () => {
    const { ids } = await prepared();
    const names = async (text: string) =>
      (await search({ text })).results.map((found: Found) => ids.get(found.root.id)!);
    let [exact, paraphrased, found, stray] = [0, 0, 0, 0];
    for (const { kind, text, want } of cases.queries) {
      const got = await names(text);
      if (kind === "exact") exact += Number(want.includes(got[0]!));
      else if (kind === "none") stray += got.length;
      else {
        paraphrased++;
        found += Number(got.slice(0, 5).some((name) => want.includes(name)));
      }
    }
    // Recorded figures, not goals. A change that lowers one needs a reason.
    expect({ exact, paraphrased, found, stray }).toMatchInlineSnapshot(`
      {
        "exact": 8,
        "found": 14,
        "paraphrased": 22,
        "stray": 1,
      }
    `);
  });

  it("reads only what changed, and says how much waits", async () => {
    const { embedder, finder } = await prepared();
    const [first] = (await search({ text: "candlesticks" })).results;
    const before = embedder.asked.length;
    await ok("PATCH", `/notes/${first!.root.id}`, { baseRevision: 1, commentary: "A new thought." });
    await finder.sync();
    expect(finder.status().waiting).toBe(1);
    embedder.ready = false;
    expect((await search({ text: "candlesticks" })).byMeaning).toBe(false);
    expect(embedder.asked).toHaveLength(before);
  });

  it("goes on past a passage the model cannot read, after a few tries", async () => {
    const embedder = new RecordedEmbedder(app, { "Bread.": [1, 2] });
    const finder = finderOf(app, embedder);
    await thought("Bread.");
    await thought("No numbers were recorded for this one.");
    await finder.sync();
    await finder.readPassages();
    expect(finder.status().waiting).toBeGreaterThan(0);
    for (let more = 0; more < 3; more++) await finder.readPassages();
    expect(finder.status().waiting).toBe(0);
  });

  it("shows what is near a saved passage without its own parts", async () => {
    const { finder, ids } = await prepared();
    const id = [...ids].find(([, name]) => name === "grief-3")![0];
    const near = (await finder.near("note", id)).map((hit) => ids.get(hit.found.root.id));
    expect(near).not.toContain("grief-3");
    expect(near.length).toBeGreaterThan(0);
  });

  it("forgets every number when the model is removed", async () => {
    const { finder } = await prepared();
    await finder.removeModel();
    const { passages, waiting } = finder.status();
    expect(waiting).toBe(passages);
  });

  it("leaves no numbers in its files when the model is removed while passages are read", async () => {
    const embedder = new RecordedEmbedder(app);
    const finder = finderOf(app, embedder);
    await thought("The first bell.");
    await thought("The second bell.");
    await finder.sync();
    const numbers = Int8Array.from({ length: 384 }, (_, at) => (at % 200) - 100);
    let fail = (): void => {};
    let begun = 0;
    jest.spyOn(embedder, "embed").mockImplementation(() => {
      begun++;
      if (begun === 1) return Promise.resolve(numbers);
      return new Promise((_, reject) => (fail = () => reject(new Error("The model is gone."))));
    });
    const reading = finder.readPassages();
    while (begun < 2) await new Promise((resolve) => setImmediate(resolve));
    await finder.removeModel();
    fail();
    await reading;
    const { passages, waiting } = finder.status();
    expect([passages, waiting]).toEqual([2, 2]);
  });

  it("leaves no numbers of a deleted passage or a removed model in its files", async () => {
    const chosen = Array.from({ length: 384 }, (_, at) => ((at * 7) % 251) - 125);
    const finder = finderOf(app, new RecordedEmbedder(app, { "A bell.": chosen, "A door.": chosen }));
    const isHeld = () =>
      [indexFile(), `${indexFile()}-wal`]
        .filter((file) => fs.existsSync(file))
        .some((file) => fs.readFileSync(file).includes(Buffer.from(Int8Array.from(chosen).buffer)));
    const first = await thought("A bell.");
    await finder.sync();
    await finder.readPassages();
    expect(isHeld()).toBe(true);
    await ok("POST", `/notes/${first.id}/trash`);
    await finder.sync();
    expect(isHeld()).toBe(false);
    await thought("A door.");
    await finder.sync();
    await finder.readPassages();
    expect(isHeld()).toBe(true);
    await finder.removeModel();
    expect(isHeld()).toBe(false);
  });
});

describe("SEARCH-04 comparing numbers in the index", () => {
  const SIZE = 384;
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const numbers = () => Int8Array.from({ length: SIZE }, () => Math.round(random() * 254 - 127));
  const emptyFolder = () => fs.mkdtempSync(path.join(app.root, "vectors-"));
  /** Passages with these numbers, or with none, in an index of their own. */
  function indexOf(vectors: (Int8Array | null)[]) {
    const store = new Store(emptyFolder());
    const passages = vectors.map((_, at) => `Passage ${at}`);
    store.apply([{ kind: "note", id: "one", stamp: "1", passages, about: "" }], []);
    const { units } = store.all();
    store.setVectors(
      units.flatMap(({ id, hash }, at) => (vectors[at] ? [{ id, hash, vector: vectors[at] }] : [])),
    );
    return { store, units };
  }

  it("agrees with the plain comparison for every passage", () => {
    const vectors = Array.from({ length: 300 }, numbers);
    const { store, units } = indexOf(vectors);
    for (const query of [numbers(), vectors[5]!, Int8Array.from(vectors[9]!, (value) => -value)]) {
      const alike = store.likenesses(query);
      expect(alike.size).toBe(300);
      for (const [at, { id }] of units.entries()) {
        expect(alike.get(id)).toBeCloseTo(likeness(query, vectors[at]!), 5);
      }
    }
    store.close();
  });

  it("leaves out passages it cannot compare, and takes nothing as close to nothing", () => {
    const query = numbers();
    const { store, units } = indexOf([query, null, new Int8Array(SIZE), Int8Array.from([1, 2])]);
    const alike = store.likenesses(query);
    expect(alike.get(units[0]!.id)).toBeCloseTo(1, 5);
    expect(alike.has(units[1]!.id)).toBe(false);
    expect(alike.get(units[2]!.id) ?? 0).toBe(0);
    expect(alike.has(units[3]!.id)).toBe(false);
    expect([...store.likenesses(new Int8Array(SIZE)).values()].every((one) => one === 0)).toBe(true);
    store.close();
  });

  it("follows new numbers, a changed passage and the removal of the model", () => {
    const [first, second] = [numbers(), numbers()];
    const { store, units } = indexOf([first, null]);
    store.setVectors([{ id: units[1]!.id, hash: units[1]!.hash, vector: second }]);
    expect(store.likenesses(second).get(units[1]!.id)).toBeCloseTo(1, 5);
    // A record that is read again keeps the numbers of what did not change.
    store.apply([{ kind: "note", id: "one", stamp: "2", passages: ["Passage 0", "Other"], about: "" }], []);
    const [kept, other] = store.all().units;
    expect(store.likenesses(first).get(kept!.id)).toBeCloseTo(1, 5);
    expect(store.likenesses(first).has(other!.id)).toBe(false);
    store.dropVectors();
    expect(store.likenesses(first).size).toBe(0);
    store.close();
  });

  it("gives the numbers of one record in the order of its passages", () => {
    const vectors = [numbers(), null, numbers(), numbers()];
    const { store } = indexOf(vectors);
    expect(store.vectorsOf("note", "one", 2)).toEqual([vectors[0], vectors[2]]);
    expect(store.vectorsOf("note", "other", 2)).toEqual([]);
    store.close();
  });

  it("lets no query load more native code", () => {
    const { store } = indexOf([]);
    const { db } = store as unknown as { db: Database.Database };
    expect(() => db.prepare("SELECT load_extension('vec0')").get()).toThrow(/not authorized/);
    store.close();
  });

  it("keeps the extension out of the library", () => {
    expect(() => app.library.sqlite.prepare("SELECT vec_version()").get()).toThrow(/no such function/);
  });

  it("still finds words, and says so, when the extension is missing", async () => {
    const chosen = numbers();
    const made = finderOf(app, new RecordedEmbedder(app, { "A lantern at the gate.": [...chosen] }));
    const { id } = await thought("A lantern at the gate.");
    await made.sync();
    await made.readPassages();
    expect(made.status().waiting).toBe(0);
    // A package whose search folder lacks the one file.
    const folder = emptyFolder();
    fs.writeFileSync(path.join(folder, "worker.mjs"), "");
    process.env.ESSAYNAUTS_SEARCH = folder;
    process.env.ESSAYNAUTS_LOG = "1";
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    try {
      app.close();
      app = openTestApp(app.root);
      browse = browserFor(app);
      const embedder = new RecordedEmbedder(app);
      const finder = finderOf(app, embedder);
      await finder.sync();
      await finder.readPassages();
      const reply = await search({ text: "lantern" });
      expect(reply.results).toHaveLength(1);
      expect(reply.byMeaning).toBe(false);
      expect(reply.status.model.state).toBe("unavailable");
      expect(embedder.asked).toEqual([]);
      expect(await finder.near("note", id)).toEqual([]);
      // A model that was here before can still be removed, and another is not fetched.
      const { bytes, received } = reply.status.model;
      expect(received).toBe(bytes);
      const fetched = jest.spyOn(embedder, "fetchModel");
      embedder.ready = false;
      expect((await ok("POST", "/search/model")).model).toMatchObject({ state: "unavailable", received: 0 });
      expect(fetched).not.toHaveBeenCalled();
      expect((await ok("DELETE", "/search/model")).waiting).toBe(1);
      const failed = log.mock.calls.map(([line]) => String(line)).filter((line) => line.includes("vectors"));
      expect(failed).toHaveLength(1);
      expect(JSON.parse(failed[0]!)).toMatchObject({ event: "search_failed", code: "vectors" });
    } finally {
      log.mockRestore();
      delete process.env.ESSAYNAUTS_LOG;
      delete process.env.ESSAYNAUTS_SEARCH;
    }
  });
});

describe("SIDE-08 the choice to show sources while writing", () => {
  it("is on for everyone at first and keeps an answer, whatever happens to the model", async () => {
    const finder = finderOf(app, new RecordedEmbedder(app));
    expect(await ok("GET", "/settings")).toMatchObject({ autoSources: true });
    expect(await ok("PATCH", "/settings", { autoSources: false })).toMatchObject({ autoSources: false });
    await finder.removeModel();
    app.close();
    app = openTestApp(app.root);
    browse = browserFor(app);
    expect(await ok("GET", "/settings")).toMatchObject({ autoSources: false, sidebarStartsOpen: true });
    expect((await browse("PATCH", "/settings", { autoSources: "no" })).status).toBe(400);
  });
});

describe("SIDE-09 sources while writing", () => {
  const paragraph = "He kept the door open for someone who had wronged him.";
  /** A direction with a chosen likeness to the paragraph. */
  const near = (likeness: number, turn: number) => {
    const numbers = Array.from({ length: 384 }, () => 0);
    numbers[0] = Math.round(likeness * 120);
    numbers[turn] = Math.round(Math.sqrt(1 - likeness ** 2) * 120);
    return numbers;
  };
  const beside = async (essay: string, more: object = {}): Promise<BesideReply> =>
    ok("POST", "/search/beside", { text: paragraph, essay, writing: { cited: [] }, ...more });
  async function writing(chosen: Record<string, number[]>) {
    const embedder = new RecordedEmbedder(app, {
      [paragraph]: near(1, 1),
      "Open doors": near(1, 1),
      ...chosen,
    });
    const finder = finderOf(app, embedder);
    const essay = await ok("POST", "/essays", { title: "Open doors" });
    const ready = async () => {
      await finder.sync();
      await finder.readPassages();
    };
    return { embedder, essay: essay.id as string, ready };
  }

  it("shows only what is close in meaning, never an Anecdote or what rests on one", async () => {
    const { essay, ready } = await writing({
      "Mercy is a lantern.": near(0.64, 2),
      "Grudges are heavy.": near(0.6, 3),
      "The door was painted green.": near(0.5, 4),
      "I once forgave my brother.": near(0.65, 5),
      "From it.": near(0.63, 6),
      "On its own.": near(0.62, 7),
      "So be it.": near(0.1, 8),
    });
    const kept = await quote("Mercy is a lantern.");
    const own = await thought("Grudges are heavy.");
    // It shares a word with the paragraph and is a weak match in meaning.
    await thought("The door was painted green.");
    const secret = await ok("POST", "/notes", { kind: "anecdote", text: "I once forgave my brother." });
    const say = (claim: string, from?: object) =>
      ok("POST", "/reflections", { claim, text: "So be it.", from });
    await say("From it.", { kind: "note", id: secret.id });
    const free = await say("On its own.");
    await ready();
    const { results, quotes } = await beside(essay);
    expect(results.map(({ root }) => root.id)).toEqual([kept.id, free.id, own.id]);
    expect(Object.values(quotes)).toMatchObject([{ noteId: kept.id }]);
    // Asked for by the reader, an Anecdote is found as before.
    const asked = await ok("POST", "/search/beside", { text: paragraph, essay });
    expect(asked.results.map((found: Found) => found.text)).toContain("I once forgave my brother.");
    // What was written about an Anecdote stays private after the Anecdote is gone.
    await ok("POST", `/notes/${secret.id}/trash`);
    const bin = await ok("GET", "/trash/notes");
    expect((await ok("POST", "/trash/notes/empty", { before: bin.at })).removed).toEqual([secret.id]);
    await ready();
    expect((await beside(essay)).results.map(({ root }) => root.id)).toEqual([kept.id, free.id, own.id]);
  });

  it("SEARCH-02 never lets a passage outside the chosen place or book hide one inside it", async () => {
    const { ready } = await writing({
      "The closest one.": near(1, 2),
      "Close enough.": near(0.6, 3),
      Ledger: near(0.1, 4),
      Harbor: near(0.1, 5),
    });
    const [ledger, harbor] = await Promise.all(
      ["Ledger", "Harbor"].map((title) => ok("POST", "/books", { title })),
    );
    await thought("The closest one.", { bookId: ledger.id });
    await quote("Close enough.", { bookId: harbor.id });
    await ready();
    expect(await texts({ text: paragraph })).not.toContain("Close enough.");
    expect(await texts({ text: paragraph, place: "quote" })).toEqual(["Close enough."]);
    expect(await texts({ text: paragraph, book: harbor.id })).toEqual(["Close enough."]);
  });

  it("leaves out Quotes the essay already cites, with their highlights and thoughts, and shows six at most", async () => {
    const names = Array.from({ length: 9 }, (_, at) => `Mercy, page ${at}.`);
    const { essay, ready } = await writing({
      ...Object.fromEntries(names.map((name, at) => [name, near(0.65 - at / 100, at + 2)])),
      "A lantern for thieves.": near(0.65, 40),
      "Mercy, page 0. And more.": near(0.65, 41),
    });
    const ids: string[] = [];
    for (const name of names) ids.push((await quote(name)).id);
    const cited = await quote("Mercy, page 0. And more.", { commentary: "A lantern for thieves." });
    await ok("POST", `/notes/${cited.id}/highlights`, {
      revision: cited.revision,
      start: 0,
      end: 14,
      comment: "",
    });
    await ready();
    const { results } = await beside(essay, { writing: { cited: [cited.id, ids[1]] } });
    expect(results.map(({ root }) => root.id)).toEqual([0, 2, 3, 4, 5, 6].map((at) => ids[at]));
  });

  it("shows nothing when the model is missing or fails, because words alone are not enough", async () => {
    const { embedder, essay, ready } = await writing({ "The door stayed open.": near(0.9, 2) });
    await thought("The door stayed open.");
    await ready();
    expect((await beside(essay)).results).toHaveLength(1);
    jest.spyOn(embedder, "embed").mockRejectedValue(new Error("The model stopped."));
    expect(await beside(essay)).toMatchObject({ results: [], byMeaning: false });
    embedder.ready = false;
    expect((await beside(essay)).results).toEqual([]);
    expect((await ok("POST", "/search/beside", { text: paragraph, essay })).results).toHaveLength(1);
  });
});

describe("RANK-01 the order of results", () => {
  const all = { meaning: true, wording: true, emphasis: true, tags: true, context: true };
  it("gives the example in the search design its stated score", () => {
    const signals = { meaning: 0.8, wording: 0, emphasis: 0.8, tags: 0.5, context: 1 };
    expect(scoreOf(signals, WEIGHTS.balanced, all)).toBeCloseTo(58, 5);
  });
  it("leaves a missing signal out for every result and stays within 0 and 100", () => {
    const full = { meaning: 1, wording: 1, emphasis: 1, tags: 1, context: 1 };
    for (const weights of Object.values(WEIGHTS)) {
      expect(scoreOf(full, weights, { ...all, meaning: false })).toBeCloseTo(100, 5);
      expect(scoreOf({ ...full, meaning: 0 }, weights, { ...all, meaning: false })).toBeCloseTo(100, 5);
    }
  });
  it("never lifts a highlight above a better match only because it is highlighted", async () => {
    const weak = await quote("A copper bell and a wooden bridge.");
    await ok("POST", `/notes/${weak.id}/highlights`, { revision: 1, start: 0, end: 34, comment: "" });
    await thought("Copper wire, tin wire and a silver lamp.");
    expect(await texts({ text: "copper wire silver bridge" })).toEqual([
      "Copper wire, tin wire and a silver lamp.",
      "A copper bell and a wooden bridge.",
    ]);
  });
  it("orders ties the same way every time and cuts the list last", async () => {
    for (let at = 0; at < 25; at++) await thought(`Copper bell ${"x".repeat(at)}`);
    const [one, two] = [await search({ text: "copper" }), await search({ text: "copper" })];
    expect(one.results).toHaveLength(20);
    expect(one.results.map((found) => found.id)).toEqual(two.results.map((found) => found.id));
  });
  it("compares numbers by direction only", () => {
    const one = Int8Array.from([10, 0, 5]);
    expect(likeness(one, Int8Array.from([20, 0, 10]))).toBeCloseTo(1, 5);
    expect(likeness(one, Int8Array.from([0, 0, 0]))).toBe(0);
  });
});

describe("SCALE-04 cutting long texts", () => {
  it("cuts exact pieces of a bounded size and number", () => {
    const sentence = "The rope held while the tide went out, and nobody spoke. ";
    const long = `${sentence.repeat(60)}\n\nShort end.`;
    const pieces = passagesOf(long);
    expect(pieces.length).toBeGreaterThan(2);
    for (const piece of pieces) {
      expect(long).toContain(piece);
      expect(piece.length).toBeLessThanOrEqual(900);
    }
    expect(passagesOf("x".repeat(2_000_000)).length).toBeLessThanOrEqual(400);
    expect(passagesOf(" \n\n ")).toEqual([]);
  });
  it("keeps the words that say something", () => {
    expect(termsOf("What does the Café say about grief?")).toEqual(["cafe", "grief"]);
    // Such words say where to look only in a question.
    expect(termsOf("notes from the underground")).toEqual(["notes", "underground"]);
    expect(termsOf("What have I written?")).toEqual(["what", "have", "i", "written"]);
    expect(termsOf("to be or not to be")).toEqual(["to", "be", "or", "not"]);
  });
});

describe("NET-SEARCH the model download", () => {
  const body = Buffer.from("a small stand-in for the model");
  const file: ModelFile = {
    from: "/model/model.onnx",
    name: "model.onnx",
    bytes: body.length,
    sha256: createHash("sha256").update(body).digest("hex"),
  };
  const calls: string[] = [];
  const online = (answer: (url: string) => Response) => {
    calls.length = 0;
    app.network = {
      ...app.network,
      models: "https://huggingface.co",
      fetch: async (url) => {
        calls.push(String(url));
        return answer(String(url));
      },
    };
  };
  const folder = () => path.join(app.root, "search", "model");
  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

  it("follows the site to its own file server and keeps a file that is whole", async () => {
    online((url) =>
      url.startsWith("https://huggingface.co") ? redirect("https://us.aws.cdn.hf.co/x") : new Response(body),
    );
    const embedder = new Embedder(app, [file]);
    await embedder.fetchModel();
    expect(embedder.status().state).toBe("ready");
    expect(calls).toEqual(["https://huggingface.co/model/model.onnx", "https://us.aws.cdn.hf.co/x"]);
    await embedder.remove();
    expect(embedder.status().state).toBe("none");
  });

  it.each([
    ["another site", () => redirect("https://hf.co.example.com/x")],
    ["an address on this computer", () => redirect("http://127.0.0.1:80/x")],
    ["other contents of the same size", () => new Response(Buffer.alloc(body.length, 1))],
    ["a file that never ends", () => new Response(Buffer.alloc(body.length * 3, 1))],
    ["a page that is missing", () => new Response("no", { status: 404 })],
  ])("refuses %s and keeps nothing", async (_, answer) => {
    online(answer);
    const embedder = new Embedder(app, [file]);
    await expect(embedder.fetchModel()).rejects.toMatchObject({ code: expect.stringMatching(/^model_/) });
    expect(embedder.status()).toMatchObject({ state: "failed", problem: expect.any(String) });
    expect(fs.readdirSync(folder())).toEqual([]);
  });

  it("asks for nothing until the reader begins it", async () => {
    online(() => new Response(body));
    await thought("Something to read.");
    await search({ text: "something" });
    expect(calls).toEqual([]);
  });
});

it("DATA-SEARCH keeps the search files out of a backup", async () => {
  await thought("Only in the library.");
  await search({ text: "only" });
  expect(fs.existsSync(indexFile())).toBe(true);
  const { id } = await ok("POST", "/backup");
  const file = path.join(app.root, "copy.sqlite");
  const { response } = await browse("GET", `/backup/files/${id}`);
  fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  const copy = new Database(file, { readonly: true });
  expect(copy.prepare("SELECT count(*) FROM note").pluck().get()).toBe(1);
  expect(
    copy.prepare("SELECT count(*) FROM sqlite_master WHERE name IN ('unit', 'words')").pluck().get(),
  ).toBe(0);
  copy.close();
});
