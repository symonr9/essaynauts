import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getStorageCheck, saveStorageCheck } from "@/features/storage-check/server/storage-check";
import { openLibrary } from "@/server/db/library";
import { essayImage, image } from "@/server/db/schema";
import { FIXTURE_VERSION, fixtureId, resetProfile, seed } from "@/server/fixtures/fixtures";
import { App } from "@/server/platform/app";
import { lockProfile } from "@/server/platform/lock";
import { openProfile, profileRoot } from "@/server/platform/profile";
import { Sessions } from "@/server/platform/session";
import { cloneLibrary } from "@/server/snapshot/clone";
import {
  browserFor,
  FakeClock,
  openTestApp,
  removeTemporaryRoots,
  LAUNCHER_KEY,
  temporaryRoot,
} from "./support/library";

afterEach(removeTemporaryRoots);

/** Every file below a root except lock and log files, as comparable bytes. */
function contents(root: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || /^lock\.sqlite|-(wal|shm)$/.test(entry.name)) continue;
    const full = path.join(entry.parentPath, entry.name);
    files[path.relative(root, full)] = fs.readFileSync(full).toString("base64");
  }
  return files;
}

async function personal(marker = "original") {
  const app = openTestApp();
  await saveStorageCheck(app, { baseRevision: 0, marker });
  fs.writeFileSync(path.join(app.profile.assets, "a.bin"), "asset bytes");
  fs.writeFileSync(path.join(app.profile.caches, "cached.bin"), "cache marker");
  app.close();
  return app.root;
}

function openSnapshot(root: string) {
  const id = JSON.parse(fs.readFileSync(path.join(root, "profile.json"), "utf8")).id as string;
  const library = openLibrary({
    database: path.join(root, "library.sqlite"),
    recovery: path.join(root, "recovery"),
  });
  const profile = { ...openProfile("test", { ESSAYNAUTS_TEST_ROOT: temporaryRoot() }), id };
  return new App(profile, library, new Sessions(LAUNCHER_KEY, id), new FakeClock());
}

describe("LOCAL-04 private snapshot", () => {
  it("copies records and files, then keeps edits separate", async () => {
    const source = await personal();
    const destination = path.join(temporaryRoot(), "snapshot");
    const before = contents(source);
    expect(await cloneLibrary({ source, destination, replace: false })).toEqual({
      replaced: false,
      assets: 1,
    });
    expect(contents(source)).toEqual(before);
    expect(fs.existsSync(path.join(destination, "caches"))).toBe(false);

    const copy = openSnapshot(destination);
    const original = openTestApp(source);
    expect(getStorageCheck(copy)).toEqual(getStorageCheck(original));
    expect(copy.ownerId).toBe(original.ownerId);
    expect(copy.sessions.cookie).not.toBe(original.sessions.cookie);
    await saveStorageCheck(copy, { baseRevision: 1, marker: "copy edit" });
    await saveStorageCheck(original, { baseRevision: 1, marker: "original edit" });
    fs.writeFileSync(path.join(destination, "assets", "a.bin"), "changed copy");
    expect(getStorageCheck(copy)?.marker).toBe("copy edit");
    expect(getStorageCheck(original)?.marker).toBe("original edit");
    expect(fs.readFileSync(path.join(original.profile.assets, "a.bin"), "utf8")).toBe("asset bytes");
    copy.close();
    original.close();
  });
});

