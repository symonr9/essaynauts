import "server-only";
import Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { checkIntegrity, openLibrary } from "../db/library";
import { lockProfile } from "../platform/lock";
import { profileStamp } from "../platform/profile";

export class CloneError extends Error {
  constructor(
    readonly code:
      | "source_missing"
      | "unsafe_destination"
      | "snapshot_exists"
      | "unsafe_asset"
      | "no_space"
      | "copy_invalid",
    message: string,
  ) {
    super(message);
    this.name = "CloneError";
  }
}

export interface CloneOptions {
  source: string;
  destination: string;
  /** Replacing an earlier snapshot needs a separate yes. */
  replace: boolean;
  migrations?: string;
  /** Free bytes on the destination disk. Replaced in tests. */
  freeBytes?: (directory: string) => number;
  /** Called before each step so tests can interrupt one. */
  onStep?: (step: "database" | "assets" | "validate" | "activate") => void;
}

const real = (target: string) => fs.realpathSync.native(target);
const free = (directory: string) => {
  const stats = fs.statfsSync(directory);
  return stats.bavail * stats.bsize;
};
const hash = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/** List regular files below a directory. A link could pull in files from outside the library. */
function listFiles(root: string, directory = root): string[] {
  if (!fs.existsSync(directory)) return [];
  if (fs.lstatSync(directory).isSymbolicLink()) {
    throw new CloneError("unsafe_asset", "The library contains a link, so nothing was copied.");
  }
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory() && real(full) === path.join(real(directory), entry.name))
      return listFiles(root, full);
    if (!entry.isFile())
      throw new CloneError("unsafe_asset", "The library contains a link, so nothing was copied.");
    return [path.relative(root, full)];
  });
}

/** Names of asset files the library refers to. Tables arrive with later migrations, so check before reading. */
export function referencedAssets(sqlite: Database.Database): string[] {
  const known = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = 'image'").get();
  return known ? (sqlite.prepare("SELECT file_name FROM image").pluck().all() as string[]) : [];
}

/** Written last, so its presence proves that a clone finished. */
const VERIFIED = "snapshot.json";

/** Put back a snapshot that an earlier run had moved aside, and drop its unfinished staging copies. */
function recover(destination: string): void {
  const parent = path.dirname(destination);
  const name = path.basename(destination);
  for (const entry of fs.readdirSync(parent)) {
    if (entry.startsWith(`${name}.previous-`)) {
      const previous = path.join(parent, entry);
      if (!fs.existsSync(destination)) fs.renameSync(previous, destination);
      else if (fs.existsSync(path.join(destination, VERIFIED)))
        fs.rmSync(previous, { recursive: true, force: true });
      else {
        throw new CloneError(
          "unsafe_destination",
          "An unfinished refresh left your earlier snapshot beside a folder Essaynauts did not create. Move that folder away, then retry.",
        );
      }
    }
    if (entry.startsWith(`${name}.staging-`))
      fs.rmSync(path.join(parent, entry), { recursive: true, force: true });
  }
}

/**
 * Copy a closed personal library into the private snapshot profile. The copy is checked and upgraded in a
 * staging directory first, so a failure leaves both the source and the previous snapshot as they were.
 */
export async function cloneLibrary(options: CloneOptions): Promise<{ replaced: boolean; assets: number }> {
  const { source, destination } = options;
  if (!fs.existsSync(path.join(source, "library.sqlite"))) {
    throw new CloneError("source_missing", "There is no library to copy.");
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const target = path.join(real(path.dirname(destination)), path.basename(destination));
  const origin = real(source);
  const overlaps = (a: string, b: string) =>
    !path.relative(a, b).startsWith("..") && !path.isAbsolute(path.relative(a, b));
  if (overlaps(origin, target) || overlaps(target, origin)) {
    throw new CloneError("unsafe_destination", "The snapshot must live outside the personal library.");
  }
  // Holding the source also keeps a second clone from touching this one's staging copy.
  const releaseSource = lockProfile(source);
  try {
    recover(destination);
    return await copy(options, target);
  } finally {
    releaseSource();
  }
}

async function copy(options: CloneOptions, target: string): Promise<{ replaced: boolean; assets: number }> {
  const step = options.onStep ?? (() => {});
  const { source, destination } = options;
  const exists = fs.existsSync(destination);
  if (exists && real(destination) !== target) {
    throw new CloneError("unsafe_destination", "The snapshot directory is a link to another location.");
  }
  if (exists && !options.replace) {
    throw new CloneError("snapshot_exists", "A snapshot already exists. Confirm that it may be replaced.");
  }

  const staging = `${destination}.staging-${randomUUID()}`;
  try {
    // An open snapshot session holds this lock, so replacing it is refused.
    if (exists) lockProfile(destination)();
    const assetRoot = path.join(source, "assets");
    const files = listFiles(assetRoot);
    const size =
      fs.statSync(path.join(source, "library.sqlite")).size +
      files.reduce((total, file) => total + fs.statSync(path.join(assetRoot, file)).size, 0);
    if ((options.freeBytes ?? free)(path.dirname(destination)) < size * 2 + 16 * 1024 * 1024) {
      throw new CloneError("no_space", "There is not enough free space for a snapshot.");
    }
    fs.mkdirSync(path.join(staging, "assets"), { recursive: true });
    fs.mkdirSync(path.join(staging, "recovery"));

    step("database");
    const copyPath = path.join(staging, "library.sqlite");
    const original = new Database(path.join(source, "library.sqlite"), { readonly: true });
    let references: string[];
    try {
      references = referencedAssets(original);
      await original.backup(copyPath);
    } finally {
      original.close();
    }

    step("assets");
    for (const file of files) {
      const copy = path.join(staging, "assets", file);
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      fs.copyFileSync(path.join(assetRoot, file), copy);
    }

    step("validate");
    const invalid = () =>
      new CloneError("copy_invalid", "The copy did not match the library, so it was discarded.");
    const copied = new Database(copyPath);
    const healthy = checkIntegrity(copied);
    copied.pragma(`application_id = ${profileStamp("snapshot")}`);
    copied.close();
    if (!healthy) throw invalid();
    for (const file of files) {
      if (hash(path.join(assetRoot, file)) !== hash(path.join(staging, "assets", file))) throw invalid();
    }
    for (const file of references) if (!files.includes(file)) throw invalid();
    // Opening applies development migrations to the staged copy only.
    openLibrary({ database: copyPath, recovery: path.join(staging, "recovery") }, options.migrations).close();
    fs.writeFileSync(
      path.join(staging, "profile.json"),
      JSON.stringify({ profile: "snapshot", id: randomUUID() }),
    );
    fs.writeFileSync(
      path.join(staging, VERIFIED),
      JSON.stringify({ copiedAt: new Date().toISOString(), outcome: "verified", assets: files.length }),
    );

    step("activate");
    const previous = `${destination}.previous-${randomUUID()}`;
    if (exists) fs.renameSync(destination, previous);
    try {
      fs.renameSync(staging, destination);
    } catch (error) {
      if (exists) fs.renameSync(previous, destination);
      throw error;
    }
    if (exists) fs.rmSync(previous, { recursive: true, force: true, maxRetries: 5 });
    return { replaced: exists, assets: files.length };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5 });
  }
}
