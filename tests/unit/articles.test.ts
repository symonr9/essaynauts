import { eq } from "drizzle-orm";
import http from "node:http";
import os from "node:os";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { cleanAddress, sameAddresses } from "@/features/library/shared/address";
import { fillArticle, NO_FACTS } from "@/features/library/shared/fill";
import type { Book } from "@/features/library/shared/library";
import { decodePage, readPage } from "@/features/lookup/server/article-page";
import type { ArticleReply } from "@/features/lookup/shared/lookup";
import { auditEvent, book, planet } from "@/server/db/schema";
import { isPublicAddress, NotPublicError, openPublicPage, publicLookup } from "@/server/platform/public-web";
import { networkFor } from "@/server/platform/network";
import { png } from "./support/images";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
let asked: string[];
/** What the web answers, by address. Undefined is a lost connection. */
let answer: (url: URL) => Response | undefined;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
  asked = [];
  answer = () => undefined;
  app.network = {
    ...app.network,
    page: async (url) => {
      asked.push(url.href);
      if (url.hostname === "inside.example") throw new NotPublicError("not public");
      const reply = answer(url);
      if (!reply) throw new TypeError("fetch failed");
      return reply;
    },
  };
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  app.testClock.advance(1000);
  return reply.body;
};
const add = (values: object): Promise<Book> =>
  ok("POST", "/books", { title: "The Slow Tide", medium: "article", ...values });
const change = (item: Book, values: object): Promise<Book> =>
  ok("PATCH", `/books/${item.id}`, { baseRevision: item.revision, ...values });
const lookup = (url: string, again = false) => browse("POST", "/lookup/article", { url, again });
const found = async (url: string) => {
  const reply = await lookup(url);
  if (reply.status !== 200) throw new Error(reply.text);
  return reply.body as ArticleReply;
};
const html = (text: string, type = "text/html; charset=utf-8") =>
  new Response(text, { headers: { "content-type": type } });
const moved = (to: string) => new Response(null, { status: 302, headers: { location: to } });
const planets = (id: string) => app.db.select().from(planet).where(eq(planet.bookId, id)).all().length;

/** The same address with a made-up reader's name in it. */
const withName = (address: string) => Object.assign(new URL(address), { username: "reader" }).href;
const LINK = "https://www.harbor.example/story";
const PAGE = `<!doctype html><html><head>
<title>The Slow Tide | Harbor Review</title>
<link rel="canonical" href="https://www.harbor.example/story">
<meta property="og:title" content="The Slow Tide &amp; its keeper">
<meta property="og:site_name" content="Harbor Review">
<meta property="og:description" content="A harbor and its <b>keeper</b>.">
<meta property="og:image" content="/tide.png">
<meta property="article:published_time" content="2025-03-04T23:30:00-05:00">
<meta property="article:tag" content="Harbors">
<meta name="author" content="By A. Vale">
</head><body><article><p>${"tide ".repeat(690)}</p></article><script>alert(1)</script></body></html>`;

describe("ART-01 articles in the library", () => {
  it("keeps an article with its address and details", async () => {
    const item = await add({
      url: ` ${LINK}?utm_source=mail&page=2#end `,
      facts: { site: "Harbor Review", published: "2025-03-04", minutes: 3 },
    });
    expect(item).toMatchObject({
      medium: "article",
      url: `${LINK}?page=2`,
      facts: { site: "Harbor Review", published: "2025-03-04", minutes: 3 },
    });
    expect(await change(item, { url: "" })).toMatchObject({ url: null });
  });

  it("refuses an address that is not a web page, and one on another medium", async () => {
    for (const values of [
      { url: "javascript:alert(1)" },
      { url: "file:///etc/hosts" },
      { url: withName("https://harbor.example/") },
      { medium: "book", url: LINK },
      { facts: { published: "2025-02-30" } },
    ])
      expect((await browse("POST", "/books", { title: "x", medium: "article", ...values })).status).toBe(400);
    const novel = await add({ medium: "book" });
    expect((await browse("PATCH", `/books/${novel.id}`, { baseRevision: 1, url: LINK })).status).toBe(400);
  });

  it("lets go of the address when the article turns out to be something else", async () => {
    const item = await add({ url: LINK });
    const film = await change(item, { medium: "film" });
    expect(film).toMatchObject({ medium: "film", url: null });
    // Everything but an article has a world from the beginning.
    expect(planets(film.id)).toBe(1);
  });
});

