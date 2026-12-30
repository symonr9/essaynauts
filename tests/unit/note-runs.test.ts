import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NO_DRAFT } from "@/features/note-import/shared/draft";
import { divide, nameFrom, type SavedSources } from "@/features/note-import/shared/sources";
import { startReview } from "@/features/note-import/server/reviews";
import { importDraft, importSource, owner } from "@/server/db/schema";
import type { App, Startup } from "@/server/platform/app";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

/** Who the reader chose, as each row keeps it. */
const READER = "ollama small:latest";
let app: App & { root?: string };
let browse: ReturnType<typeof browserFor>;
let root: string;
/** What the model was sent. */
let asked: { lines?: [number, string][] }[];
/** The model waits here until the test lets it answer. */
let gate: Promise<void> | null;
let answer: (sent: (typeof asked)[number]) => Response;

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const keep = ({ lines = [] }: (typeof asked)[number]) =>
  json({
    message: {
      content: JSON.stringify({
        version: 2,
        works: [],
        headings: [],
        notes: lines.map(([line]) => ({
          kind: "thought",
          start: line,
          end: line,
          work: null,
          chapters: [],
          headingTags: [],
          topics: [],
          comment: [],
          speaker: null,
          under: null,
          flags: [],
        })),
        leftOut: [],
        joins: [],
        repairs: [],
      }),
    },
  });
const connect = () => {
  app.network = {
    ...app.network,
    ollama: "http://127.0.0.1:11434",
    fetch: async (input, init = {}) => {
      if (String(input).endsWith("/api/tags"))
        return json({ models: [{ name: "small:latest" }, { name: "other:latest" }] });
      const { messages } = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      const sent = JSON.parse(messages[1]!.content);
      asked.push(sent);
      if (gate) {
        await Promise.race([
          gate,
          new Promise((_, reject) =>
            init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))),
          ),
        ]);
      }
      return answer(sent);
    },
  };
};
beforeEach(() => {
  const opened = openTestApp();
  [app, root] = [opened, opened.root];
  browse = browserFor(app);
  [asked, gate, answer] = [[], null, keep];
  connect();
});
afterEach(() => {
  jest.useRealTimers();
  app.close();
});
afterAll(removeTemporaryRoots);

const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  return reply.body;
};
const withModel = () => ok("PATCH", "/answers", { provider: "ollama", ollamaModel: "small:latest" });
const list = (): Promise<SavedSources> => ok("GET", "/note-import/sources");
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
/** Wait for something that goes on without a request. */
const until = async (isDone: (now: SavedSources) => boolean): Promise<SavedSources> => {
  for (let tries = 0; tries < 400; tries++) {
    const now = await list();
    if (isDone(now)) return now;
    await settled();
  }
  throw new Error(`It never came: ${JSON.stringify(await list())}`);
};
const source = (index: number) => ({
  title: `Tide ${index}`,
  person: "",
  show: "",
  kind: null,
  medium: "book",
  text: `Tide ${index}\n${`Line of ${index}. `.repeat(400)}`,
});
const save = (total = 3) =>
  ok("POST", "/note-import/sources", { sources: Array.from({ length: total }, (_, index) => source(index)) });
const run = (isPlain = false): Promise<SavedSources> => ok("POST", "/note-import/run", { isPlain });
const hold = () => {
  let open = () => {};
  gate = new Promise((resolve) => (open = resolve));
  return () => {
    gate = null;
    open();
  };
};
const reopen = () => {
  app.close();
  const opened = openTestApp(root);
  app = opened;
  browse = browserFor(app);
  connect();
};

