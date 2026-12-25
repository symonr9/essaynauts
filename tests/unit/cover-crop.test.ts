import { eq } from "drizzle-orm";
import {
  centered,
  type CoverCrop,
  cropOf,
  dragged,
  framingOf,
  SHAPE_RATIO,
  shapeOf,
} from "@/features/library/shared/cover-crop";
import type { Book, BookPage } from "@/features/library/shared/library";
import { MEDIA } from "@/features/library/shared/media";
import { auditEvent, book } from "@/server/db/schema";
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

async function ok(...request: Parameters<typeof browse>) {
  const reply = await browse(...request);
  expect([reply.status, reply.body?.error]).toEqual([200, undefined]);
  return reply.body;
}
const add = (values: object = {}): Promise<Book> =>
  ok("POST", "/books", { title: "The Orchard Gate", author: "A. Vale", ...values });
const wide: CoverCrop = { shape: "wide", x: 0.1, y: 0.25, width: 0.8, height: 0.4 };
const upload = (id: string, crop?: unknown) =>
  browse(
    "PUT",
    `/books/${id}/cover${crop === undefined ? "" : `?crop=${encodeURIComponent(JSON.stringify(crop))}`}`,
    png(20),
  );

describe("LIB-37 the shape and crop of a cover", () => {
  it("gives each kind of work the shape its pictures usually have, until a crop decides", () => {
    expect(Object.fromEntries(MEDIA.map((medium) => [medium, shapeOf(null, medium)]))).toEqual({
      book: "tall",
      film: "tall",
      show: "tall",
      game: "tall",
      article: "wide",
      talk: "wide",
    });
    expect(shapeOf(wide, "book")).toBe("wide");
  });

  it.each([0.4, 2 / 3, 1, 1.91, 5])(
    "shows the picture in its shape and never past its edges (%s)",
    (ratio) => {
      for (const shape of ["tall", "wide"] as const) {
        for (const [zoom, across, down] of [
          [1, 0.5, 0.5],
          [1.7, 0, 1],
          [4, 1, 0.3],
        ] as const) {
          const framing = { shape, zoom, across, down };
          const crop = cropOf(framing, ratio);
          expect((crop.width * ratio) / crop.height / SHAPE_RATIO[shape]).toBeCloseTo(1, 1);
          expect(crop.x + crop.width).toBeLessThanOrEqual(1.0001);
          expect(crop.y + crop.height).toBeLessThanOrEqual(1.0001);
          // Opening the popup again goes on from the same place.
          const again = cropOf(framingOf(crop, ratio), ratio);
          for (const side of ["x", "y", "width", "height"] as const)
            expect(Math.abs(again[side] - crop[side])).toBeLessThan(0.002);
        }
      }
    },
  );

  it("follows a drag and stops at the edge", () => {
    const start = { ...centered("wide"), zoom: 2 };
    const before = cropOf(start, 2);
    // Half a frame to the right brings what is left of the crop into view.
    const after = cropOf(dragged(start, 2, 0.5, 0), 2);
    expect(after.x).toBeCloseTo(before.x - before.width / 2, 3);
    expect(after.y).toBe(before.y);
    expect(cropOf(dragged(start, 2, 9, -9), 2)).toMatchObject({ x: 0, y: 0.5 });
    // Nothing is cut off at the sides here, so nothing moves.
    expect(dragged(centered("wide"), 2, 1, 1)).toEqual(centered("wide"));
  });

  it("comes with a new picture, shows in every list, and leaves with it", async () => {
    const { id } = await add({ status: "reading" });
    expect((await upload(id, wide)).body).toMatchObject({ coverCrop: wide });
    expect(await ok("GET", `/books/${id}`)).toMatchObject({ coverCrop: wide, revision: 1 });
    expect(((await ok("GET", "/books")) as BookPage).books[0]!.coverCrop).toEqual(wide);
    expect((await ok("GET", "/home")).reading.books[0].coverCrop).toEqual(wide);
    const essay = await ok("POST", "/essays", { books: [id] });
    expect((await ok("GET", `/essays/${essay.id}`)).books[0].coverCrop).toEqual(wide);
    // Another picture has other edges.
    expect((await upload(id)).body.coverCrop).toBeNull();
    await upload(id, wide);
    await ok("DELETE", `/books/${id}/cover`);
    expect((await ok("GET", `/books/${id}`)).coverCrop).toBeNull();
  });

  it("changes without a new picture, only for the picture it was chosen for", async () => {
    const { id } = await add();
    const { cover } = (await upload(id)).body;
    expect(await ok("PUT", `/books/${id}/cover/crop`, { cover, crop: wide })).toEqual({
      cover,
      coverCrop: wide,
    });
    expect(await ok("GET", `/books/${id}`)).toMatchObject({ cover, coverCrop: wide, revision: 1 });
    const audit = app.db.select().from(auditEvent).where(eq(auditEvent.objectId, id)).all();
    expect(audit.map(({ action }) => action)).toContain("book.cover_cropped");
    await upload(id);
    expect((await browse("PUT", `/books/${id}/cover/crop`, { cover, crop: wide })).status).toBe(409);
    expect((await ok("GET", `/books/${id}`)).coverCrop).toBeNull();
    expect((await browse("PUT", "/books/missing/cover/crop", { cover, crop: wide })).status).toBe(404);
  });

  it("refuses a crop that is none, and keeps the picture there was", async () => {
    const { id } = await add();
    const { cover } = (await upload(id, wide)).body;
    for (const crop of [
      { ...wide, shape: "round" },
      { ...wide, x: 0.5 },
      { ...wide, width: 0 },
      { ...wide, extra: 1 },
      "wide",
    ]) {
      expect((await upload(id, crop)).status).toBe(400);
      expect((await browse("PUT", `/books/${id}/cover/crop`, { cover, crop })).status).toBe(400);
    }
    expect((await browse("PUT", `/books/${id}/cover?crop=%7B`, png(20))).status).toBe(400);
    expect(await ok("GET", `/books/${id}`)).toMatchObject({ cover, coverCrop: wide });
  });

  it("shows the whole library when a stored crop cannot be read", async () => {
    const { id } = await add();
    await upload(id, wide);
    app.db.update(book).set({ coverCrop: '{"shape":"wide"' }).run();
    expect(((await ok("GET", "/books")) as BookPage).books[0]!.coverCrop).toBeNull();
  });
});

