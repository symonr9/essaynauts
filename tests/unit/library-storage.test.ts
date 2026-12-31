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
function withMigration(sql: string, when = Date.now() + 1e9): string {
  const folder = path.join(temporaryRoot(), "drizzle");
  fs.cpSync(MIGRATIONS, folder, { recursive: true });
  const journal = path.join(folder, "meta", "_journal.json");
  const entries = JSON.parse(fs.readFileSync(journal, "utf8"));
  entries.entries.push({
    idx: 999,
    version: "6",
    when,
    tag: "0999_next",
    breakpoints: true,
  });
  fs.writeFileSync(journal, JSON.stringify(entries));
  fs.writeFileSync(path.join(folder, "0999_next.sql"), sql);
  return folder;
}

/** The start of each shipped migration's SHA-256. Add a line for a new file and never change an old one. */
const SHIPPED: Record<string, string> = {
  "0000_foundation.sql": "7435dfb65aeb4815",
  "0001_writing.sql": "da1efa5f8bc966d5",
  "0002_library.sql": "2b47f69e9e15bc66",
  "0003_note_page.sql": "497f0a9d28039a0b",
  "0004_connections.sql": "859541279bc57aa3",
  "0005_prompts.sql": "ac4e0b69f98cddd3",
  "0006_worlds.sql": "da4f25a291754bea",
  "0007_layout.sql": "65ec19ab365b2d5a",
  "0008_book_search.sql": "8b305fc6efad6ccf",
  "0009_outlines.sql": "dab7ab6d1bbc7c87",
  "0010_wonders.sql": "e8bb3ee6e043a76e",
  "0011_book_details.sql": "af1bd19ba4f0d501",
  "0012_world_tuning.sql": "383872e463986c28",
  "0013_book_research.sql": "e86b2a32644b26aa",
  "0014_reflection_anecdote.sql": "00b79a2035b22ae4",
  "0015_other_media.sql": "246b4036867d3699",
  "0016_articles.sql": "e2162edab7d04830",
  "0017_note_sources.sql": "c366388861ee8427",
  "0018_saved_reviews.sql": "9885163309e66ca8",
  "0019_cover_crop.sql": "42052e44b08583bd",
  "0020_note_covers.sql": "33ba98249f1c70ef",
  "0021_auto_sources.sql": "834b1511e0bfff91",
  "0022_dynamic_designs.sql": "c3957094279689f0",
  "0023_forming_fauna.sql": "c61b6beba34e524a",
  "0024_forming_index.sql": "0ec00b715cc95618",
  "0025_citation_in_use.sql": "457087d808bbca4c",
  "0026_drop_subjects.sql": "d2bf8c7cd2d8ccb3",
  "0027_import_drafts.sql": "9b3e65e7d0d6d127",
  "0028_import_sources_known.sql": "5f015e06669cdf6b",
  "0029_linked_parts.sql": "867555048f73f02d",
  "0030_forming_worlds.sql": "10f21810defa8e19",
  "0031_journal_favorites.sql": "6c8da9cde8d6d432",
  "0032_planets.sql": "45a5c0190c453f3c",
  "0033_life_on_planets.sql": "a9cdbeb8985e0e92",
};

