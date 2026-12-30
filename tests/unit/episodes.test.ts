import type { EpisodePage } from "@/features/lookup/shared/lookup";
import { readHtml } from "@/features/lookup/server/describe";
import { PODCASTS } from "@/features/lookup/server/podcasts";
import { stateOf } from "@/features/lookup/server/service";
import { readEpisodes } from "@/features/lookup/server/feed";
import type { Note, NotePage } from "@/features/notes/shared/notes";
import { networkFor } from "@/server/platform/network";
import { NotPublicError } from "@/server/platform/public-web";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
let asked: string[];
/** What the service answers, by its path. */
let shows: { lookup: unknown[]; search: unknown[] };
let web: (url: URL) => Promise<Response> | Response;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
  asked = [];
  shows = { lookup: [HOUR], search: [HOUR] };
  web = () => new Response(feed(3), { headers: { "content-type": "application/rss+xml" } });
  app.network = {
    ...networkFor("personal", {}),
    fetch: async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      asked.push(url.pathname + url.search);
      return new Response(JSON.stringify({ results: shows[url.pathname.slice(1) as "lookup" | "search"] }));
    },
    page: async (url) => {
      asked.push(url.href);
      if (url.hostname === "inside.example") throw new NotPublicError("not public");
      return web(url);
    },
    spacing: 0,
  };
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const HOUR = {
  collectionId: 41,
  collectionName: "The Harbor Hour",
  artistName: "Harbor Radio",
  feedUrl: "https://feeds.example/feed",
};
const item = (at: number, more = "") =>
  `<item><title>Episode ${at}: the lamp &amp;amp; tide</title>
  <pubDate>${new Date(Date.UTC(2026, 0, at)).toUTCString()}</pubDate><itunes:duration>1:02:03</itunes:duration>
  <description><![CDATA[<p>About lamp ${at}.</p><script>alert(1)</script>]]></description>${more}</item>`;
const wrap = (items: string) =>
  `<rss><channel><title>The Harbor Hour</title><description>The show.</description>${items}</channel></rss>`;
const feed = (many: number, more = "") =>
  wrap(Array.from({ length: many }, (_, at) => item(at + 1, more)).join(""));

const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  return reply.body;
};
const add = async (values: object = {}): Promise<string> =>
  (
    await ok("POST", "/books", {
      ...{ title: "The Harbor Hour", medium: "talk", facts: { kind: "podcast" } },
      lookupKey: "podcastindex:41",
      ...values,
    })
  ).id;
const list = (book: string, more = "") => browse("GET", `/lookup/episodes?book=${book}${more}`);
const episodes = async (book: string, more = ""): Promise<EpisodePage> =>
  ok("GET", `/lookup/episodes?book=${book}${more}`);

