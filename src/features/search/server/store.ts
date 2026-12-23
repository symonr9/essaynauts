import "server-only";
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fold } from "../shared/ranking";
import type { RecordKind } from "./records";

/** Raise this when passages are cut or stored another way. The index is then made again from the library. */
const VERSION = 2;
const TABLES = `
  CREATE TABLE record (kind TEXT NOT NULL, id TEXT NOT NULL, stamp TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
  CREATE TABLE unit (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, record TEXT NOT NULL, place INTEGER NOT NULL, hash TEXT NOT NULL, vector BLOB);
  CREATE INDEX unit_record ON unit (kind, record);
  CREATE INDEX unit_waiting ON unit (id) WHERE vector IS NULL;
  CREATE VIRTUAL TABLE words USING fts5(text, about, tokenize="porter unicode61 remove_diacritics 0 categories 'L* M* N* Co'");
  INSERT INTO words (words, rank) VALUES ('secure-delete', 1);
`;

export const hashOf = (text: string) => createHash("sha256").update(text).digest("base64url").slice(0, 22);

export interface UnitRow {
  id: number;
  kind: RecordKind;
  record: string;
  place: number;
  hash: string;
}

/** Every passage with its numbers, kept in memory while searches come. */
export interface Table {
  units: UnitRow[];
  vectors: (Int8Array | null)[];
}

/**
 * What search knows about the library: which words each passage has and which numbers stand for its meaning. All of it
 * can be made again from the library, so it is a separate file that backups leave out and that is replaced if damaged.
 * The passages are kept whole, because only then can the index erase the words of one that was changed or removed.
 */
export class Store {
  private readonly db: Database.Database;
  private table: Table | null = null;

  constructor(folder: string) {
    const file = path.join(folder, "index.sqlite");
    this.db = Store.open(file) ?? Store.replace(file);
  }

  private static open(file: string): Database.Database | null {
    let db: Database.Database | undefined;
    try {
      db = new Database(file);
      db.pragma("journal_mode = WAL");
      // Losing the last changes in a power cut is fine. They are found missing and read again.
      db.pragma("synchronous = NORMAL");
      db.pragma("secure_delete = ON");
      const version = db.pragma("user_version", { simple: true });
      if (version === VERSION) {
        db.prepare("SELECT count(*) FROM unit").get();
        return db;
      }
      if (version !== 0) {
        db.close();
        return null;
      }
      const empty = db;
      empty.transaction(() => {
        empty.exec(TABLES);
        empty.pragma(`user_version = ${VERSION}`);
      })();
      return db;
    } catch {
      db?.close();
      return null;
    }
  }

  private static replace(file: string): Database.Database {
    for (const end of ["", "-wal", "-shm"]) fs.rmSync(`${file}${end}`, { force: true, maxRetries: 5 });
    const db = Store.open(file);
    if (!db) throw new Error("The search index could not be made.");
    return db;
  }

  close(): void {
    this.table = null;
    this.db.close();
  }

  stamps(): Map<string, string> {
    const rows = this.db.prepare("SELECT kind || ':' || id AS key, stamp FROM record").all() as {
      key: string;
      stamp: string;
    }[];
    return new Map(rows.map(({ key, stamp }) => [key, stamp]));
  }