describe("LOCAL-04 private snapshot with writing", () => {
  it("copies essays, citations and images, then keeps edits separate", async () => {
    const app = openTestApp();
    seed(app);
    const browse = browserFor(app);
    const { id } = (await browse("POST", "/essays", { title: "Trust" })).body;
    const cited = await browse("POST", `/essays/${id}/citations`, {
      noteId: fixtureId("quote"),
      label: "gate",
    });
    expect(cited.status).toBe(200);
    fs.writeFileSync(path.join(app.profile.assets, "gate-00000000.png"), "pixels");
    app.db
      .insert(image)
      .values({
        fileName: "gate-00000000.png",
        ownerId: app.ownerId,
        width: 1,
        height: 1,
        bytes: 6,
        createdAt: app.timestamp(),
      })
      .run();
    app.db.insert(essayImage).values({ essayId: id, fileName: "gate-00000000.png" }).run();
    const write = (target: typeof browse, baseRevision: number, text: string) =>
      target("PUT", `/essays/${id}`, {
        operationId: randomUUID(),
        tab: "tab-first",
        title: "Trust",
        baseRevision,
        document: { v: 1, mode: "source", content: text },
      });
    await write(browse, 1, "Shared ![gate](images/gate-00000000.png)");
    const before = (await browse("GET", `/essays/${id}`)).body;
    app.close();

    const destination = path.join(temporaryRoot(), "snapshot");
    expect(await cloneLibrary({ source: app.root, destination, replace: false })).toMatchObject({
      assets: 1,
    });
    const copy = openSnapshot(destination);
    const original = openTestApp(app.root);
    const [inCopy, inOriginal] = [browserFor(copy), browserFor(original)];
    expect((await inCopy("GET", `/essays/${id}`)).body).toEqual(before);
    expect((await write(inCopy, 2, "Copy only")).status).toBe(200);
    expect((await inOriginal("GET", `/essays/${id}`)).body).toEqual(before);
    expect((await inOriginal("GET", "/images/gate-00000000.png")).status).toBe(200);
    copy.close();
    original.close();
  });
});

describe("LOCAL-04 private snapshot with a library", () => {
  it("copies books, highlights, tags, discoveries and an open import, then keeps edits separate", async () => {
    const app = openTestApp();
    await seed(app);
    const browse = browserFor(app);
    const noteId = fixtureId("quote");
    const place = { revision: 1, start: 7, end: 15 };
    expect((await browse("POST", `/notes/${noteId}/highlights`, place)).status).toBe(200);
    await browse("POST", `/tagged/notes/${noteId}`, { name: "silence" });
    const bookId = fixtureId("book");
    await browse("PATCH", `/books/${bookId}`, { baseRevision: 1, status: "finished", rating: 4 });
    const csv = "Book Id,Title,Author,Exclusive Shelf\n7,Harbor,R. Moss,read\n";
    expect((await browse("POST", "/imports", new TextEncoder().encode(csv))).status).toBe(200);
    const { id: essayId } = (await browse("POST", "/essays", { title: "Gate", books: [bookId] })).body;
    const text = "gate ".repeat(500).trim();
    await browse("PUT", `/essays/${essayId}`, {
      operationId: "unlock-before-copy",
      baseRevision: 1,
      tab: "unit-tab-1",
      title: "Gate",
      document: { v: 1, mode: "source", content: text },
      action: "unlock",
    });
    for (let at = 0; at < 6; at++)
      await browse("POST", "/notes", { kind: "thought", text: `Gate ${at}`, books: [bookId] });
    expect((await browse("POST", "/worlds/settle")).body.left).toBe(0);
    const planetId = fixtureId("planet");
    const [plant] = (await browse("GET", "/journal")).body.specimens;
    const told = { baseRevision: 1, nickname: "Old hinge", observation: "It leans toward the gate." };
    expect((await browse("PUT", `/journal/${plant.id}`, told)).status).toBe(200);
    const moves = [{ id: plant.id, to: planetId }];
    expect((await browse("POST", "/planets/place", { moves })).status).toBe(200);
    const paths = [
      `/books/${bookId}`,
      `/notes/${noteId}`,
      "/tags",
      "/imports/current",
      "/discoveries",
      "/journal",
      "/spreads",
      `/journal/${plant.id}`,
      `/planets/${planetId}`,
      "/planets",
      `/books/${bookId}/related`,
      `/essays/${essayId}/worlds`,
    ];
    const read = async (from: typeof browse) =>
      Promise.all(paths.map(async (url) => (await from("GET", url)).body));
    const before = await read(browse);
    // A plant from its Notes and a creature from its essay, each with its saved design, and a seed on its way.
    expect(before[5].specimens).toHaveLength(2);
    expect(before[6].growing).toHaveLength(1);
    expect(before[8].planet).toMatchObject({ residents: 1 });
    expect(before[7]).toMatchObject({ nickname: "Old hinge" });
    app.close();

    const destination = path.join(temporaryRoot(), "snapshot");
    await cloneLibrary({ source: app.root, destination, replace: false });
    const copy = openSnapshot(destination);
    const original = openTestApp(app.root);
    const [inCopy, inOriginal] = [browserFor(copy), browserFor(original)];
    expect(await read(inCopy)).toEqual(before);
    expect(
      (await inCopy("PUT", `/journal/${plant.id}`, { ...told, baseRevision: 2, nickname: "" })).status,
    ).toBe(200);
    const { id, generation } = before[3].current;
    expect((await inCopy("POST", `/imports/${id}/apply`, { generation })).body.applied).toBe(1);
    expect((await inCopy("POST", `/notes/${noteId}/trash`)).status).toBe(200);
    expect(await read(inOriginal)).toEqual(before);
    expect((await inOriginal("GET", "/books")).body.books).toHaveLength(1);
    copy.close();
    original.close();
  });
});