describe("NF-15 sorting goes on without the page", () => {
  it("answers at once and sorts every source by itself", async () => {
    await withModel();
    await save();
    const release = hold();
    expect((await run()).run).toMatchObject({ isRunning: true, error: null });
    // Pressing twice, or from another tab, begins no second run.
    await run();
    release();
    const done = await until(({ run }) => !run.isRunning);
    expect(done.sources.map(({ state }) => state)).toEqual(["sorted", "sorted", "sorted"]);
    expect(asked).toHaveLength(2);
  });

  it("stops when the reader says so, and goes on from there", async () => {
    await withModel();
    await save();
    hold();
    await run();
    while (!asked.length) await settled();
    expect(await ok("DELETE", "/note-import/run")).toMatchObject({
      run: { isRunning: false, isPaused: false, error: null },
    });
    gate = null;
    // Begun again while the stopped request still ends.
    await run();
    const { sources, run: after } = await until(({ run }) => !run.isRunning);
    expect(after.error).toBeNull();
    expect(sources.every(({ state }) => state === "sorted")).toBe(true);
  });

  it("goes on after the app was closed in the middle, once someone looks", async () => {
    await withModel();
    await save();
    hold();
    await run();
    while (!asked.length) await settled();
    reopen();
    gate = null;
    asked = [];
    expect((await list()).run).toMatchObject({ isRunning: false, isPaused: true });
    expect(asked).toEqual([]);
    await ok("POST", "/note-import/resume");
    const { sources } = await until(({ run }) => !run.isRunning && !run.isPaused);
    expect(sources.every(({ state }) => state === "sorted")).toBe(true);
  });

  it("waits a minute at a limit, then asks the reader", async () => {
    const { fetch } = app.network;
    app.network = { ...app.network, ollamaCloud: "https://ollama.com", fetch: async () => json({}) };
    await ok("PUT", "/answers/keys/ollama-cloud", { key: "made-up-for-this-test" });
    await ok("PATCH", "/answers", { ollamaCloudModel: "large" });
    app.network.fetch = fetch;
    await save();
    answer = () => new Response("", { status: 429 });
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
    const turn = async (isDone: (now: SavedSources) => boolean) => {
      for (let tries = 0; tries < 2000; tries++) {
        const now = await list();
        if (isDone(now)) return now;
        await new Promise(setImmediate);
      }
      throw new Error("It never came.");
    };
    await run();
    await turn(({ run }) => run.isLimited);
    const before = asked.length;
    jest.advanceTimersByTime(59_000);
    await new Promise(setImmediate);
    expect(asked).toHaveLength(before);
    jest.advanceTimersByTime(2_000);
    const { run: ended, sources } = await turn(({ run }) => !run.isRunning);
    expect(ended).toMatchObject({ isLimited: false, isPaused: false });
    expect(ended.error).toContain("reached a limit");
    expect(sources.every(({ state }) => state === "waiting")).toBe(true);
  });

  it("splits without a model, also when one is turned on meanwhile", async () => {
    await save();
    app.db.update(importSource).set({ sorting: "plain" }).run();
    await withModel();
    await ok("POST", "/note-import/resume");
    const { sources } = await until(({ run }) => !run.isRunning);
    expect(sources.every(({ state }) => state === "sorted")).toBe(true);
    expect(asked).toEqual([]);
  });

  it("does not go on without the model it began with", async () => {
    await save();
    app.db.update(importSource).set({ sorting: READER }).run();
    await ok("POST", "/note-import/resume");
    const { sources, run: ended } = await until(({ run }) => !run.isRunning);
    expect(ended.error).toBeTruthy();
    expect(ended.isPaused).toBe(false);
    expect(sources.every(({ state }) => state === "waiting")).toBe(true);
  });

  it("goes on only with the model that the reader chose for it", async () => {
    await withModel();
    await save();
    hold();
    await run();
    while (!asked.length) await settled();
    reopen();
    await ok("PATCH", "/answers", { ollamaModel: "other:latest" });
    [gate, asked] = [null, []];
    await ok("POST", "/note-import/resume");
    const { run: ended } = await until(({ run }) => !run.isRunning);
    expect(ended).toMatchObject({ isPaused: false });
    expect(ended.error).toContain("AI settings changed");
    expect(asked).toEqual([]);
    // Sorting again is a new choice.
    await run();
    await until(({ run }) => !run.isRunning && !run.error);
    expect(asked.length).toBeGreaterThan(0);
  });

  it("does not send a dropped source a second time", async () => {
    await withModel();
    await save();
    const release = hold();
    answer = () => json({ message: { content: "no" } });
    await run();
    while (!asked.length) await settled();
    const [first] = (await list()).sources;
    await ok("DELETE", `/note-import/sources/${first!.id}`);
    release();
    await until(({ run }) => !run.isRunning);
    const again = asked.slice(1).map((sent) => JSON.stringify(sent));
    expect(again.length).toBeGreaterThan(0);
    expect(again.some((sent) => sent.includes("Line of 0."))).toBe(false);
  });

  it("sends nothing more once the import has ended, and another can begin at once", async () => {
    await withModel();
    await save();
    const release = hold();
    await run();
    while (!asked.length) await settled();
    expect(await ok("DELETE", "/note-import/sources")).toMatchObject({
      sources: [],
      run: { isRunning: false },
    });
    release();
    await save(1);
    expect((await run()).run.isRunning).toBe(true);
    const { sources } = await until(({ run }) => !run.isRunning);
    expect(sources.map(({ state }) => state)).toEqual(["sorted"]);
  });

  it("never holds up what the reader asks for", async () => {
    await withModel();
    await save();
    const release = hold();
    await run();
    while (!asked.length) await settled();
    const names = browse("POST", "/note-import/sources/names", { heads: [["Tide"]] });
    while (asked.length < 2) await settled();
    release();
    expect((await names).body.error?.code).not.toBe("answer_busy");
    await until(({ run }) => !run.isRunning);
  });

  it("does not begin by itself in a restored library", async () => {
    await withModel();
    await save();
    app.db.update(importSource).set({ sorting: READER }).run();
    app.db
      .insert(importSource)
      .values({
        id: randomUUID(),
        ownerId: app.ownerId,
        isAlone: true,
        place: 0,
        title: "Lamps",
        person: "",
        show: "",
        text: "Lamps",
        lines: 0,
        state: "waiting",
        sorting: READER,
        createdAt: app.timestamp(),
      })
      .run();
    const { body } = await browse("POST", "/backup");
    const { response } = await browse("GET", `/backup/files/${body.id}`);
    const checked = await browse("POST", "/restore", new Uint8Array(await response.arrayBuffer()));
    expect((await browse("POST", `/restore/${checked.body.id}/apply`)).status).toBe(200);
    app = (globalThis as unknown as { __essaynauts: Extract<Startup, { status: "ready" }> }).__essaynauts.app;
    browse = browserFor(app);
    connect();
    asked = [];
    const { run: now, reviews } = await list();
    expect(now.isPaused).toBe(false);
    expect(reviews).toMatchObject([{ title: "Lamps", state: "failed" }]);
    await ok("POST", "/note-import/resume");
    expect(asked).toEqual([]);
  });
});

