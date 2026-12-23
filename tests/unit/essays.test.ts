import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { crc32, deflateSync, gunzipSync } from "node:zlib";
import { cleanImage, tidyImages } from "@/features/essays/server/images";
import type { Essay } from "@/features/essays/shared/essays";
import { auditEvent, creature, essay, image as imageRow, recoveryPoint } from "@/server/db/schema";
import { seed } from "@/server/fixtures/fixtures";
import { browserFor, FakeClock, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

const TAB = "tab-first";
let app: TestApp;
let browse: ReturnType<typeof browserFor>;
let clock: FakeClock;

beforeEach(() => {
  clock = new FakeClock();
  app = openTestApp(undefined, clock);
  browse = browserFor(app);
});
afterEach(() => {
  app.close();
  removeTemporaryRoots();
});

const source = (content: string) => ({ v: 1, mode: "source", content });
const words = (count: number) => source(Array(count).fill("gate").join(" "));

async function create(input: object = {}): Promise<Essay> {
  const reply = await browse("POST", "/essays", input);
  expect(reply.status).toBe(200);
  return reply.body;
}
const open = async (id: string): Promise<Essay> => (await browse("GET", `/essays/${id}`)).body;
const save = (id: string, baseRevision: number, document: object, more: object = {}) =>
  browse("PUT", `/essays/${id}`, {
    operationId: randomUUID(),
    tab: TAB,
    title: "Trust",
    baseRevision,
    document,
    ...more,
  });
const reopen = () => {
  app.close();
  app = openTestApp(app.root, clock);
  browse = browserFor(app);
};

/** A real 1 by 1 PNG with a private comment inside. */
function png(width = 1, extra = "synthetic-camera-location") {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("tEXt", Buffer.from(`Comment\0${extra}`)),
    chunk("IDAT", deflateSync(Buffer.from([0, 120]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("ED-01, ED-02 and W-01 essays", () => {
  it("keeps two essays apart through restarts and reserves one creature each", async () => {
    const [first, second] = [await create(), await create({ title: "Other" })];
    expect(await save(first.id, 1, source("one"))).toMatchObject({ status: 200, body: { revision: 2 } });
    expect((await save(second.id, 1, source("two"), { title: "Other" })).status).toBe(200);
    reopen();
    expect(await open(first.id)).toMatchObject({
      title: "Trust",
      content: { status: "ready", document: source("one") },
    });
    expect(await open(second.id)).toMatchObject({ title: "Other", content: { document: source("two") } });
    const seeds = app.db.select().from(creature).all();
    expect(new Set(seeds.map((row) => row.seed)).size).toBe(2);
    expect(seeds.every((row) => row.unlockedAt === null)).toBe(true);
  });

  it("pages through a list without repeats and searches titles literally", async () => {
    for (let index = 0; index < 35; index++) await create({ title: index === 3 ? "50% _done" : `E${index}` });
    const first = (await browse("GET", "/essays")).body;
    const second = (await browse("GET", `/essays?after=${encodeURIComponent(first.next)}`)).body;
    const ids = [...first.essays, ...second.essays].map((item: { id: string }) => item.id);
    expect([first.essays.length, new Set(ids).size, second.next]).toEqual([30, 35, null]);
    expect((await browse("GET", `/essays?q=${encodeURIComponent("% _")}`)).body.essays).toHaveLength(1);
  });
});

describe("SAVE-01 and SAVE-02", () => {
  it("applies a repeated save once and refuses a stale or second writer", async () => {
    const { id } = await create();
    const operationId = randomUUID();
    const first = await save(id, 1, source("A"), { operationId });
    expect((await save(id, 1, source("A"), { operationId })).body).toEqual(first.body);
    expect((await save(id, 1, source("stale"))).body.error).toMatchObject({ code: "stale_revision" });

    const presence = (tab: string, more: object = {}) =>
      browse("POST", `/essays/${id}/presence`, { tab, dirty: false, ...more });
    expect((await presence(TAB, { dirty: true })).body.writer).toBe(true);
    expect((await presence("tab-second")).body.writer).toBe(false);
    expect((await presence("tab-second", { take: true })).body.writer).toBe(false);
    expect((await save(id, 2, source("B"), { tab: "tab-second" })).body.error.code).toBe("not_writer");
    await presence(TAB);
    expect((await presence("tab-second", { take: true })).body.writer).toBe(true);
    expect((await save(id, 2, source("late"))).body.error.code).toBe("not_writer");
    expect((await open(id)).content).toMatchObject({ document: source("A") });
  });

  it("keeps the last save when a write fails", async () => {
    const { id } = await create();
    await save(id, 1, source("kept"));
    app.faults.abortWrites = true;
    expect(await save(id, 2, source("lost"))).toMatchObject({ status: 507 });
    app.faults.abortWrites = false;
    expect(await open(id)).toMatchObject({ revision: 2, content: { document: source("kept") } });
  });

  it("SCALE-08: keeps a day of recovery points and always the newest one", async () => {
    const { id } = await create();
    let revision = 1;
    for (let minute = 0; minute < 20; minute++) {
      await save(id, revision++, source(`minute ${minute}`));
      clock.advance(60_000);
    }
    const points = () => app.db.select().from(recoveryPoint).all();
    expect(points()).toHaveLength(4);
    clock.advance(48 * 3600_000);
    expect(points()).toHaveLength(4);
    await save(id, revision, source("later"));
    expect(points()).toHaveLength(1);
  });

  it("offers the newest good copy of a damaged essay and keeps the damaged bytes", async () => {
    const { id } = await create();
    await save(id, 1, source("good"));
    const damaged = '{"v":1,"mode":"source","content":"gXXd"}';
    app.db.update(essay).set({ content: damaged }).where(eq(essay.id, id)).run();
    const opened = await open(id);
    expect(opened.content).toMatchObject({
      status: "damaged",
      raw: damaged,
      fallback: { document: source("good") },
    });
    expect((await save(id, 2, source("over"))).body.error.code).toBe("damaged");
    expect((await save(id, 2, source("good"), { repair: true })).status).toBe(200);
    expect((await open(id)).content.status).toBe("ready");
    expect(
      app.db
        .select()
        .from(recoveryPoint)
        .all()
        .map((row) => row.reason),
    ).toContain("damaged");
  });

  it("W-07: never saves over a format from a newer version", async () => {
    const { id } = await create();
    const { createHash } = await import("node:crypto");
    const content = '{"v":2,"mode":"spatial","content":"future words"}';
    const contentHash = createHash("sha256").update("\0").update(content).digest("hex");
    app.db.update(essay).set({ content, contentHash }).where(eq(essay.id, id)).run();
    expect((await open(id)).content).toEqual({ status: "unsupported", raw: content });
    expect((await save(id, 1, source("x"))).body.error.code).toBe("unsupported_format");
    expect(app.db.select().from(essay).get()!.content).toBe(content);
  });
});

describe("SAVE-02 and SCALE-08 conversion and long essays", () => {
  it("keeps the text from before a conversion, even when the conversion is interrupted", async () => {
    const { id } = await create();
    await save(id, 1, source("before"));
    app.faults.abortWrites = true;
    expect((await save(id, 2, source("after"), { converting: true })).status).toBe(507);
    reopen();
    expect((await open(id)).content).toMatchObject({ document: { content: "before" } });
    await save(id, 2, source("after"), { converting: true });
    const points = app.db.select().from(recoveryPoint).all();
    const kept = points.find((point) => point.reason === "conversion")!;
    expect(gunzipSync(kept.content).toString()).toContain("before");
  });

  it("writes a bounded amount for each save of a long essay", async () => {
    const { id } = await create();
    const text = Array.from({ length: 50_000 }, (_, index) => `word${index}`).join(" ");
    await save(id, 1, source(text));
    const log = path.join(app.root, "library.sqlite-wal");
    // SQLite reuses its log file, so empty it and measure one save at a time.
    app.library.forget();
    expect((await save(id, 2, source(`${text} more`))).status).toBe(200);
    const perSave = fs.statSync(log).size;
    // Each save rewrites the whole essay and overwrites the pages that held the previous text.
    expect(perSave / text.length).toBeLessThan(2.5);
    expect(perSave / text.length).toBeGreaterThan(1);
  });
});

describe("ED-05 and ED-07 targets, unlock and completion", () => {
  it("unlocks and completes separately, once, at the configured minimum", async () => {
    const { id } = await create({ type: "review", mini: true });
    expect((await save(id, 1, words(499), { action: "complete" })).body.error).toMatchObject({
      code: "below_minimum",
      details: { wordCount: 499, minimum: 500 },
    });
    expect((await save(id, 1, words(499))).status).toBe(200);
    const unlocked = await save(id, 2, words(500), { action: "unlock" });
    expect(unlocked.body).toMatchObject({ state: "draft", unlocked: true, wordCount: 500 });
    const before = app.db.select().from(creature).get();
    clock.advance(1000);
    await save(id, 3, words(500), { action: "unlock" });
    const done = await save(id, 4, words(501), { action: "complete" });
    expect(done.body).toMatchObject({ state: "complete", unlocked: true });
    expect(app.db.select().from(creature).get()).toEqual(before);

    expect((await browse("PATCH", `/essays/${id}`, { mini: false })).body.wordTarget).toBeNull();
    expect((await save(id, 5, words(3))).body.state).toBe("complete");
    expect((await save(id, 6, words(3), { action: "draft" })).body.state).toBe("draft");
  });

  it.each([
    [300, 499, 200],
    [0, 99, 409],
    [0, 100, 200],
  ])("with a setting of %i and %i words returns %i", async (completionMinimum, count, status) => {
    await browse("PATCH", "/settings", { completionMinimum });
    const { id } = await create();
    expect((await save(id, 1, words(count), { action: "complete" })).status).toBe(status);
  });

  it("changes the modified time only when words change", async () => {
    const { id, modifiedAt } = await create();
    clock.advance(5000);
    await browse("PATCH", `/essays/${id}`, { sidebarOpen: false });
    expect(await open(id)).toMatchObject({ modifiedAt, sidebarOpen: false });
    const saved = await save(id, 1, source("x"));
    expect(saved.body.modifiedAt).not.toBe(modifiedAt);
  });
});

describe("citations", () => {
  it("records the exact selected words and refuses anything outside the Quote", async () => {
    await seed(app);
    const { id } = await create();
    const quote = (await browse("GET", "/quotes")).body.quotes[0];
    const cite = (more: object) =>
      browse("POST", `/essays/${id}/citations`, { noteId: quote.id, label: "orchard", ...more });
    expect((await cite({ start: 2, end: 15 })).body).toMatchObject({
      text: "left the gate",
      source: "A. Vale, The Orchard Gate, p. 17.",
    });
    expect((await cite({})).body.error.code).toBe("label_taken");
    expect((await cite({ relink: true })).body.text).toBe("I left the gate open.");
    expect((await cite({ label: "other", end: 900 })).status).toBe(400);
    expect((await cite({ label: "other", noteId: "missing" })).status).toBe(404);
  });
});

describe("FILE-01 to FILE-03 images", () => {
  it("stores a clean copy, serves only attached files and exports relative paths", async () => {
    const { id } = await create();
    const upload = (bytes: Buffer, name = "My Gate.PNG") =>
      browse("POST", `/essays/${id}/images?name=${encodeURIComponent(name)}`, bytes);
    const attached = await upload(png());
    expect(attached.body.src).toMatch(/^images\/my-gate-[0-9a-f]{8}\.png$/);
    const stored = fs.readFileSync(path.join(app.profile.assets, attached.body.src.slice(7)));
    expect(stored.includes("synthetic-camera-location")).toBe(false);
    expect(stored.subarray(-12).includes("IEND")).toBe(true);

    expect((await upload(png().subarray(0, 60))).status).toBe(415);
    expect((await upload(Buffer.from("<svg/>"))).status).toBe(415);
    expect((await upload(png(8001))).status).toBe(415);
    // A second size after the first.
    const small = png();
    const header = png(8001).subarray(8, 33);
    expect((await upload(Buffer.concat([small.subarray(0, 33), header, small.subarray(33)]))).status).toBe(
      415,
    );
    expect((await upload(Buffer.alloc(10 * 1024 * 1024 + 1))).status).toBe(413);
    expect(fs.readdirSync(app.profile.assets)).toHaveLength(1);

    const read = await browse("GET", `/${attached.body.src}`);
    expect(read.response.headers.get("content-type")).toBe("image/png");
    expect((await browse("GET", "/images/..%2Flibrary.sqlite")).status).toBe(404);
    expect((await browse("GET", `/${attached.body.src}`, undefined, { cookie: "" })).status).toBe(401);

    const document = source(`Revision one\n\n![a](${attached.body.src}) ![b](images/gone-1.png)`);
    const archive = await browse("POST", "/essays/export", { title: "Trust", document });
    const bytes = Buffer.from(await archive.response.arrayBuffer()).toString("latin1");
    for (const part of ["essay.md", "# Trust", "Revision one", attached.body.src, "missing-images.txt"]) {
      expect(bytes).toContain(part);
    }
    expect(bytes).toContain(stored.toString("latin1"));
    expect(archive.response.headers.get("x-missing-images")).toBe("1");
  });
});

describe("FILE-01 hidden details in a JPEG", () => {
  const segment = (marker: number, body: Buffer) => {
    const size = Buffer.alloc(2);
    size.writeUInt16BE(body.length + 2);
    return Buffer.concat([Buffer.from([0xff, marker]), size, body]);
  };
  const frame = segment(0xc2, Buffer.from([8, 0, 2, 0, 3, 1, 1, 0x11, 0]));
  const hidden = segment(0xe1, Buffer.from("synthetic-location"));
  const scan = (...pixels: number[]) => [segment(0xda, Buffer.from([1, 1, 0, 0, 0, 0])), Buffer.from(pixels)];
  const start = Buffer.from([0xff, 0xd8]);
  const end = Buffer.from([0xff, 0xd9]);

  it("keeps every scan and drops details between scans and after the picture", () => {
    const pixels = [1, 0xff, 0x00, 2, 0xff, 0xd0, 3];
    const second = Buffer.concat([start, hidden, frame, ...scan(9), end]);
    const picture = Buffer.concat([
      start,
      hidden,
      frame,
      ...scan(...pixels),
      hidden,
      ...scan(4, 5),
      end,
      second,
    ]);
    const clean = cleanImage(picture);
    expect(clean.bytes.includes("synthetic-location")).toBe(false);
    expect(clean.bytes).toEqual(Buffer.concat([start, frame, ...scan(...pixels), ...scan(4, 5), end]));
    expect([clean.width, clean.height]).toEqual([3, 2]);
  });
});

describe("TRASH-02 interrupted cleanup", () => {
  it("reports a locked image honestly and removes it at the next start", async () => {
    const { id } = await create();
    const { body } = await browse("POST", `/essays/${id}/images?name=a.png`, png());
    await browse("POST", `/essays/${id}/move/trash`);
    const locked = jest.spyOn(fs, "rmSync").mockImplementationOnce(() => {
      throw Object.assign(new Error("busy"), { code: "EBUSY" });
    });
    const reply = await browse("POST", "/trash/delete", { items: [{ id, keepCreature: false }] });
    locked.mockRestore();
    expect([reply.status, reply.body]).toEqual([
      200,
      expect.objectContaining({ removed: 1, pendingImages: 1 }),
    ]);
    expect((await browse("GET", `/${body.src}`)).status).toBe(404);
    expect(fs.readdirSync(app.profile.assets)).toHaveLength(1);
    reopen();
    await tidyImages(app);
    expect(fs.readdirSync(app.profile.assets)).toEqual([]);
    expect(app.db.select().from(imageRow).all()).toEqual([]);
  });

  it("drops a half-written attachment but keeps a missing one that the essay mentions", async () => {
    const { id } = await create();
    const attach = async () =>
      (await browse("POST", `/essays/${id}/images?name=a.png`, png())).body.src as string;
    const [mentioned, unfinished, unused] = [await attach(), await attach(), await attach()];
    await save(id, 1, source(`![a](${mentioned})`));
    fs.rmSync(path.join(app.profile.assets, mentioned.slice(7)));
    fs.writeFileSync(path.join(app.profile.assets, unfinished.slice(7)), "half");
    await tidyImages(app);
    expect(fs.readdirSync(app.profile.assets)).toEqual([unused.slice(7)]);
    expect(app.db.select().from(imageRow).all()).toHaveLength(2);
  });
});

describe("TRASH-01 and TRASH-02", () => {
  it("archives, trashes and restores without changing the essay", async () => {
    const { id } = await create();
    await save(id, 1, words(500), { action: "complete" });
    const before = await open(id);
    const move = (name: string) => browse("POST", `/essays/${id}/move/${name}`);
    const listed = async (view: string) => (await browse("GET", `/essays?view=${view}`)).body.essays.length;
    await move("archive");
    expect([await listed("active"), await listed("archive")]).toEqual([0, 1]);
    await move("unarchive");
    await move("trash");
    reopen();
    expect([await listed("active"), await listed("trash")]).toEqual([0, 1]);
    expect((await save(id, 2, source("revive"))).body.error.code).toBe("in_trash");
    await browse("POST", `/essays/${id}/move/restore`);
    expect(await open(id)).toEqual(before);
    expect(app.db.select().from(creature).all()).toHaveLength(1);
  });

  it("removes only confirmed essays and lets a creature stay without its essay", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 3; index++) {
      const { id } = await create();
      await save(id, 1, source(`marker-${index} ${"gate ".repeat(500)}`), { action: "unlock" });
      ids.push(id);
    }
    const image = await browse("POST", `/essays/${ids[0]}/images?name=a.png`, png());
    const remove = (...items: [string, boolean][]) =>
      browse("POST", "/trash/delete", { items: items.map(([id, keepCreature]) => ({ id, keepCreature })) });
    await browse("POST", `/essays/${ids[0]}/move/trash`);
    expect((await remove([ids[0]!, true], [ids[1]!, false])).status).toBe(409);
    expect((await browse("GET", "/essays?view=trash")).body.essays).toHaveLength(1);

    await browse("POST", `/essays/${ids[1]}/move/trash`);
    app.faults.abortWrites = true;
    expect((await remove([ids[0]!, true], [ids[1]!, false])).status).toBe(507);
    app.faults.abortWrites = false;
    const gone = app.db.select().from(creature).where(eq(creature.essayId, ids[1]!)).get()!;
    expect((await remove([ids[0]!, true], [ids[1]!, false])).body).toEqual({
      removed: 2,
      pendingImages: 0,
      // Only the creature that went, so the page can drop an unsaved observation about it.
      creatures: [gone.id],
    });
    expect((await browse("GET", `/${image.body.src}`)).status).toBe(404);
    expect(fs.readdirSync(app.profile.assets)).toEqual([]);
    const trail = app.db.select().from(auditEvent).all();
    expect(trail.some((row) => row.objectId === ids[0] || row.objectId === ids[1])).toBe(false);
    expect(trail.filter((row) => row.action === "essay.delete").map((row) => row.outcome)).toEqual([
      "fauna_kept",
      "done",
    ]);
    const kept = app.db.select().from(creature).all();
    expect(kept).toHaveLength(2);
    expect(kept.find((row) => row.essayId === null)).toMatchObject({ context: null });
    reopen();
    for (const name of fs.readdirSync(app.root).filter((file) => file.startsWith("library.sqlite"))) {
      const bytes = fs.readFileSync(path.join(app.root, name));
      expect([name, bytes.includes("marker-0"), bytes.includes("marker-1")]).toEqual([name, false, false]);
    }
    expect((await open(ids[2]!)).unlocked).toBe(true);
  });

  it("TRASH-04: empties every page of Trash and leaves what arrived later", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 105; index++) ids.push((await create({ title: `T${index}` })).id);
    const [later, untouched] = [await create(), await create()];
    const [kept, dropped] = [ids[0]!, ids[1]!];
    for (const id of [kept, dropped]) await save(id, 1, words(500), { action: "unlock" });
    for (const id of ids) await browse("POST", `/essays/${id}/move/trash`);
    const asked = (await browse("GET", "/trash/essays")).body;
    expect(asked).toMatchObject({ total: 105, faunaTotal: 2, hasDraft: false });
    const withDraft = async (id: string) =>
      (await browse("GET", `/trash/essays?drafts=x,${id}`)).body.hasDraft;
    expect([await withDraft(kept), await withDraft(later.id)]).toEqual([true, false]);
    const creatureOf = (id: string) =>
      app.db.select().from(creature).where(eq(creature.essayId, id)).get()!.id;
    const [keptCreature, droppedCreature] = [creatureOf(kept), creatureOf(dropped)];
    expect(asked.fauna.map((item: { id: string }) => item.id).sort()).toEqual([kept, dropped].sort());
    clock.advance(1000);
    await browse("POST", `/essays/${later.id}/move/trash`);

    const empty = () => browse("POST", "/trash/essays/empty", { before: asked.at, removeFauna: [dropped] });
    app.faults.abortWrites = true;
    expect((await empty()).status).toBe(507);
    app.faults.abortWrites = false;
    expect((await browse("GET", "/trash/essays")).body.total).toBe(106);
    const first = (await empty()).body;
    expect(first).toMatchObject({ left: 5, creatures: expect.any(Array), pendingImages: 0 });
    expect(first.removed).toHaveLength(100);
    const second = (await empty()).body;
    expect(second).toMatchObject({ left: 0 });
    expect((await browse("GET", "/essays?view=trash")).body.essays).toMatchObject([{ id: later.id }]);
    expect((await open(untouched.id)).id).toBe(untouched.id);
    // The creature the reader kept stays without its essay. The other goes.
    // All went to Trash at one moment, so either batch may hold them.
    const creatures = [...first.creatures, ...second.creatures];
    expect(creatures).toContain(droppedCreature);
    expect(creatures).not.toContain(keptCreature);
    const left = app.db.select().from(creature).all();
    expect(left.filter((row) => row.essayId === null).map((row) => row.id)).toEqual([keptCreature]);
    expect(left.map((row) => row.id)).not.toContain(droppedCreature);
    expect((await browse("POST", "/trash/essays/empty", { before: "x" })).status).toBe(400);
  });
});