/** Open a library as an earlier release left it, with only the first upgrades applied. */
function openAtRelease(location: ReturnType<typeof place>, upgrades: number) {
  const early = temporaryRoot();
  fs.cpSync("drizzle", early, { recursive: true });
  const journal = path.join(early, "meta", "_journal.json");
  const kept = JSON.parse(fs.readFileSync(journal, "utf8"));
  kept.entries = kept.entries.slice(0, upgrades);
  fs.writeFileSync(journal, JSON.stringify(kept));
  return openLibrary(location, early);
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

  it("carries books and Notes from the writing release into the library release", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 2);
    const [owner, at] = [before.ownerId, "2026-01-01T00:00:00.000Z"];
    before.sqlite
      .prepare(
        "INSERT INTO book (id, owner_id, title, author, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("b", owner, "The Orchard Gate", "A. Vale", at, at);
    const addNote = before.sqlite.prepare(
      "INSERT INTO note (id, owner_id, kind, revision, text, book_id, location, created_at, updated_at) VALUES (?, ?, 'quote', 1, 'Gate', 'b', ?, ?, ?)",
    );
    addNote.run("n1", owner, "p. 17", at, at);
    addNote.run("n2", owner, "the last chapter", at, at);
    before.close();

    const after = openLibrary(location);
    expect(after.sqlite.prepare("SELECT id, page FROM note ORDER BY id").all()).toEqual([
      { id: "n1", page: "17" },
      { id: "n2", page: "the last chapter" },
    ]);
    expect(after.sqlite.prepare("SELECT status, rating, revision FROM book").all()).toEqual([
      { status: "unread", rating: null, revision: 1 },
    ]);
    expect(after.sqlite.prepare("SELECT book_id FROM planet_source").pluck().all()).toEqual(["b"]);
    after.close();
  });

  it("counts what was found before new finds were marked as seen", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 31);
    before.sqlite
      .prepare(
        "INSERT INTO specimen (id, owner_id, kind, tier, name, signature, offers, needs, recipe, nickname, observation, found_at) VALUES ('s', ?, 'flora', 'rare', 'Reed', 's', 'seed', 'light', '{}', 'Pip', 'It hums.', '2026-01-01T00:00:00.000Z')",
      )
      .run(before.ownerId);
    before.sqlite
      .prepare(
        "INSERT INTO book (id, owner_id, title, author, created_at, updated_at) VALUES ('b', ?, 'Tide', 'A. Vale', '2026', '2026')",
      )
      .run(before.ownerId);
    before.sqlite
      .prepare(
        "INSERT INTO wonder (id, owner_id, kind, book_id, name, recipe, found_at) VALUES ('w', ?, 'artifact', 'b', 'Lamp', '{}', '2026-01-02T00:00:00.000Z')",
      )
      .run(before.ownerId);
    before.close();
    const after = openLibrary(location);
    expect(after.sqlite.prepare("SELECT favorite, seen_at FROM wonder").get()).toEqual({
      favorite: 0,
      seen_at: "2026-01-02T00:00:00.000Z",
    });
    expect(after.sqlite.prepare("SELECT * FROM specimen").get()).toMatchObject({
      ...{ nickname: "Pip", observation: "It hums.", revision: 1 },
      ...{ favorite: 0, seen_at: "2026-01-01T00:00:00.000Z" },
    });
    after.close();
  });

  it("LIFE-01: gives planets and finds from the planets release a log that has not begun", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 33);
    const at = "2026-01-01T00:00:00.000Z";
    const add = (table: string, row: Record<string, unknown>) => {
      const names = Object.keys(row);
      before.sqlite
        .prepare(`INSERT INTO "${table}" (${names}) VALUES (${names.map(() => "?")})`)
        .run(...Object.values(row));
    };
    const own = { owner_id: before.ownerId };
    const home = {
      ...own,
      id: "p",
      seed: "p",
      name: "Harbor",
      grows_from: at,
      created_at: at,
      revealed_at: at,
    };
    add("planet", home);
    const find = {
      ...own,
      id: "s",
      kind: "fauna",
      tier: "rare",
      name: "Reed",
      signature: "s",
      offers: "seed",
    };
    add("specimen", { ...find, needs: "light", recipe: "{}", found_at: at, planet_id: "p", placed_at: at });
    before.sqlite
      .prepare(
        "INSERT INTO reader_settings (owner_id, revision, theme, motion, updated_at) VALUES (?, 1, 'night', 'system', ?)",
      )
      .run(before.ownerId, at);
    before.close();
    const after = openLibrary(location);
    const only = (table: string) => after.sqlite.prepare(`SELECT * FROM "${table}"`).all();
    expect(only("planet")).toMatchObject([{ ...home, lived_to: null, marks: "[]" }]);
    expect(only("specimen")).toMatchObject([
      { ...find, planet_id: "p", placed_at: at, form: 1, held: 0, evolved_at: null, evolving: null },
    ]);
    expect(only("reader_settings")).toMatchObject([{ planet_life: "normal", life_since: null, evolves: 1 }]);
    for (const table of ["planet_event", "bond", "specimen_form"]) expect(only(table)).toEqual([]);
    after.close();
  });

  it("PLANET-01: keeps every planet and find with its home, and counts what is there already", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 32);
    const at = "2026-01-01T00:00:00.000Z";
    const add = (table: string, row: Record<string, unknown>) => {
      const names = Object.keys(row);
      before.sqlite
        .prepare(`INSERT INTO "${table}" (${names}) VALUES (${names.map(() => "?")})`)
        .run(...Object.values(row));
    };
    const own = { owner_id: before.ownerId, created_at: at };
    const work = { ...own, author: "A. Vale", updated_at: at };
    for (const id of ["added", "started", "finished"]) {
      add("book", { ...work, id, title: id });
      add("planet", { ...own, id: `of-${id}`, book_id: id, seed: id, revealed_at: at, recipe: "{}" });
    }
    add("book", { ...work, id: "article", title: "Unread", medium: "article" });
    add("edition", { ...own, id: "e", book_id: "finished", pages: 501 });
    before.sqlite.prepare("UPDATE book SET preferred_edition_id = 'e' WHERE id = 'finished'").run();
    for (const [id, book_id, kind] of [
      ["m1", "started", "started"],
      ["m2", "finished", "started"],
      ["m3", "finished", "finished"],
    ])
      add("milestone", { ...own, id, book_id, kind, seed: id, source: "reader", revealed_at: at });
    // Not opened yet, so what it shows stays as it was.
    add("milestone", { ...own, id: "m4", book_id: "added", kind: "started", seed: "m4", source: "reader" });
    add("book", { ...work, id: "early", title: "Early" });
    add("planet", { ...own, id: "of-early", book_id: "early", seed: "e" });
    add("planet", { ...own, id: "unopened", book_id: "article", seed: "u" });
    const find = {
      ...{ owner_id: before.ownerId, tier: "rare", offers: "seed", needs: "light", recipe: "{}" },
      ...{ nickname: "Pip", observation: "It hums.", favorite: 1, found_at: at },
    };
    add("specimen", { ...find, id: "s1", kind: "flora", name: "Reed", signature: "1", book_id: "started" });
    add("specimen", { ...find, id: "s2", kind: "fauna", name: "Owl", signature: "2" });
    // Its Flora was opened before its planet.
    add("specimen", { ...find, id: "s3", kind: "flora", name: "Moss", signature: "3", book_id: "early" });
    add("note", { ...own, id: "n", kind: "thought", revision: 1, text: "One", updated_at: at });
    before.close();

    const after = openLibrary(location);
    const read = (sql: string) => after.sqlite.prepare(sql).all();
    expect(read("SELECT id, stage, moons, name, seen_at FROM planet ORDER BY id")).toEqual([
      { id: "of-added", stage: 0, moons: 0, name: null, seen_at: at },
      { id: "of-early", stage: 0, moons: 0, name: null, seen_at: null },
      { id: "of-finished", stage: 2, moons: 3, name: null, seen_at: at },
      { id: "of-started", stage: 1, moons: 0, name: null, seen_at: at },
      { id: "unopened", stage: 0, moons: 0, name: null, seen_at: null },
    ]);
    // One where a find already lives can be opened. The other waits as before.
    expect(read("SELECT id FROM planet WHERE revealed_at IS NULL")).toEqual([{ id: "unopened" }]);
    // They grow from the update on, not from the day they were found.
    expect(read("SELECT id FROM planet WHERE grows_from < '2026-06-01'")).toEqual([]);
    expect(read("SELECT planet_id, book_id FROM planet_source ORDER BY book_id")).toEqual([
      { planet_id: "of-added", book_id: "added" },
      { planet_id: "unopened", book_id: "article" },
      { planet_id: "of-early", book_id: "early" },
      { planet_id: "of-finished", book_id: "finished" },
      { planet_id: "of-started", book_id: "started" },
    ]);
    expect(read("SELECT id, planet_id, placed_at, nickname, observation, favorite FROM specimen")).toEqual([
      {
        id: "s1",
        planet_id: "of-started",
        placed_at: at,
        nickname: "Pip",
        observation: "It hums.",
        favorite: 1,
      },
      { id: "s2", planet_id: null, placed_at: null, nickname: "Pip", observation: "It hums.", favorite: 1 },
      {
        id: "s3",
        planet_id: "of-early",
        placed_at: at,
        nickname: "Pip",
        observation: "It hums.",
        favorite: 1,
      },
    ]);
    expect(read("SELECT kind, count(*) total, sum(waits) waiting FROM earning GROUP BY kind")).toEqual([
      { kind: "note", total: 1, waiting: 0 },
      { kind: "work", total: 5, waiting: 0 },
    ]);
    after.close();
  });

  it("removes subjects and their links, and keeps every other link, reflection, evidence and artifact", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 22);
    const at = "2026-01-01T00:00:00.000Z";
    const add = (table: string, row: Record<string, unknown>) => {
      const names = Object.keys(row);
      before.sqlite
        .prepare(
          `INSERT INTO "${table}" (${names.map((name) => `"${name}"`)}) VALUES (${names.map(() => "?")})`,
        )
        .run(...Object.values(row));
    };
    const own = { owner_id: before.ownerId, created_at: at };
    const note = { ...own, kind: "quote", revision: 1, text: "Gate", updated_at: at };
    add("note", { ...note, id: "n1" });
    add("note", { ...note, id: "n2" });
    add("essay", {
      ...own,
      ...{ id: "e", title: "Kept", revision: 1, content: "{}", content_hash: "", state: "draft" },
      ...{ word_count: 0, sidebar_open: 0, modified_at: at },
    });
    add("subject", { ...own, id: "s1", name: "Trust", key: "trust", main_essay_id: "e" });
    add("subject", { ...own, id: "s2", name: "Doubt", key: "doubt" });
    add("connection", { ...own, id: "essay-note", pair: "a", essay_id: "e", note_id: "n1" });
    add("connection", { ...own, id: "note-note", pair: "b", note_id: "n1", other_note_id: "n2" });
    add("connection", { ...own, id: "essay-subject", pair: "c", essay_id: "e", subject_id: "s1" });
    add("connection", { ...own, id: "subject-subject", pair: "d", subject_id: "s1", other_subject_id: "s2" });
    const reflection = { ...own, revision: 1, claim: "C", text: "T", from_anecdote: 1 };
    add("reflection", { ...reflection, id: "r1", subject_id: "s1" });
    add("reflection", { ...reflection, id: "r2", note_id: "n1", decision: "keep", corrected_at: at });
    add("reflection_evidence", {
      ...{ id: "v", reflection_id: "r1", position: 0, note_id: "n1", note_revision: 1 },
      ...{ start: 0, end: 4, text: "Gate", source: "" },
    });
    add("book", { ...own, id: "b", title: "Kept", author: "A. Vale", updated_at: at });
    add("wonder", {
      ...{ id: "w", owner_id: before.ownerId, kind: "artifact", book_id: "b", reflection_id: "r1" },
      ...{ name: "Bell", recipe: "{}", found_at: at },
    });
    before.close();

    const after = openLibrary(location);
    const read = (sql: string) => after.sqlite.prepare(sql).all();
    expect(read("SELECT id FROM connection ORDER BY id")).toEqual([
      { id: "essay-note" },
      { id: "note-note" },
    ]);
    expect(
      read("SELECT id, note_id, decision, from_anecdote, corrected_at FROM reflection ORDER BY id"),
    ).toEqual([
      { id: "r1", note_id: null, decision: null, from_anecdote: 1, corrected_at: null },
      { id: "r2", note_id: "n1", decision: "keep", from_anecdote: 1, corrected_at: at },
    ]);
    expect(read("SELECT reflection_id, text FROM reflection_evidence")).toEqual([
      { reflection_id: "r1", text: "Gate" },
    ]);
    expect(read("SELECT reflection_id FROM wonder")).toEqual([{ reflection_id: "r1" }]);
    expect(read("SELECT name FROM sqlite_master WHERE sql LIKE '%subject%' OR name LIKE '%__new%'")).toEqual(
      [],
    );
    // The references still work after their tables were rebuilt.
    after.sqlite.exec("DELETE FROM reflection WHERE id = 'r1'; DELETE FROM note WHERE id = 'n2'");
    expect(read("SELECT id FROM reflection_evidence")).toEqual([]);
    expect(read("SELECT id FROM connection")).toEqual([{ id: "essay-note" }]);
    after.close();
  });

  it("keeps saved settings and essays when the layout release adds its columns and indexes", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 7);
    const [owner, at] = [before.ownerId, "2026-01-01T00:00:00.000Z"];
    before.sqlite
      .prepare(
        "INSERT INTO reader_settings (owner_id, revision, theme, motion, completion_minimum, updated_at) VALUES (?, 3, 'day', 'reduced', 300, ?)",
      )
      .run(owner, at);
    before.sqlite
      .prepare(
        "INSERT INTO essay (id, owner_id, title, revision, content, content_hash, state, word_count, sidebar_open, created_at, modified_at) VALUES ('e', ?, 'Kept', 1, '{}', '', 'draft', 0, 0, ?, ?)",
      )
      .run(owner, at, at);
    before.close();

    const after = openLibrary(location);
    expect(after.sqlite.prepare("SELECT * FROM reader_settings").get()).toMatchObject({
      revision: 3,
      theme: "day",
      motion: "reduced",
      completion_minimum: 300,
      rail_collapsed: 0,
      sidebar_starts_open: 1,
    });
    expect(after.sqlite.prepare("SELECT sidebar_open FROM essay WHERE id = 'e'").pluck().get()).toBe(0);
    const indexes = after.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").pluck().all();
    expect(indexes).toEqual(
      expect.arrayContaining(["note_started", "essay_started", "book_changed", "creature_waiting"]),
    );
    after.close();
  });

  it("keeps settings and books when book search adds its columns", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 8);
    const [owner, at] = [before.ownerId, "2026-01-01T00:00:00.000Z"];
    before.sqlite
      .prepare(
        "INSERT INTO reader_settings (owner_id, revision, theme, motion, completion_minimum, updated_at) VALUES (?, 2, 'day', 'system', 500, ?)",
      )
      .run(owner, at);
    before.sqlite
      .prepare(
        "INSERT INTO book (id, owner_id, title, author, created_at, updated_at) VALUES ('b', ?, 'Kept', 'A. Vale', ?, ?)",
      )
      .run(owner, at, at);
    before.close();

    const after = openLibrary(location);
    expect(after.sqlite.prepare("SELECT * FROM reader_settings").get()).toMatchObject({
      revision: 2,
      theme: "day",
      book_search: 1,
      lookup_contact: null,
    });
    expect(after.sqlite.prepare("SELECT title, cover_file, lookup_key FROM book").get()).toEqual({
      title: "Kept",
      cover_file: null,
      lookup_key: null,
    });
    const indexes = after.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").pluck().all();
    expect(indexes).toContain("book_lookup");
    after.close();
  });

  it("MED-02 makes every work a book when other media arrive, and changes nothing else", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 15);
    const at = "2026-01-01T00:00:00.000Z";
    before.sqlite
      .prepare(
        "INSERT INTO book (id, owner_id, title, author, rating, research, created_at, updated_at) VALUES ('b', ?, 'Kept', 'A. Vale', 4.5, 'a lake', ?, ?)",
      )
      .run(before.ownerId, at, at);
    const was = before.sqlite.prepare("SELECT * FROM book").get() as object;
    before.close();

    const after = openLibrary(location);
    expect(after.sqlite.prepare("SELECT * FROM book").get()).toEqual({
      ...was,
      medium: "book",
      facts: null,
      cover_source: null,
      cover_crop: null,
      url: null,
    });
    after.close();
  });

  it("keeps essays when outlines and discoveries add their tables", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 9);
    const [owner, at] = [before.ownerId, "2026-01-01T00:00:00.000Z"];
    before.sqlite
      .prepare(
        "INSERT INTO essay (id, owner_id, title, revision, content, content_hash, state, word_count, sidebar_open, created_at, modified_at) VALUES ('e', ?, 'Kept', 1, '{}', '', 'draft', 0, 0, ?, ?)",
      )
      .run(owner, at, at);
    before.close();
    const after = openLibrary(location);
    expect(after.sqlite.prepare("SELECT title FROM essay").pluck().all()).toEqual(["Kept"]);
    for (const table of ["outline", "essay_outline", "wonder"]) {
      expect(after.sqlite.prepare(`SELECT count(*) FROM ${table}`).pluck().get()).toBe(0);
    }
    after.close();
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