describe("LOCAL-05 failed snapshots", () => {
  async function withPrior() {
    const source = await personal("first");
    const destination = path.join(temporaryRoot(), "snapshot");
    await cloneLibrary({ source, destination, replace: false });
    const app = openTestApp(source);
    await saveStorageCheck(app, { baseRevision: 1, marker: "second" });
    app.close();
    return { source, destination, sourceBytes: contents(source), priorBytes: contents(destination) };
  }

  it.each(["database", "assets", "validate", "activate"] as const)(
    "keeps the source and prior snapshot when the %s step is interrupted, then retries",
    async (failing) => {
      const { source, destination, sourceBytes, priorBytes } = await withPrior();
      const interrupted = cloneLibrary({
        source,
        destination,
        replace: true,
        onStep: (step) => {
          if (step === failing) throw new Error("interrupted");
        },
      });
      await expect(interrupted).rejects.toThrow("interrupted");
      expect(contents(source)).toEqual(sourceBytes);
      expect(contents(destination)).toEqual(priorBytes);
      expect(fs.readdirSync(path.dirname(destination))).toEqual(["snapshot"]);

      await cloneLibrary({ source, destination, replace: true });
      const copy = openSnapshot(destination);
      expect(getStorageCheck(copy)?.marker).toBe("second");
      copy.close();
    },
  );

  it("refuses a declined replacement, low space, a busy library and unsafe locations", async () => {
    const { source, destination, sourceBytes, priorBytes } = await withPrior();
    const attempt = (change: object) => cloneLibrary({ source, destination, replace: true, ...change });
    await expect(attempt({ replace: false })).rejects.toMatchObject({ code: "snapshot_exists" });
    await expect(attempt({ freeBytes: () => 1000 })).rejects.toMatchObject({ code: "no_space" });
    await expect(attempt({ destination: path.join(source, "inner") })).rejects.toMatchObject({
      code: "unsafe_destination",
    });
    await expect(attempt({ source: temporaryRoot() })).rejects.toMatchObject({ code: "source_missing" });
    for (const root of [source, destination]) {
      const release = lockProfile(root);
      await expect(attempt({})).rejects.toMatchObject({ code: "profile_busy" });
      release();
    }
    const outside = temporaryRoot();
    fs.writeFileSync(path.join(outside, "secret.txt"), "outside");
    fs.symlinkSync(outside, path.join(source, "assets", "linked"), "junction");
    await expect(attempt({})).rejects.toMatchObject({ code: "unsafe_asset" });
    fs.rmSync(path.join(source, "assets", "linked"));
    expect(contents(source)).toEqual(sourceBytes);
    expect(contents(destination)).toEqual(priorBytes);
  });

  it("never drops a prior snapshot for a directory that no clone created", async () => {
    const { source, destination, priorBytes } = await withPrior();
    const previous = `${destination}.previous-crash`;
    fs.renameSync(destination, previous);
    fs.mkdirSync(destination);
    await expect(cloneLibrary({ source, destination, replace: true })).rejects.toMatchObject({
      code: "unsafe_destination",
    });
    expect(contents(previous)).toEqual(priorBytes);
    expect(() =>
      openProfile("snapshot", { LOCALAPPDATA: temporaryRoot(), XDG_DATA_HOME: temporaryRoot() }),
    ).toThrow("dev:clone-library");
  });

  it("keeps the prior snapshot when an upgrade fails or an image is missing, then opens as its own profile", async () => {
    const { source, destination, priorBytes } = await withPrior();
    const broken = path.join(temporaryRoot(), "drizzle");
    await expect(cloneLibrary({ source, destination, replace: true, migrations: broken })).rejects.toThrow();
    expect(contents(destination)).toEqual(priorBytes);

    const app = openTestApp(source);
    const { ownerId } = app;
    app.library.db
      .insert(image)
      .values({ fileName: "gate-1.png", ownerId, width: 1, height: 1, bytes: 1, createdAt: "now" })
      .run();
    app.close();
    await expect(cloneLibrary({ source, destination, replace: true })).rejects.toMatchObject({
      code: "copy_invalid",
    });
    expect(contents(destination)).toEqual(priorBytes);

    const home = temporaryRoot();
    const env = { LOCALAPPDATA: home, XDG_DATA_HOME: home };
    const { root } = profileRoot("snapshot", env);
    expect(() => openProfile("snapshot", env)).toThrow("dev:clone-library");
    expect(fs.existsSync(root)).toBe(false);
    fs.writeFileSync(path.join(source, "assets", "gate-1.png"), "x");
    await cloneLibrary({ source, destination: root, replace: false });
    const library = openLibrary(openProfile("snapshot", env));
    expect(library.ownerId).toBe(ownerId);
    library.close();
  });

  it("refuses a library whose asset folder is a link", async () => {
    const source = await personal();
    const assets = path.join(source, "assets");
    fs.rmSync(assets, { recursive: true });
    fs.symlinkSync(temporaryRoot(), assets, "junction");
    await expect(
      cloneLibrary({ source, destination: path.join(temporaryRoot(), "snapshot"), replace: false }),
    ).rejects.toMatchObject({ code: "unsafe_asset" });
    expect(() => openTestApp(source)).toThrow(expect.objectContaining({ code: "unsafe_root" }));
  });

  it("restores a prior snapshot that a crash left half replaced", async () => {
    const { source, destination, priorBytes } = await withPrior();
    fs.renameSync(destination, `${destination}.previous-crash`);
    fs.mkdirSync(`${destination}.staging-crash`);
    await expect(cloneLibrary({ source, destination, replace: false })).rejects.toMatchObject({
      code: "snapshot_exists",
    });
    expect(contents(destination)).toEqual(priorBytes);
  });
});