describe("NF-15 a paste that is being sorted", () => {
  const TEXT = "The tide is slow.\n\nBread before talk.";
  const paste = (gone = new AbortController()) =>
    startReview(
      app,
      { id: randomUUID(), text: TEXT, isPlain: false, bookId: null },
      new Request("http://127.0.0.1/", { signal: gone.signal }),
    );

  it("is kept when the page is gone before it is done", async () => {
    await withModel();
    await ok("PUT", "/note-import/draft", { ...NO_DRAFT, base: 0, text: TEXT });
    const release = hold();
    const gone = new AbortController();
    const sorting = paste(gone);
    while (!asked.length) await settled();
    gone.abort();
    expect((await list()).reviews).toMatchObject([{ title: "The tide is slow.", state: "sorting" }]);
    // It is in the list, so the box is free for the next one.
    expect((await ok("GET", "/note-import/draft")).text).toBe("");
    release();
    await sorting;
    expect((await list()).reviews).toMatchObject([{ state: "sorted", notes: 2 }]);
    expect((await ok("GET", "/note-import/draft")).text).toBe("");
  });

  it("waits with the reason when it failed and nobody was there, and can be sorted again", async () => {
    await withModel();
    const gone = new AbortController();
    gone.abort();
    answer = () => json({ message: { content: "no" } });
    await expect(paste(gone)).rejects.toMatchObject({ code: "sort_unusable" });
    const [review] = (await list()).reviews;
    expect(review).toMatchObject({ state: "failed", error: "AI couldn’t sort these notes." });
    expect((await ok("GET", `/note-import/sources/${review!.id}/text`)).text).toBe(TEXT);
    answer = keep;
    await ok("POST", `/note-import/sources/${review!.id}/sort`, { isPlain: false });
    expect((await until(({ reviews: [one] }) => one!.state === "sorted")).reviews[0]).toMatchObject({
      error: null,
      notes: 2,
    });
  });

  it("leaves nothing behind when it failed in view, and keeps the box", async () => {
    await withModel();
    await ok("PUT", "/note-import/draft", { ...NO_DRAFT, base: 0, text: TEXT });
    answer = () => json({ message: { content: "no" } });
    await expect(paste()).rejects.toMatchObject({ code: "sort_unusable" });
    expect((await list()).reviews).toEqual([]);
    expect(await ok("GET", "/note-import/draft")).toMatchObject({ text: TEXT, revision: 3 });
  });

  it("waits in the list when it failed and another tab has filled the box", async () => {
    await withModel();
    await ok("PUT", "/note-import/draft", { ...NO_DRAFT, base: 0, text: TEXT });
    const release = hold();
    answer = () => json({ message: { content: "no" } });
    const sorting = paste().catch((error: { code: string }) => error.code);
    while (!asked.length) await settled();
    await ok("PUT", "/note-import/draft", { ...NO_DRAFT, base: 2, text: "Something else" });
    release();
    expect(await sorting).toBe("sort_unusable");
    expect((await list()).reviews).toMatchObject([{ state: "failed" }]);
    expect((await ok("GET", "/note-import/draft")).text).toBe("Something else");
  });

  it("is sent nowhere when it was stopped before it arrived", async () => {
    await withModel();
    const id = randomUUID();
    await ok("POST", `/note-import/sources/${id}/stop`);
    const reply = await browse("POST", "/note-import/sort", { id, text: TEXT });
    expect(reply.body.error?.code).toBe("answer_stopped");
    expect(asked).toEqual([]);
    expect((await list()).reviews).toEqual([]);
  });

  it("can be stopped, deleted and gone on with after the app was closed", async () => {
    await withModel();
    let release = hold();
    const gone = new AbortController();
    gone.abort();
    const first = paste(gone).catch((error: { code: string }) => error.code);
    while (!asked.length) await settled();
    const [one] = (await list()).reviews;
    await ok("POST", `/note-import/sources/${one!.id}/stop`);
    expect(await first).toBe("answer_stopped");
    expect((await list()).reviews).toMatchObject([{ state: "failed", error: null }]);
    release();
    release = hold();
    await ok("POST", `/note-import/sources/${one!.id}/sort`, { isPlain: false });
    while (asked.length < 2) await settled();
    reopen();
    release();
    expect((await list()).reviews).toMatchObject([{ state: "paused" }]);
    await ok("POST", "/note-import/resume");
    await until(({ reviews: [now] }) => now!.state === "sorted");
    await ok("DELETE", `/note-import/sources/${one!.id}`);
    expect((await list()).reviews).toEqual([]);
  });
});

