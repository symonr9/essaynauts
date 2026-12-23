import "server-only";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { suggestedFolder } from "@/features/backup/server/daily";
import { noteImport, noteImportFile } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { isInside } from "@/server/platform/profile";
import { DEFAULT_SETTINGS, FILE_KINDS, isReadable } from "../shared/read";
import { type FolderFile, type FolderView, LIMITS } from "../shared/review";
import { digestOf, Marks, openFile, type Prints, printsOf, readStored, type SourceFile } from "./reading";
import { describeProblem } from "./review";

/**
 * Where the reader puts files. It is in their Documents, outside the program, the library and any copy of the source
 * code, and every profile but the installed one has a folder of its own.
 */
export function importFolder(app: App): string {
  const { name, label, root } = app.profile;
  if (name === "test") return path.join(root, "import-folder");
  return path.join(suggestedFolder(), label ? `Essaynauts ${label}` : "Essaynauts", "Import");
}

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const LINKED =
  "The import folder is a link to another place, so it is not used. Replace it with a real folder.";
const UNREADABLE = "The import folder could not be read. Check that you can open it.";

/** The folder's real place, or null when it does not exist yet. */
function locate(folder: string): string | null {
  let place: fs.Stats;
  try {
    place = fs.lstatSync(folder);
  } catch (error) {
    if (isMissing(error)) return null;
    throw new AppError("folder_unavailable", 409, UNREADABLE);
  }
  if (place.isSymbolicLink()) throw new AppError("folder_unavailable", 409, LINKED);
  if (!place.isDirectory()) {
    throw new AppError("folder_unavailable", 409, "Something else has the name of the import folder.");
  }
  return fs.realpathSync.native(folder);
}

const MAX_DEPTH = 4;
/** Entries looked at in all, so a huge folder dropped here cannot hold up the app. */
const MAX_ENTRIES = 20_000;

interface Found {
  name: string;
  /** Null when the file is skipped, with the reason. */
  bytes: Uint8Array | null;
  reason: string | null;
}

/** Read the text files in the folder. Links are never followed, and nothing is ever written. */
function readFolder(folder: string): Found[] {
  const found: Found[] = [];
  let entries = 0;
  let budget: number = LIMITS.bytes;
  const skip = (name: string, reason: string) => void found.push({ name, bytes: null, reason });
  const walk = (directory: string, prefix: string, depth: number) => {
    const items = fs.readdirSync(directory, { withFileTypes: true });
    items.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    for (const item of items) {
      if (++entries > MAX_ENTRIES || found.length >= LIMITS.files) return;
      const name = `${prefix}${item.name}`;
      const target = path.join(directory, item.name);
      // Hidden files belong to the system or to other programs.
      if (item.name.startsWith(".") || item.name.toLowerCase() === "desktop.ini") continue;
      if (item.isSymbolicLink()) skip(name, "It is a link to another place.");
      else if (item.isDirectory()) {
        if (depth < MAX_DEPTH) walk(target, `${name}/`, depth + 1);
        else skip(name, "It is inside too many folders.");
      } else if (!item.isFile()) continue;
      else if (!isReadable(item.name)) {
        skip(name, `Only ${FILE_KINDS.join(", ")} files can be read for now.`);
      } else {
        const bytes = readInside(folder, target, budget);
        if (typeof bytes === "string") skip(name, bytes);
        else {
          budget -= bytes.byteLength;
          found.push({ name, bytes, reason: null });
        }
      }
    }
  };
  walk(folder, "", 0);
  return found;
}

/** Open one file, check that it is really in the folder, and only then read it. */
function readInside(folder: string, target: string, budget: number): Uint8Array | string {
  let file: number | null = null;
  try {
    // Windows has no such flag, so the check below covers it there.
    file = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    const { size, ino, dev } = fs.fstatSync(file);
    const place = fs.realpathSync.native(target);
    const there = fs.statSync(place);
    if (!isInside(place, folder) || there.ino !== ino || there.dev !== dev) {
      return "It is a link to another place.";
    }
    if (size > budget) return "The files here are larger than 50 MB together.";
    const bytes = Buffer.alloc(size);
    let read = 0;
    while (read < size) {
      const more = fs.readSync(file, bytes, read, size - read, read);
      if (!more) break;
      read += more;
    }
    return bytes.subarray(0, read);
  } catch {
    return "It could not be opened. Close it in other programs, then check again.";
  } finally {
    if (file !== null) fs.closeSync(file);
  }
}

