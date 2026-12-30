import type { Found, FoundDetails, FoundPage } from "@/features/lookup/shared/lookup";
import { creditFor } from "@/features/lookup/shared/lookup";
import { readHtml } from "@/features/lookup/server/describe";
import { searchWords } from "@/features/lookup/server/wikidata";
import { fillSpecial } from "@/features/library/shared/fill";
import { networkFor } from "@/server/platform/network";
import { png } from "./support/images";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
let calls: { url: URL; init: RequestInit }[];
/** What the network answers, by request. Undefined is a lost connection. */
let answer: (url: URL) => Response | undefined;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
  calls = [];
  answer = () => undefined;
  app.network = {
    ...networkFor("personal", {}),
    fetch: async (input, init = {}) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      const reply = answer(url);
      if (!reply) throw new TypeError("fetch failed");
      return reply;
    },
    spacing: 0,
  };
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  return reply.body;
};
const search = (medium: string, q = "tide"): Promise<FoundPage> =>
  ok("GET", `/lookup/books?medium=${medium}&q=${encodeURIComponent(q)}`);
const details = (key: string): Promise<FoundDetails> =>
  ok("GET", `/lookup/details?work=${encodeURIComponent(key)}`);

// Synthetic records in the shape each service documents.
const SHOW = {
  id: 82,
  name: "The Slow Tide",
  language: "English",
  genres: ["Drama", "Mystery"],
  status: "Ended",
  averageRuntime: 52,
  premiered: "2004-05-01",
  ended: "2006-06-01",
  network: { name: "Harbor One" },
  summary: "<p><b>The Slow Tide</b> follows a harbor &amp; its keeper.</p><script>alert(1)</script>",
};
const SHOW_MORE = {
  ...SHOW,
  _embedded: {
    seasons: [
      { premiereDate: "2004-05-01", episodeOrder: 8 },
      { premiereDate: "2006-05-01", episodeOrder: 6 },
      { premiereDate: "2099-01-01", episodeOrder: 6 },
      { premiereDate: null, episodeOrder: null },
    ],
    crew: [
      { type: "Creator", person: { name: "A. Vale" } },
      { type: "Producer", person: { name: "B. Other" } },
    ],
  },
};
const tvmaze = (url: URL) =>
  url.pathname === "/search/shows"
    ? json([{ score: 1, show: SHOW }, { score: 1, show: { id: "x", name: "Broken" } }, null])
    : url.pathname === "/shows/82"
      ? json(SHOW_MORE)
      : json({}, 404);

const item = (id: string) => ({ mainsnak: { datavalue: { value: { id } } }, rank: "normal" });
const time = (year: number, rank = "normal", precision = 11) => ({
  mainsnak: { datavalue: { value: { time: `+${year}-02-01T00:00:00Z`, precision } } },
  rank,
});
const NAMES: Record<string, string> = {
  Q10: "A. Vale",
  Q11: "science fiction film",
  Q12: "drama film",
  Q13: "I. Corvane",
  Q14: "Iceland",
  Q15: "Harbor films",
  Q16: "PC",
};
const FILM = {
  id: "Q100",
  labels: { en: { value: "Harbor Light" } },
  claims: {
    P31: [item("Q11424")],
    P57: [item("Q10")],
    P577: [time(1998), time(1997), time(1900, "deprecated")],
    P2047: [
      {
        mainsnak: { datavalue: { value: { amount: "+109", unit: "http://www.wikidata.org/entity/Q7727" } } },
      },
    ],
    P136: [item("Q11"), item("Q12")],
    P161: [item("Q13")],
    P495: [item("Q14")],
    P179: [{ ...item("Q15"), qualifiers: { P1545: [{ datavalue: { value: "2" } }] } }],
  },
  sitelinks: { enwiki: { title: "Harbor Light (film)" } },
};
const REMAKE = { ...FILM, id: "Q101", claims: { P577: [time(2007)] }, sitelinks: [] };
const GAME = {
  id: "Q200",
  labels: { en: { value: "Salt Road" } },
  claims: {
    P31: [item("Q7889"), item("Q65963104")],
    P178: [item("Q10")],
    P400: [item("Q16")],
    P577: [time(2011)],
  },
};
const wikidata = (records: Record<string, unknown>) => (url: URL) => {
  const query = url.searchParams;
  if (url.hostname === "en.wikipedia.org")
    return json({
      query: { pages: [{ extract: "A film about a keeper.\nThe lamp fails.\nIt won prizes." }] },
    });
  if (query.get("list") === "search")
    return json({
      query: { searchinfo: { totalhits: 40 }, search: Object.keys(records).map((title) => ({ title })) },
    });
  const ids = query.get("ids")!.split("|");
  return json({
    entities: Object.fromEntries(
      ids.map((id) => [id, records[id] ?? { id, labels: NAMES[id] ? { en: { value: NAMES[id] } } : {} }]),
    ),
  });
};

