import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { OpenedReview, Proposal } from "@/features/note-import/shared/import";
import { faultsOf, type Sorting } from "@/features/note-import/shared/sorting";
import {
  divide,
  headOf,
  isFromMany,
  nameFrom,
  type SavedSources,
  sourceNames,
} from "@/features/note-import/shared/sources";
import { canAnswer } from "@/features/answers/shared/answers";
import { sortSources } from "@/features/note-import/server/sources";
import { auditEvent, importSource, note, owner } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { keyOf, NOTES } from "./support/marked-notes";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

const TIDES = `The Slow Tide - A. Vale
The sea keeps its own hours.
Harbors are a kind of patience.
“A lamp is a small promise.”`;
const LAMPS = `Why do lamps go out?
The Harbor Hour, R. Moss
Moss: Oil runs out before faith does.
A lamp needs a keeper.`;
const LOOSE = `Loose lines
A gate is not a prize.
Bread before talk.`;
const MANY = [TIDES, LAMPS, LOOSE].join("\n\n");

describe("SRC-01 dividing a paste into its sources", () => {
  it("begins a source at each name after an empty line, and keeps every line", () => {
    expect(divide(MANY)).toEqual([TIDES, LAMPS, LOOSE]);
    expect(isFromMany(MANY)).toBe(true);
    const more = MANY.replace("\n\nLoose", "\n\nThis sentence goes on with the lamp.\n\nLoose");
    expect(divide(more)).toHaveLength(3);
    expect(divide(more).join("\n").split("\n").filter(Boolean)).toEqual(more.split("\n").filter(Boolean));
  });

  it("begins a source at a heading, and keeps two headings in a row together", () => {
    const text = `# The Slow Tide - A. Vale\nThe sea.\nThe sand.\n# Lamps\n\n# R. Moss\nOil.\nWick.`;
    expect(divide(text).map(headOf)).toEqual([
      ["# The Slow Tide - A. Vale", "The sea.", "The sand."],
      ["# Lamps", "# R. Moss", "Oil."],
    ]);
  });

  it("takes notes from one work as one", () => {
    for (const one of NOTES) expect(isFromMany(keyOf(one).input.lines.join("\n"))).toBe(false);
    const chapters = ["Rest", "Work", "Bread"].map((name) => `# ${name}\n- One.\n- Two.\n- Three.`);
    expect(isFromMany(chapters.join("\n"))).toBe(false);
  });

  it("takes no chapter or page for a name", () => {
    const parts = ["Chapter 1", "# Part II", "p. 12", "Chapter three: Salt", "Chapter Eleven", "Ch. 4"];
    expect(isFromMany(parts.map((name) => `${name}\nThe sea.\nThe sand.`).join("\n\n"))).toBe(false);
    const one = `${TIDES}\n\nChapter 2\nThe sand.\nThe salt.`;
    expect(divide(`${one}\n\n${LAMPS}`)).toEqual([one, LAMPS]);
  });

  it("sees sources whose name stands alone above their notes, and no quotations with a credit", () => {
    const names = ["The Slow Tide - A. Vale", "Salt - Ada Example", "Lamps – R. Moss"];
    const spaced = names.map((name) => `${name}\n\n- The sea.\n- The sand.`).join("\n\n");
    expect(divide(spaced)).toHaveLength(3);
    expect(isFromMany(spaced)).toBe(true);
    expect(isFromMany(names.map((name) => `The sea is slow - ${name}`).join("\n\n"))).toBe(false);
    const loose = names.map((name) => `${name} \n\n- The sea.\n- The sand.`).join("\n\n");
    expect(isFromMany(loose)).toBe(true);
    const remarks = names.map((name) => `The sea is slow. - ${name.split(" - ").at(-1)}\nI like this.`);
    expect(isFromMany(remarks.join("\n\n"))).toBe(false);
    const quotes = Array.from(
      { length: 8 },
      (_, at) => `${"The sea is slow ".repeat(at % 2 ? 9 : 1)}- A. Vale`,
    );
    expect(isFromMany(quotes.join("\n\n"))).toBe(false);
  });

  it("reads a title and a person from the first line", () => {
    expect(nameFrom(TIDES)).toMatchObject({ title: "The Slow Tide", person: "A. Vale" });
    expect(nameFrom("# Salt - and tide - A. Vale\nx")).toMatchObject({
      title: "Salt - and tide",
      person: "A. Vale",
    });
    expect(nameFrom(LAMPS)).toMatchObject({ title: "Why do lamps go out?", person: "" });
  });

  it("reads Book: and Author:, and takes Quote: and Context: for no name", () => {
    const named = "Context: from Ada\nBook: Salt - Roads\nAuthor: Bo Sample\nThe sea.";
    expect(nameFrom(named)).toMatchObject({ title: "Salt - Roads", person: "Bo Sample", medium: "book" });
    expect(nameFrom("# Podcast: The Harbor Hour\nOil.")).toMatchObject({
      title: "The Harbor Hour",
      medium: "talk",
    });
    const quotes = ["One", "Two", "Three"].map((word) => `Context: ${word}\nQuote: The sea\nis slow.`);
    expect(isFromMany(quotes.join("\n\n"))).toBe(false);
    const books = ["Salt", "Fog", "Tide"].map(
      (word) => `Book: ${word}\nAuthor: A. Vale\n\nQuote: Oil.\n\nQuote: Wick.`,
    );
    expect(divide(books.join("\n\n"))).toHaveLength(3);
    const turned = books.map((one) => one.replace(/(.*)\n(.*)/, "$2\n$1"));
    expect(divide(turned.join("\n\n"))).toHaveLength(3);
  });

  it("stays quick with a long line", () => {
    const started = performance.now();
    divide(`${" - a".repeat(100_000)}\n\n${"#".repeat(100_000)}`);
    nameFrom(" - a".repeat(100_000));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

let app: TestApp;
let browse: ReturnType<typeof browserFor>;
let asked: { sources?: object[]; lines?: [number, string][]; known?: { tags: string[] }; heads?: object[] }[];
let reply: (input: (typeof asked)[number]) => object | string;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
  asked = [];
  reply = keep;
  app.network = {
    ...app.network,
    ollama: "http://127.0.0.1:11434",
    fetch: async (input, init = {}) => {
      if (String(input).endsWith("/api/tags")) return json({ models: [{ name: "small:latest" }] });
      const { messages } = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      const sent = JSON.parse(messages[1]!.content);
      asked.push(sent);
      const said = reply(sent);
      return json({ message: { content: typeof said === "string" ? said : JSON.stringify(said) } });
    },
  };
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const json = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
const ok = async (method: string, url: string, body?: unknown) => {
  const answer = await browse(method, url, body);
  if (answer.status !== 200) throw new Error(`${method} ${url}: ${answer.status} ${answer.text}`);
  return answer.body;
};
const withModel = () => ok("PATCH", "/answers", { provider: "ollama", ollamaModel: "small:latest" });
const NOTE: Sorting["notes"][number] = {
  kind: "thought",
  start: 1,
  end: 1,
  work: null,
  chapters: [],
  headingTags: [],
  topics: [],
  comment: [],
  speaker: null,
  under: null,
  flags: [],
};
/** Every line is a Thought. */
const keep = ({ lines = [] }: (typeof asked)[number]): Sorting => ({
  version: 2,
  works: [],
  headings: [],
  notes: lines.map(([line, text]) => ({
    ...NOTE,
    start: line,
    end: line,
    kind: text.startsWith("“") ? "quote" : "thought",
    topics: ["sea"],
  })),
  leftOut: [],
  joins: [],
  repairs: [],
});
const BLANK = { person: "", show: "", kind: null };
const SOURCES = [
  { ...BLANK, title: "The Slow Tide", person: "A. Vale", medium: "book", text: TIDES },
  {
    title: "Why do lamps go out?",
    person: "R. Moss",
    show: "The Harbor Hour",
    medium: "talk",
    kind: "podcast",
    text: `${LAMPS}\n“Keep the wick dry.”`,
  },
  { ...BLANK, title: "", medium: null, text: LOOSE },
];
const save = (sources: object[] = SOURCES) => ok("POST", "/note-import/sources", { sources });
const list = async () => ((await ok("GET", "/note-import/sources")) as SavedSources).sources;
/** One round, as a run does them. */
const sort = async (isPlain = false, only: string[] | null = null) => {
  const left = (await list()).filter(({ state }) => state === "waiting" || state === "failed");
  const hasModel = canAnswer(await ok("GET", "/answers"));
  try {
    const body = await sortSources(
      app,
      { isPlain: isPlain || (!hasModel && !only), only: only ?? left.map(({ id }) => id) },
      { signal: new AbortController().signal },
    );
    return { status: 200, body: { ...body, error: null } };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { status: error.status, body: { left: [], limit: null, error: { code: error.code } } };
  }
};
const TAB = { editor: randomUUID() };
const open = async (id: string): Promise<Proposal> =>
  ((await ok("POST", `/note-import/sources/${id}/open`, TAB)) as OpenedReview).proposal;
const add = ({ works, notes }: Proposal, sourceId: string, status = "unread") =>
  ok("POST", "/note-import", {
    sourceId,
    works: works.map(({ title, author, medium, kind, book }) => ({
      title,
      author,
      medium,
      kind,
      status,
      bookId: book?.id ?? null,
    })),
    notes: notes
      .filter(({ out }) => !out)
      .map(({ id, kind, text, comment, speaker, work, chapter, page, tags }) => ({
        id,
        kind,
        text,
        comment,
        speaker,
        work,
        chapter,
        page,
        tags,
      })),
  });

describe("SRC-02 naming the sources", () => {
  const NAMES = {
    version: 1,
    sources: [
      { number: 1, title: "The Slow Tide", person: "A. Vale", show: null, medium: "book", kind: null },
      {
        number: 2,
        title: "Why do lamps go out?",
        person: "R. Moss",
        show: "The Harbor Hour",
        medium: "talk",
        kind: "podcast",
      },
      { number: 3, title: "An invented title", person: null, show: null, medium: "book", kind: null },
    ],
  };

  it("is the contract in the documentation", () => {
    const read = (file: string) => JSON.parse(fs.readFileSync(path.resolve("docs/ai", file), "utf8"));
    expect(read("schemas/source-names.v1.schema.json")).toEqual(z.toJSONSchema(sourceNames));
    const example = read("examples/source-names.v1.json");
    expect(sourceNames.parse(example.reply)).toEqual(example.reply);
  });

  it("takes only names that stand in the first lines", async () => {
    await withModel();
    reply = () => NAMES;
    const heads = divide(MANY).map(headOf);
    const { sources } = await ok("POST", "/note-import/sources/names", { heads });
    expect(sources).toEqual([
      { title: "The Slow Tide", person: "A. Vale", show: "", medium: "book", kind: null },
      {
        title: "Why do lamps go out?",
        person: "R. Moss",
        show: "The Harbor Hour",
        medium: "talk",
        kind: "podcast",
      },
      { title: "", person: "", show: "", medium: "book", kind: null },
    ]);
    // Only the first lines go out.
    expect(JSON.stringify(asked)).not.toContain("small promise.”\\n");
    expect(JSON.stringify(asked)).not.toContain("needs a keeper");
  });

  it("keeps the names it could read when one part of the reply cannot be used", async () => {
    await withModel();
    const heads = Array.from({ length: 40 }, (_, at) => [`Tide ${at}`, "a".repeat(160), "b".repeat(160)]);
    reply = ({ heads: part = [] }) => {
      if (asked.length === 2) return "no";
      const named = part as { number: number; lines: string[] }[];
      return {
        version: 1,
        sources: named.map(({ number, lines }) => ({
          number,
          title: lines[0],
          person: null,
          show: null,
          medium: "article",
          kind: null,
        })),
      };
    };
    const { sources } = await ok("POST", "/note-import/sources/names", { heads });
    const missed = (asked[1]!.heads as { number: number }[]).map(({ number }) => number);
    expect(asked.length).toBeGreaterThan(1);
    expect(sources).toHaveLength(40);
    expect(sources.flatMap((one: object | null, at: number) => (one ? [] : [at + 1]))).toEqual(missed);
    expect(sources[0]).toMatchObject({ title: "Tide 0", medium: "article" });
    const log = app.db.select().from(auditEvent).all();
    expect(
      log.filter(({ action, outcome }) => action === "answers.name_sources" && outcome === "rejected"),
    ).toHaveLength(1);
  });

  it("says so when the reply cannot be used, and asks nobody without a model", async () => {
    const heads = [["A"], ["B"]];
    expect((await browse("POST", "/note-import/sources/names", { heads })).body.error.code).toBe(
      "answers_off",
    );
    await withModel();
    reply = () => "no";
    expect((await browse("POST", "/note-import/sources/names", { heads })).status).toBe(502);
  });
});

describe("SRC-03 sorting them a few at a time", () => {
  it("keeps each source apart and gives its Notes their work, episode and speaker", async () => {
    await withModel();
    await save();
    expect(await sort()).toMatchObject({ status: 200 });
    expect(asked).toHaveLength(1);
    // The app knows these names, so the lines that only hold them stay here.
    expect(JSON.stringify(asked[0]!.lines)).not.toMatch(/Slow Tide|Harbor Hour/);
    const all = await list();
    expect(all.map(({ state, notes }) => [state, notes])).toEqual([
      ["sorted", 3],
      ["sorted", 3],
      ["sorted", 3],
    ]);
    const talk = await open(all[1]!.id);
    expect(talk.works).toEqual([
      { title: "The Harbor Hour", author: "", medium: "talk", kind: "podcast", book: null },
    ]);
    expect(talk.notes.map(({ kind, chapter, speaker, work }) => [kind, chapter, speaker, work])).toEqual([
      ["thought", "Why do lamps go out?", "R. Moss", 0],
      ["thought", "Why do lamps go out?", "R. Moss", 0],
      ["quote", "Why do lamps go out?", "R. Moss", 0],
    ]);
    expect(talk.notes[0]!.text).toBe("Moss: Oil runs out before faith does.");
    const loose = await open(all[2]!.id);
    expect(loose.works).toEqual([]);
    expect(loose.notes.every(({ work }) => work === null)).toBe(true);
  });

  it("puts two episodes under one podcast, and lets go of the text once they are added", async () => {
    await withModel();
    await save([
      SOURCES[1]!,
      { ...SOURCES[1]!, title: "Where oil comes from", text: "Oil\nFrom olives.\nFrom whales." },
    ]);
    await sort();
    const [one, other] = await list();
    await add(await open(one!.id), one!.id);
    const next = await open(other!.id);
    expect(next.works[0]!.book).toMatchObject({ title: "The Harbor Hour" });
    await add(next, other!.id);
    const { books } = await ok("GET", "/books");
    expect(books).toHaveLength(1);
    expect(books[0]).toMatchObject({ medium: "talk", form: "podcast" });
    expect((await list()).map(({ state, notes }) => [state, notes])).toEqual([
      ["added", 3],
      ["added", 3],
    ]);
    expect(
      app.db
        .select()
        .from(importSource)
        .all()
        .map(({ text, proposal }) => [text, proposal]),
    ).toEqual([
      ["", null],
      ["", null],
    ]);
    // Thoughts say which episode they are from too.
    expect(
      app.db
        .select()
        .from(note)
        .all()
        .map(({ text }) => text),
    ).toContain("Where oil comes from, R. Moss\n\nFrom olives.");
  });

  it("adds nothing twice when the answer was lost", async () => {
    await save([SOURCES[0]!]);
    await sort();
    const [one] = await list();
    const proposal = await open(one!.id);
    await add(proposal, one!.id);
    await add(proposal, one!.id);
    expect((await list())[0]).toMatchObject({ state: "added", notes: 3 });
    expect(app.db.select().from(note).all()).toHaveLength(3);
    expect((await browse("POST", `/note-import/sources/${one!.id}/open`, TAB)).status).toBe(404);
  });

  const long = (index: number) => ({
    ...SOURCES[0]!,
    title: `Tide ${index}`,
    text: `Tide ${index}\n${`Line of ${index}. `.repeat(400)}`,
  });

  it("asks in parts that a small model can hold, and offers the tags of the earlier ones", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    await sort();
    expect(asked.map(({ sources }) => sources!.length)).toEqual([2, 1]);
    expect(asked[1]!.known!.tags).toContain("sea");
  });

  it("goes on after a reply that cannot be used, and asks for that part alone the next time", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    reply = (sent) => (sent.sources!.length > 1 ? "no" : keep(sent));
    expect((await sort()).status).toBe(200);
    expect((await list()).map(({ state, problem }) => [state, problem])).toEqual([
      ["failed", "unusable"],
      ["failed", "unusable"],
      ["sorted", null],
    ]);
    asked = [];
    await sort();
    expect(asked.map(({ sources }) => sources!.length)).toEqual([1, 1]);
    expect((await list()).every(({ state }) => state === "sorted")).toBe(true);
  });

  it("keeps what is done when the model goes away, and goes on from there", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    const { fetch } = app.network;
    let calls = 0;
    app.network.fetch = async (...sent) => {
      if (String(sent[0]).endsWith("/api/chat") && ++calls === 2) throw new TypeError("gone");
      return fetch(...sent);
    };
    expect((await sort()).status).toBeGreaterThan(400);
    expect((await list()).map(({ state }) => state)).toEqual(["sorted", "sorted", "waiting"]);
    asked = [];
    await sort();
    expect(asked).toHaveLength(1);
    expect((await list()).map(({ state }) => state)).toEqual(["sorted", "sorted", "sorted"]);
  });

  it("ends a round after a while and says what is left, so that no request stays silent for long", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    const now = Date.now();
    const clock = jest.spyOn(Date, "now");
    reply = (sent) => {
      clock.mockReturnValue(now + 90_000);
      return keep(sent);
    };
    const { body } = await sort();
    clock.mockRestore();
    const [, , third] = await list();
    expect(asked).toHaveLength(1);
    expect(body.left).toEqual([third!.id]);
    expect((await sort(false, body.left)).body).toMatchObject({ left: [], limit: null });
    expect((await list()).every(({ state }) => state === "sorted")).toBe(true);
  });

  it("does not split the rest when the model is turned off between two rounds", async () => {
    await save();
    const [one] = await list();
    expect((await sort(false, [one!.id])).body.error?.code).toBe("answers_off");
    expect((await list())[0]!.state).toBe("waiting");
  });

  it("puts a part back when the account reached a limit, and says so", async () => {
    const { fetch } = app.network;
    app.network = { ...app.network, ollamaCloud: "https://ollama.com", fetch: async () => json({}) };
    await ok("PUT", "/answers/keys/ollama-cloud", { key: "made-up-for-this-test" });
    await ok("PATCH", "/answers", { ollamaCloudModel: "large" });
    await save([1, 2, 3].map(long));
    let isLimited = true;
    app.network.fetch = async (...sent) =>
      isLimited && String(sent[0]).endsWith("/api/chat") ? new Response("", { status: 429 }) : fetch(...sent);
    const { status, body } = await sort();
    expect(status).toBe(200);
    expect(body.limit).toContain("reached a limit");
    expect(body.left).toHaveLength(3);
    expect((await list()).every(({ state }) => state === "waiting")).toBe(true);
    isLimited = false;
    expect((await sort(false, body.left)).body).toMatchObject({ left: [], limit: null });
    expect((await list()).every(({ state }) => state === "sorted")).toBe(true);
  });

  it("adds a work as finished when the reader says so", async () => {
    await save([SOURCES[0]!]);
    await sort();
    const [one] = await list();
    await add(await open(one!.id), one!.id, "finished");
    const { books } = await ok("GET", "/books");
    expect(books[0]).toMatchObject({ title: "The Slow Tide", status: "finished" });
    expect(await ok("GET", `/books/${books[0].id}`)).toMatchObject({ readCount: 1 });
  });

  it("sends nothing more once the reader ended the import in another tab", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    reply = (sent) => {
      app.db.delete(importSource).run();
      return keep(sent);
    };
    expect(await sort()).toMatchObject({ status: 200, body: { left: [] } });
    expect(await list()).toEqual([]);
    expect(asked).toHaveLength(1);
  });

  it("takes only the reader’s own tags for known ones when the reader wants no others", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    reply = (sent) => (sent.sources!.length > 1 ? keep(sent) : "no");
    await sort();
    const { sorting } = await ok("GET", "/answers");
    await ok("PATCH", "/answers", { sorting: { ...sorting, knownTagsOnly: true } });
    asked = [];
    await sort();
    expect(asked[0]!.known!.tags).toEqual([]);
    // A reply that could not be used is in the log.
    expect(
      app.db
        .select()
        .from(auditEvent)
        .all()
        .filter(({ action, outcome }) => action === "answers.sort_notes" && outcome === "rejected"),
    ).toHaveLength(2);
  });

  it("goes on past a part that the model cannot take, and tries it last and alone", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    const { fetch } = app.network;
    let calls = 0;
    app.network.fetch = async (...sent) => {
      if (String(sent[0]).endsWith("/api/chat") && ++calls === 1) return json({ nothing: true });
      return fetch(...sent);
    };
    expect((await sort()).status).toBe(200);
    expect((await list()).map(({ state }) => state)).toEqual(["failed", "failed", "sorted"]);
    app.db.update(importSource).set({ state: "waiting" }).where(eq(importSource.title, "Tide 3")).run();
    asked = [];
    await sort();
    expect(asked.map(({ sources }) => (sources as { title: string }[]).map(({ title }) => title))).toEqual([
      ["Tide 3"],
      ["Tide 1"],
      ["Tide 2"],
    ]);
  });

  it("keeps a chapter, a page and a credit near the top of a source", async () => {
    await withModel();
    const head = "# The Slow Tide - A. Vale\n# Chapter 3\nThe Slow Tide, p. 42";
    await save([
      { ...SOURCES[0]!, text: `${head}\nThe sea.` },
      { ...SOURCES[0]!, title: "Salt", text: "Salt\n“Keep the wick dry.”\n— Ada Example, The Lantern" },
    ]);
    reply = (sent) => {
      const all = keep(sent);
      const credit = sent.lines!.find(([, text]) => text.startsWith("—"))![0];
      const quote = all.notes.find(({ kind }) => kind === "quote")!;
      return {
        ...all,
        works: [{ title: { line: credit, text: "The Lantern" }, author: null, medium: "book" }],
        notes: all.notes
          .filter(({ start }) => start !== credit)
          .map((one) =>
            one === quote ? { ...one, work: credit, speaker: { line: credit, text: "Ada Example" } } : one,
          ),
      };
    };
    await sort();
    expect(asked[0]!.lines!.map(([, text]) => text)).toEqual(
      expect.arrayContaining(["# Chapter 3", "The Slow Tide, p. 42"]),
    );
    const [, salt] = await list();
    expect(JSON.stringify(await open(salt!.id))).toContain("The Lantern");
  });

  it("splits plain lines below a marked title, and keeps a source that is only a name", async () => {
    await save([
      { ...SOURCES[0]!, text: "# The Slow Tide - A. Vale\nThe sea.\nThe sand.\nThe salt." },
      { ...SOURCES[0]!, title: "Lamps", person: "", text: "Lamps" },
    ]);
    await sort();
    expect((await list()).map(({ state, notes }) => [state, notes])).toEqual([
      ["sorted", 3],
      ["sorted", 1],
    ]);
  });

  it("keeps the lines of a labeled Quote together in a source", async () => {
    const text = "The Slow Tide\nQuote: The tide keeps\nno diary.\nContext: At the funeral";
    await save([{ ...SOURCES[0]!, text }]);
    await sort();
    const { notes, works } = await open((await list())[0]!.id);
    expect(works).toHaveLength(1);
    expect(notes.map((one) => [one.kind, one.text, one.comment, one.work])).toEqual([
      ["quote", "The tide keeps\nno diary.", "Context: At the funeral", 0],
    ]);
  });

  it("splits them while the chosen model is not set up", async () => {
    await ok("PATCH", "/answers", { provider: "ollama", ollamaModel: "" });
    await save();
    expect((await sort()).status).toBe(200);
    expect((await list()).every(({ state }) => state === "sorted")).toBe(true);
  });

  it("leaves out in one source what another one just added", async () => {
    const again = { ...SOURCES[0]!, title: "Salt", text: "Salt\n\n“A lamp is a small promise.”" };
    await save([{ ...SOURCES[0]!, text: "The Slow Tide\n\n“A lamp is a small promise.”" }, again]);
    await sort();
    const [one, other] = await list();
    await add(await open(one!.id), one!.id);
    expect((await open(other!.id)).notes.map(({ out }) => out)).toEqual(["saved"]);
  });

  it("asks for the works of a collection that is from nothing in particular", async () => {
    await withModel();
    await save([{ ...SOURCES[2]!, title: "Loose lines" }]);
    await sort();
    expect(asked[0]!.sources).toMatchObject([{ title: "" }]);
  });

  it("does not begin with the part that broke the last run", async () => {
    await withModel();
    await save([1, 2, 3].map(long));
    const { fetch } = app.network;
    app.network.fetch = async (...sent) =>
      String(sent[0]).endsWith("/api/chat") ? new Response("no", { status: 500 }) : fetch(...sent);
    expect((await sort()).status).toBe(502);
    expect((await list()).map(({ state }) => state)).toEqual(["failed", "failed", "waiting"]);
  });

  it("adds no second copy from a tab that is behind", async () => {
    await save([SOURCES[0]!]);
    await sort();
    const [one] = await list();
    const proposal = await open(one!.id);
    await add(proposal, one!.id);
    const divided = { ...proposal, notes: proposal.notes.map((each) => ({ ...each, id: randomUUID() })) };
    await expect(add(divided, one!.id)).rejects.toThrow("409");
    // One Note that is known does not let the others in.
    await expect(add({ ...divided, notes: [proposal.notes[0]!, ...divided.notes] }, one!.id)).rejects.toThrow(
      "409",
    );
    expect(app.db.select().from(note).all()).toHaveLength(3);
  });

  it("does not take a line for repeated because another source has it", () => {
    const lines = ["The sea.", "", "The sea."];
    const best = {
      ...keep({ lines: [[1, "The sea."]] }),
      leftOut: [{ start: 3, end: 3, reason: "repeated" as const }],
    };
    const known = { works: [], tags: [] };
    const rules = { topics: 5, leaveOut: true } as never;
    const sources = [1, 3].map((from) => ({ from, title: `${from}`, person: "", show: "" }));
    expect(faultsOf(lines, best, { rules, known, sources: [] })).toEqual([]);
    expect(faultsOf(lines, best, { rules, known, sources }).join()).toContain("not repeated");
  });

  it("names a source that is too long, and can split it without the model", async () => {
    await withModel();
    await save([{ ...SOURCES[0]!, text: "A line of the sea.\n".repeat(700) }, SOURCES[2]!]);
    await sort();
    expect((await list()).map(({ state, problem }) => [state, problem])).toEqual([
      ["failed", "long"],
      ["sorted", null],
    ]);
    await sort(true);
    expect((await list())[0]).toMatchObject({ state: "sorted" });
  });

  it("refuses a Note that reaches from one source into the next", () => {
    const lines = ["The sea.", "", "The lamp."];
    const sources = [
      { from: 1, title: "One", person: "", show: "" },
      { from: 3, title: "Two", person: "", show: "" },
    ];
    const known = { works: [], tags: [] };
    const best = keep({
      lines: [
        [1, "The sea."],
        [3, "The lamp."],
      ],
    });
    const rules = { topics: 5 } as never;
    expect(faultsOf(lines, best, { rules, known, sources })).toEqual([]);
    best.notes = [{ ...NOTE, start: 1, end: 3 }];
    expect(faultsOf(lines, best, { rules, known, sources }).join()).toContain("more than one source");
  });
});