describe("ART-02 the world of an article", () => {
  it("appears at the first start, once, with the Flora", async () => {
    const item = await add({ url: LINK });
    expect(planets(item.id)).toBe(0);
    expect(item.discoveries).toEqual({ planetRevealed: false, started: false, finished: false });
    expect(await ok("GET", `/worlds/${item.id}`)).toEqual({ world: null, waiting: 0, isDynamic: false });
    const read = await change(item, { status: "finished" });
    expect(read.discoveries).toEqual({ planetRevealed: true, started: true, finished: true });
    expect(read.readCount).toBe(1);
    const again = await change(await change(read, { status: "unread" }), { status: "reading" });
    expect(again.discoveries.planetRevealed).toBe(true);
    expect(planets(item.id)).toBe(1);
  });

  it("appears when reading starts, before it is finished", async () => {
    const reading = await change(await add({}), { status: "reading" });
    expect(reading.discoveries).toEqual({ planetRevealed: true, started: true, finished: false });
    expect(planets(reading.id)).toBe(1);
    expect((await change(reading, { status: "finished" })).discoveries.finished).toBe(true);
    expect(planets(reading.id)).toBe(1);
  });

  it("is kept by a movie that turns out to be an article", async () => {
    const item = await change(await add({ medium: "film" }), { medium: "article" });
    expect(item.discoveries).toMatchObject({ planetRevealed: true, started: false });
    expect(planets(item.id)).toBe(1);
  });

  it("is there at once for an article that is added as read", async () => {
    expect(planets((await add({ status: "finished" })).id)).toBe(1);
  });

  it("keeps the place of an unread article in its series", async () => {
    const one = await add({ series: "Tides", seriesPlace: 1, status: "finished" });
    const two = await add({ title: "Ebb", series: "Tides", seriesPlace: 2 });
    const system = await ok("GET", `/worlds/${one.id}/system`);
    expect(system.series.slots.map((slot: { bookId: string }) => slot.bookId)).toEqual([one.id, two.id]);
  });
});

