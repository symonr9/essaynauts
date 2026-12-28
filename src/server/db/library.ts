import "server-only";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { storageCode } from "../errors";
import { ProfileError } from "../platform/profile";
import { renamePatiently } from "../platform/swap";
import { fold } from "./query";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

export type LibraryErrorCode =
  "library_unreadable" | "library_newer" | "upgrade_failed" | "upgrade_no_space" | "storage_full";

export class LibraryError extends Error {
  constructor(
    readonly code: LibraryErrorCode,
    message: string,
    /** File name inside the profile's recovery directory. Never an absolute path. */
    readonly recoveryCopy?: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = "LibraryError";
  }
}

export interface Library {
  sqlite: Database.Database;
  db: Db;
  ownerId: string;
  /** Changes when a restore puts another library here, so a page opened before it can be told apart. */
  generation: string;
  /** Empty the write-ahead log after a permanent removal, so removed text does not linger in it. */
  forget(): void;
  close(): void;
}

interface Location {
  database: string;
  recovery: string;
  /** The profile's mark in the file header. See profileStamp. */
  stamp?: number;
}

export const MIGRATIONS = path.resolve(
  /* turbopackIgnore: true */ process.env.ESSAYNAUTS_MIGRATIONS ?? "drizzle",
);

export interface Migration {
  tag: string;
  hash: string;
}

