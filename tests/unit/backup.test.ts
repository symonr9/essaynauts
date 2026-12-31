import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dailyBackup, tidyBackups } from "@/features/backup/server/daily";
import type { CheckedRestore } from "@/features/backup/shared/backup";
import { getSettings } from "@/features/settings/server/settings";
import { seed } from "@/server/fixtures/fixtures";
import { checkIntegrity } from "@/server/db/library";
import { type App, getStartup, start, type Startup } from "@/server/platform/app";
import { commitRestore, finishRestore, restoreFolder } from "@/server/platform/swap";
import { png } from "./support/images";
import {
  browserFor,
  LAUNCHER_KEY,
  openTestApp,
  removeTemporaryRoots,
  temporaryRoot,
  type TestApp,
} from "./support/library";

// Each test writes and checks whole libraries, which takes several seconds on a slow disk.
jest.setTimeout(60_000);

const opened: App[] = [];
const open = (root?: string) => {
  const app = openTestApp(root);
  opened.push(app);
  return app;
};
/** The library that is open now. A restore replaces the one a test began with. */
const current = () => {
  const startup = getStartup();
  if (startup.status !== "ready") throw new Error(startup.code);
  if (!opened.includes(startup.app)) opened.push(startup.app);
  return startup.app;
};

afterEach(() => {
  jest.restoreAllMocks();
  // A restore may have opened a library that no test asked for.
  const { __essaynauts: last } = globalThis as { __essaynauts?: Startup };
  if (last?.status === "ready" && !opened.includes(last.app)) opened.push(last.app);
  for (const app of opened.splice(0)) app.close();
  (globalThis as { __essaynauts?: Startup }).__essaynauts = undefined;
  removeTemporaryRoots();
});

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
type Browser = ReturnType<typeof browserFor>;

/** A library with a cover and a book rated in half stars, which SQLite keeps as a real number. */
async function filled(title = "The Lighthouse") {
  const app = open();
  const browse = browserFor(app);
  const id = crypto.randomUUID();
  const book = await browse("POST", "/books", { id, title, rating: 3.5 });
  expect(book.status).toBe(200);
  expect((await browse("PUT", `/books/${book.body.id}/cover`, png(3))).status).toBe(200);
  return { app, browse, bookId: book.body.id as string };
}

async function backupOf(browse: Browser): Promise<Buffer> {
  const made = await browse("POST", "/backup");
  expect(made).toMatchObject({ status: 200, body: { missing: 0 } });
  const file = await browse("GET", `/backup/files/${made.body.id}`);
  expect(file.status).toBe(200);
  return Buffer.from(await file.response.arrayBuffer());
}

/** Change a backup file as someone with an editor could. */
function altered(bytes: Buffer, change: (db: Database.Database) => void): Buffer {
  const file = path.join(temporaryRoot(), "altered.sqlite");
  fs.writeFileSync(file, bytes);
  const db = new Database(file);
  db.pragma("foreign_keys = OFF");
  change(db);
  db.close();
  return fs.readFileSync(file);
}

const titles = (app: App) => app.library.sqlite.prepare("SELECT title FROM book").pluck().all();
/** Each picture's checksum. */
const covers = (app: App) =>
  fs.readdirSync(app.profile.assets).map((name) => sha(fs.readFileSync(path.join(app.profile.assets, name))));
const restores = (app: App) =>
  app.library.sqlite
    .prepare("SELECT count(*) FROM audit_event WHERE action = 'library.restored'")
    .pluck()
    .get();

const files = (folder: string) => fs.readdirSync(folder).sort();
const DAY = 24 * 60 * 60_000;

async function daily(): Promise<{ app: TestApp; browse: Browser; folder: string }> {
  const { app, browse } = await filled();
  const folder = temporaryRoot();
  expect(await browse("PUT", "/backup/daily", { folder })).toMatchObject({
    status: 200,
    body: { daily: { folder, problem: null } },
  });
  return { app, browse, folder };
}