describe("MED-20 episodes of a podcast", () => {
  it("finds the show again by its number and lists the newest episode first", async () => {
    const id = await add();
    expect(asked).toEqual([]);
    const page = await episodes(id);
    expect(asked).toEqual(["/lookup?id=41", "https://feeds.example/feed"]);
    expect(page).toMatchObject({ total: 3, next: null, isCut: false });
    expect(page.episodes[0]).toEqual({
      ...{ title: "Episode 3: the lamp & tide", date: "2026-01-03", minutes: 62 },
      notes: "About lamp 3.",
    });
    // Read once, then kept.
    await episodes(id, "&q=lamp");
    expect(asked).toHaveLength(2);
  });

  it("pages and searches titles first, then show notes", async () => {
    web = () =>
      new Response(
        wrap(item(1) + `<item><title>Caf\u00e9 night</title><description>x</description></item>` + item(2)),
      );
    const id = await add();
    expect((await episodes(id, "&q=cafe")).episodes.map(({ title }) => title)).toEqual(["Caf\u00e9 night"]);
    expect((await episodes(id, "&q=about%202")).total).toBe(1);
    expect((await episodes(id, "&q=nothing")).total).toBe(0);
    web = () => new Response(feed(30));
    const long = await add({ title: "Another", lookupKey: "podcastindex:42" });
    shows.lookup = [{ ...HOUR, collectionId: 42 }];
    const first = await episodes(long);
    expect(first).toMatchObject({ total: 30, next: 25 });
    expect((await episodes(long, "&after=25")).episodes).toHaveLength(5);
    expect((await list(long, "&after=-1")).status).toBe(400);
  });

  it("asks once when several requests come together", async () => {
    const id = await add();
    await Promise.all([episodes(id), episodes(id, "&q=lamp"), episodes(id)]);
    expect(asked).toHaveLength(2);
  });

  it("finds a show added by hand by its whole title, and its host when several share it", async () => {
    const id = await add({ lookupKey: null });
    expect((await episodes(id)).total).toBe(3);
    expect(asked[0]).toBe("/search?term=The+Harbor+Hour");
    shows.search = [
      HOUR,
      { ...HOUR, collectionId: 9, artistName: "R. Moss", feedUrl: "https://feeds.example/moss" },
    ];
    const unsure = await add({ lookupKey: null, author: "Nobody known" });
    expect((await list(unsure)).status).toBe(404);
    const sure = await add({ lookupKey: null, author: "r. moss" });
    asked = [];
    await episodes(sure);
    expect(asked[1]).toBe("https://feeds.example/moss");
    shows.search = [{ ...HOUR, collectionName: "The Harbor Hour After Dark" }];
    expect((await list(await add({ lookupKey: null, author: "x" }))).status).toBe(404);
  });

  it("says which show was meant when only the title fits, and looks again with the host", async () => {
    const id = await add({ lookupKey: null, author: "Nobody known" });
    expect((await episodes(id)).guess).toEqual({ title: "The Harbor Hour", host: "Harbor Radio" });
    shows.search = [{ ...HOUR, collectionName: "Another" }];
    asked = [];
    expect((await list(await add({ lookupKey: null, author: "R. Moss" }))).status).toBe(404);
    expect(asked).toEqual(["/search?term=The+Harbor+Hour", "/search?term=The+Harbor+Hour+R.+Moss"]);
    // An answer about another number is no answer.
    shows = { lookup: [{ ...HOUR, collectionId: 99 }], search: [HOUR] };
    expect((await episodes(await add())).guess).toEqual({ title: "The Harbor Hour", host: "Harbor Radio" });
  });

  it("does not take a changed service for one that found nothing", async () => {
    shows.search = [{ ...HOUR, collectionId: "41" }];
    expect((await browse("GET", "/lookup/books?medium=talk&q=harbor")).status).toBe(502);
    expect((await list(await add({ lookupKey: null }))).status).toBe(503);
    shows.search = [];
    expect((await ok("GET", "/lookup/books?medium=talk&q=harbor")).total).toBe(0);
  });

  it("is not put aside by a search that started later", async () => {
    const id = await add();
    let go = () => {};
    const { fetch: answer } = app.network;
    const held = new Promise<void>((resolve) => (go = resolve));
    app.network.fetch = async (...args: Parameters<typeof fetch>) => (await held, answer(...args));
    const look = (q: string) => browse("GET", `/lookup/books?medium=talk&q=${q}`);
    const first = look("one");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const [page, second, third] = [episodes(id), look("two"), look("three")];
    await new Promise((resolve) => setTimeout(resolve, 20));
    go();
    expect((await page).total).toBe(3);
    expect([(await first).status, (await second).status, (await third).status]).toEqual([200, 409, 200]);
  });

  it("keeps words after a heart, and lets a list go when search is turned off", async () => {
    const id = await add();
    web = () =>
      new Response(
        wrap("<item><title>a</title><description>I &lt;3 this. More about lamps.</description></item>"),
      );
    expect((await episodes(id)).episodes[0]!.notes).toContain("More about lamps.");
    expect((await episodes(id, "&q=lamps")).total).toBe(1);
    const { lists } = stateOf(app, PODCASTS);
    expect(lists.size).toBe(1);
    await browse("PATCH", "/settings", { bookSearch: false });
    expect(lists.size).toBe(0);
  });

  it("reads the number in a link to Apple's page, and only there", async () => {
    await episodes(
      await add({ lookupKey: null, url: "https://podcasts.apple.com/us/podcast/the-harbor-hour/id41?uo=4" }),
    );
    expect(asked[0]).toBe("/lookup?id=41");
    asked = [];
    await episodes(
      await add({
        lookupKey: null,
        title: "the harbor hour!",
        url: "https://other.example/podcasts.apple.com/x/id77",
      }),
    );
    expect(asked[0]).toMatch(/^\/search/);
  });

  it("asks nothing with search off, for another kind of work, or for one that is not in the library", async () => {
    const id = await add();
    expect((await list("nobody")).status).toBe(404);
    expect((await list(await add({ facts: { kind: "sermon" }, lookupKey: null }))).status).toBe(400);
    expect((await list((await ok("POST", "/books", { title: "A" })).id)).status).toBe(400);
    await episodes(id);
    asked = [];
    await ok("PATCH", "/settings", { bookSearch: false });
    const reply = await list(id);
    expect(reply).toMatchObject({ status: 409, body: { error: { code: "lookup_off" } } });
    await ok("PATCH", "/settings", { bookSearch: true });
    expect(asked).toEqual([]);
    // What was read before search was turned off is not used again.
    await episodes(id);
    expect(asked).toHaveLength(2);
  });

  it("says so when the feed cannot be read, and can try again", async () => {
    const id = await add();
    web = () => new Response("", { status: 500 });
    expect((await list(id)).status).toBe(503);
    for (const reply of ["<html></html>", wrap("")]) {
      web = () => new Response(reply);
      expect(await list(id)).toMatchObject({ status: 404, body: { error: { code: "no_episodes" } } });
    }
    web = () => new Response(feed(1));
    expect((await episodes(id)).total).toBe(1);
    shows.lookup = [{ ...HOUR, feedUrl: "http://inside.example/feed" }];
    expect((await list(await add({ title: "Inside" }))).status).toBe(503);
  });

  it("keeps what arrived when a feed is slow", async () => {
    app.network = { ...app.network, deadline: 150 };
    web = () =>
      new Response(
        new ReadableStream({
          start: (stream) => stream.enqueue(new TextEncoder().encode(feed(5).slice(0, -200))),
        }),
      );
    // The stand-in ignores the time limit, so the opener ends the body as the real one does.
    const { page } = app.network;
    app.network.page = async (url, options) => {
      const reply = await page!(url, options);
      const reader = reply.body!.getReader();
      return new Response(
        new ReadableStream({
          pull: (stream) =>
            Promise.race([
              reader.read().then(({ value }) => void stream.enqueue(value)),
              new Promise((_, reject) =>
                options.signal.addEventListener("abort", () => reject(options.signal.reason)),
              ),
            ]) as Promise<void>,
        }),
      );
    };
    expect(await episodes(await add())).toMatchObject({ total: 4, isCut: true });
  });
});