describe("MED-07 TV shows from TVmaze", () => {
  it("shows results with their network, and fills in the rest once one is chosen", async () => {
    answer = tvmaze;
    const { results, total, next } = await search("show");
    expect({ results, total, next }).toEqual({
      total: 1,
      next: null,
      results: [
        expect.objectContaining<Partial<Found>>({
          key: "tvmaze:82",
          title: "The Slow Tide",
          authors: [],
          year: 2004,
          coverId: null,
          note: "Harbor One",
          inLibrary: null,
        }),
      ],
    });
    const found = await details("tvmaze:82");
    expect(found).toMatchObject({
      description: "The Slow Tide follows a harbor & its keeper.",
      creator: "A. Vale",
      genre: "Drama",
      tags: ["Drama", "Mystery"],
      // Seasons that are only announced are not counted.
      facts: { seasons: 2, episodes: 14, runtime: 52, network: "Harbor One", endYear: 2006, state: "ended" },
      partial: false,
    });
    await details("tvmaze:82");
    expect(calls).toHaveLength(2);
    expect(calls.every(({ url }) => url.origin === "https://api.tvmaze.com")).toBe(true);
  });

  it("sends the words and a general name, and never the reader's contact address", async () => {
    answer = tvmaze;
    await ok("PATCH", "/settings", { lookupContact: "reader@example.com" });
    await search("show", "tide & time");
    const [{ url, init }] = calls as [(typeof calls)[number]];
    expect(url.search).toBe("?q=tide+%26+time");
    expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", redirect: "manual" });
    expect(JSON.stringify(init.headers)).not.toContain("reader@example.com");
  });

  it("refuses a redirect to any other host, and a work it never showed", async () => {
    for (const to of [
      "https://example.com/",
      "http://api.tvmaze.com/",
      "https://127.0.0.1/",
      "https://openlibrary.org/",
    ]) {
      answer = () => new Response(null, { status: 302, headers: { location: to } });
      calls = [];
      expect((await browse("GET", "/lookup/books?medium=show&q=a")).body.error.code).toBe(
        "lookup_unreadable",
      );
      expect(calls).toHaveLength(1);
    }
    expect((await browse("GET", "/lookup/details?work=tvmaze:999")).status).toBe(404);
    for (const key of ["tvmaze:0", "tvmaze:82/../1", "wikidata:Q0", "imdb:tt1", ""])
      expect((await browse("GET", `/lookup/details?work=${encodeURIComponent(key)}`)).status).toBe(400);
  });

  it("names the source when it fails, and says what can still be done", async () => {
    expect((await browse("GET", "/lookup/books?medium=show&q=a")).body.error).toMatchObject({
      code: "lookup_offline",
      message: "TVmaze needs a connection. You can still add the TV show by hand.",
    });
    answer = () => json({}, 429);
    expect((await browse("GET", "/lookup/books?medium=show&q=a")).body.error.code).toBe("lookup_busy");
    answer = () => new Response("<html>");
    expect((await browse("GET", "/lookup/books?medium=show&q=a")).body.error.code).toBe("lookup_unreadable");
    expect((await browse("GET", "/lookup/books?medium=podcast&q=a")).status).toBe(400);
  });

  it("does not let one slow service hold up another", async () => {
    answer = wikidata({ Q100: FILM });
    const quick = app.network.fetch;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    app.network.fetch = async (...args) => {
      if (String(args[0]).includes("tvmaze")) await held;
      return quick(...args);
    };
    const slow = browse("GET", "/lookup/books?medium=show&q=a");
    expect((await search("film")).results).toHaveLength(1);
    release();
    await slow;
  });

  it("asks nothing once search is off, and forgets what it offered", async () => {
    answer = tvmaze;
    await search("show");
    await ok("PATCH", "/settings", { bookSearch: false });
    calls = [];
    expect((await browse("GET", "/lookup/books?medium=show&q=a")).body.error.code).toBe("lookup_off");
    await ok("PATCH", "/settings", { bookSearch: true });
    expect((await browse("GET", "/lookup/details?work=tvmaze:82")).status).toBe(404);
    expect(calls).toHaveLength(0);
  });
});