describe("SRC-04 the list", () => {
  it("lets one go or all of them, and begins no second import beside the first", async () => {
    await save();
    expect((await browse("POST", "/note-import/sources", { sources: SOURCES })).status).toBe(409);
    const [one] = await list();
    await ok("DELETE", `/note-import/sources/${one!.id}`);
    expect(await list()).toHaveLength(2);
    await ok("DELETE", "/note-import/sources");
    expect(app.db.select().from(importSource).all()).toEqual([]);
    await save();
  });

  it("leaves none of the words in the library file or its log", async () => {
    const holds = () =>
      ["", "-wal"].some((end) => {
        const file = `${app.library.sqlite.name}${end}`;
        return fs.existsSync(file) && fs.readFileSync(file).includes("small promise");
      });
    await save();
    expect(holds()).toBe(true);
    const [one] = await list();
    await ok("DELETE", `/note-import/sources/${one!.id}`);
    expect(holds()).toBe(false);
    await save([SOURCES[0]!]).catch(() => ok("DELETE", "/note-import/sources"));
    await save([SOURCES[0]!]);
    await ok("DELETE", "/note-import/sources");
    expect(holds()).toBe(false);
  });

  it("belongs to its reader, and leaves no words in the log", async () => {
    await save();
    await sort();
    expect(JSON.stringify(app.db.select().from(auditEvent).all())).not.toMatch(/Tide|lamp/i);
    const [one] = await list();
    app.db.insert(owner).values({ id: "stranger", createdAt: "2026-01-01" }).run();
    app.db.update(importSource).set({ ownerId: "stranger" }).where(eq(importSource.id, one!.id)).run();
    expect(await list()).toHaveLength(2);
    expect((await browse("POST", `/note-import/sources/${one!.id}/open`, TAB)).status).toBe(404);
    expect((await browse("DELETE", `/note-import/sources/${one!.id}`)).status).toBe(404);
  });

  it("refuses a source without a title, and too many letters", async () => {
    const refuse = async (source: object) =>
      expect(
        (await browse("POST", "/note-import/sources", { sources: [{ ...SOURCES[0], ...source }] })).status,
      ).toBe(400);
    await refuse({ title: "" });
    await refuse({ text: "a".repeat(500_001) });
    await refuse({ kind: "opera" });
  });
});