describe("MED-20 reading episodes", () => {
  it("leaves out what has no title and fits a title into the place of a Note", async () => {
    const { episodes: read } = await readEpisodes(
      wrap(`<item><description>x</description></item><item><title>${"a".repeat(500)}</title></item>
        <item><itunes:title>Only here</itunes:title><itunes:duration>2700</itunes:duration><pubDate>soon</pubDate></item>`),
    );
    expect(read.map(({ title, minutes, date }) => [title.length, minutes, date])).toEqual([
      [200, null, null],
      [9, 45, null],
    ]);
  });
  it("gives the day as it was written and sorts by the moment", async () => {
    const at = (title: string, day: string) =>
      `<item><title>${title}</title><pubDate>${day}</pubDate></item>`;
    const { episodes: read } = await readEpisodes(
      wrap(at("Early", "Mon, 04 May 2026 08:00:00 -0700") + at("Late", "Mon, 04 May 2026 20:00:00 -0700")),
    );
    expect(read.map(({ title, date }) => [title, date])).toEqual([
      ["Late", "2026-05-04"],
      ["Early", "2026-05-04"],
    ]);
  });
  it("keeps the day beside a time zone it does not know, and the one of an exact time", async () => {
    const days = ["Mon, 04 May 2026 08:00:00 CEST", "2026-05-04T23:30:00-04:00"];
    const items = days.map((day) => `<item><title>a</title><pubDate>${day}</pubDate></item>`).join("");
    const { episodes: read } = await readEpisodes(wrap(items));
    expect(read.map(({ date }) => date)).toEqual(["2026-05-04", "2026-05-04"]);
  });
  it("says when it stopped before the end", async () => {
    const { episodes: read, isCut } = await readEpisodes(wrap("<item><title>a</title></item>".repeat(6000)));
    expect(read.length).toBeLessThan(6000);
    expect(isCut).toBe(true);
  });
  it("reads every name of a letter and goes on after a dividing line", () => {
    expect(
      readHtml(
        "<p>Sponsor</p><p>---</p><p>It&rsquo;s a caf&eacute; &Eacute; &nothing; &constructor; &amp;lt;</p>",
        true,
      ),
    ).toBe("Sponsor\n\nIt\u2019s a caf\u00e9 \u00c9 &nothing; &constructor; &lt;");
  });
  it("sorts by day only when every episode has one", async () => {
    const titles = async (xml: string) =>
      (await readEpisodes(xml)).episodes.map(({ title }) => title.slice(0, 9));
    expect(await titles(wrap(item(1) + item(2)))).toEqual(["Episode 2", "Episode 1"]);
    expect(await titles(wrap(item(1) + item(2) + "<item><title>Episode 3</title></item>"))).toEqual([
      ...["Episode 1", "Episode 2", "Episode 3"],
    ]);
  });
  it("leaves out an episode that was cut off, and lets other work go on", async () => {
    expect((await readEpisodes(feed(2).slice(0, -60))).episodes).toHaveLength(1);
    const long = feed(4000, `<content:encoded>${"word ".repeat(400)}</content:encoded>`);
    let turns = 0;
    const timer = setInterval(() => turns++, 1);
    const { episodes: read, isCut } = await readEpisodes(long);
    expect(isCut).toBe(false);
    clearInterval(timer);
    expect(read).toHaveLength(4000);
    expect(turns).toBeGreaterThan(0);
  });
});