describe("ART-03 what a page says about itself", () => {
  const read = (body: string, link = LINK) => readPage(body, link, link);

  it("reads Open Graph details as plain text", () => {
    expect(read(PAGE)).toMatchObject({
      title: "The Slow Tide & its keeper",
      url: LINK,
      year: 2025,
      picture: "https://www.harbor.example/tide.png",
      details: {
        description: "A harbor and its keeper.",
        creator: "A. Vale",
        tags: ["Harbors"],
        // The day as the page wrote it, not the next day in UTC.
        facts: { site: "Harbor Review", published: "2025-03-04", minutes: 3 },
      },
    });
  });

  it("prefers structured data, nested or beside damaged data", () => {
    const data = {
      "@graph": [
        { "@type": "WebSite", name: "Harbor" },
        {
          "@type": ["NewsArticle"],
          headline: "Ebb &amp; flow",
          author: [{ name: "A. Vale" }, { name: "B. Moss" }, "A. Vale", { url: "x" }],
          datePublished: "2024-01-02",
          publisher: { name: "The Harbor" },
          image: [{ url: "https://pics.example/a.jpg" }],
          wordCount: "460",
        },
      ],
    };
    const page = read(
      `<title>x</title><script type="application/ld+json">{oops</script><script type="application/ld+json">${JSON.stringify(data)}</script>`,
    );
    expect(page).toMatchObject({
      title: "Ebb & flow",
      picture: "https://pics.example/a.jpg",
      details: {
        creator: "A. Vale, B. Moss",
        facts: { site: "The Harbor", published: "2024-01-02", minutes: 2 },
      },
    });
  });

  it("falls back to the title of a plain page and leaves the rest empty", () => {
    expect(
      read("<title>\n Notes on tides - harbor.example </title><svg><title>Logo</title></svg><p>Short."),
    ).toEqual({
      title: "Notes on tides",
      url: LINK,
      year: null,
      picture: null,
      details: expect.objectContaining({
        description: null,
        creator: null,
        tags: [],
        facts: { site: "harbor.example" },
      }),
    });
  });

  it("takes the title from the preview, without the name of the site", () => {
    const data = JSON.stringify({
      "@type": "Article",
      headline: "the rise and fall of the sea",
      name: "Tide",
    });
    const page = readPage(
      `<meta property="og:title" content="Tide - Wikipedia"><script type="application/ld+json">${data}</script>`,
      "https://en.wikipedia.org/wiki/Tide",
      "https://en.wikipedia.org/wiki/Tide",
    );
    expect(page.title).toBe("Tide");
    expect(read("<title>Ebb - a memoir</title>").title).toBe("Ebb - a memoir");
    expect(read("<title>Salt - and tide - Harbor</title>").title).toBe("Salt - and tide");
  });

  it("removes characters that hide or reorder text, and does not take an address for a name", () => {
    const page = read(
      `<meta property="og:title" content="Tide\u202e\u200b end"><meta property="article:author" content="https://social.example/vale">`,
    );
    expect(page.title).toBe("Tide end");
    expect(page.details.creator).toBeNull();
  });

  it("trusts a page's address for itself only on its own site", () => {
    const own = (href: string, asked = LINK, reached = LINK) =>
      readPage(`<title>x</title><link rel="canonical" href="${href}">`, asked, reached).url;
    expect(own("/story-in-full?utm_source=x")).toBe("https://www.harbor.example/story-in-full");
    expect(own("https://elsewhere.example/trap")).toBe(LINK);
    expect(own("javascript:alert(1)")).toBe(LINK);
    expect(own("https://www.harbor.example/")).toBe(LINK);
    // A short link gives way to the page it leads to.
    expect(own("", "https://short.example/a", LINK)).toBe(LINK);
  });

  it("reads a page in the character set it names", () => {
    const bytes = Buffer.from('<meta charset="windows-1252"><title>Caf\u00e9</title>', "latin1");
    expect(read(decodePage(bytes, "text/html")).title).toBe("Café");
    expect(read(decodePage(Buffer.from("<title>Café</title>"), "text/html; charset=nonsense")).title).toBe(
      "Café",
    );
  });

  it.each([
    ["many tags", "<meta name=a content=b>".repeat(80_000)],
    ["deep data", `<script type="application/ld+json">${"[".repeat(200_000)}${"]".repeat(200_000)}</script>`],
    ["many attributes", `<a ${"x ".repeat(900_000)}>`],
    ["deep nesting", "<div>".repeat(400_000)],
    ["deep nesting of two kinds", "<p><article>".repeat(160_000)],
  ])("stays quick with %s, and keeps what came before", (_, body) => {
    const started = performance.now();
    expect(read(`<title>Tide</title>${body}`).title).toBe("Tide");
    // The limit is half a second. Without it, nesting takes many times this long.
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it("fills only what the reader has not typed", async () => {
    answer = () => html(PAGE);
    const { found: page } = await found(LINK);
    const form = { facts: { ...NO_FACTS, title: "My own title" }, tags: [], from: { facts: {}, tags: [] } };
    const filled = fillArticle(form, page!);
    expect(filled.facts).toMatchObject({ title: "My own title", author: "A. Vale", firstYear: "2025" });
    // Another link takes away what the first one filled in.
    const other = { ...page!, year: null, details: { ...page!.details, creator: null, tags: [] } };
    expect(fillArticle(filled, other)).toMatchObject({ facts: { author: "", firstYear: "" }, tags: [] });
  });
});

describe("ART-04 reading a link", () => {
  it("asks once, follows redirects and offers only the picture the page named", async () => {
    answer = (url) =>
      url.hostname === "short.example"
        ? moved(LINK)
        : url.pathname === "/tide.png"
          ? new Response(new Uint8Array(png(40)))
          : html(PAGE);
    const { found: page } = await found("short.example/a");
    expect(asked).toEqual(["https://short.example/a", LINK]);
    expect(page).toMatchObject({ title: "The Slow Tide & its keeper", url: LINK });
    // The page never learns where the picture is, and cannot ask for any other.
    expect(JSON.stringify(page)).not.toContain("tide.png");
    const picture = await browse("GET", `/lookup/article/pictures/${page!.picture}`);
    expect(picture.status).toBe(200);
    expect(picture.response.headers.get("content-type")).toBe("image/png");
    expect((await browse("GET", "/lookup/article/pictures/another")).status).toBe(404);
    expect(asked).toHaveLength(3);
  });

  it("names an article the library has without asking its site, and reads it again when told to", async () => {
    answer = () => html(PAGE);
    const item = await add({ url: "http://harbor.example/story/" });
    expect(await found(`${LINK}#part`)).toEqual({
      inLibrary: { id: item.id, title: item.title, hidden: false },
      found: null,
    });
    expect(asked).toEqual([]);
    const again = await lookup(LINK, true);
    expect(again.body.found.title).toBe("The Slow Tide & its keeper");
    // Another address on the same site is another article.
    expect((await found(`${LINK}?id=2`)).inLibrary).toMatchObject({ id: item.id });
    expect(asked).toHaveLength(2);
  });

  const never = () => undefined;
  it.each<[string, string, () => Response | undefined, number, string]>([
    ["a private address", "https://inside.example/", never, 400, "not_public"],
    ["a redirect to a private address", LINK, () => moved("http://inside.example/"), 400, "not_public"],
    ["a redirect that never ends", LINK, () => moved(LINK), 502, "article_refused"],
    ["a page that is gone", LINK, () => new Response("no", { status: 404 }), 404, "article_missing"],
    ["a refusal", LINK, () => new Response("no", { status: 403 }), 502, "article_refused"],
    ["a broken site", LINK, () => new Response("no", { status: 500 }), 503, "article_offline"],
    ["a lost connection", LINK, () => undefined, 503, "article_offline"],
    ["a PDF", LINK, () => html("%PDF", "application/pdf"), 415, "article_unreadable"],
    ["a page without a name", LINK, () => html("<p>hello"), 502, "article_unreadable"],
    ["something else", "ftp://harbor.example/", () => undefined, 400, "invalid_input"],
  ])("explains %s", async (_, link, reply, status, code) => {
    answer = reply;
    const result = await lookup(link);
    expect([result.status, result.body.error?.code ?? result.body.code]).toEqual([status, code]);
    expect(asked.length).toBeLessThanOrEqual(6);
  });

  it("reads only the start of a page that never ends", async () => {
    let sent = 0;
    const chunk = new TextEncoder().encode(" ".repeat(64 * 1024));
    answer = () =>
      new Response(
        new ReadableStream({
          start: (stream) => stream.enqueue(new TextEncoder().encode(PAGE)),
          pull: (stream) => {
            sent += chunk.length;
            stream.enqueue(chunk);
          },
        }),
        { headers: { "content-type": "text/html" } },
      );
    expect((await found(LINK)).found!.title).toBe("The Slow Tide & its keeper");
    expect(sent).toBeLessThan(3 * 1024 * 1024);
  });

  it("refuses a picture that is not one", async () => {
    answer = (url) =>
      url.pathname === "/tide.png" ? html("<svg onload=alert(1)>", "image/png") : html(PAGE);
    const { found: page } = await found(LINK);
    expect((await browse("GET", `/lookup/article/pictures/${page!.picture}`)).status).toBe(404);
  });

  it("lets a newer link replace the one being read, and stops at the time limit", async () => {
    const opened: string[] = [];
    app.network = {
      ...app.network,
      deadline: 200,
      page: (url, { signal }) => {
        opened.push(url.pathname);
        return new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason as Error)),
        );
      },
    };
    const first = lookup("https://harbor.example/one");
    while (!opened.length) await new Promise((resolve) => setTimeout(resolve, 1));
    const second = lookup("https://harbor.example/two");
    expect((await first).body.error.code).toBe("lookup_replaced");
    expect((await second).body.error.code).toBe("article_offline");
    expect(opened).toEqual(["/one", "/two"]);
  });

  it("stops a picture on its way when search is turned off", async () => {
    answer = () => html(PAGE);
    const { found: page } = await found(LINK);
    let arrive: (reply: Response) => void = () => {};
    let opened = 0;
    app.network = {
      ...app.network,
      page: () => {
        opened++;
        return new Promise<Response>((resolve) => (arrive = resolve));
      },
    };
    const waiting = browse("GET", `/lookup/article/pictures/${page!.picture}`);
    while (!opened) await new Promise((resolve) => setTimeout(resolve, 1));
    await ok("PATCH", "/settings", { bookSearch: false });
    arrive(moved("https://elsewhere.example/next.png"));
    expect((await waiting).body.error.code).toBe("lookup_off");
    expect(opened).toBe(1);
  });

  it("asks nothing while search is off, and forgets what it offered", async () => {
    answer = () => html(PAGE);
    const { found: page } = await found(LINK);
    await ok("PATCH", "/settings", { bookSearch: false });
    asked = [];
    expect((await lookup(LINK)).body).toMatchObject({ error: { code: "lookup_off" } });
    expect((await browse("GET", `/lookup/article/pictures/${page!.picture}`)).status).toBe(409);
    await ok("PATCH", "/settings", { bookSearch: true });
    expect((await browse("GET", `/lookup/article/pictures/${page!.picture}`)).status).toBe(404);
    expect(asked).toEqual([]);
  });

  it("shows nothing from a page that arrives after search was turned off", async () => {
    let arrive: (reply: Response) => void = () => {};
    const reply = new Promise<Response>((resolve) => (arrive = resolve));
    let opened = 0;
    app.network = {
      ...app.network,
      page: () => {
        opened++;
        return reply;
      },
    };
    const waiting = lookup(LINK);
    while (!opened) await new Promise((resolve) => setTimeout(resolve, 1));
    await ok("PATCH", "/settings", { bookSearch: false });
    arrive(html(PAGE));
    expect((await waiting).body).toMatchObject({ error: { code: "lookup_off" } });
  });

  it("records where a cover came from, and never an address", async () => {
    const logged: string[] = [];
    const log = jest.spyOn(console, "log").mockImplementation((line: string) => void logged.push(line));
    await lookup("https://harbor.example/lost");
    answer = () => html(PAGE);
    await found(LINK);
    log.mockRestore();
    expect(logged.join()).not.toContain("harbor.example");
    const item = await add({ url: LINK });
    await ok("PUT", `/books/${item.id}/cover?from=page`, png(40));
    expect(app.db.select().from(book).where(eq(book.id, item.id)).get()!.coverSource).toBe("page");
    const events = app.db.select().from(auditEvent).all();
    expect(events.map(({ action }) => action)).toContain("book.cover_from_page");
    expect(JSON.stringify(events)).not.toContain("harbor.example");
  });
});

