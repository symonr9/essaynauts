import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { Book } from "@/features/library/shared/library";
import { cleanImage, removeUnusedImages, tidyImages } from "@/features/essays/server/images";
import { networkFor } from "@/server/platform/network";
import { auditEvent, book as bookTable, image } from "@/server/db/schema";
import recorded from "../fixtures/open-library/search.json";
import { png } from "./support/images";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

let app: ReturnType<typeof openTestApp>;
let browse: ReturnType<typeof browserFor>;
let calls: { url: string; init: RequestInit }[];

beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
  calls = [];
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const ok = async (method: string, url: string, body?: unknown) => {
  const reply = await browse(method, url, body);
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  return reply.body;
};
const addBook = (values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale", ...values });

type Answer = Response | ((init: RequestInit) => Response | Promise<Response>);

/** Answer requests from a table of addresses, as the network would, and remember every request. */
function online(table: Record<string, Answer>, spacing = 0) {
  app.network = {
    fetch: async (input, init = {}) => {
      const url = String(input);
      calls.push({ url, init });
      const answer = table[url];
      if (!answer) throw new TypeError("fetch failed");
      return typeof answer === "function" ? answer(init) : answer.clone();
    },
    search: "https://openlibrary.org",
    covers: "https://covers.openlibrary.org",
    spacing,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const picture = (bytes = png()) =>
  new Response(new Uint8Array(bytes), { headers: { "content-type": "image/jpeg" } });
const moved = (to: string) => new Response(null, { status: 302, headers: { location: to } });

const FIELDS = "key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count";
const searchUrl = (query: string) =>
  `https://openlibrary.org/search.json?q=${encodeURIComponent(query).replace(/%20/g, "+")}&fields=${encodeURIComponent(FIELDS)}&limit=24`;
const COVER = "https://covers.openlibrary.org/b/id/10618463-M.jpg?default=false";
const SHOWN = { [searchUrl("darkness")]: json(recorded) };
/** Covers are served only for results the page was shown, so each cover test searches first. */
const offer = () => ok("GET", "/lookup/books?q=darkness");

describe("LIB-20 book covers", () => {
  it("keeps a clean copy, replaces it and removes it", async () => {
    const { id } = await addBook();
    expect((await ok("GET", `/books/${id}`)).cover).toBeNull();

    const first = await browse("PUT", `/books/${id}/cover`, png());
    expect(first.status).toBe(200);
    expect(first.body.cover).toEqual(expect.any(String));
    const served = await browse("GET", `/books/${id}/cover`);
    expect(served.response.headers.get("content-type")).toBe("image/png");
    expect(served.text.includes("synthetic-camera-location")).toBe(false);
    expect((await ok("GET", `/books/${id}`)).cover).toBe(first.body.cover);
    expect((await ok("GET", "/books")).books[0].cover).toBe(first.body.cover);

    const second = await ok("PUT", `/books/${id}/cover`, png(2));
    expect(second.cover).not.toBe(first.body.cover);
    expect(fs.readdirSync(app.profile.assets)).toHaveLength(1);

    expect((await ok("DELETE", `/books/${id}/cover`)).cover).toBeNull();
    expect(fs.readdirSync(app.profile.assets)).toHaveLength(0);
    expect((await browse("GET", `/books/${id}/cover`)).status).toBe(404);
  });

  it("puts the earlier cover back when a new one cannot be written", async () => {
    const { id } = await addBook();
    const { cover } = await ok("PUT", `/books/${id}/cover`, png());
    const real = fs.openSync;
    const failing = jest.spyOn(fs, "openSync").mockImplementation((file, flags, mode) => {
      if (flags === "wx") throw Object.assign(new Error("full"), { code: "ENOSPC" });
      return real(file, flags, mode);
    });
    try {
      expect((await browse("PUT", `/books/${id}/cover`, png(2))).status).not.toBe(200);
    } finally {
      failing.mockRestore();
    }
    expect((await ok("GET", `/books/${id}`)).cover).toBe(cover);
    expect(fs.readdirSync(app.profile.assets)).toEqual([cover]);
  });

  it("drops a cover whose file never finished, at the next start", async () => {
    const { id } = await addBook();
    const { cover } = await ok("PUT", `/books/${id}/cover`, png());
    fs.writeFileSync(path.join(app.profile.assets, cover), "half");
    await tidyImages(app);
    expect((await ok("GET", `/books/${id}`)).cover).toBeNull();
    expect(fs.readdirSync(app.profile.assets)).toEqual([]);
  });

  it("clears a cover whose picture record is gone, at the next start", async () => {
    const { id } = await addBook();
    app.db.update(bookTable).set({ coverFile: "gone-1234abcd.png" }).where(eq(bookTable.id, id)).run();
    await tidyImages(app);
    expect((await ok("GET", `/books/${id}`)).cover).toBeNull();
  });

  it("keeps a cover through the clean-up that runs at each start", async () => {
    const { id } = await addBook();
    const { cover } = await ok("PUT", `/books/${id}/cover`, png());
    await tidyImages(app);
    expect((await ok("GET", `/books/${id}`)).cover).toBe(cover);
    expect((await browse("GET", `/books/${id}/cover`)).status).toBe(200);
  });

  it("refuses what is not a picture and keeps the cover through image clean-up", async () => {
    const { id, revision } = await addBook();
    expect((await browse("PUT", `/books/${id}/cover`, Buffer.from("<svg/>"))).status).toBe(415);
    expect((await browse("PUT", `/books/${id}/cover`, Buffer.alloc(10 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await browse("PUT", "/books/missing/cover", png())).status).toBe(404);

    await ok("PUT", `/books/${id}/cover`, png());
    await removeUnusedImages(app);
    expect(fs.readdirSync(app.profile.assets)).toHaveLength(1);
    // A cover is not one of the fields an open form compares, so it never makes that form stale.
    expect((await ok("GET", `/books/${id}`)).revision).toBe(revision);
    expect((await browse("GET", `/books/${id}/cover`, undefined, { cookie: "" })).status).toBe(401);
  });
});

describe("LIB-21 to LIB-23 Open Library search", () => {
  it("makes no request in a test profile until one is configured", async () => {
    const reply = await browse("GET", "/lookup/books?q=darkness");
    expect(reply.status).toBe(409);
    expect(reply.body.error.code).toBe("lookup_off");
    expect(calls).toEqual([]);
  });

  it("makes no request once the reader turns search off", async () => {
    online({ [searchUrl("darkness")]: json(recorded) });
    await ok("PATCH", "/settings", { bookSearch: false });
    expect((await browse("GET", "/lookup/books?q=darkness")).body.error.code).toBe("lookup_off");
    expect((await browse("GET", "/lookup/covers/10618463")).body.error.code).toBe("lookup_off");
    expect(calls).toEqual([]);
  });

  it("returns checked results and marks books already in the library", async () => {
    online({ [searchUrl("left hand of darkness")]: json(recorded) });
    const kept = await addBook({ title: "The Left Hand of Darkness", author: "Ursula K. Le Guin" });
    const found = await ok("GET", "/lookup/books?q=%20left%20hand%20of%20darkness%20");
    expect(found.total).toBe(113);
    expect(found.results[0]).toEqual({
      key: "/works/OL59800W",
      title: "The Left Hand of Darkness",
      authors: ["Ursula K. Le Guin"],
      year: 1969,
      pages: 304,
      coverId: 10618463,
      editions: 92,
      inLibrary: { id: kept.id, hidden: false },
    });
    expect(found.results[3].coverId).toBeNull();
    expect(found.results.slice(1).every((result: { inLibrary: unknown }) => result.inLibrary === null)).toBe(
      true,
    );

    const headers = new Headers(calls[0]!.init.headers);
    expect(headers.get("user-agent")).toMatch(/^Essaynauts\/\d+\.\d+\.\d+$/);
    expect(headers.get("cookie")).toBeNull();
    expect(calls[0]!.init.redirect).toBe("manual");
  });

  it("drops results it cannot trust and keeps at most 24", async () => {
    const docs = [
      {
        key: "/works/OL1W",
        title: "  Kept  ",
        author_name: ["A", "B"],
        cover_i: 7,
        first_publish_year: 2001,
      },
      { key: "../../etc", title: "Bad key" },
      { key: "/works/OL2W", title: "" },
      { key: "/works/OL3W", title: "x".repeat(600), cover_i: -4, first_publish_year: 99999 },
      ...Array.from({ length: 40 }, (_, index) => ({
        key: `/works/OL${index + 10}W`,
        title: `Book ${index}`,
      })),
    ];
    online({ [searchUrl("many")]: json({ numFound: 43, docs }) });
    const { results } = await ok("GET", "/lookup/books?q=many");
    expect(results).toHaveLength(24);
    expect(results[0]).toMatchObject({ title: "Kept", authors: ["A", "B"], coverId: 7, year: 2001 });
    expect(results[1]).toMatchObject({ key: "/works/OL3W", coverId: null, year: null });
    expect(results[1].title).toHaveLength(500);
    expect(results.map((result: { key: string }) => result.key)).not.toContain("../../etc");
  });

  it("removes characters that hide or reorder text", async () => {
    const docs = [
      { key: "/works/OL1W", title: "Safe\u202e txt.exe\u200b\u0000", author_name: ["A\ufeff\u{e0041}B"] },
    ];
    online({ [searchUrl("hidden")]: json({ numFound: 1, docs }) });
    const [result] = (await ok("GET", "/lookup/books?q=hidden")).results;
    expect(result).toMatchObject({ title: "Safe txt.exe", authors: ["A B"] });
  });

  it("sends nothing that was waiting when the reader turned search off", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    online({
      [searchUrl("first")]: async () => {
        await held;
        return json(recorded);
      },
      [searchUrl("second")]: json(recorded),
    });
    const first = browse("GET", "/lookup/books?q=first");
    const second = browse("GET", "/lookup/books?q=second");
    await new Promise((resolve) => setTimeout(resolve, 20));
    await ok("PATCH", "/settings", { bookSearch: false });
    release();
    // The first was already sent, so it reached Open Library, but its results are not shown once search is off.
    expect((await first).body.error.code).toBe("lookup_off");
    expect((await second).body.error.code).toBe("lookup_off");
    expect(calls.map((call) => new URL(call.url).searchParams.get("q"))).toEqual(["first"]);
  });

  it("lets a newer waiting search replace an older one", async () => {
    online(
      {
        [searchUrl("a")]: json(recorded),
        [searchUrl("b")]: json(recorded),
        [searchUrl("c")]: json(recorded),
      },
      100,
    );
    const replies = await Promise.all(["a", "b", "c"].map((q) => browse("GET", `/lookup/books?q=${q}`)));
    expect(replies.map((reply) => reply.body.error?.code ?? reply.status)).toEqual([
      200,
      "lookup_replaced",
      200,
    ]);
    expect(calls.map((call) => new URL(call.url).searchParams.get("q"))).toEqual(["a", "c"]);
  });

  it("searches by ISBN when the text is one", async () => {
    const url = `https://openlibrary.org/search.json?isbn=9780441478125&fields=${encodeURIComponent(FIELDS)}&limit=24`;
    online({ [url]: json(recorded) });
    expect((await ok("GET", "/lookup/books?q=978-0-441-47812-5")).results).toHaveLength(4);
  });

  it("names the reader's contact address only when they give one", async () => {
    online({ [searchUrl("darkness")]: json(recorded) });
    expect((await browse("PATCH", "/settings", { lookupContact: "not an address" })).status).toBe(400);
    expect((await browse("PATCH", "/settings", { lookupContact: "a@example.com\r\nx: y" })).status).toBe(400);
    expect((await ok("PATCH", "/settings", { lookupContact: " reader@example.com " })).lookupContact).toBe(
      "reader@example.com",
    );
    await ok("GET", "/lookup/books?q=darkness");
    expect(new Headers(calls[0]!.init.headers).get("user-agent")).toMatch(
      /^Essaynauts\/\d+\.\d+\.\d+ \(reader@example\.com\)$/,
    );
    expect((await ok("PATCH", "/settings", { lookupContact: "" })).lookupContact).toBeNull();
  });

  it("explains a missing connection, a busy service and an unreadable reply", async () => {
    online({});
    const offline = await browse("GET", "/lookup/books?q=darkness");
    expect([offline.status, offline.body.error.code]).toEqual([503, "lookup_offline"]);

    online({ [searchUrl("darkness")]: json({}, 429) });
    expect((await browse("GET", "/lookup/books?q=darkness")).body.error.code).toBe("lookup_busy");

    online({ [searchUrl("darkness")]: new Response("<html>") });
    expect((await browse("GET", "/lookup/books?q=darkness")).body.error.code).toBe("lookup_unreadable");

    online({ [searchUrl("darkness")]: new Response("x".repeat(2 * 1024 * 1024)) });
    expect((await browse("GET", "/lookup/books?q=darkness")).body.error.code).toBe("lookup_unreadable");

    expect((await browse("GET", "/lookup/books?q=%20")).status).toBe(400);
    expect((await browse("GET", `/lookup/books?q=${"a".repeat(201)}`)).status).toBe(400);
  });

  it("waits between searches so Open Library is never asked more than once a second", async () => {
    online({ [searchUrl("one")]: json(recorded), [searchUrl("two")]: json(recorded) }, 150);
    const started = Date.now();
    await Promise.all([ok("GET", "/lookup/books?q=one"), ok("GET", "/lookup/books?q=two")]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(140);
  });
});

/** A JPEG that states one size, then a second one after its pixels. */
function twoSizes(first: number, second: number): Buffer {
  const frame = (side: number) => {
    const segment = Buffer.from([0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
    segment.writeUInt16BE(side, 5);
    segment.writeUInt16BE(side, 7);
    return segment;
  };
  const scan = Buffer.from([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x12, 0x34]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    frame(first),
    scan,
    frame(second),
    scan,
    Buffer.from([0xff, 0xd9]),
  ]);
}

describe("LIB-20 and BS-T4 picture sizes", () => {
  it("refuses a JPEG that states its size twice, and a cover over 3000 pixels", async () => {
    expect(() => cleanImage(twoSizes(100, 100))).toThrow();
    expect(() => cleanImage(twoSizes(60000, 100))).toThrow();
    const { id } = await addBook();
    expect((await browse("PUT", `/books/${id}/cover`, png(3001))).status).toBe(415);
    expect((await browse("PUT", `/books/${id}/cover`, png(3000))).status).toBe(200);
  });
});

describe("BS-T4, BS-T5 and BS-T8 cover limits", () => {
  const coverOf = (id: number) => `https://covers.openlibrary.org/b/id/${id}-M.jpg?default=false`;
  const five = {
    [searchUrl("five")]: json({
      numFound: 5,
      docs: [1, 2, 3, 4, 5].map((id) => ({ key: `/works/OL${id}W`, title: `Book ${id}`, cover_i: id })),
    }),
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

  it("fetches at most four covers at a time and sends none that waited while search was turned off", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const slow = async () => {
      await held;
      return picture();
    };
    online({ ...five, ...Object.fromEntries([1, 2, 3, 4, 5].map((id) => [coverOf(id), slow])) });
    await ok("GET", "/lookup/books?q=five");
    calls = [];
    const replies = [1, 2, 3, 4, 5].map((id) => browse("GET", `/lookup/covers/${id}`));
    await tick();
    expect(calls).toHaveLength(4);
    await ok("PATCH", "/settings", { bookSearch: false });
    release();
    const codes = (await Promise.all(replies)).map((reply) => reply.body?.error?.code ?? reply.status);
    expect(codes).toEqual(["lookup_off", "lookup_off", "lookup_off", "lookup_off", "lookup_off"]);
    expect(calls).toHaveLength(4);
  });

  it("merges requests for the same cover", async () => {
    online({ ...five, [coverOf(1)]: picture() });
    await ok("GET", "/lookup/books?q=five");
    calls = [];
    await Promise.all([1, 1, 1].map(() => ok("GET", "/lookup/covers/1")));
    expect(calls).toHaveLength(1);
  });

  it("gives up when Open Library takes longer than the deadline", async () => {
    online({
      [searchUrl("slow")]: (init) =>
        new Promise<Response>((_, reject) =>
          init.signal!.addEventListener("abort", () => reject(init.signal!.reason)),
        ),
    });
    app.network.deadline = 50;
    const reply = await browse("GET", "/lookup/books?q=slow");
    expect([reply.status, reply.body.error.code]).toEqual([503, "lookup_busy"]);
  });

  it("refuses a cover larger than 3000 pixels a side", async () => {
    online({ ...five, [coverOf(2)]: picture(png(3001)) });
    await ok("GET", "/lookup/books?q=five");
    const reply = await browse("GET", "/lookup/covers/2");
    expect([reply.status, reply.body.error.code]).toEqual([502, "lookup_unreadable"]);
  });
});

describe("LIB-25 where lookups may go", () => {
  it("lets only a test profile use a local stand-in", () => {
    const local = { ESSAYNAUTS_TEST_LOOKUP_URL: "http://127.0.0.1:4555" };
    expect(networkFor("test", local)).toMatchObject({ search: local.ESSAYNAUTS_TEST_LOOKUP_URL });
    expect(networkFor("test", {})).toMatchObject({ search: null, covers: null });
    expect(networkFor("test", { ESSAYNAUTS_TEST_LOOKUP_URL: "http://10.0.0.5:80" }).search).toBeNull();
    for (const profile of ["development", "demo", "large"] as const) {
      expect(networkFor(profile, local)).toMatchObject({
        search: "https://openlibrary.org",
        covers: "https://covers.openlibrary.org",
      });
    }
  });
});

describe("LIB-24 Open Library covers", () => {
  it("follows the archive's redirects, cleans the picture and keeps a copy", async () => {
    const hop = "https://archive.org/download/m_covers_0010/m_covers_0010_61.zip/0010618463-M.jpg";
    const end = "https://ia600505.us.archive.org/view_archive.php?archive=x&file=0010618463-M.jpg";
    online({ ...SHOWN, [COVER]: moved(hop), [hop]: moved(end), [end]: picture() });
    await offer();
    calls = [];
    const first = await browse("GET", "/lookup/covers/10618463");
    expect(first.status).toBe(200);
    expect(first.response.headers.get("content-type")).toBe("image/png");
    expect(first.text.includes("synthetic-camera-location")).toBe(false);
    await ok("GET", "/lookup/covers/10618463");
    expect(calls.map((call) => call.url)).toEqual([COVER, hop, end]);
  });

  it("refuses redirects to other hosts, plain HTTP and non-numeric ids", async () => {
    for (const elsewhere of [
      "https://127.0.0.1/x.jpg",
      "http://archive.org/x.jpg",
      "https://archive.org.example/x.jpg",
      "https://evilarchive.org/x.jpg",
      "https://someone@archive.org/x.jpg",
      "https://archive.org:8443/x.jpg",
    ]) {
      online({ ...SHOWN, [COVER]: moved(elsewhere), [elsewhere]: picture() });
      await offer();
      const reply = await browse("GET", "/lookup/covers/10618463");
      expect([reply.status, reply.body.error.code]).toEqual([502, "lookup_unreadable"]);
      expect(calls.map((call) => call.url)).not.toContain(elsewhere);
    }
    expect((await browse("GET", "/lookup/covers/..%2F1")).status).toBe(404);
    expect((await browse("GET", "/lookup/covers/0")).status).toBe(404);
    calls = [];
    // A cover no result named is never fetched, whoever asks.
    expect((await browse("GET", "/lookup/covers/999")).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it("stops after three redirects and sends the contact address only to Open Library", async () => {
    const hops = [1, 2, 3, 4].map((n) => `https://ia60${n}.us.archive.org/x.jpg`);
    online({
      ...SHOWN,
      [COVER]: moved(hops[0]!),
      [hops[0]!]: moved(hops[1]!),
      [hops[1]!]: moved(hops[2]!),
      [hops[2]!]: moved(hops[3]!),
      [hops[3]!]: picture(),
    });
    await ok("PATCH", "/settings", { lookupContact: "reader@example.com" });
    await offer();
    calls = [];
    expect((await browse("GET", "/lookup/covers/10618463")).body.error.code).toBe("lookup_unreadable");
    expect(calls.map((call) => call.url)).toEqual([COVER, ...hops.slice(0, 3)]);
    const agents = calls.map((call) => new Headers(call.init.headers).get("user-agent"));
    expect(agents[0]).toContain("reader@example.com");
    expect(agents.slice(1).some((value) => value?.includes("reader@example.com"))).toBe(false);
  });

  it("forgets offered covers once search is turned off and records each change", async () => {
    online({ ...SHOWN, [COVER]: picture() });
    await offer();
    await ok("GET", "/lookup/covers/10618463");
    await ok("PATCH", "/settings", { bookSearch: false });
    await ok("PATCH", "/settings", { bookSearch: true });
    calls = [];
    expect((await browse("GET", "/lookup/covers/10618463")).status).toBe(404);
    expect(calls).toEqual([]);
    const { id } = await addBook();
    await ok("PUT", `/books/${id}/cover`, png());
    await ok("DELETE", `/books/${id}/cover`);
    await ok("PATCH", "/settings", { lookupContact: "reader@example.com" });
    await ok("PATCH", "/settings", { lookupContact: "" });
    const actions = app.db
      .select()
      .from(auditEvent)
      .all()
      .map((event) => event.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "settings.book_search_off",
        "settings.book_search_on",
        "book.cover_uploaded",
        "book.cover_removed",
        "settings.lookup_contact_set",
        "settings.lookup_contact_cleared",
      ]),
    );
    expect(JSON.stringify(app.db.select().from(auditEvent).all())).not.toContain("reader@example.com");
  });

  it("stores a chosen result's cover on the new book and records where the book came from", async () => {
    online({ ...SHOWN, [COVER]: picture() });
    await offer();
    const added = await addBook({ title: "The Left Hand of Darkness", lookupKey: "/works/OL59800W" });
    expect(added.lookupKey).toBe("/works/OL59800W");
    const covered = await ok("POST", `/books/${added.id}/cover/lookup`, { coverId: 10618463 });
    expect(covered.cover).toEqual(expect.any(String));
    expect(app.db.select().from(image).all()).toHaveLength(1);
    const audit = app.db.select().from(auditEvent).where(eq(auditEvent.objectId, added.id)).all();
    expect(audit.map((event) => event.action)).toContain("book.cover_from_open_library");
    expect(JSON.stringify(audit)).not.toContain("Darkness");
    expect((await browse("POST", "/books", { title: "x", lookupKey: "https://evil.example" })).status).toBe(
      400,
    );
    expect(fs.readdirSync(path.join(app.profile.assets))).toHaveLength(1);
  });
});