describe("BACKUP-01 make a backup and restore it", () => {
  it("brings books, pictures and settings to another computer", async () => {
    const { app, browse } = await filled();
    await browse("PATCH", "/settings", { theme: "day" });
    const bytes = await backupOf(browse);
    const other = open();
    const there = browserFor(other);
    const checked = await there("POST", "/restore", bytes);
    expect(checked).toMatchObject({
      status: 200,
      body: { backup: { books: 1, images: 1 }, current: { books: 0 }, missing: 0 },
    });
    // Checking changes nothing.
    expect(titles(other)).toEqual([]);
    expect(await there("POST", `/restore/${checked.body.id}/apply`)).toMatchObject({ status: 200 });
    const now = current();
    expect(titles(now)).toEqual(["The Lighthouse"]);
    expect(covers(now)).toEqual(covers(app));
    expect(getSettings(now).theme).toBe("day");
    // The other computer keeps its own profile identity and mark.
    expect(now.profile.id).toBe(other.profile.id);
    expect(now.library.sqlite.pragma("application_id", { simple: true })).toBe(other.profile.stamp);
    expect(fs.existsSync(restoreFolder(now.profile.root))).toBe(false);
    expect(now.library.sqlite.prepare("SELECT action FROM audit_event").pluck().all()).toContain(
      "library.restored",
    );
  });

  it("keeps the replaced library, which can be restored too", async () => {
    const { app, browse, bookId } = await filled("Before");
    const bytes = await backupOf(browse);
    await browse("POST", "/books", { id: crypto.randomUUID(), title: "Added later" });
    const checked = await browse("POST", "/restore", bytes);
    await browse("POST", `/restore/${checked.body.id}/apply`);
    const restored = current();
    expect(titles(restored)).toEqual(["Before"]);
    const again = browserFor(restored);
    const { earlier } = (await again("GET", "/backup")).body;
    expect(earlier).toHaveLength(1);
    const undo = await again("POST", "/restore/earlier", { name: earlier[0].name });
    expect(undo.body.backup.books).toBe(2);
    await again("POST", `/restore/${undo.body.id}/apply`);
    expect(titles(current()).sort()).toEqual(["Added later", "Before"]);
    expect((await browserFor(current())("GET", `/books/${bookId}/cover`)).status).toBe(200);
    expect(app.profile.root).toBe(current().profile.root);
  });

  it("refuses requests from a page opened before the restore", async () => {
    const { app, browse } = await filled();
    const bytes = await backupOf(browse);
    const before = app.library.generation;
    const checked = await browse("POST", "/restore", bytes);
    await browse("POST", `/restore/${checked.body.id}/apply`);
    const now = current();
    expect(now.library.generation).not.toBe(before);
    const stale = await browserFor(now)(
      "PATCH",
      "/settings",
      { theme: "day" },
      { "x-essaynauts-library": before },
    );
    expect(stale).toMatchObject({ status: 409, body: { error: { code: "library_replaced" } } });
    expect(getSettings(now).theme).toBe("night");
  });

  it("removes the prepared file after its download", async () => {
    const { app, browse } = await filled();
    const made = await browse("POST", "/backup");
    await browse("GET", `/backup/files/${made.body.id}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fs.readdirSync(path.join(app.profile.caches, "backups"))).toEqual([]);
    expect((await browse("GET", `/backup/files/${made.body.id}`)).status).toBe(404);
    expect((await browse("GET", "/backup/files/..%2F..%2Fprofile")).status).toBe(404);
  });

  it("counts a missing picture instead of failing", async () => {
    const { app, browse } = await filled();
    for (const name of fs.readdirSync(app.profile.assets)) fs.rmSync(path.join(app.profile.assets, name));
    expect((await browse("POST", "/backup")).body.missing).toBe(1);
  });
});

describe("BACKUP-02 refuse a file that is not a sound backup", () => {
  const cases: [string, string, (bytes: Buffer) => Buffer][] = [
    ["another kind of file", "not_backup", () => Buffer.from("title,author\n".repeat(100))],
    ["an empty file", "not_backup", () => Buffer.alloc(0)],
    [
      "a library that is not a backup",
      "not_backup",
      (bytes) => altered(bytes, (db) => db.pragma(`application_id = ${0x45534e06}`)),
    ],
    [
      "half a file",
      "backup_damaged",
      (bytes) => bytes.subarray(0, Math.floor(bytes.length / 2 / 4096) * 4096),
    ],
    [
      "a later format",
      "backup_newer",
      (bytes) => altered(bytes, (db) => db.exec("UPDATE backup SET format = 2")),
    ],
    [
      "a later library version",
      "backup_newer",
      (bytes) => altered(bytes, (db) => db.exec("INSERT INTO __drizzle_migrations (hash) VALUES ('later')")),
    ],
    [
      "a changed picture",
      "backup_damaged",
      (bytes) => altered(bytes, (db) => db.exec("UPDATE backup_file SET bytes = x'00'")),
    ],
    [
      "a picture that is a program",
      "backup_damaged",
      (bytes) =>
        altered(bytes, (db) => {
          const program = Buffer.from("MZ program");
          db.prepare("UPDATE backup_file SET bytes = ?, sha256 = ?").run(program, sha(program));
        }),
    ],
    [
      "a picture name that leaves the folder",
      "backup_damaged",
      (bytes) =>
        altered(bytes, (db) => {
          db.exec("UPDATE image SET file_name = '../../evil-01234567.png'");
          db.exec("UPDATE book SET cover_file = '../../evil-01234567.png'");
          db.exec("UPDATE backup_file SET name = '../../evil-01234567.png'");
        }),
    ],
    [
      "a view in place of a table",
      "backup_damaged",
      (bytes) =>
        altered(bytes, (db) => {
          db.exec("ALTER TABLE tag RENAME TO hidden; CREATE VIEW tag AS SELECT * FROM hidden");
        }),
    ],
    [
      "a virtual table",
      "backup_damaged",
      (bytes) =>
        altered(bytes, (db) => {
          db.exec("DROP TABLE tag; CREATE/**/VIRTUAL TABLE tag USING fts5(id, owner_id, name, folded)");
        }),
    ],
    [
      "a computed column that could fill the disk",
      "backup_damaged",
      (bytes) =>
        altered(bytes, (db) => {
          db.exec("DROP TABLE tag");
          db.exec("CREATE TABLE tag (id, owner_id, folded, name AS (hex(zeroblob(1000000))))");
        }),
    ],
    [
      "a record ID that changes an address",
      "backup_damaged",
      (bytes) => altered(bytes, (db) => db.exec("UPDATE book SET id = '../backup'")),
    ],
    [
      "bytes where words belong",
      "backup_damaged",
      (bytes) => altered(bytes, (db) => db.exec("UPDATE book SET title = x'00ff'")),
    ],
    [
      "a missing table",
      "backup_damaged",
      (bytes) => altered(bytes, (db) => db.exec("DROP TABLE essay_image")),
    ],
    [
      "two owners",
      "backup_damaged",
      (bytes) => altered(bytes, (db) => db.exec("INSERT INTO owner VALUES ('second', '2026-01-01')")),
    ],
    [
      "broken links between records",
      "backup_damaged",
      (bytes) => altered(bytes, (db) => db.exec("DELETE FROM owner")),
    ],
  ];
  it.each(cases)("refuses %s", async (_name, code, change) => {
    const { app, browse } = await filled();
    const bytes = change(await backupOf(browse));
    const reply = await browse("POST", "/restore", bytes);
    expect(reply.body.error?.code).toBe(code);
    expect(titles(app)).toEqual(["The Lighthouse"]);
    expect(fs.existsSync(restoreFolder(app.profile.root))).toBe(false);
  });

  it("leaves out triggers, extra tables and an unsafe contact address", async () => {
    const { browse } = await filled();
    await browse("PATCH", "/settings", { lookupContact: "reader@example.com" });
    const bytes = altered(await backupOf(browse), (db) => {
      db.exec("CREATE TRIGGER wipe AFTER INSERT ON audit_event BEGIN DELETE FROM book; END");
      db.exec("CREATE TABLE extra (x)");
      db.prepare("UPDATE reader_settings SET lookup_contact = ?").run("a@b.co\r\nx: y");
    });
    const checked = await browse("POST", "/restore", bytes);
    expect(checked.status).toBe(200);
    await browse("POST", `/restore/${checked.body.id}/apply`);
    const now = current();
    const names = now.library.sqlite.prepare("SELECT name FROM sqlite_master").pluck().all();
    expect(names).not.toEqual(expect.arrayContaining(["wipe"]));
    expect(names).not.toEqual(expect.arrayContaining(["extra"]));
    expect(names).not.toEqual(expect.arrayContaining(["backup_file"]));
    expect(titles(now)).toEqual(["The Lighthouse"]);
    expect(getSettings(now).lookupContact).toBeNull();
  });

  it("cleans a contact address and drops what was added after a picture", async () => {
    const { app, browse } = await filled();
    const before = covers(app);
    await browse("PATCH", "/settings", { lookupContact: "reader@example.com" });
    const bytes = altered(await backupOf(browse), (db) => {
      db.prepare("UPDATE reader_settings SET lookup_contact = ?").run("a@b.co\r\n");
      const picture = db.prepare("SELECT bytes FROM backup_file").pluck().get() as Buffer;
      const longer = Buffer.concat([picture, Buffer.from("MZ program")]);
      db.prepare("UPDATE backup_file SET bytes = ?, sha256 = ?").run(longer, sha(longer));
    });
    const checked = await browse("POST", "/restore", bytes);
    expect(checked.status).toBe(200);
    await browse("POST", `/restore/${checked.body.id}/apply`);
    expect(getSettings(current()).lookupContact).toBe("a@b.co");
    expect(covers(current())).toEqual(before);
  });

  it("refuses an apply that was not checked, repeated or changed", async () => {
    const { browse } = await filled();
    expect((await browse("POST", `/restore/${crypto.randomUUID()}/apply`)).status).toBe(404);
    expect((await browse("POST", "/restore/..%2F..%2Fassets/apply")).status).toBe(404);
    expect((await browse("POST", "/restore/earlier", { name: "../library.sqlite" })).status).toBe(404);
  });
});

describe("BACKUP-03 an interrupted restore", () => {
  async function ready() {
    const { app, browse } = await filled("Old");
    const other = await filled("New");
    const bytes = await backupOf(other.browse);
    const checked = (await browse("POST", "/restore", bytes)).body as CheckedRestore;
    return { app, browse, id: checked.id };
  }

  it("changes nothing when it stops before the last check", async () => {
    const { app } = await ready();
    app.library.close();
    expect(finishRestore(app.profile.root)).toBe(false);
    expect(titles(open(app.root))).toEqual(["Old"]);
  });

  it.each(["library", "assets"])(
    "finishes at the next start when it stops before moving the %s",
    async (stop) => {
      const { app, id } = await ready();
      app.library.close();
      const { root } = app.profile;
      commitRestore(root, id);
      // A log the old library left behind must never be read into the new one.
      if (stop === "library") fs.writeFileSync(path.join(root, "library.sqlite-wal"), "old log");
      if (stop === "assets") {
        fs.renameSync(
          path.join(restoreFolder(root), id, "library.sqlite"),
          path.join(root, "library.sqlite"),
        );
        // The old pictures may already be gone too.
        fs.rmSync(path.join(root, "assets"), { recursive: true });
      }
      expect(finishRestore(root)).toBe(true);
      expect(fs.existsSync(path.join(root, "library.sqlite-wal"))).toBe(false);
      const now = open(app.root);
      expect(titles(now)).toEqual(["New"]);
      expect(covers(now)).toHaveLength(1);
      expect(checkIntegrity(now.library.sqlite)).toBe(true);
      expect(finishRestore(root)).toBe(false);
    },
  );

  const startAgain = (app: TestApp) => {
    app.close();
    const startup = start({
      ESSAYNAUTS_PROFILE: "test",
      ESSAYNAUTS_TEST_ROOT: app.root,
      ESSAYNAUTS_CONTROL_SECRET: LAUNCHER_KEY,
    });
    if (startup.status === "ready") opened.push(startup.app);
    return startup;
  };

  it("finishes and is recorded when Essaynauts opens again", async () => {
    const { app, id } = await ready();
    commitRestore(app.profile.root, id);
    const startup = startAgain(app);
    if (startup.status !== "ready") throw new Error(startup.code);
    expect(titles(startup.app)).toEqual(["New"]);
    await startup.app.drain(1000);
    expect(restores(startup.app)).toBe(1);
  });

  it("says that the restore has not finished while a file is held", async () => {
    const { app, id } = await ready();
    commitRestore(app.profile.root, id);
    const rename = fs.renameSync;
    const held = jest.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (String(from).endsWith("library.sqlite")) throw Object.assign(new Error("held"), { code: "EPERM" });
      rename(from, to);
    });
    expect(startAgain(app)).toMatchObject({ status: "failed", code: "restore_unfinished" });
    held.mockRestore();
    const startup = startAgain(app);
    if (startup.status !== "ready") throw new Error(startup.code);
    expect(titles(startup.app)).toEqual(["New"]);
  });

  it("stops before replacing anything when a picture cannot be read", async () => {
    const { app, browse, id } = await ready();
    const before = covers(app);
    const read = fs.promises.readFile;
    const held = jest.spyOn(fs.promises, "readFile").mockImplementation((async (
      file: string,
      ...rest: []
    ) => {
      if (String(file).startsWith(app.profile.assets)) {
        throw Object.assign(new Error("held"), { code: "EBUSY" });
      }
      return read(file, ...rest);
    }) as typeof read);
    expect((await browse("POST", `/restore/${id}/apply`)).body.error.code).toBe("picture_unreadable");
    held.mockRestore();
    expect(titles(app)).toEqual(["Old"]);
    expect(covers(app)).toEqual(before);
    expect((await browse("POST", `/restore/${id}/apply`)).status).toBe(200);
  });

  it("keeps the library just replaced after the clock moves back, and reports success if tidying fails", async () => {
    const { app, browse, id } = await ready();
    const { recovery } = app.profile;
    for (const day of ["01", "02", "03"]) {
      fs.writeFileSync(
        path.join(recovery, `before-restore-2099-01-${day}T00-00-00-000Z.essaynauts`),
        "later",
      );
    }
    const remove = fs.rmSync;
    const held = jest.spyOn(fs, "rmSync").mockImplementation((file, options) => {
      if (String(file).includes("before-restore-2099"))
        throw Object.assign(new Error("held"), { code: "EBUSY" });
      return remove(file, options);
    });
    expect((await browse("POST", `/restore/${id}/apply`)).status).toBe(200);
    held.mockRestore();
    const kept = fs.readdirSync(recovery).filter((name) => name.startsWith("before-restore-"));
    expect(kept.filter((name) => !name.includes("2099"))).toHaveLength(1);
  });

  it("keeps the current library open when it cannot be copied first", async () => {
    const { app, browse, id } = await ready();
    const failing = jest
      .spyOn(app.library.sqlite, "backup")
      .mockRejectedValueOnce(Object.assign(new Error("full"), { code: "SQLITE_FULL" }));
    expect((await browse("POST", `/restore/${id}/apply`)).status).toBe(507);
    failing.mockRestore();
    expect(titles(app)).toEqual(["Old"]);
    // It still saves, and the same checked backup can be tried again.
    expect((await browse("PATCH", "/settings", { theme: "day" })).status).toBe(200);
    expect((await browse("POST", `/restore/${id}/apply`)).status).toBe(200);
    expect(titles(current())).toEqual(["New"]);
  });

  it("waits for unsaved text and refuses while some remains", async () => {
    const { app, browse, id } = await ready();
    jest.spyOn(app.writers, "settle").mockResolvedValueOnce(false);
    expect((await browse("POST", `/restore/${id}/apply`)).body.error.code).toBe("unsaved");
    expect(titles(app)).toEqual(["Old"]);
  });
});

describe("BACKUP-04 daily backups", () => {
  it("makes one at once, then one a day, and keeps seven", async () => {
    const { app, folder } = await daily();
    fs.writeFileSync(
      path.join(folder, "essaynauts-daily-other123-2020-01-01.essaynauts"),
      "another computer",
    );
    fs.writeFileSync(path.join(folder, "holiday.jpg"), "mine");
    expect(files(folder)).toHaveLength(3);
    await dailyBackup(app);
    expect(files(folder)).toHaveLength(3);
    for (let day = 0; day < 9; day++) {
      app.testClock.advance(DAY);
      await dailyBackup(app);
    }
    const own = files(folder).filter((name) => name.includes(app.profile.id.slice(0, 8)));
    expect(own).toHaveLength(7);
    expect(own.at(-1)).toContain("2026-01-14");
    expect(files(folder)).toHaveLength(9);
    const restored = await browserFor(app)(
      "POST",
      "/restore",
      fs.readFileSync(path.join(folder, own.at(-1)!)),
    );
    expect(restored.body.backup.books).toBe(1);
  });

  it("says when the folder is gone and recovers when it returns", async () => {
    const { app, browse, folder } = await daily();
    app.testClock.advance(DAY);
    fs.renameSync(folder, `${folder}-away`);
    await dailyBackup(app);
    const { daily: status } = (await browse("GET", "/backup")).body;
    expect(status.problem).toContain("isn’t available");
    expect(status.lastAt).toContain("2026-01-05");
    fs.renameSync(`${folder}-away`, folder);
    await dailyBackup(app);
    expect((await browse("GET", "/backup")).body.daily).toMatchObject({ problem: null });
    expect(files(folder)).toHaveLength(2);
  });

  it("keeps real days before files dated in the future", async () => {
    const { app, folder } = await daily();
    const prefix = `essaynauts-daily-${app.profile.id.slice(0, 8)}-`;
    for (let day = 1; day < 9; day++)
      fs.writeFileSync(path.join(folder, `${prefix}2099-01-0${day}.essaynauts`), "");
    fs.writeFileSync(path.join(folder, `${prefix}2025-01-01.essaynauts.partial`), "half");
    app.testClock.advance(DAY);
    await dailyBackup(app);
    expect(files(folder)).toHaveLength(7);
    expect(files(folder)[0]).toContain("2026-01-05");
    expect(files(folder)[1]).toContain("2026-01-06");
    app.testClock.advance(DAY);
    await dailyBackup(app);
    expect(files(folder).filter((name) => name.includes("2026-"))).toHaveLength(3);
  });

  it("shows a problem when backups stop and the failure cannot be written down", async () => {
    const { app, browse, folder } = await daily();
    fs.rmSync(folder, { recursive: true });
    const full = jest.spyOn(fs, "writeSync").mockImplementation(() => {
      throw Object.assign(new Error("full"), { code: "ENOSPC" });
    });
    app.testClock.advance(3 * DAY);
    await dailyBackup(app);
    full.mockRestore();
    expect((await browse("GET", "/backup")).body.daily.problem).toContain("for two days");
  });

  it("refuses folders that are remote, missing, relative or inside the library", async () => {
    const { app, browse } = await filled();
    for (const folder of [
      "\\\\server\\share",
      "//server/share",
      "backups",
      path.join(app.root, "nowhere"),
      app.profile.assets,
      app.profile.root,
    ]) {
      expect((await browse("PUT", "/backup/daily", { folder })).body.error.code).toBe("invalid_folder");
    }
    expect((await browse("GET", "/backup")).body.daily).toBeNull();
  });

  it("can be turned off, and a restore never brings a folder with it", async () => {
    const { browse } = await daily();
    const bytes = await backupOf(browse);
    expect(bytes.includes("daily-backup")).toBe(false);
    expect((await browse("PUT", "/backup/daily", { folder: null })).body.daily).toBeNull();
  });

  it("clears unfinished copies at the next start", async () => {
    const { app, browse } = await filled();
    await browse("POST", "/backup");
    fs.writeFileSync(path.join(app.profile.recovery, "before-restore-x.essaynauts.partial"), "half");
    tidyBackups(app);
    expect(fs.existsSync(path.join(app.profile.caches, "backups"))).toBe(false);
    expect(fs.readdirSync(app.profile.recovery)).toEqual([]);
  });
});

it("BACKUP-05 runs one backup or restore at a time and deletes no picture meanwhile", async () => {
  const { app, browse, bookId } = await filled();
  const [first, second] = await Promise.all([browse("POST", "/backup"), browse("POST", "/backup")]);
  expect([first.status, second.status].sort()).toEqual([200, 409]);
  // Remove the cover while a real backup is between copying the records and the pictures.
  const read = fs.promises.readFile;
  let removed: Promise<unknown> | undefined;
  const paused = jest.spyOn(fs.promises, "readFile").mockImplementation((async (
    file: string,
    ...rest: []
  ) => {
    if (String(file).startsWith(app.profile.assets)) {
      removed ??= browse("DELETE", `/books/${bookId}/cover`);
      await removed;
    }
    return read(file, ...rest);
  }) as typeof read);
  expect((await browse("POST", "/backup")).body.missing).toBe(0);
  expect(removed).toBeDefined();
  paused.mockRestore();
  await browse("PUT", `/books/${bookId}/cover`, png(5));
  expect(covers(app)).toHaveLength(1);
});

/** How to undo each migration, newest first. Add a line here with every new one. */
const UNDO = [
  [
    "DROP TABLE planet_event; DROP TABLE bond; DROP TABLE specimen_form; DROP INDEX specimen_evolving",
    "ALTER TABLE specimen DROP COLUMN form; ALTER TABLE specimen DROP COLUMN held; ALTER TABLE specimen DROP COLUMN evolved_at; ALTER TABLE specimen DROP COLUMN evolving",
    "ALTER TABLE planet DROP COLUMN lived_to; ALTER TABLE planet DROP COLUMN marks",
    "ALTER TABLE reader_settings DROP COLUMN planet_life; ALTER TABLE reader_settings DROP COLUMN life_since; ALTER TABLE reader_settings DROP COLUMN evolves",
  ].join(";"),
  // A restore compares the words of each index, so these are as they shipped.
  [
    "CREATE TABLE old_planet (id text PRIMARY KEY NOT NULL, owner_id text NOT NULL REFERENCES owner(id), book_id text NOT NULL REFERENCES book(id), seed text NOT NULL, created_at text NOT NULL, revealed_at text, recipe text, influence text, forming_since text)",
    "INSERT INTO old_planet SELECT p.id, p.owner_id, (SELECT book_id FROM planet_source WHERE planet_id = p.id), seed, created_at, revealed_at, recipe, influence, forming_since FROM planet p",
    "DROP INDEX specimen_home; DROP INDEX specimen_book; DROP INDEX specimen_offer; DROP INDEX specimen_need",
    "ALTER TABLE specimen DROP COLUMN planet_id; ALTER TABLE specimen DROP COLUMN placed_at",
    "DROP TABLE planet_source; DROP TABLE earning; DROP TABLE plant; DROP TABLE planet",
    "ALTER TABLE old_planet RENAME TO planet",
    "CREATE UNIQUE INDEX `planet_book` ON `planet` (`book_id`)",
    'CREATE INDEX `planet_forming` ON `planet` (`owner_id`,`forming_since`) WHERE "planet"."forming_since" is not null',
    "CREATE INDEX `specimen_offer` ON `specimen` (`book_id`,`offers`,`id`)",
    "CREATE INDEX `specimen_need` ON `specimen` (`book_id`,`needs`,`id`)",
    "ALTER TABLE reader_settings DROP COLUMN works_per_planet; ALTER TABLE reader_settings DROP COLUMN notes_per_plant; ALTER TABLE reader_settings DROP COLUMN planet_capacity",
  ].join(";"),
  "ALTER TABLE specimen DROP COLUMN favorite; DROP INDEX specimen_unseen; ALTER TABLE specimen DROP COLUMN seen_at; ALTER TABLE wonder DROP COLUMN favorite; ALTER TABLE wonder DROP COLUMN seen_at",
  "DROP INDEX planet_forming; ALTER TABLE planet DROP COLUMN forming_since",
  "ALTER TABLE note_book DROP COLUMN part",
  "ALTER TABLE import_source DROP COLUMN url; ALTER TABLE import_source DROP COLUMN unmarked",
  "ALTER TABLE import_source DROP COLUMN sorting; ALTER TABLE import_source DROP COLUMN book_id; DROP TABLE import_draft",
  // A restore compares the words of each index, so these are as they shipped.
  [
    "CREATE TABLE subject (id text PRIMARY KEY NOT NULL, owner_id text NOT NULL REFERENCES owner(id), name text NOT NULL, key text NOT NULL, main_essay_id text REFERENCES essay(id) ON DELETE set null, created_at text NOT NULL)",
    "ALTER TABLE connection ADD subject_id text REFERENCES subject(id) ON DELETE cascade",
    "ALTER TABLE connection ADD other_subject_id text REFERENCES subject(id) ON DELETE cascade",
    "ALTER TABLE reflection ADD subject_id text REFERENCES subject(id) ON DELETE set null",
    "CREATE UNIQUE INDEX `subject_key` ON `subject` (`owner_id`,`key`)",
    "CREATE INDEX `connection_subject` ON `connection` (`subject_id`)",
    "CREATE INDEX `connection_other_subject` ON `connection` (`other_subject_id`)",
    "CREATE INDEX `reflection_subject` ON `reflection` (`subject_id`)",
  ].join(";"),
  "ALTER TABLE essay_citation DROP COLUMN used;",
  "DROP INDEX specimen_forming",
  "ALTER TABLE specimen DROP COLUMN forming;",
  "ALTER TABLE creature DROP COLUMN preset; DROP INDEX audit_recent",
  "ALTER TABLE reader_settings DROP COLUMN auto_sources;",
  "ALTER TABLE reader_settings DROP COLUMN quote_covers; ALTER TABLE reader_settings DROP COLUMN note_covers;",
  "ALTER TABLE book DROP COLUMN cover_crop;",
  "ALTER TABLE import_source DROP COLUMN is_alone; ALTER TABLE import_source DROP COLUMN added; ALTER TABLE import_source DROP COLUMN editor;",
  "DROP TABLE import_source;",
  "DROP INDEX book_url; ALTER TABLE book DROP COLUMN url;",
  "ALTER TABLE book DROP COLUMN medium; ALTER TABLE book DROP COLUMN facts; ALTER TABLE book DROP COLUMN cover_source; ALTER TABLE import_batch DROP COLUMN source; ALTER TABLE reader_settings DROP COLUMN image_search;",
  "ALTER TABLE reflection DROP COLUMN from_anecdote;",
  "ALTER TABLE book DROP COLUMN research;",
  "ALTER TABLE reader_settings DROP COLUMN world_tuning;",
  "ALTER TABLE book DROP COLUMN first_year; ALTER TABLE edition DROP COLUMN language;",
  "DROP TABLE wonder;",
  "DROP TABLE essay_outline; DROP TABLE outline;",
];
/** A library as it was before the newest `count` migrations. */
function rewind(db: Database.Database, count: number) {
  for (const undo of UNDO.slice(0, count)) db.exec(undo);
  db.exec(
    `DELETE FROM __drizzle_migrations WHERE rowid IN (SELECT rowid FROM __drizzle_migrations ORDER BY rowid DESC LIMIT ${count})`,
  );
}

describe("BACKUP-01 pictures and older backups", () => {
  const name = "The Lighthouse at the end of the island in winter.png";
  /** An essay that shows one picture the reader named. */
  async function illustrated() {
    const { app, browse } = await filled();
    const essay = (await browse("POST", "/essays", {})).body;
    const picture = await browse(
      "POST",
      `/essays/${essay.id}/images?name=${encodeURIComponent(name)}`,
      png(5),
    );
    expect(picture.status).toBe(200);
    return { app, browse, essay, file: String(picture.body.src).slice("images/".length) };
  }

  it("restores an essay picture with a long name, stored now or by an earlier version", async () => {
    const { app, browse, file } = await illustrated();
    expect(file).not.toContain("--");
    const older = file.replace(/-([0-9a-f]{8}\.png)$/, "--$1");
    fs.renameSync(path.join(app.profile.assets, file), path.join(app.profile.assets, older));
    app.library.sqlite.pragma("foreign_keys = OFF");
    app.library.sqlite.prepare("UPDATE image SET file_name = ? WHERE file_name = ?").run(older, file);
    app.library.sqlite.prepare("UPDATE essay_image SET file_name = ?").run(older);
    app.library.sqlite.pragma("foreign_keys = ON");
    const checked = await browse("POST", "/restore", await backupOf(browse));
    expect(checked).toMatchObject({ status: 200, body: { backup: { images: 2 }, missing: 0 } });
  });

  it("measures pictures itself, so a false size cannot stop later backups", async () => {
    const { browse } = await illustrated();
    const bytes = altered(await backupOf(browse), (db) =>
      db.exec("UPDATE image SET bytes = 9000000000000000"),
    );
    const checked = await browse("POST", "/restore", bytes);
    await browse("POST", `/restore/${checked.body.id}/apply`);
    expect((await browserFor(current())("POST", "/backup")).status).toBe(200);
  });

  it("keeps a damaged picture's file when a restore replaces the library", async () => {
    const { app, browse, file } = await illustrated();
    const bytes = await backupOf(browse);
    fs.writeFileSync(path.join(app.profile.assets, file), "half a picture");
    const checked = await browse("POST", "/restore", bytes);
    expect((await browse("POST", `/restore/${checked.body.id}/apply`)).body.missing).toBe(1);
    const kept = path.join(current().profile.recovery, "damaged-pictures", file);
    expect(fs.readFileSync(kept, "utf8")).toBe("half a picture");
  });

  it("brings a backup from before outlines up to date, and names a full disk as the reason when it cannot", async () => {
    const { browse } = await filled();
    const bytes = altered(await backupOf(browse), (db) => {
      rewind(db, UNDO.length);
    });
    expect((await browse("POST", "/restore", bytes)).status).toBe(200);
    jest.spyOn(fs, "statfsSync").mockReturnValue({ bavail: 1, bsize: 4096 } as fs.StatsFs);
    expect(await browse("POST", "/restore", bytes)).toMatchObject({
      status: 507,
      body: { error: { code: "storage_full" } },
    });
  });

  it("restores a backup that has subjects without them, and keeps the reflections and other links", async () => {
    const { browse } = await filled();
    const [one, two] = [
      (await browse("POST", "/notes", { kind: "thought", text: "One" })).body.id,
      (await browse("POST", "/notes", { kind: "thought", text: "Two" })).body.id,
    ];
    await browse("POST", `/linked/note/${one}`, { kind: "note", id: two });
    await browse("POST", "/reflections", { claim: "Kept", text: "T" });
    const bytes = altered(await backupOf(browse), (db) => {
      rewind(db, 8);
      db.exec(`INSERT INTO subject SELECT 's', id, 'Trust', 'trust', NULL, '2026-01-01' FROM owner;
        INSERT INTO connection (id, owner_id, pair, note_id, subject_id, created_at)
          SELECT 'c', id, 'p', '${one}', 's', '2026-01-01' FROM owner;
        UPDATE reflection SET subject_id = 's';`);
    });
    const checked = await browse("POST", "/restore", bytes);
    expect((await browse("POST", `/restore/${checked.body.id}/apply`)).status).toBe(200);
    const restored = browserFor(current());
    const links = (await restored("GET", `/linked/note/${one}`)).body;
    expect(links).toMatchObject({ total: 1, links: [{ recordId: two }] });
    const { reflections } = (await restored("GET", "/reflections")).body;
    expect(reflections).toMatchObject([{ claim: "Kept", from: null }]);
  });

  it("SIDE-08 restores settings from a backup made before sources while writing", async () => {
    const { browse } = await filled();
    await browse("PATCH", "/settings", { theme: "day" });
    const bytes = altered(await backupOf(browse), (db) => rewind(db, 12));
    await browse("PATCH", "/settings", { theme: "night", autoSources: false });
    const checked = await browse("POST", "/restore", bytes);
    expect((await browse("POST", `/restore/${checked.body.id}/apply`)).status).toBe(200);
    const settings = await browserFor(current())("GET", "/settings");
    expect(settings.body).toMatchObject({ theme: "day", autoSources: true });
  });

  it("leaves no false entry when a restore could not be committed", async () => {
    const { app, browse } = await filled();
    const checked = await browse("POST", "/restore", await backupOf(browse));
    const real = fs.renameSync;
    const held = jest.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (String(to).endsWith("apply.json")) throw Object.assign(new Error("held"), { code: "EPERM" });
      real(from, to);
    });
    expect((await browse("POST", `/restore/${checked.body.id}/apply`)).status).toBe(500);
    held.mockRestore();
    expect((await browserFor(current())("GET", "/backup")).body.earlier).toEqual([]);
    expect(titles(current())).toEqual(titles(app));
  });

  it.each([
    [
      "an ID that hides a path",
      "INSERT INTO outline SELECT CAST(x'78002F2E2E' AS TEXT), id, 'n', '[]', '2026-01-01' FROM owner",
    ],
    [
      "a link that is a path",
      "INSERT INTO audit_event (id, owner_id, at, action, object_id, outcome) SELECT 'a', id, '2026-01-01', 'x', '../settings', 'ok' FROM owner",
    ],
    [
      "a table with its own check",
      "ALTER TABLE outline RENAME TO spare; CREATE TABLE outline (id TEXT PRIMARY KEY, owner_id TEXT, name TEXT, sections TEXT, created_at TEXT, CHECK (length(hex(zeroblob(9))) > 1)); DROP TABLE spare",
    ],
    [
      "an index hidden behind many tables",
      `BEGIN; ${Array.from({ length: 5001 }, (_, at) => `CREATE TABLE extra_${at} (a);`).join("")} CREATE INDEX slow ON book (length(hex(title))); COMMIT`,
    ],
    ["an index of its own", "CREATE INDEX slow ON book (length(hex(title)))"],
  ])("refuses %s", async (_, change) => {
    const { browse } = await filled();
    const bytes = altered(await backupOf(browse), (db) => db.exec(change));
    expect((await browse("POST", "/restore", bytes)).body.error.code).toBe("backup_damaged");
  });

  it("opens an essay whose saved hints cannot be read", async () => {
    const { app, browse } = await filled();
    const { id } = (await browse("POST", "/essays", { outline: "starter:close-reading" })).body;
    expect(app.library.sqlite.prepare("UPDATE essay_outline SET sections = '{'").run().changes).toBe(1);
    expect(await browse("GET", `/essays/${id}`)).toMatchObject({ status: 200, body: { outline: null } });
  });
});

describe("BACKUP-02 what a sound backup must never trip over", () => {
  it("restores a library with every kind of record", async () => {
    const app = open();
    await seed(app);
    const browse = browserFor(app);
    const checked = await browse("POST", "/restore", await backupOf(browse));
    expect(checked.status).toBe(200);
    expect(checked.body.backup).toEqual(checked.body.current);
  });

  it("refuses an index whose kind is spelled another way", async () => {
    const { browse } = await filled();
    const file = altered(await backupOf(browse), (db) => {
      db.exec("CREATE INDEX slow ON book (length(hex(title)))");
      db.unsafeMode(true);
      db.pragma("writable_schema = ON");
      db.exec("UPDATE sqlite_master SET type = 'INDEX', tbl_name = 'BOOK' WHERE name = 'slow'");
    });
    expect((await browse("POST", "/restore", file)).body.error.code).toBe("backup_damaged");
  });

  it("never stores an empty preferred edition", async () => {
    const { browse, bookId } = await filled();
    expect((await browse("PATCH", `/books/${bookId}`, { preferredEditionId: "" })).status).toBe(400);
  });

  it("does not call a backup damaged when another program holds its upgrade copy", async () => {
    const { browse } = await filled();
    const bytes = altered(await backupOf(browse), (db) => {
      rewind(db, 5);
    });
    const real = fs.renameSync;
    jest.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (String(to).includes("before-upgrade-")) throw Object.assign(new Error("held"), { code: "EPERM" });
      real(from, to);
    });
    expect((await browse("POST", "/restore", bytes)).body.error.code).toBe("storage_failed");
  });
});

describe("BACKUP-04 what daily backups keep", () => {
  it.each([
    ["the folder is chosen again", false],
    ["daily backups are turned off and on", true],
  ])("keeps the last whole backup when %s", async (_, off) => {
    const { app, browse, folder } = await daily();
    const first = files(folder)[0]!;
    const whole = sha(fs.readFileSync(path.join(folder, first)));
    for (const name of fs.readdirSync(app.profile.assets)) fs.rmSync(path.join(app.profile.assets, name));
    if (off) await browse("PUT", "/backup/daily", { folder: null });
    const again = await browse("PUT", "/backup/daily", { folder });
    expect(again.body.daily).toMatchObject({ missing: 1, problem: null });
    for (let day = 0; day < 9; day++) {
      app.testClock.advance(DAY);
      await dailyBackup(app);
    }
    expect(files(folder)).toHaveLength(8);
    expect(sha(fs.readFileSync(path.join(folder, first)))).toBe(whole);
  });
});