describe("ART-05 only the public web", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "fe80::1",
    "fe80::1%eth0",
    "fd00::1",
    "2002:7f00:1::",
    "2001::1",
    "2001:db8::1",
    "ff02::1",
    "harbor.example",
  ])("refuses %s", (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(["8.8.8.8", "93.184.216.34", "2606:4700::1111"])("allows %s", (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );

  const lookupOf = (addresses: string[], all: boolean) =>
    new Promise((resolve) => {
      const answers = addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
      const resolver = ((_: string, __: object, done: (error: null, found: object[]) => void) =>
        done(null, answers)) as never;
      publicLookup(resolver)("harbor.example", { all }, (error, address) => resolve(error ?? address));
    });

  it("refuses the addresses of this device and its neighbors", () => {
    const held = { address: "8.8.4.4", family: "IPv4", cidr: null } as os.NetworkInterfaceInfo;
    const held6 = {
      address: "2606:4700::9",
      family: "IPv6",
      cidr: "2606:4700::9/64",
    } as os.NetworkInterfaceInfo;
    const list = jest.spyOn(os, "networkInterfaces").mockReturnValue({ eth0: [held, held6] });
    expect([isPublicAddress("8.8.4.4"), isPublicAddress("2606:4700::9")]).toEqual([false, false]);
    expect([isPublicAddress("2606:4700::1"), isPublicAddress("2606:4700:0:1::1")]).toEqual([false, true]);
    list.mockRestore();
  });

  it("is what every real profile uses", async () => {
    let requests = 0;
    const server = http.createServer((_, response) => {
      requests++;
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const profile of ["development", "demo", "large"] as const) {
      const { page } = networkFor(profile, { ESSAYNAUTS_TEST_LOOKUP_URL: local });
      await expect(page!(new URL(local), options())).rejects.toBeInstanceOf(NotPublicError);
      await expect(page!(new URL("http://127.0.0.1/"), options())).rejects.toBeInstanceOf(NotPublicError);
    }
    expect(requests).toBe(0);
    expect(networkFor("test", {}).page).toBeNull();
    server.close();
  });

  it("refuses a name when any of its addresses is private", async () => {
    expect(await lookupOf(["8.8.8.8"], false)).toBe("8.8.8.8");
    expect(await lookupOf(["8.8.8.8"], true)).toEqual([{ address: "8.8.8.8", family: 4 }]);
    expect(await lookupOf(["8.8.8.8", "10.0.0.1"], true)).toBeInstanceOf(NotPublicError);
    expect(await lookupOf(["::1"], false)).toBeInstanceOf(NotPublicError);
  });

  const options = () => ({ accept: "text/html", signal: AbortSignal.timeout(5000) });
  it.each([
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://[::1]/",
    "http://localhost/",
    "http://8.8.8.8:22/",
    withName("https://8.8.8.8/"),
    "ftp://8.8.8.8/",
  ])("never connects to %s", async (address) => {
    await expect(openPublicPage("test")(new URL(address), options())).rejects.toBeInstanceOf(NotPublicError);
  });

  it("connects to the address it checked, sends nothing about the reader and unpacks the reply", async () => {
    let encoding = "gzip";
    const seen: http.IncomingHttpHeaders[] = [];
    const server = http.createServer((request, response) => {
      seen.push(request.headers);
      response.writeHead(200, {
        "content-type": "text/html",
        "content-encoding": encoding,
        "set-cookie": "a=b",
      });
      response.end(zlib.gzipSync("<title>Tide</title>"));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    // Port 80 is not free for a test, so the request is sent to the stand-in's port on its way out.
    const get = jest
      .spyOn(http, "get")
      .mockImplementation(((url: URL, settings: object, done: never) =>
        http.request(url, { ...settings, port }, done).end()) as never);
    const lookupHere = ((_: string, { all }: { all?: boolean }, done: (...args: unknown[]) => void) =>
      all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4)) as never;
    try {
      const reply = await openPublicPage("Essaynauts/test", lookupHere)(
        new URL("http://harbor.example/a"),
        options(),
      );
      expect(await reply.text()).toBe("<title>Tide</title>");
      expect(reply.headers.get("set-cookie")).toBeNull();
      // The site chooses this word, and it must not reach what every object inherits.
      for (encoding of ["constructor", "__proto__"]) {
        const odd = await openPublicPage("x", lookupHere)(new URL("http://harbor.example/a"), options());
        expect(odd.status).toBe(200);
        await odd.body?.cancel();
      }
      expect(Object.keys(seen[0]!).sort()).toEqual([
        "accept",
        "accept-encoding",
        "connection",
        "host",
        "user-agent",
      ]);
    } finally {
      get.mockRestore();
      server.closeAllConnections();
      server.close();
    }
  });
});

describe("ART-06 addresses", () => {
  it("cleans an address and leaves an ordinary query as it was", () => {
    expect(cleanAddress("Harbor.example/Story")).toBe("https://harbor.example/Story");
    expect(cleanAddress("https://harbor.example/?q=a+b&c=%20")).toBe("https://harbor.example/?q=a+b&c=%20");
    expect(cleanAddress("https://harbor.example/a?fbclid=1")).toBe("https://harbor.example/a");
    for (const text of [
      "",
      "tide",
      "mailto:a@b.example",
      "https://",
      `https://a.example/${"x".repeat(2000)}`,
    ])
      expect(cleanAddress(text)).toBeNull();
  });
  it("knows the common ways to write one page", () => {
    const bare = cleanAddress("https://harbor.example/a?")!;
    expect(sameAddresses(bare)).toContain(bare);
    expect(sameAddresses("https://www.harbor.example/a/?b=1").sort()).toEqual(
      sameAddresses("http://harbor.example/a?b=1").sort(),
    );
    expect(sameAddresses("https://harbor.example/")).toContain("http://www.harbor.example/");
  });
});
