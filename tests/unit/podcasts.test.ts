import type { FoundDetails, FoundPage } from "@/features/lookup/shared/lookup";
import { creditFor } from "@/features/lookup/shared/lookup";
import { decodeFeed, hostName, readFeed } from "@/features/lookup/server/feed";
import { networkFor } from "@/server/platform/network";
import { NotPublicError } from "@/server/platform/public-web";
import { png } from "./support/images";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
/** Every address asked, on the search service and on the web. */
let asked: string[];
let found: unknown;
/** What the web answers. Undefined is a lost connection. */
let web: (url: URL) => Response | undefined;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
  asked = [];
  found = { results: [HOUR] };
  web = (url) =>
    url.pathname === "/feed"
      ? new Response(FEED, { headers: { "content-type": "application/rss+xml" } })
      : url.pathname === "/hour.png"
        ? new Response(new Uint8Array(png(20)), { headers: { "content-type": "image/png" } })
        : new Response("", { status: 404 });
  app.network = {
    ...networkFor("personal", {}),
    fetch: async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return new Response(JSON.stringify(found));
    },
    page: async (url) => {
      asked.push(url.href);
      if (url.hostname === "inside.example") throw new NotPublicError("not public");
      const reply = web(url);
      if (!reply) throw new TypeError("fetch failed");
      return reply;
    },
    spacing: 0,
  };
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  return reply.body;
};
const search = (q = "harbor hour"): Promise<FoundPage> =>
  ok("GET", `/lookup/books?medium=talk&q=${encodeURIComponent(q)}`);
const details = (key = "podcastindex:41"): Promise<FoundDetails> =>
  ok("GET", `/lookup/details?work=${encodeURIComponent(key)}`);

