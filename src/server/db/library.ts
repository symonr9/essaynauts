import "server-only";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ProfileError } from "../platform/profile";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

export type LibraryErrorCode = "library_unreadable" | "library_newer" | "upgrade_failed" | "upgrade_no_space";

export class LibraryError extends Error {
  constructor(
    readonly code: LibraryErrorCode,
    message: string,
    /** File name inside the profile's recovery directory. Never an absolute path. */
    readonly recoveryCopy?: string,
  ) {
    super(message);
    this.name = "LibraryError";
  }
}

export interface Library {
  sqlite: Database.Database;
  db: Db;
  ownerId: string;
  close(): void;
}

interface Location {
  database: string;
  recovery: string;
}

export const MIGRATIONS = path.resolve(
  /* turbopackIgnore: true */ process.env.ESSAYNAUTS_MIGRATIONS ?? "drizzle",
);

interface Migration {
  tag: string;
  hash: string;
}

function knownMigrations(folder: string): Migration[] {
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

function appliedHashes(sqlite: Database.Database): string[] {
  const exists = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = '__drizzle_migrations'").get();
  if (!exists) return [];
  return sqlite.prepare("SELECT hash FROM __drizzle_migrations ORDER BY id").pluck().all() as string[];
}

export function checkIntegrity(sqlite: Database.Database): boolean {
  return (
    sqlite.pragma("integrity_check", { simple: true }) === "ok" &&
    (sqlite.pragma("foreign_key_check") as unknown[]).length === 0
  );
}

/** Copy the library before changing its schema and prove the copy opens. */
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
  const name = `before-upgrade-${from}-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`;
  const target = path.join(location.recovery, name);
  const partial = `${target}.partial`;
  sqlite.prepare("VACUUM INTO ?").run(partial);
  const copy = new Database(partial, { readonly: true });
  const healthy = checkIntegrity(copy);
  copy.close();
  if (!healthy) {
    throw new LibraryError(
      "library_unreadable",
      "Your library did not pass its check, so it was not upgraded.",
    );
  }
  fs.renameSync(partial, target);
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
  sqlite.pragma("foreign_keys = OFF");
  try {
    // Drizzle runs every pending file in one transaction, so a failure leaves the original schema in place.
    migrate(drizzle(sqlite), { migrationsFolder: folder });
  } catch {
    throw new LibraryError(
      "upgrade_failed",
      "The upgrade did not finish. Your library is unchanged and a checked copy was kept.",
      recoveryCopy,
    );
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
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
  let sqlite: Database.Database | undefined;
  try {
    sqlite = new Database(location.database);
    // FULL waits for the write-ahead log to reach the disk before a commit returns.
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("synchronous = FULL");
    sqlite.pragma("foreign_keys = ON");
    sqlite.prepare("SELECT count(*) FROM sqlite_master").get();
    upgrade(sqlite, location, folder);
    const db = drizzle(sqlite, { schema });
    let local = db.select().from(schema.owner).get();
    if (!local) {
      local = { id: randomUUID(), createdAt: new Date().toISOString() };
      db.insert(schema.owner).values(local).run();
    }
    if (!fs.existsSync(opened)) fs.writeFileSync(opened, "");
    const connection = sqlite;
    return { sqlite, db, ownerId: local.id, close: () => connection.close() };
  } catch (error) {
    sqlite?.close();
    if (error instanceof LibraryError) throw error;
    throw new LibraryError(
      "library_unreadable",
      "Essaynauts could not read this library. Nothing was changed. Keep the data folder as it is.",
    );
  }
}
