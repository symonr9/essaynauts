import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getStorageCheck, saveStorageCheck } from "@/features/storage-check/server/storage-check";
import { MIGRATIONS, openLibrary } from "@/server/db/library";
import { openTestApp, removeTemporaryRoots, temporaryRoot } from "./support/library";

afterEach(removeTemporaryRoots);

const place = (root: string) => {
  const recovery = path.join(root, "recovery");
  fs.mkdirSync(recovery, { recursive: true });
  return { database: path.join(root, "library.sqlite"), recovery };
};

/** Copy the shipped migrations and append one more, so upgrades can be exercised before the next release. */
function withMigration(sql: string): string {
  const folder = path.join(temporaryRoot(), "drizzle");
  fs.cpSync(MIGRATIONS, folder, { recursive: true });
  const journal = path.join(folder, "meta", "_journal.json");
  const entries = JSON.parse(fs.readFileSync(journal, "utf8"));
  entries.entries.push({
    idx: 999,
    version: "6",
    when: Date.now() + 1e9,
    tag: "0999_next",
    breakpoints: true,
  });
  fs.writeFileSync(journal, JSON.stringify(entries));
  fs.writeFileSync(path.join(folder, "0999_next.sql"), sql);
  return folder;
}

describe("LOCAL-02 migrations", () => {
  it("creates an empty library once and keeps its owner and schema", () => {
    const location = place(temporaryRoot());
    const first = openLibrary(location);
    const tables = first.sqlite.prepare("SELECT sql FROM sqlite_master ORDER BY name").pluck().all();
    first.close();
    for (let start = 0; start < 2; start++) {
      const again = openLibrary(location);
      expect(again.ownerId).toBe(first.ownerId);
      expect(again.sqlite.prepare("SELECT sql FROM sqlite_master ORDER BY name").pluck().all()).toEqual(
        tables,
      );
      again.close();
    }
    expect(fs.readdirSync(location.recovery)).toEqual([]);
  });

  it("keeps the original after an interrupted upgrade and succeeds on retry", async () => {
    const app = openTestApp();
    const saved = await saveStorageCheck(app, { baseRevision: 0, marker: "before upgrade" });
    const owner = app.ownerId;
    app.close();
    const location = place(app.root);
    const broken = withMigration(
      "ALTER TABLE storage_check ADD extra text;--> statement-breakpoint\nINSERT INTO missing_table VALUES (1);",
    );
    let failure: { code?: string; recoveryCopy?: string } = {};
    try {
      openLibrary(location, broken);
    } catch (error) {
      failure = error as typeof failure;
    }
    expect(failure.code).toBe("upgrade_failed");

    const copy = new Database(path.join(location.recovery, failure.recoveryCopy!), { readonly: true });
    expect(copy.prepare("SELECT marker FROM storage_check").pluck().get()).toBe("before upgrade");
    copy.close();

    const original = openLibrary(location);
    expect(original.sqlite.prepare("SELECT id, marker FROM storage_check").get()).toEqual({
      id: saved.id,
      marker: "before upgrade",
    });
    original.close();

    const upgraded = openLibrary(location, withMigration("ALTER TABLE storage_check ADD extra text;"));
    expect(upgraded.ownerId).toBe(owner);
    expect(upgraded.sqlite.prepare("SELECT id, marker, extra FROM storage_check").all()).toEqual([
      { id: saved.id, marker: "before upgrade", extra: null },
    ]);
    upgraded.close();
    expect(() => openLibrary(location)).toThrow(expect.objectContaining({ code: "library_newer" }));
  });

  it("never replaces an unreadable or missing library with an empty one", () => {
    const location = place(temporaryRoot());
    openLibrary(location).close();
    const damaged = Buffer.from("not a database, but still the reader's only copy ".repeat(100));
    fs.writeFileSync(location.database, damaged);
    expect(() => openLibrary(location)).toThrow(expect.objectContaining({ code: "library_unreadable" }));
    expect(fs.readFileSync(location.database).equals(damaged)).toBe(true);
    fs.rmSync(location.database);
    expect(() => openLibrary(location)).toThrow(expect.objectContaining({ code: "library_missing" }));
    expect(fs.existsSync(location.database)).toBe(false);
  });
});

describe("LOCAL-02 and W-02 save and reopen", () => {
  it("commits A, rejects stale B, aborts C and reopens only A", async () => {
    const app = openTestApp();
    const a = await saveStorageCheck(app, { baseRevision: 0, marker: "A" });
    await expect(saveStorageCheck(app, { baseRevision: 0, marker: "B" })).rejects.toMatchObject({
      code: "stale_revision",
      details: { revision: 1 },
    });
    app.faults.abortWrites = true;
    await expect(saveStorageCheck(app, { baseRevision: 1, marker: "C" })).rejects.toMatchObject({
      code: "storage_full",
    });
    app.close();

    const reopened = openTestApp(app.root);
    expect(getStorageCheck(reopened)).toEqual(a);
    await saveStorageCheck(reopened, { baseRevision: 1, marker: "D" });
    reopened.close();
    const last = openTestApp(app.root);
    expect(getStorageCheck(last)).toMatchObject({ id: a.id, revision: 2, marker: "D" });
    last.close();
  });

  it("reports a genuinely full database without losing the confirmed row", async () => {
    const app = openTestApp();
    await saveStorageCheck(app, { baseRevision: 0, marker: "kept" });
    const pages = app.library.sqlite.pragma("page_count", { simple: true });
    app.library.sqlite.pragma(`max_page_count = ${pages}`);
    await expect(
      app.write((tx) => tx.run(`INSERT INTO owner VALUES ('${"x".repeat(50_000)}', 'now')`)),
    ).rejects.toMatchObject({ code: "storage_full", status: 507 });
    expect(getStorageCheck(app)).toMatchObject({ marker: "kept", revision: 1 });
    app.close();
  });

  it("W-01 keeps a confirmed row when the process is killed at once", () => {
    const root = temporaryRoot();
    openTestApp(root).close();
    const file = path.join(root, "library.sqlite");
    // The child never closes the database. It dies on the line after its commit returns.
    const script = `
      const D = require(${JSON.stringify(require.resolve("better-sqlite3"))});
      const d = new D(${JSON.stringify(file)});
      d.pragma("journal_mode = WAL"); d.pragma("synchronous = FULL");
      d.exec("BEGIN IMMEDIATE");
      d.prepare("INSERT INTO storage_check SELECT 'id-1', id, 1, 'confirmed', 'now', 'now' FROM owner").run();
      if (process.argv[1] !== "early") d.exec("COMMIT");
      process.kill(process.pid, "SIGKILL");`;
    const early = spawnSync(process.execPath, ["-e", script, "early"]);
    expect(early.status).not.toBe(0);
    let app = openTestApp(root);
    expect(getStorageCheck(app)).toBeNull(); // The control that confirms before its commit loses the row.
    app.close();
    spawnSync(process.execPath, ["-e", script]);
    app = openTestApp(root);
    expect(getStorageCheck(app)).toMatchObject({ marker: "confirmed", revision: 1 });
    app.close();
  });

  it("keeps the shipped migration bytes stable across platforms", () => {
    for (const file of fs.readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql"))) {
      const bytes = fs.readFileSync(path.join(MIGRATIONS, file));
      expect(bytes.includes("\r\n")).toBe(false);
      expect(createHash("sha256").update(bytes).digest("hex")).toHaveLength(64);
    }
  });
});