// Synthetic records in the shape the service answered with on 2026-12-30.
const HOUR = {
  collectionId: 41,
  collectionName: "The Harbor Hour",
  artistName: "Harbor Radio",
  feedUrl: "https://feeds.example/feed",
  artworkUrl600: "https://feeds.example/small.png",
  genres: ["Society &amp; Culture", "History", "Podcasts"],
  trackCount: 12,
};
const named = (id: number, collectionName: string) => ({ ...HOUR, collectionId: id, collectionName });
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:itunes="i" xmlns:podcast="p" xmlns:content="c"><channel>
<title>The Harbor Hour</title>
<itunes:author>Harbor Radio</itunes:author>
<podcast:person role="host">R. Moss</podcast:person>
<podcast:person>A. Vale</podcast:person>
<podcast:person role="editor">B. Other</podcast:person>
<itunes:summary>Short.</itunes:summary>
<description><![CDATA[<p>Keepers talk about <b>lamps</b> &amp; tides.</p><script>alert(1)</script>]]></description>
<image><title>A title for the picture</title><url>https://feeds.example/other.png</url></image>
<itunes:image href="/hour.png"/>
<item><title>Why lamps go out</title><itunes:author>A guest</itunes:author>
<description>An episode with a much longer description than the show itself has, which is not about the show.</description>
<itunes:image href="/episode.png"/></item>
</channel></rss>`;

describe("MED-18 podcasts", () => {
  it("puts the title that was typed first and offers no episode", async () => {
    found = {
      results: [
        named(1, "Harbor News Hourly"),
        named(2, "Behind the Harbor Hour"),
        named(3, "Harbor hour!"),
        named(4, "Harbor Hour: After Dark"),
        { ...named(5, "Without an address"), feedUrl: "file:///etc/hosts" },
        { ...named(6, "x"), collectionId: "six" },
        null,
      ],
    };
    const { results, total, next } = await search();
    expect(results.map(({ title }) => title)).toEqual([
      "Harbor hour!",
      "Harbor Hour: After Dark",
      "Behind the Harbor Hour",
      "Harbor News Hourly",
    ]);
    expect({ total, next }).toEqual({ total: 4, next: null });
    expect(results[0]).toMatchObject({ key: "podcastindex:3", authors: ["Harbor Radio"], year: null });
    expect(asked).toEqual(["https://api.podcastindex.org/search?term=harbor+hour"]);
  });

  it("reads the show's own feed only when it is chosen", async () => {
    await search();
    expect(asked).toHaveLength(1);
    const more = await details();
    expect(asked.slice(1)).toEqual(["https://feeds.example/feed"]);
    expect(more).toMatchObject({
      description: "Keepers talk about lamps & tides.",
      creator: "R. Moss, A. Vale",
      genre: "Society & Culture",
      tags: ["Society & Culture", "History"],
      facts: { kind: "podcast" },
      partial: false,
    });
    const reply = await browse("GET", `/lookup/article/pictures/${more.picture}`);
    expect(reply.status).toBe(200);
    expect(asked.at(-1)).toBe("https://feeds.example/hour.png");
    // Asked once, then kept.
    await details();
    expect(asked).toHaveLength(3);
  });

  it("keeps what the search said when the feed cannot be read, and can try again", async () => {
    await search();
    for (const reply of [
      undefined,
      new Response("", { status: 500 }),
      new Response("<html><body>Gone</body></html>"),
    ]) {
      web = () => reply;
      expect(await details()).toMatchObject({
        ...{ description: null, creator: null, genre: "Society & Culture", partial: true },
        ...{ facts: { kind: "podcast" }, picture: expect.any(String) },
      });
    }
    web = () => new Response(FEED);
    expect((await details()).partial).toBe(false);
  });

  it("offers another try when time ran out before the show was described", async () => {
    app.network = { ...app.network, deadline: 100 };
    const { page } = app.network;
    app.network.page = async (url, options) => {
      await page!(url, options);
      const start = new TextEncoder().encode("<rss><channel><title>The Harbor Hour</title>");
      return new Response(
        new ReadableStream({
          start(stream) {
            stream.enqueue(start);
            options.signal.addEventListener("abort", () => stream.error(options.signal.reason));
          },
        }),
      );
    };
    await search();
    expect((await details()).partial).toBe(true);
  });

  it("never opens a feed that is not on the public web", async () => {
    found = { results: [{ ...HOUR, feedUrl: "http://inside.example/feed" }] };
    await search();
    expect((await details()).partial).toBe(true);
  });

  it("asks nothing with search off, or about a show no search offered", async () => {
    expect((await browse("GET", "/lookup/details?work=podcastindex:41")).status).toBe(404);
    await search();
    await ok("PATCH", "/settings", { bookSearch: false });
    asked = [];
    expect((await browse("GET", "/lookup/details?work=podcastindex:41")).status).toBe(409);
    expect((await browse("GET", "/lookup/books?medium=talk&q=a")).status).toBe(409);
    expect(asked).toEqual([]);
  });

  it("is added with its key and recognized afterwards", async () => {
    await ok("POST", "/books", { title: "The harbor hour", medium: "talk", author: "Someone" });
    expect((await search()).results[0]).toMatchObject({ inLibrary: null, isAlike: true });
    const old = { title: "The Harbor Hour", medium: "talk", author: "R. Moss", lookupKey: "wikidata:Q300" };
    const wikidata = await ok("POST", "/books", old);
    expect((await search()).results[0]).toMatchObject({ inLibrary: null, isAlike: true });
    expect(wikidata.lookupKey).toBe("wikidata:Q300");
    const { id } = await ok("POST", "/books", {
      ...{ title: "The Harbor Hour", medium: "talk", facts: { kind: "podcast" } },
      lookupKey: "podcastindex:41",
    });
    expect((await search()).results[0]!.inLibrary).toEqual({ id, hidden: false });
    expect(creditFor("podcastindex:41")).toMatchObject({ name: "Podcast Index", words: null });
    expect(
      (await browse("POST", "/books", { title: "a", medium: "film", lookupKey: "podcastindex:41" })).status,
    ).toBe(400);
  });

  it("recognizes one added by hand by its title and host", async () => {
    const { id } = await ok("POST", "/books", {
      ...{ title: "The harbor hour", medium: "talk", author: "Harbor radio" },
    });
    expect((await search()).results[0]!.inLibrary).toEqual({ id, hidden: false });
  });
});

describe("MED-19 feeds", () => {
  const AT = "https://feeds.example/feed";
  it("reads only what the show says about itself", () => {
    expect(readFeed(FEED, AT)).toEqual({
      title: "The Harbor Hour",
      description: "Keepers talk about lamps & tides.",
      host: "R. Moss, A. Vale",
      picture: "https://feeds.example/hour.png",
    });
  });
  it("falls back to the author and the plain picture", () => {
    const plain = `<rss><channel><title>A &amp; B</title><itunes:author>R. Moss</itunes:author>
      <description>&lt;p&gt;Two &amp;amp; two&lt;/p&gt;</description>
      <image><url> https://feeds.example/other.png </url></image></channel></rss>`;
    expect(readFeed(plain, AT)).toEqual({
      ...{ title: "A & B", description: "Two & two", host: "R. Moss" },
      picture: "https://feeds.example/other.png",
    });
  });
  it("keeps whole names that fit the field, and bare markup in a description", () => {
    const names = Array.from({ length: 5 }, (_, at) => `${at} ${"keeper ".repeat(14).trim()}`);
    const people = names.map((name) => `<podcast:person>${name}</podcast:person>`).join("");
    const read = readFeed(
      `<rss><channel><title>Tom &amp;amp; Ann</title>${people}
      <description><p>One <b>two</b>.</p><script>alert(1)</script><p>Three.</p></description>
      <link>https://feeds.example</link></channel></rss>`,
      AT,
    )!;
    expect(read.host).toBe(names.slice(0, 2).join(", "));
    expect(read).toMatchObject({ title: "Tom & Ann", description: "One two.\n\nThree." });
  });
  it("reads the start of a feed that was cut off, and nothing from another file", () => {
    expect(readFeed(FEED.slice(0, FEED.indexOf("Why lamps")), AT)?.host).toBe("R. Moss, A. Vale");
    expect(readFeed("<html><head><title>Gone</title></head></html>", AT)).toBeNull();
    expect(readFeed("", AT)).toBeNull();
  });
  it("loads nothing a feed names and expands no entities of its own", () => {
    const evil = `<!DOCTYPE rss [<!ENTITY a "aaaa"><!ENTITY f SYSTEM "file:///etc/hosts">]>
      <rss><channel><title>T</title><description>&f; and &a;</description>
      <itunes:image href="javascript:alert(1)"/></channel></rss>`;
    expect(readFeed(evil, AT)).toMatchObject({ description: "&f; and &a;", picture: null });
  });
  it("stops at a feed that nests without end or repeats itself", () => {
    const started = performance.now();
    readFeed(`<rss><channel><title>T</title>${"<a>".repeat(400_000)}`, AT);
    const people = readFeed(
      `<rss><channel><title>T</title>${"<podcast:person>R. Moss</podcast:person>".repeat(20_000)}`,
      AT,
    );
    expect(people?.host).toBe("R. Moss");
    expect(performance.now() - started).toBeLessThan(5000);
  });
  it("takes a name, and no address or life story", () => {
    expect(hostName("moss@harbor.example (R. Moss)")).toBe("R. Moss");
    expect(hostName("moss@harbor.example")).toBe("");
    expect(hostName("Tom &amp; Ann")).toBe("Tom & Ann");
    expect(hostName("R. Moss & A. Vale (Harbor Radio)")).toBe("R. Moss & A. Vale (Harbor Radio)");
    expect(hostName("R. Moss has studied lamps for thirty years. ".repeat(4))).toBe("");
  });
  it("reads letters by the name the file or its header gives", () => {
    const old = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><rss>Caf\u00e9</rss>', "latin1");
    expect(decodeFeed(old, "text/xml")).toContain("Café");
    expect(decodeFeed(Buffer.from("<rss>Café</rss>"), "text/xml; charset=utf-8")).toContain("Café");
    expect(decodeFeed(Buffer.from("<rss>Café</rss>"), "text/xml; charset=nothing")).toContain("Café");
  });
});
