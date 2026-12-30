import { eq } from "drizzle-orm";
import type { Book, BookPage } from "@/features/library/shared/library";
import { factsFrom, kindName } from "@/features/library/shared/media";
import { readPage } from "@/features/lookup/server/article-page";
import { book, planetSource } from "@/server/db/schema";
import { png } from "./support/images";
import { browserFor, openTestApp, removeTemporaryRoots } from "./support/library";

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
  if (reply.status !== 200) throw new Error(`${method} ${url}: ${reply.status} ${reply.text}`);
  app.testClock.advance(1000);
  return reply.body;
};
const add = (values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title: "The Harbor Hour", medium: "talk", ...values });
const change = (item: Book, values: object): Promise<Book> =>
  ok("PATCH", `/books/${item.id}`, { baseRevision: item.revision, ...values });
const LINK = "https://www.harbor.example/hour";

describe("TALK-01 talks in the library", () => {
  it.each(["podcast", "sermon", "lecture", "interview", "video"])(
    "keeps a %s with its link",
    async (kind) => {
      const facts = { kind, site: "Harbor Radio", published: "2025-03-04", runtime: 42 };
      const item = await add({ url: `${LINK}?utm_source=mail`, facts });
      expect(item).toMatchObject({ medium: "talk", url: LINK, facts });
      // Like a book, it counts toward a planet from the beginning.
      expect(app.db.select().from(planetSource).where(eq(planetSource.bookId, item.id)).all()).toHaveLength(
        1,
      );
    },
  );

  it("refuses a kind of talk it does not know", async () => {
    const reply = await browse("POST", "/books", { title: "x", medium: "talk", facts: { kind: "opera" } });
    expect(reply.status).toBe(400);
  });

  it("keeps the link when an article turns out to be a talk, and lets go of it for a book", async () => {
    const item = await change(await add({ medium: "article", url: LINK }), { medium: "talk" });
    expect(item).toMatchObject({ medium: "talk", url: LINK });
    expect(await change(item, { medium: "book" })).toMatchObject({ url: null, facts: {} });
  });

  it("shares no kind or length with another medium, where they mean something else", () => {
    const talk = { kind: "podcast", runtime: "42", site: "Harbor Radio", published: "2025-03-04" };
    expect(factsFrom("game", talk)).toEqual({});
    expect(factsFrom("article", talk)).toEqual({ site: "Harbor Radio", published: "2025-03-04" });
    expect(factsFrom("talk", { form: "expansion", minutes: "3" })).toEqual({});
  });

  it("takes a cover picture", async () => {
    const item = await add();
    await ok("PUT", `/books/${item.id}/cover`, png(20));
    expect((await ok("GET", `/books/${item.id}`)).cover).not.toBeNull();
  });

  it("names the kind of talk in the library", async () => {
    await add({ facts: { kind: "sermon" } });
    await add({ title: "Unsaid" });
    const { books } = (await ok("GET", "/books?medium=talk&sort=title")) as BookPage;
    expect(books.map(({ medium, form }) => kindName(medium, form))).toEqual(["Sermon", "Talk"]);
  });

  it("TALK-04: lists one kind of talk, and passes over details that cannot be read", async () => {
    await add({ facts: { kind: "sermon" } });
    await add({ title: "Unsaid" });
    const broken = await add({ title: "Broken" });
    app.db.update(book).set({ facts: "{" }).where(eq(book.id, broken.id)).run();
    await add({ title: "A game", medium: "game", facts: { form: "expansion" } });
    const titles = async (query: string) => {
      const { books, total } = (await ok("GET", `/books?${query}`)) as BookPage;
      expect(total).toBe(books.length);
      return books.map(({ title }) => title);
    };
    expect(await titles("medium=talk&form=sermon")).toEqual(["The Harbor Hour"]);
    expect(await titles("medium=talk&form=podcast")).toEqual([]);
    expect(await titles("medium=talk&form=")).toHaveLength(3);
    // Only a talk has a kind.
    expect(await titles("medium=game&form=sermon")).toEqual(["A game"]);
  });

  it("counts a new episode as no other listening, and a lecture heard again as one", async () => {
    const times = async (kind: string) => {
      let item = await add({ facts: { kind }, status: "finished" });
      item = await change(item, { status: "reading" });
      return (await change(item, { status: "finished" })).readCount;
    };
    expect(await times("podcast")).toBe(1);
    expect(await times("lecture")).toBe(2);
  });
});

describe("TALK-02 what the page of a talk says", () => {
  const read = (data: object, more = "") =>
    readPage(
      `<title>Fallback</title>${more}<script type="application/ld+json">${JSON.stringify(data)}</script><p>${"word ".repeat(900)}</p>`,
      LINK,
      LINK,
      "talk",
    );

  it("reads a podcast", () => {
    const page = read({ "@type": "PodcastSeries", name: "The Harbor Hour", author: { name: "A. Vale" } });
    expect(page).toMatchObject({ title: "The Harbor Hour", details: { creator: "A. Vale" } });
    // Words on the page are no measure of how long a talk is.
    expect(page.details.facts).toEqual({ site: "harbor.example", kind: "podcast" });
  });

  it("reads the day and the length of a video", () => {
    const { details } = read({
      "@type": "VideoObject",
      name: "Tides",
      uploadDate: "2025-03-04T10:00:00Z",
      duration: "PT1H2M31S",
    });
    expect(details.facts).toEqual({
      site: "harbor.example",
      kind: "video",
      published: "2025-03-04",
      runtime: 63,
    });
  });

  it("leaves out a length and a kind that make no sense", () => {
    const { details } = read({ "@type": "AudioObject", name: "Tides", duration: "PT99999999H" });
    expect(details.facts).toEqual({ site: "harbor.example" });
  });
});