describe("NF-16 the box is saved", () => {
  const draft = (change: object = {}) => ({ ...NO_DRAFT, base: 0, ...change });

  it("comes back with its book and its sources", async () => {
    expect(await ok("GET", "/note-import/draft")).toEqual({ ...NO_DRAFT, revision: 0 });
    const kept = {
      text: "Tide\nSalt",
      book: { id: "one", title: "Tide", author: "", medium: "book" },
      sources: [{ ...source(1), id: randomUUID(), isOut: false }],
      isEdited: true,
    };
    expect(await ok("PUT", "/note-import/draft", { ...kept, base: 0 })).toEqual({ revision: 1 });
    reopen();
    expect(await ok("GET", "/note-import/draft")).toEqual({ ...kept, revision: 1 });
    // Only the box that they came from is emptied.
    const sources = [source(1)];
    const old = await browse("POST", "/note-import/sources", { sources, draft: 0 });
    expect(old).toMatchObject({ status: 409, body: { error: { code: "draft_moved" } } });
    expect((await list()).sources).toEqual([]);
    await ok("POST", "/note-import/sources", { sources, draft: 1 });
    expect(await ok("GET", "/note-import/draft")).toEqual({ ...NO_DRAFT, revision: 2 });
  });

  it("refuses an older tab, so neither writes over the other", async () => {
    await ok("PUT", "/note-import/draft", draft({ text: "First" }));
    const late = await browse("PUT", "/note-import/draft", draft({ text: "Second" }));
    expect(late).toMatchObject({ status: 409, body: { error: { code: "draft_moved" } } });
    expect((await ok("GET", "/note-import/draft")).text).toBe("First");
  });

  it("keeps other words that were typed while a paste was sorted", async () => {
    await ok("PUT", "/note-import/draft", draft({ text: "Something else" }));
    await ok("POST", "/note-import/sort", { text: "The tide is slow.", isPlain: true });
    expect((await ok("GET", "/note-import/draft")).text).toBe("Something else");
  });

  it("belongs to its reader, takes no other shape and leaves no words behind", async () => {
    const cleared = "Unlikely words about a heron";
    await ok("PUT", "/note-import/draft", draft({ text: cleared }));
    expect((await browse("PUT", "/note-import/draft", draft({ base: 1, extra: 1 }))).status).toBe(400);
    expect(
      (await browse("PUT", "/note-import/draft", draft({ base: 1, text: "a".repeat(1_000_001) }))).status,
    ).toBe(400);
    app.db.insert(owner).values({ id: "other", createdAt: app.timestamp() }).run();
    app.db
      .insert(importDraft)
      .values({ ownerId: "other", revision: 4, text: "Not yours", updatedAt: app.timestamp() })
      .run();
    expect((await ok("GET", "/note-import/draft")).text).toBe(cleared);
    await ok("PUT", "/note-import/draft", draft({ base: 1 }));
    for (const file of fs.readdirSync(root, { recursive: true, withFileTypes: true }))
      if (file.isFile())
        expect(fs.readFileSync(path.join(file.parentPath, file.name)).includes(cleared)).toBe(false);
  });
});

it("NF-19 sends no numbered thought to a model, wherever it stands in a long paste", async () => {
  await withModel();
  const paste = [
    ...[
      "Thought 1",
      "4/5/2023",
      "First private.",
      "",
      "# Tide - Ada Example",
      "The sea keeps its hours.",
      "",
    ],
    ...["# Later", "", "Thought 2", "Second private.", "", "# Salt - Bo Sample", "It keeps what it touches."],
  ].join("\n");
  const sources = divide(paste).map((text) => ({ ...nameFrom(text), text }));
  await ok("POST", "/note-import/sources", { sources });
  await ok("POST", "/note-import/run", { isPlain: false });
  const now = await until(({ run }) => !run.isRunning);
  expect(now.sources.every(({ state }) => state === "sorted")).toBe(true);
  expect(JSON.stringify(asked)).toContain("The sea keeps its hours.");
  expect(JSON.stringify(asked)).not.toMatch(/private|Thought \d/);
});