describe("MED-21 the episode of a Note", () => {
  const post = (body: object): Promise<Note> => ok("POST", "/notes", body);
  it("is kept for a thought beside each linked work, shown and found", async () => {
    const [id, other] = [await add(), await add({ title: "Other", lookupKey: null })];
    const made = await post({
      kind: "thought",
      text: "Hm",
      books: [id, other],
      parts: { [id]: " Why lamps go out " },
    });
    expect(made.books.map(({ title, part }) => [title, part])).toEqual([
      ["Other", ""],
      ["The Harbor Hour", "Why lamps go out"],
    ]);
    const found: NotePage = await ok("GET", "/notes?q=lamps%20go");
    expect(found.notes[0]!.books[1]!.part).toBe("Why lamps go out");
    expect((await ok("POST", "/search", { text: "lamps" })).results).toHaveLength(1);
    // A change that names no part keeps it, and another link does too.
    let note: Note = await ok("PATCH", `/notes/${made.id}`, { baseRevision: 1, books: [id] });
    expect(note.books).toMatchObject([{ id, part: "Why lamps go out" }]);
    note = await ok("PATCH", `/notes/${made.id}`, {
      baseRevision: 2,
      parts: { [id]: "", [other]: "Not linked" },
    });
    expect(note.books).toMatchObject([{ id, part: "" }]);
    const long = { kind: "thought", text: "a", books: [id], parts: { [id]: "a".repeat(201) } };
    expect((await browse("POST", "/notes", long)).status).toBe(400);
  });
  it("keeps the work a talk while a thought names its episode", async () => {
    const id = await add({ lookupKey: null });
    await post({ kind: "thought", text: "a", books: [id], parts: { [id]: "One" } });
    const { revision } = await ok("GET", `/books/${id}`);
    expect(
      (await browse("PATCH", `/books/${id}`, { medium: "book", baseRevision: revision })).status,
    ).not.toBe(200);
  });
  it("is found for a quote", async () => {
    await post({ kind: "quote", text: "Hm", bookId: await add(), chapter: "Why lamps go out" });
    expect((await ok("GET", "/notes?q=lamps")).total).toBe(1);
    expect((await ok("GET", "/quotes?q=lamps")).total).toBe(1);
  });
  it("stays when two entries are merged", async () => {
    const [into, from] = [await add(), await add({ title: "Twice", lookupKey: null })];
    const both = { kind: "thought", text: "a", books: [into, from] };
    const thought = await post({ ...both, parts: { [from]: "One" } });
    const kept = await post({ ...both, parts: { [from]: "One", [into]: "Two" } });
    const quote = await post({
      kind: "quote",
      text: "q",
      bookId: into,
      books: [from],
      parts: { [from]: "One" },
    });
    const other = await post({ kind: "quote", text: "r", bookId: from, chapter: "One" });
    await post({ ...both, parts: { [from]: "Same", [into]: "Same" } });
    const own = { kind: "quote", text: "s", bookId: into, chapter: "One" };
    await post({ ...own, books: [into, from], parts: { [into]: "Two", [from]: "Three" } });
    await post({ ...own, bookId: from, books: [into], parts: { [into]: "Two" } });
    const plan = await ok("GET", `/books/${into}/merge/${from}`);
    // The second thought and these two Quotes name two different episodes, and each is counted once.
    expect(plan.parts).toBe(3);
    expect(other.chapter).toBe("One");
    await ok("POST", `/books/${into}/merge`, { from, baseRevision: 1, fromRevision: plan.from.revision });
    const part = async ({ id }: Note) => ((await ok("GET", `/notes/${id}`)) as Note).books[0]?.part;
    expect(await part(thought)).toBe("One");
    expect(await part(kept)).toBe("Two");
    expect(await ok("GET", `/notes/${quote.id}`)).toMatchObject({ chapter: "One", books: [] });
  });
});