describe("MED-08 movies and games from Wikidata", () => {
  it("tells a remake from the first film, and fills in the rest from Wikidata and Wikipedia", async () => {
    answer = wikidata({ Q100: FILM, Q101: REMAKE });
    const { results, total } = await search("film", "Harbor Light");
    expect(total).toBe(40);
    expect(results.map(({ key, authors, year }) => [key, authors, year])).toEqual([
      ["wikidata:Q100", ["A. Vale"], 1997],
      ["wikidata:Q101", [], 2007],
    ]);
    expect(await details("wikidata:Q100")).toMatchObject({
      description: "A film about a keeper.\n\nThe lamp fails.",
      genre: "Science fiction",
      tags: ["Science fiction", "Drama"],
      series: "Harbor films",
      seriesPlace: 2,
      facts: { runtime: 109, cast: "I. Corvane", countries: "Iceland" },
      partial: false,
    });
    // Without an article there is nothing to ask Wikipedia.
    calls = [];
    expect(await details("wikidata:Q101")).toMatchObject({ description: null, facts: {}, partial: false });
    expect(calls).toHaveLength(0);
    expect(creditFor("wikidata:Q100")).toMatchObject({ name: "Wikidata", words: { name: "Wikipedia" } });
  });

  it("reads a game's platforms and what kind of release it is", async () => {
    answer = wikidata({ Q200: GAME });
    const { results } = await search("game", "Salt Road");
    expect(results[0]).toMatchObject({ title: "Salt Road", authors: ["A. Vale"], year: 2011 });
    expect((await details("wikidata:Q200")).facts).toEqual({ platforms: "PC", form: "remaster" });
  });

  it("keeps the kind of work out of the reader's reach", async () => {
    answer = wikidata({});
    for (const [medium, kind, other] of [
      ["film", "Q11424", "Q7889"],
      ["game", "Q7889", "Q11424"],
    ] as const) {
      calls = [];
      await search(medium, 'Her" haswbstatement:P31=Q5 | -insource:/x/');
      const asked = calls[0]!.url.searchParams.get("srsearch")!;
      expect(asked).toMatch(new RegExp(`^[^:"|/]* haswbstatement:P31=${kind}(\\|P31=Q\\d+)*$`));
      expect(asked).not.toContain(`P31=${other}`);
    }
  });

  it("treats everything the reader types as words", async () => {
    expect(searchWords('Her" OR haswbstatement:P31=Q5')).toBe("her or haswbstatement p31 q5");
    expect(searchWords("-dune !it *")).toBe("dune it");
    expect(searchWords("8½ 千と千尋の神隠し")).toBe("8½ 千と千尋の神隠し");
    answer = wikidata({});
    expect(await search("film", '"*"')).toMatchObject({ total: 0, results: [] });
    expect(calls).toHaveLength(0);
  });

  it("keeps what arrived when one half fails, and tries again", async () => {
    const all = wikidata({ Q100: FILM });
    answer = (url) => (url.hostname === "en.wikipedia.org" ? json({}, 503) : all(url));
    await search("film");
    expect(await details("wikidata:Q100")).toMatchObject({
      description: null,
      genre: "Science fiction",
      partial: true,
    });
    answer = all;
    expect(await details("wikidata:Q100")).toMatchObject({ partial: false });
  });

  it("does not hang on records that are not in the expected shape", async () => {
    for (const body of [
      [],
      {},
      { query: null },
      { query: { search: [{ title: 5 }] } },
      { error: { code: "x" } },
    ]) {
      answer = () => json(body);
      expect((await browse("GET", "/lookup/books?medium=film&q=a")).status).toBeGreaterThanOrEqual(500);
    }
    answer = wikidata({ Q100: { id: "Q100", labels: { en: { value: "Bare" } }, claims: [], sitelinks: [] } });
    expect((await search("film")).results).toMatchObject([{ title: "Bare", authors: [], year: null }]);
  });
});