describe("LOCAL-02 damaged and unfinished files", () => {
  it("never replaces a library that was emptied, and keeps its write-ahead log", async () => {
    const app = openTestApp();
    await saveStorageCheck(app, { baseRevision: 0, marker: "kept" });
    app.close();
    const file = path.join(app.root, "library.sqlite");
    fs.truncateSync(file, 0);
    fs.writeFileSync(`${file}-wal`, "possible commits");
    expect(() => openTestApp(app.root)).toThrow(expect.objectContaining({ code: "library_unreadable" }));
    expect(fs.statSync(file).size).toBe(0);
    expect(fs.readFileSync(`${file}-wal`, "utf8")).toBe("possible commits");
  });

  it.each([
    ["empty", ""],
    ["missing", null],
  ])("rebuilds an %s profile marker", async (_, text) => {
    const app = openTestApp();
    await saveStorageCheck(app, { baseRevision: 0, marker: "kept" });
    app.close();
    const marker = path.join(app.root, "profile.json");
    if (text === null) fs.rmSync(marker);
    else fs.writeFileSync(marker, text);
    const again = openTestApp(app.root);
    expect(getStorageCheck(again)?.marker).toBe("kept");
    again.close();
  });

  it("refuses a library that belongs to another profile even without its marker", () => {
    const app = openTestApp();
    app.library.sqlite.pragma("application_id = 1");
    app.close();
    fs.rmSync(path.join(app.root, "profile.json"));
    expect(() => openTestApp(app.root)).toThrow(expect.objectContaining({ code: "wrong_profile" }));
  });

  it("waits for a full write to reach the disk", () => {
    const app = openTestApp();
    expect(app.library.sqlite.pragma("synchronous", { simple: true })).toBe(2);
    expect(app.library.sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(app.library.sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
    app.close();
  });

  it("SIDE-08 turns sources while writing on in an older library and keeps its other settings", () => {
    const location = place(temporaryRoot());
    const before = openAtRelease(location, 21);
    before.sqlite
      .prepare(
        "INSERT INTO reader_settings (owner_id, revision, theme, motion, completion_minimum, note_covers, updated_at) VALUES (?, 4, 'day', 'reduced', 750, 0, '2026-01-01T00:00:00.000Z')",
      )
      .run(before.ownerId);
    before.close();
    const after = openLibrary(location);
    expect(
      after.sqlite
        .prepare(
          "SELECT revision, theme, motion, completion_minimum, note_covers, auto_sources FROM reader_settings",
        )
        .all(),
    ).toEqual([
      {
        revision: 4,
        theme: "day",
        motion: "reduced",
        completion_minimum: 750,
        note_covers: 0,
        auto_sources: 1,
      },
    ]);
    after.close();
  });

  it("applies every migration whatever its date, rejects broken references and keeps one copy", async () => {
    const app = openTestApp();
    await saveStorageCheck(app, { baseRevision: 0, marker: "kept" });
    app.close();
    const location = place(app.root);
    const orphan = withMigration("UPDATE storage_check SET owner_id = 'nobody';");
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(() => openLibrary(location, orphan)).toThrow(
        expect.objectContaining({ code: "upgrade_failed" }),
      );
    }
    expect(fs.readdirSync(location.recovery)).toHaveLength(1);
    const early = withMigration("ALTER TABLE storage_check ADD extra text;", 1);
    const upgraded = openLibrary(location, early);
    expect(upgraded.sqlite.prepare("SELECT marker, extra FROM storage_check").get()).toEqual({
      marker: "kept",
      extra: null,
    });
    upgraded.close();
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
      // Libraries record these hashes, so an edited file would lock readers out. Add a new migration instead.
      expect([file, createHash("sha256").update(bytes).digest("hex").slice(0, 16)]).toEqual([
        file,
        SHIPPED[file],
      ]);
    }
  });
});