export function knownMigrations(folder = MIGRATIONS): Migration[] {
  const journal = JSON.parse(fs.readFileSync(path.join(folder, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  return journal.entries.map(({ tag }) => ({
    tag,
    hash: createHash("sha256")
      .update(fs.readFileSync(path.join(folder, `${tag}.sql`), "utf8"))
      .digest("hex"),
  }));
}

export function appliedHashes(sqlite: Database.Database): string[] {
  const exists = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = '__drizzle_migrations'").get();
  if (!exists) return [];
  return sqlite.prepare("SELECT hash FROM __drizzle_migrations ORDER BY id").pluck().all() as string[];
}

const RECORD =
  "CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY, hash text NOT NULL, created_at numeric)";

/** Create the tables as they were after the first migrations, with nothing in them. */
export function createSchema(sqlite: Database.Database, migrations: Migration[], folder = MIGRATIONS): void {
  sqlite.exec(RECORD);
  for (const { tag } of migrations) sqlite.exec(fs.readFileSync(path.join(folder, `${tag}.sql`), "utf8"));
}

export function checkIntegrity(sqlite: Database.Database): boolean {
  return (
    sqlite.pragma("integrity_check", { simple: true }) === "ok" &&
    (sqlite.pragma("foreign_key_check") as unknown[]).length === 0
  );
}

/** Copy the library before changing its schema and prove the copy opens. Replaces copies from the same version. */
function copyBeforeUpgrade(sqlite: Database.Database, location: Location, from: string): string {
  const size = fs.statSync(location.database).size;
  const free = fs.statfsSync(location.recovery);
  // The copy needs one library's worth of space and the migration may rewrite every page again.
  if (free.bavail * free.bsize < size * 2 + 16 * 1024 * 1024) {
    throw new LibraryError(
      "upgrade_no_space",
      "There is not enough free space to copy your library before upgrading it.",
    );
  }
  const prefix = `before-upgrade-${from}-`;
  const name = `${prefix}${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`;
  const target = path.join(location.recovery, name);
  const partial = `${target}.partial`;
  try {
    sqlite.prepare("VACUUM INTO ?").run(partial);
    const copy = new Database(partial);
    const healthy = checkIntegrity(copy);
    copy.close();
    if (!healthy) {
      throw new LibraryError(
        "library_unreadable",
        "Your library did not pass its check, so it was not upgraded.",
      );
    }
    renamePatiently(partial, target);
  } finally {
    fs.rmSync(partial, { force: true });
  }
  for (const earlier of fs.readdirSync(location.recovery)) {
    if (earlier.startsWith(prefix) && earlier !== name) {
      fs.rmSync(path.join(location.recovery, earlier), { maxRetries: 5 });
    }
  }
  return name;
}

function upgrade(sqlite: Database.Database, location: Location, folder: string): void {
  const known = knownMigrations(folder);
  const applied = appliedHashes(sqlite);
  if (applied.length > known.length || applied.some((hash, index) => known[index]?.hash !== hash)) {
    throw new LibraryError(
      "library_newer",
      "This library was opened by a newer or different version of Essaynauts. Install that version to continue.",
    );
  }
  if (applied.length === known.length) return;
  const last = known[applied.length - 1];
  const recoveryCopy = last ? copyBeforeUpgrade(sqlite, location, last.tag) : undefined;
  // SQLite ignores this setting inside a transaction. The check below covers the gap before anything commits.
  sqlite.pragma("foreign_keys = OFF");
  try {
    // Every pending file runs in one transaction, so a failure leaves the original schema in place.
    // Drizzle's own runner skips a file whose date is older than the last one, so this follows the list instead.
    sqlite
      .transaction(() => {
        sqlite.exec(RECORD);
        const record = sqlite.prepare("INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)");
        for (const { tag, hash } of known.slice(applied.length)) {
          sqlite.exec(fs.readFileSync(path.join(folder, `${tag}.sql`), "utf8"));
          record.run(hash, Date.now());
        }
        if ((sqlite.pragma("foreign_key_check") as unknown[]).length) throw new Error("Broken references");
      })
      .immediate();
  } catch (error) {
    if (["SQLITE_FULL", "ENOSPC"].includes(storageCode(error))) throw error;
    throw new LibraryError(
      "upgrade_failed",
      recoveryCopy
        ? "The upgrade did not finish. Your library is unchanged and a checked copy was kept."
        : "Essaynauts could not create your library. Nothing was saved yet.",
      recoveryCopy,
    );
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
}

function emptied(): LibraryError {
  return new LibraryError(
    "library_unreadable",
    "Your library file is empty. Nothing was changed. Keep the data folder as it is and look in its recovery folder.",
  );
}

/** Open a library, upgrading it if needed. Never replaces a library it cannot read. */
export function openLibrary(location: Location, folder = MIGRATIONS): Library {
  const exists = fs.existsSync(location.database);
  const opened = path.join(path.dirname(location.database), "initialized");
  if (!exists && fs.existsSync(opened)) {
    throw new ProfileError(
      "library_missing",
      "The library file is missing from its data folder. Put it back before opening Essaynauts.",
    );
  }
  const initialized = fs.existsSync(opened);
  // SQLite treats an empty file as a new database and deletes the log that might still hold commits.
  if (exists && fs.statSync(location.database).size === 0) {
    if (initialized || fs.existsSync(`${location.database}-wal`)) throw emptied();
  }
  let sqlite: Database.Database | undefined;
  try {
    sqlite = new Database(location.database);
    const stamp = sqlite.pragma("application_id", { simple: true });
    if (location.stamp !== undefined && stamp !== location.stamp) {
      if (stamp !== 0) throw new ProfileError("wrong_profile", "This library belongs to another profile.");
      sqlite.pragma(`application_id = ${location.stamp}`);
    }
    // FULL waits for the write-ahead log to reach the disk before a commit returns.
    sqlite.pragma("journal_mode = WAL");
    sqlite.function("fold", { deterministic: true }, (text) =>
      typeof text === "string" ? fold(text) : text,
    );
    sqlite.pragma("synchronous = FULL");
    sqlite.pragma("foreign_keys = ON");
    // Overwrite removed rows instead of leaving their text in unused pages.
    sqlite.pragma("secure_delete = ON");
    sqlite.prepare("SELECT count(*) FROM sqlite_master").get();
    upgrade(sqlite, location, folder);
    const db = drizzle(sqlite, { schema });
    let local = db.select().from(schema.owner).get();
    if (!local) {
      local = { id: randomUUID(), createdAt: new Date().toISOString() };
      db.insert(schema.owner).values(local).run();
    }
    if (!initialized) fs.writeFileSync(opened, "");
    const connection = sqlite;
    return {
      sqlite,
      db,
      ownerId: local.id,
      generation: String(sqlite.pragma("user_version", { simple: true })),
      forget: () => {
        try {
          connection.pragma("wal_checkpoint(TRUNCATE)");
        } catch {
          // The removal is committed, so a full disk must not report it as failed. The log empties at a later try.
        }
      },
      close: () => connection.close(),
    };
  } catch (error) {
    sqlite?.close();
    if (error instanceof LibraryError || error instanceof ProfileError) throw error;
    if (["SQLITE_FULL", "ENOSPC"].includes(storageCode(error))) {
      throw new LibraryError(
        "storage_full",
        "This device is out of space. Free some space, then open Essaynauts again. Your library was not replaced.",
      );
    }
    throw new LibraryError(
      "library_unreadable",
      "Essaynauts could not open this library. It was not replaced. Keep the data folder as it is.",
      undefined,
      error,
    );
  }
}