interface Seen {
  notes: number;
  prints: Prints[];
  reason: string | null;
}
/** What each file held, by its content, so looking again does not read it all again. */
const seen = new Map<string, Seen>();
const MAX_SEEN = 4_000;

function lookAt(name: string, bytes: Uint8Array): Seen & { digest: string } {
  const digest = digestOf(bytes);
  const key = `${digest} ${name}`;
  let known = seen.get(key);
  if (!known) {
    const file = openFile({ name, origin: "folder", bytes });
    const { problem, reading } = readStored(file, DEFAULT_SETTINGS);
    known = {
      notes: reading?.notes.length ?? 0,
      prints: reading ? printsOf(file, reading.notes) : [],
      reason: problem && describeProblem(problem),
    };
    if (seen.size >= MAX_SEEN) seen.clear();
    seen.set(key, known);
  }
  return { ...known, digest };
}

function inspect(app: App): { view: FolderView; sources: SourceFile[] } {
  const folder = importFolder(app);
  let found: Found[];
  try {
    const place = locate(folder);
    if (!place) return { view: { path: folder, exists: false, problem: null, files: [] }, sources: [] };
    found = readFolder(place);
  } catch (error) {
    const problem = error instanceof AppError ? error.message : UNREADABLE;
    return { view: { path: folder, exists: true, problem, files: [] }, sources: [] };
  }
  const marks = new Marks(app, app.db);
  const imported = new Set(
    app.db
      .select({ digest: noteImportFile.digest })
      .from(noteImportFile)
      .innerJoin(noteImport, eq(noteImport.id, noteImportFile.batchId))
      .where(and(eq(noteImport.ownerId, app.ownerId), inArray(noteImport.state, ["applied"])))
      .all()
      .map(({ digest }) => digest),
  );
  const sources: SourceFile[] = [];
  const files = found.map(({ name, bytes, reason }): FolderFile => {
    if (!bytes) return { name, state: "unreadable", notes: 0, reason };
    const { notes, prints, digest, reason: problem } = lookAt(name, bytes);
    if (problem) return { name, state: "unreadable", notes: 0, reason: problem };
    const known = prints.filter(marks.has).length;
    if (imported.has(digest) || (known > 0 && known === prints.length)) {
      return { name, state: "imported", notes, reason: null };
    }
    sources.push({ name, origin: "folder", bytes });
    return { name, state: known ? "changed" : "new", notes, reason: null };
  });
  return { view: { path: folder, exists: true, problem: null, files }, sources };
}

export const listFolder = (app: App): FolderView => inspect(app).view;

/** New and changed files, to review. */
export function folderSources(app: App): SourceFile[] {
  const { view, sources } = inspect(app);
  if (view.problem) throw new AppError("folder_unavailable", 409, view.problem);
  if (!sources.length) throw new AppError("nothing_new", 409, "There is nothing new in the import folder.");
  return sources;
}

/** The program that shows a folder, by its full path, so nothing else can take its place. */
export function openerFor(platform: NodeJS.Platform, env: Record<string, string | undefined>): string {
  if (platform === "win32") return path.win32.join(env.SystemRoot ?? "C:\\Windows", "explorer.exe");
  return platform === "darwin" ? "/usr/bin/open" : "/usr/bin/xdg-open";
}

export type Launch = (program: string, folder: string) => Promise<void>;
/** No shell sees the path. Explorer reports failure even when it worked, so only its start counts. */
const launch: Launch = (program, folder) =>
  new Promise((resolve, reject) => {
    const child = spawn(program, [folder], { detached: true, stdio: "ignore", shell: false });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });

/** Make the folder if needed and show it. The caller cannot name another one. */
export async function openFolder(
  app: App,
  run: Launch = app.profile.name === "test" ? async () => {} : launch,
): Promise<FolderView> {
  const folder = importFolder(app);
  if (!locate(folder)) {
    try {
      fs.mkdirSync(folder, { recursive: true });
    } catch {
      throw new AppError(
        "folder_unavailable",
        409,
        "The import folder could not be made. Copy its address and make it yourself.",
      );
    }
  }
  try {
    await run(openerFor(process.platform, process.env), locate(folder)!);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      "folder_not_opened",
      409,
      "The folder could not be opened from here. Copy its address and open it yourself.",
    );
  }
  return listFolder(app);
}