describe("P1A-009 fixtures", () => {
  it("seeds the same records every time", async () => {
    const [first, second] = [openTestApp(), openTestApp()];
    expect(await seed(first)).toBe(true);
    await seed(second);
    expect(await seed(first)).toBe(false);
    expect(getStorageCheck(first)).toEqual(getStorageCheck(second));
    expect(getStorageCheck(first)).toMatchObject({
      id: fixtureId("storage-check"),
      marker: `fixture ${FIXTURE_VERSION}`,
    });
    first.close();
    second.close();
  });

  it("says when an earlier fill stopped early", async () => {
    const app = openTestApp();
    await browserFor(app)("POST", "/books", { title: "Only one" });
    await expect(seed(app)).rejects.toThrow("only partly filled");
    app.close();
  });

  it("resets only the chosen disposable profile", async () => {
    const [target, neighbor] = [openTestApp(), openTestApp()];
    await saveStorageCheck(target, { baseRevision: 0, marker: "gone" });
    await saveStorageCheck(neighbor, { baseRevision: 0, marker: "kept" });
    target.close();
    neighbor.close();
    resetProfile("test", { ESSAYNAUTS_TEST_ROOT: target.root });
    const emptied = openTestApp(target.root);
    const kept = openTestApp(neighbor.root);
    expect(getStorageCheck(emptied)).toBeNull();
    expect(getStorageCheck(kept)?.marker).toBe("kept");
    emptied.close();
    kept.close();
    expect(() =>
      resetProfile("personal", { ESSAYNAUTS_INSTALLED: "1", ESSAYNAUTS_DATA_ROOT: kept.root }),
    ).toThrow();
    expect(() => resetProfile("snapshot", {})).toThrow("private writing");
    const unrelated = temporaryRoot();
    fs.writeFileSync(path.join(unrelated, "keep.txt"), "x");
    expect(() => resetProfile("test", { ESSAYNAUTS_TEST_ROOT: unrelated })).toThrow("left alone");
    expect(fs.existsSync(path.join(unrelated, "keep.txt"))).toBe(true);
  });
});