describe("LIB-38 covers on Quotes and Notes", () => {
  it("sends the cover and crop with every Note and Quote, and none for a work without a picture", async () => {
    const [{ id }, bare] = [await add(), await add({ title: "Ebb" })];
    const { cover } = (await upload(id, wide)).body;
    const quote = await ok("POST", "/notes", { kind: "quote", text: "Clocks drift.", bookId: id });
    const thought = await ok("POST", "/notes", { kind: "thought", text: "Bells.", books: [bare.id, id] });
    const shown = { id, cover, coverCrop: wide };
    expect(quote.source).toMatchObject(shown);
    const { notes } = await ok("GET", "/notes?sort=added&dir=asc");
    const listed = (of: string) => notes.find((note: { id: string }) => note.id === of);
    expect(listed(quote.id).source).toMatchObject(shown);
    const about = [{ id: bare.id, cover: null, coverCrop: null }, shown];
    for (const { books } of [thought, listed(thought.id)]) {
      expect(books).toHaveLength(2);
      expect(books).toEqual(expect.arrayContaining(about.map((work) => expect.objectContaining(work))));
    }
    expect((await ok("GET", "/quotes")).quotes[0].book).toMatchObject(shown);
  });

  it("keeps a choice for Quotes and another for other Notes", async () => {
    expect(await ok("GET", "/settings")).toMatchObject({ quoteCovers: true, noteCovers: true });
    await ok("PATCH", "/settings", { quoteCovers: false });
    await ok("PATCH", "/settings", { noteCovers: false });
    await ok("PATCH", "/settings", { quoteCovers: true });
    expect(await ok("GET", "/settings")).toMatchObject({ quoteCovers: true, noteCovers: false });
    expect((await browse("PATCH", "/settings", { quoteCovers: "no" })).status).toBe(400);
  });
});