  /** Replace what is known about some records. Passages that did not change keep their numbers. */
  apply(
    changed: { kind: RecordKind; id: string; stamp: string; passages: string[]; about: string }[],
    gone: { kind: RecordKind; id: string }[],
  ): void {
    const { db } = this;
    const old = db.prepare("SELECT id, hash, vector FROM unit WHERE kind = ? AND record = ?");
    const dropWords = db.prepare("DELETE FROM words WHERE rowid = ?");
    const dropUnits = db.prepare("DELETE FROM unit WHERE kind = ? AND record = ?");
    const dropRecord = db.prepare("DELETE FROM record WHERE kind = ? AND id = ?");
    const addUnit = db.prepare("INSERT INTO unit (kind, record, place, hash, vector) VALUES (?, ?, ?, ?, ?)");
    const addWords = db.prepare("INSERT INTO words (rowid, text, about) VALUES (?, ?, ?)");
    const addRecord = db.prepare("INSERT OR REPLACE INTO record VALUES (?, ?, ?)");
    const clear = (kind: string, id: string) => {
      const rows = old.all(kind, id) as { id: number; hash: string; vector: Buffer | null }[];
      for (const row of rows) dropWords.run(row.id);
      dropUnits.run(kind, id);
      return new Map(rows.map(({ hash, vector }) => [hash, vector]));
    };
    db.transaction(() => {
      for (const { kind, id } of gone) {
        clear(kind, id);
        dropRecord.run(kind, id);
      }
      for (const { kind, id, stamp, passages, about } of changed) {
        const known = clear(kind, id);
        const around = fold(about);
        for (const [place, text] of passages.entries()) {
          const hash = hashOf(text);
          const { lastInsertRowid } = addUnit.run(kind, id, place, hash, known.get(hash) ?? null);
          addWords.run(lastInsertRowid, fold(text), around);
        }
        addRecord.run(kind, id, stamp);
      }
    })();
    this.table = null;
  }

  /** Empty the log, so removed words do not stay in it. */
  forget(): void {
    this.db.pragma("wal_checkpoint(TRUNCATE)");
  }

  counts(skipped: string[]): { passages: number; waiting: number } {
    return this.db
      .prepare(
        "SELECT count(*) AS passages, count(*) FILTER (WHERE vector IS NULL AND hash NOT IN (SELECT value FROM json_each(?))) AS waiting FROM unit",
      )
      .get(JSON.stringify(skipped)) as { passages: number; waiting: number };
  }

  /** The newest passages without numbers come first, because a reader looks for those soonest. */
  waiting(limit: number, skipped: string[]): UnitRow[] {
    return this.db
      .prepare(
        "SELECT id, kind, record, place, hash FROM unit WHERE vector IS NULL AND hash NOT IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT ?",
      )
      .all(JSON.stringify(skipped), limit) as UnitRow[];
  }

  setVectors(vectors: { id: number; hash: string; vector: Int8Array }[]): void {
    const set = this.db.prepare("UPDATE unit SET vector = ? WHERE id = ? AND hash = ?");
    this.db.transaction(() => {
      for (const { id, hash, vector } of vectors) set.run(Buffer.from(vector.buffer), id, hash);
    })();
    this.table = null;
  }

  /** Read these records again at the next catch-up. */
  distrust(units: UnitRow[]): void {
    const set = this.db.prepare("UPDATE record SET stamp = '' WHERE kind = ? AND id = ?");
    this.db.transaction(() => {
      for (const { kind, record } of units) set.run(kind, record);
    })();
  }

  dropVectors(): void {
    this.db.exec("UPDATE unit SET vector = NULL");
    this.table = null;
  }

  all(): Table {
    if (this.table) return this.table;
    const rows = this.db
      .prepare("SELECT id, kind, record, place, hash, vector FROM unit")
      .all() as (UnitRow & {
      vector: Buffer | null;
    })[];
    this.table = {
      units: rows.map(({ id, kind, record, place, hash }) => ({ id, kind, record, place, hash })),
      vectors: rows.map(({ vector }) =>
        vector ? new Int8Array(vector.buffer, vector.byteOffset, vector.length) : null,
      ),
    };
    return this.table;
  }

  /** Which passages have a word, in any of its forms, in their own text or in what surrounds them. */
  withWord(word: string, column: "text" | "about"): Set<number> {
    // The word holds only letters and numbers, so it cannot change the query.
    return this.match(`{${column}} : "${word}"`);
  }

  withPhrase(words: string[]): Set<number> {
    return this.match(`{text} : "${words.join(" ")}"`);
  }

  private match(query: string): Set<number> {
    return new Set(
      this.db.prepare("SELECT rowid FROM words WHERE words MATCH ?").pluck().all(query) as number[],
    );
  }
}