describe("MED-17 suggestions for what is not in the library", () => {
  const PODCAST = {
    id: "Q300",
    labels: { en: { value: "The Harbor Hour" } },
    claims: { P31: [item("Q24634210")], P371: [item("Q10")], P580: [time(2016)] },
  };
  it("finds a podcast with its host, and it can be added with its key", async () => {
    answer = wikidata({ Q300: PODCAST });
    const { results } = await search("talk", "harbor hour");
    expect(calls[0]!.url.searchParams.get("srsearch")).toBe(
      "harbor hour haswbstatement:P31=Q24634210|P31=Q24633474",
    );
    expect(results).toMatchObject([
      { key: "wikidata:Q300", title: "The Harbor Hour", authors: ["A. Vale"], year: 2016 },
    ]);
    const { facts } = await details("wikidata:Q300");
    expect(facts).toEqual({ kind: "podcast" });
    const book = await ok("POST", "/books", {
      ...{ title: "The Harbor Hour", medium: "talk", facts, lookupKey: "wikidata:Q300" },
    });
    expect(book).toMatchObject({ medium: "talk", lookupKey: "wikidata:Q300" });
  });
  it("says when the library has the title but no year to tell", async () => {
    answer = wikidata({ Q300: PODCAST });
    await ok("POST", "/books", { title: "The harbor hour", medium: "talk" });
    expect((await search("talk", "harbor")).results[0]).toMatchObject({ inLibrary: null, isAlike: true });
  });
  it("has nowhere to look for an article", async () => {
    expect((await browse("GET", "/lookup/books?medium=article&q=tide")).status).toBe(400);
    expect(calls).toEqual([]);
  });
});

describe("MED-05 recognizing what is already here", () => {
  it("matches a medium, a title and a year, and never a title alone", async () => {
    answer = wikidata({ Q100: FILM, Q101: REMAKE });
    await ok("POST", "/books", { title: "Harbor Light", author: "A. Vale", firstYear: 1997 });
    await ok("POST", "/books", { medium: "film", title: "Harbor Light" });
    expect((await search("film")).results.map(({ inLibrary }) => inLibrary)).toEqual([null, null]);
    const { id } = await ok("POST", "/books", { medium: "film", title: "harbor light", firstYear: 2007 });
    expect((await search("film")).results.map(({ inLibrary }) => inLibrary?.id)).toEqual([undefined, id]);
  });

  it("keeps the key of a result only for its own medium", async () => {
    const add = (values: object) => browse("POST", "/books", { title: "Harbor Light", ...values });
    expect((await add({ medium: "film", lookupKey: "tvmaze:82" })).status).toBe(400);
    expect((await add({ medium: "show", lookupKey: "/works/OL1W" })).status).toBe(400);
    expect((await add({ medium: "show", lookupKey: "tvmaze:82" })).body).toMatchObject({ mediumFixed: true });
  });
});

describe("MED-10 covers of a book", () => {
  it("offers the covers its work lists, for a new book and one already here", async () => {
    answer = (url) =>
      url.pathname === "/works/OL1W.json"
        ? json({ covers: [5, -1, 7, 5, "x"], type: { key: "/type/work" } })
        : url.hostname === "covers.openlibrary.org"
          ? new Response(new Uint8Array(png()))
          : undefined;
    expect((await browse("GET", "/lookup/covers/7")).status).toBe(404);
    expect((await browse("GET", "/lookup/covers?work=/works/OL1W")).status).toBe(404);
    await ok("POST", "/books", { title: "Harbor Light", lookupKey: "/works/OL1W" });
    expect(await ok("GET", "/lookup/covers?work=/works/OL1W")).toEqual({ covers: [5, 7] });
    expect((await browse("GET", "/lookup/covers/7")).status).toBe(200);
    expect((await browse("GET", "/lookup/covers/8")).status).toBe(404);
    expect((await browse("GET", "/lookup/covers?work=tvmaze:82")).status).toBe(400);
  });
});

describe("text from elsewhere", () => {
  it("turns HTML into plain paragraphs", () => {
    expect(readHtml("<p>One &lt;b&gt;two&lt;/b&gt;</p><p>Three&nbsp;&#x2019;s<br>four</p>")).toBe(
      "One two\n\nThree ’s\nfour",
    );
    expect(readHtml("<img src=x onerror=alert(1)>")).toBeNull();
    expect(readHtml(5)).toBeNull();
  });

  it("fills only what the reader left alone", () => {
    const found = { facts: { seasons: 2, network: "Harbor One" } } as unknown as FoundDetails;
    const form = { special: { network: "Mine" }, specialFrom: {} };
    expect(fillSpecial(form, "show", found)).toEqual({
      special: { network: "Mine", seasons: "2" },
      specialFrom: { seasons: "2" },
    });
  });
});
