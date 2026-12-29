import "server-only";
import Database from "better-sqlite3";
import { createHash, randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setImmediate as pause, setTimeout as wait } from "node:timers/promises";
import { cleanImage, MAX_IMAGE_BYTES } from "@/features/essays/server/images";
import { lookupContact } from "@/features/settings/shared/settings";
import {
  appliedHashes,
  checkIntegrity,
  createSchema,
  knownMigrations,
  LibraryError,
  openLibrary,
} from "@/server/db/library";
import { AppError, storageCode, storageError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { BACKUP_STAMP, readStamp } from "@/server/platform/profile";
import type { LibraryCounts } from "../shared/backup";

/**
 * A backup is one SQLite file: a copy of the library, with each picture in a table beside it. SQLite already gives a
 * consistent copy, a check for damage and one file to move, so no archive format is needed.
 */
const FORMAT = 1;
const TABLES = `
  CREATE TABLE backup (format INTEGER NOT NULL, made_at TEXT NOT NULL);
  CREATE TABLE backup_file (name TEXT PRIMARY KEY, sha256 TEXT NOT NULL, bytes BLOB NOT NULL);
`;
/** Names that storeImage makes. Earlier versions could leave two dashes together. Anything else did not come from Essaynauts. */
const PICTURE = /^[a-z0-9][a-z0-9-]{0,80}-[0-9a-f]{8}\.(png|jpg|webp)$/;

const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

const damaged = () =>
  new AppError(
    "backup_damaged",
    422,
    "This backup is damaged or incomplete. Your library hasn’t changed. Try another backup.",
  );
const notBackup = () =>
  new AppError("not_backup", 415, "This isn’t an Essaynauts backup. Choose a file that ends in .essaynauts.");

export async function syncFile(file: string): Promise<void> {
  // Windows flushes a file only through a handle that may write.
  const handle = await fs.promises.open(file, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function needSpace(folder: string, bytes: number): Promise<void> {
  const { bavail, bsize } = await fs.promises.statfs(folder);
  if (bavail * bsize < bytes + 16 * 1024 * 1024) {
    throw new AppError("storage_full", 507, "There isn’t enough free space. Free some up, then try again.");
  }
}

/** How much one whole copy of the library takes. */
export function librarySize(app: App): number {
  const pictures = app.library.sqlite
    .prepare("SELECT coalesce(sum(bytes), 0) FROM image")
    .pluck()
    .get() as number;
  return fs.statSync(app.profile.database).size + pictures;
}

export function countLibrary(sqlite: Database.Database): LibraryCounts {
  const count = (table: string) => sqlite.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number;
  return { books: count("book"), notes: count("note"), essays: count("essay"), images: count("image") };
}

/**
 * Write a checked backup of the open library. Returns how many pictures were already missing or damaged. Pass a folder
 * for damaged ones when this copy is about to be the only one. Their files are then kept there as they are, and a
 * picture that exists but cannot be read stops the work.
 */
export async function writeBackup(
  app: App,
  target: string,
  damagedFolder?: string,
): Promise<{ missing: number }> {
  await needSpace(path.dirname(target), librarySize(app));
  let missing = 0;
  let copy: Database.Database | undefined;
  app.keepFiles = true;
  try {
    // Copies a few pages at a time, so typing and saving carry on.
    await app.library.sqlite.backup(target);
    copy = new Database(target);
    copy.pragma("journal_mode = DELETE");
    // Check the records before the pictures go in. Each picture is then read back on its own, so typing never waits
    // for one pass over every picture.
    let isSound = checkIntegrity(copy);
    copy.exec(TABLES);
    copy.prepare("INSERT INTO backup VALUES (?, ?)").run(FORMAT, app.timestamp());
    const add = copy.prepare("INSERT INTO backup_file VALUES (?, ?, ?)");
    const readBack = copy.prepare("SELECT bytes FROM backup_file WHERE name = ?").pluck();
    for (const name of copy.prepare("SELECT file_name FROM image").pluck().all() as string[]) {
      const bytes = await readPicture(path.join(app.profile.assets, name), damagedFolder);
      if (bytes) {
        const sum = hash(bytes);
        add.run(name, sum, bytes);
        isSound &&= hash(readBack.get(name) as Buffer) === sum;
      } else missing++;
      await pause();
    }
    copy.pragma(`application_id = ${BACKUP_STAMP}`);
    if (!isSound) {
      throw new AppError(
        "backup_failed",
        500,
        "Something went wrong with the backup, so we deleted it. Try again.",
      );
    }
    copy.close();
    await syncFile(target);
    return { missing };
  } catch (error) {
    copy?.close();
    fs.rmSync(target, { force: true });
    throw error instanceof AppError ? error : storageError(error);
  } finally {
    app.keepFiles = false;
  }
}

function startOf(file: string): string {
  const start = Buffer.alloc(16);
  const handle = fs.openSync(file, "r");
  try {
    fs.readSync(handle, start, 0, 16, 0);
  } finally {
    fs.closeSync(handle);
  }
  return start.toString("latin1");
}

const isPicture = (bytes: Buffer) => {
  try {
    cleanImage(bytes);
    return true;
  } catch {
    return false;
  }
};

/** A picture's bytes, or null when its file is gone or no longer a picture. */
async function readPicture(file: string, damagedFolder?: string): Promise<Buffer | null> {
  for (let tries = 1; ; tries++) {
    try {
      const bytes = await fs.promises.readFile(file);
      if (isPicture(bytes)) return bytes;
      if (damagedFolder) {
        await fs.promises.mkdir(damagedFolder, { recursive: true });
        const kept = path.join(damagedFolder, path.basename(file));
        await fs.promises.writeFile(kept, bytes);
        await syncFile(kept);
      }
      return null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      // Another program, such as a virus scanner, may hold it for a moment.
      if (tries < 5) await wait(100 * tries);
      else if (!damagedFolder) return null;
      else {
        throw new AppError(
          "picture_unreadable",
          409,
          "Another program is using one of your pictures, so we couldn’t copy your current library. Nothing has changed. Close other programs, then try again.",
        );
      }
    }
  }
}

/** Every record ID is letters, digits and simple marks, so none can change the address of a request. */
const PLAIN_ID = "[^-A-Za-z0-9_:.]";

/** Refuse values that the application could not have written, such as bytes where words belong. */
function checkValues(db: Database.Database, table: string): boolean {
  const columns = db.pragma(`main.table_info("${table}")`) as { name: string; type: string }[];
  const wrong = columns.flatMap(({ name, type }) => {
    const kind = type.toLowerCase();
    if (kind === "text") return [`typeof("${name}") NOT IN ('text', 'null')`];
    // Half stars are kept as real numbers in an integer column.
    if (name === "rating") return [`typeof("${name}") NOT IN ('integer', 'real', 'null')`];
    if (kind === "integer") return [`typeof("${name}") NOT IN ('integer', 'null')`];
    return [];
  });
  for (const { name, type } of columns) {
    if (type.toLowerCase() !== "text" || !/^id$|_id$/.test(name)) continue;
    // GLOB stops at a zero character, so look for one apart.
    wrong.push(`"${name}" GLOB '*${PLAIN_ID}*'`, `"${name}" IN ('', '.', '..')`, `instr("${name}", char(0))`);
  }
  if (!wrong.length) return true;
  return !db.prepare(`SELECT 1 FROM main."${table}" WHERE ${wrong.join(" OR ")} LIMIT 1`).get();
}

/** Far more than Essaynauts makes. */
const MAX_SHAPES = 1000;

/** The tables and indexes someone wrote. SQLite's own indexes have no text. */
const shapes = (db: Database.Database) =>
  db
    .prepare(
      `SELECT lower(type) AS type, name, lower(tbl_name) AS 'table', sql FROM main.sqlite_master WHERE lower(type) IN ('table', 'index') AND sql IS NOT NULL LIMIT ${MAX_SHAPES + 1}`,
    )
    .all() as { type: string; name: string; table: string; sql: string }[];

/**
 * Build a library from a backup in an empty folder. The file may come from anywhere, so none of its own tables,
 * views or triggers are kept. Its rows are copied into tables that Essaynauts creates, and only pictures that the
 * library lists, that match their checksum and that read as pictures are written out.
 */
export async function buildFromBackup(
  app: App,
  file: string,
  staging: string,
): Promise<{ madeAt: string; counts: LibraryCounts; missing: number }> {
  if (fs.statSync(file).size < 512) throw notBackup();
  if (startOf(file) !== "SQLite format 3\0" || readStamp(file) !== BACKUP_STAMP) throw notBackup();
  const assets = path.join(staging, "assets");
  const recovery = path.join(staging, "recovery");
  fs.mkdirSync(assets, { recursive: true });
  fs.mkdirSync(recovery);
  const database = path.join(staging, "library.sqlite");
  let source: Database.Database | undefined;
  let made: Database.Database | undefined;
  try {
    source = new Database(file, { fileMustExist: true });
    source.pragma("trusted_schema = OFF");
    source.pragma("cell_size_check = ON");
    const from = source;
    const kinds = new Map(
      (from.pragma("table_list") as { name: string; type: string }[]).map(({ name, type }) => [name, type]),
    );
    // Only ordinary tables with ordinary columns are read. A computed column could make a small file fill the disk.
    const needTable = (name: string) => {
      if (kinds.get(name) !== "table") throw damaged();
      const columns = from.pragma(`table_xinfo("${name}")`) as { hidden: number }[];
      if (columns.some(({ hidden }) => hidden !== 0)) throw damaged();
    };
    ["backup", "backup_file", "__drizzle_migrations"].forEach(needTable);
    const about = source.prepare("SELECT format, made_at AS madeAt FROM backup LIMIT 2").all() as {
      format: number;
      madeAt: string;
    }[];
    if (about.length !== 1 || Number.isNaN(Date.parse(about[0]!.madeAt))) throw damaged();
    const newer = () =>
      new AppError(
        "backup_newer",
        409,
        "This backup was made by a newer version of Essaynauts. Update Essaynauts, then restore it.",
      );
    if (about[0]!.format !== FORMAT) throw newer();
    const known = knownMigrations();
    const applied = appliedHashes(source);
    if (applied.length > known.length || applied.some((value, index) => known[index]?.hash !== value))
      throw newer();
    if (!applied.length) throw damaged();

    made = new Database(database);
    made.pragma("trusted_schema = OFF");
    made.pragma("foreign_keys = OFF");
    const empty = made;
    empty.transaction(() => createSchema(empty, known.slice(0, applied.length)))();
    const tables = made
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .pluck()
      .all() as string[];
    const ours = new Map(shapes(made).map(({ name, sql }) => [name, sql]));
    const theirs = shapes(source);
    if (theirs.length > MAX_SHAPES) throw damaged();
    for (const { type, name, table, sql } of theirs) {
      // The check below runs any rule a table or index brings, so only rules that Essaynauts wrote may be there.
      if (!tables.includes(table)) continue;
      const isOwn = type === "index" ? ours.get(name) === sql : !/\bcheck\b/i.test(sql);
      if (!isOwn) throw damaged();
    }
    for (const table of tables) {
      needTable(table);
      // One table at a time, so typing carries on. The pictures are checked one by one below.
      if (from.pragma(`integrity_check("${table}")`, { simple: true }) !== "ok") throw damaged();
      await pause();
    }
    source.close();
    // The records cannot need much more room than the file they came from.
    made.pragma(`max_page_count = ${Math.ceil(fs.statSync(file).size / 4096) * 2 + 1024}`);
    made.prepare("ATTACH ? AS source").run(file);
    const target = made;
    target.transaction(() => {
      for (const table of tables) {
        const columns = (target.pragma(`main.table_info("${table}")`) as { name: string }[])
          .map(({ name }) => `"${name}"`)
          .join(", ");
        target.exec(`INSERT INTO main."${table}" (${columns}) SELECT ${columns} FROM source."${table}"`);
        if (!checkValues(target, table)) throw damaged();
      }
    })();
    if (target.prepare("SELECT count(*) FROM owner").pluck().get() !== 1) throw damaged();

    let missing = 0;
    const find = target.prepare(
      "SELECT sha256, CASE WHEN typeof(bytes) = 'blob' AND length(bytes) <= ? THEN bytes END AS bytes FROM source.backup_file WHERE name = ?",
    );
    // The file may claim any size for a picture, and a false one would stop every later backup for lack of space.
    const measure = target.prepare("UPDATE main.image SET bytes = ? WHERE file_name = ?");
    for (const name of target.prepare("SELECT file_name FROM main.image").pluck().all() as string[]) {
      if (!PICTURE.test(name)) throw damaged();
      const kept = find.get(MAX_IMAGE_BYTES, name) as { sha256: string; bytes: Buffer | null } | undefined;
      if (!kept) {
        missing++;
        measure.run(0, name);
      } else {
        if (!kept.bytes || hash(kept.bytes) !== kept.sha256) throw damaged();
        let clean: Buffer;
        try {
          // Written again from the parts that draw it, as an upload is. Anything added to the file stays behind.
          clean = cleanImage(kept.bytes).bytes;
        } catch {
          throw damaged();
        }
        const picture = path.join(assets, name);
        await fs.promises.writeFile(picture, clean, { flag: "wx" });
        await syncFile(picture);
        measure.run(clean.length, name);
      }
      await pause();
    }
    target.pragma(`main.user_version = ${randomInt(1, 2 ** 31 - 1)}`);
    target.exec("DETACH source");
    if (!checkIntegrity(target)) throw damaged();
    target.close();

    const { madeAt } = about[0]!;
    // Opening it brings an older backup up to date and proves that the result opens.
    const library = openLibrary({ database, recovery, stamp: app.profile.stamp });
    // This value goes into a request header, so it must pass the same check as when the reader types it.
    const contact = library.sqlite.prepare("SELECT lookup_contact FROM reader_settings").pluck().get();
    if (contact) {
      const { data } = lookupContact.safeParse(contact);
      library.sqlite.prepare("UPDATE reader_settings SET lookup_contact = ?").run(data ?? null);
    }
    // Nothing in a restored library goes to a model by itself. Sorting begins again when the reader asks.
    library.sqlite.exec(
      "UPDATE import_source SET state = 'failed' WHERE state = 'waiting' AND is_alone; UPDATE import_source SET sorting = NULL",
    );
    const counts = countLibrary(library.sqlite);
    library.close();
    await syncFile(database);
    return { madeAt, counts, missing };
  } catch (error) {
    source?.close();
    made?.close();
    if (error instanceof AppError) throw error;
    const code = storageCode(error);
    if (code === "SQLITE_FULL" || code === "ENOSPC") throw storageError(error);
    if (error instanceof LibraryError && ["storage_full", "upgrade_no_space"].includes(error.code)) {
      throw storageError({ code: "ENOSPC" });
    }
    // Another program can hold a file for a moment. That says nothing about the backup.
    if (
      error instanceof LibraryError &&
      ["EPERM", "EACCES", "EBUSY"].includes(storageCode(error.cause ?? {}))
    ) {
      throw storageError(error.cause);
    }
    if (error instanceof LibraryError || code.startsWith("SQLITE_")) throw damaged();
    throw storageError(error);
  }
}
