import "server-only";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { suggestedFolder } from "@/features/backup/server/daily";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { isInside } from "@/server/platform/profile";
import { DEFAULT_SETTINGS, FILE_KINDS, isReadable, type ReadSettings, settingsKey } from "../shared/read";
import { type FolderFile, type FolderView, LIMITS } from "../shared/review";
import { Marks, openFile, type Prints, printsOf, readStored, type SourceFile } from "./reading";
import { describeProblem, importedDigests, lastSettings } from "./review";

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

/** What the file manager needs to start. Everything else, such as this server's own secrets, stays here. */
export const safeEnv = (env: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(env).filter(([name]) => PASSED_ON.test(name))) as NodeJS.ProcessEnv;
const PASSED_ON =
  /^(?:PATH|HOME|USER|USERNAME|LOGNAME|USERPROFILE|HOMEDRIVE|HOMEPATH|SystemRoot|SystemDrive|windir|ComSpec|TEMP|TMP|TMPDIR|APPDATA|LOCALAPPDATA|ProgramData|ProgramFiles|LANG|LC_[A-Z]+|DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|XDG_[A-Z_]+|DESKTOP_SESSION|DBUS_SESSION_BUS_ADDRESS)$/i;

const MAX_DEPTH = 4;
/** Notes looked at in all. Each one keeps a fingerprint in memory. */
const MAX_NOTES = 5 * LIMITS.notes;
/** Entries looked at in all, so a huge folder dropped here cannot hold up the app. */
const MAX_ENTRIES = 20_000;

interface Found {
  name: string;
  /** Null when it cannot be used, with the reason. */
  seen: Seen | null;
  /** Where it is, to read it again for the review. */
  target: string;
  reason: string | null;
}
const LINK = "It is a link to another place.";
const CLOSED = "It could not be opened. Close it in other programs, then check again.";

/** Look at the files in the folder. Links are never followed, and nothing is ever written. */
function lookThrough(folder: string, settings: ReadSettings): Found[] {
  const found: Found[] = [];
  let entries = 0;
  let files = 0;
  let isFull = false;
  let budget: number = LIMITS.bytes;
  let room = MAX_NOTES;
  const skip = (name: string, reason: string) => void found.push({ name, target: "", seen: null, reason });
  const walk = (directory: string, prefix: string, depth: number) => {
    const items: fs.Dirent[] = [];
    try {
      const open = fs.opendirSync(directory);
      try {
        for (let item = open.readSync(); item; item = open.readSync()) {
          if (++entries > MAX_ENTRIES) {
            isFull = true;
            break;
          }
          items.push(item);
        }
      } finally {
        open.closeSync();
      }
    } catch (error) {
      if (!prefix) throw error;
      return skip(prefix.slice(0, -1), "This folder could not be opened.");
    }
    items.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    for (const item of items) {
      const name = `${prefix}${item.name}`;
      const target = path.join(directory, item.name);
      // Hidden files belong to the system or to other programs.
      if (item.name.startsWith(".") || item.name.toLowerCase() === "desktop.ini") continue;
      if (item.isSymbolicLink()) skip(name, LINK);
      else if (item.isDirectory()) {
        if (depth < MAX_DEPTH) walk(target, `${name}/`, depth + 1);
        else skip(name, "It is inside too many folders.");
      } else if (!item.isFile()) continue;
      else if (!isReadable(item.name)) {
        skip(name, `Only ${FILE_KINDS.join(", ")} files can be read for now.`);
      } else if (++files > LIMITS.files) isFull = true;
      else {
        const looked = lookAt(folder, target, name, settings, { budget, room });
        if (typeof looked === "string") skip(name, looked);
        else {
          budget -= looked.read;
          room -= looked.seen.notes;
          found.push({ name, target, seen: looked.seen, reason: looked.seen.reason });
        }
      }
    }
  };
  walk(folder, "", 0);
  if (isFull)
    skip("More files", "There are too many files here to look at all of them. Move some elsewhere.");
  return found;
}

interface Opened {
  file: number;
  size: number;
  /** Changes whenever the file does. */
  stamp: string;
}

/** Open one file and check that it is an ordinary one, really in this folder, before anything is read. */
function openInside<T>(folder: string, target: string, act: (opened: Opened) => T): T | string {
  const { O_RDONLY, O_NOFOLLOW = 0, O_NONBLOCK = 0 } = fs.constants;
  let file: number | null = null;
  try {
    // Windows has neither flag, so the checks below cover it there.
    file = fs.openSync(target, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    const { size, ino, dev, mtimeMs, ...stat } = fs.fstatSync(file, { bigint: false });
    const place = fs.realpathSync.native(target);
    const there = fs.statSync(place);
    if (!there.isFile() || !isInside(place, folder) || there.ino !== ino || there.dev !== dev) return LINK;
    return act({ file, size, stamp: [dev, ino, size, mtimeMs, stat.ctimeMs].join(" ") });
  } catch {
    return CLOSED;
  } finally {
    if (file !== null) fs.closeSync(file);
  }
}

function readAllOf({ file, size }: Opened): Uint8Array {
  const bytes = Buffer.alloc(size);
  let read = 0;
  while (read < size) {
    const more = fs.readSync(file, bytes, read, size - read, read);
    if (!more) break;
    read += more;
  }
  return bytes.subarray(0, read);
}

interface Seen {
  digest: string;
  size: number;
  notes: number;
  prints: Prints[];
  reason: string | null;
}
/** What each file held, until it changes, so looking again does not read it all again. */
const seen = new Map<string, Seen>();
/** Files, or groups of ten Notes, whichever is more. */
const MAX_SEEN = 10_000;
let seenSize = 0;
const sizeOf = ({ notes }: Seen) => 1 + Math.floor(notes / 10);
const CROWDED = "There are too many Notes here to look at all of them. Move some files elsewhere.";

function lookAt(
  folder: string,
  target: string,
  name: string,
  settings: ReadSettings,
  { budget, room }: { budget: number; room: number },
): { seen: Seen; read: number } | string {
  return openInside(folder, target, (opened) => {
    const key = JSON.stringify([opened.stamp, name, settingsKey(settings)]);
    const known = seen.get(key);
    if (known) return known.notes > room ? CROWDED : { seen: known, read: 0 };
    if (room <= 0) return CROWDED;
    if (opened.size > LIMITS.bytes) return "It is larger than 50 MB.";
    if (opened.size > budget) return "There is a lot to read here. Choose Check again to go on.";
    const file = openFile({ name, origin: "folder", bytes: readAllOf(opened) });
    const most = Math.min(room, LIMITS.notes);
    let { problem, reading } = readStored(file, settings, most);
    if (problem === "many" && most < LIMITS.notes) {
      // Is it the folder that is full, or is this file too much by itself?
      ({ problem } = readStored(file, settings));
      if (problem !== "many") return CROWDED;
    }
    // An import reads it the usual way then.
    if (problem === "many") ({ problem, reading } = readStored(file, DEFAULT_SETTINGS, most));
    if (problem === "many" && most < LIMITS.notes) return CROWDED;
    const next: Seen = {
      digest: file.digest,
      size: opened.size,
      notes: reading?.notes.length ?? 0,
      prints: reading ? printsOf(file, reading.notes) : [],
      reason: problem && describeProblem(problem),
    };
    if (seenSize + sizeOf(next) > MAX_SEEN) {
      seen.clear();
      seenSize = 0;
    }
    seen.set(key, next);
    seenSize += sizeOf(next);
    return { seen: next, read: opened.size };
  });
}

interface Inspected {
  view: FolderView;
  folder: string;
  waiting: Found[];
}

function inspect(app: App): Inspected {
  const folder = importFolder(app);
  const none = { path: folder, exists: true, problem: null, files: [] };
  let place: string | null;
  let found: Found[];
  try {
    place = locate(folder);
    if (!place) return { view: { ...none, exists: false }, folder, waiting: [] };
    found = lookThrough(place, lastSettings(app, app.db, []));
  } catch (error) {
    const problem = error instanceof AppError ? error.message : UNREADABLE;
    return { view: { ...none, problem }, folder, waiting: [] };
  }
  const marks = new Marks(app, app.db);
  const imported = importedDigests(app, app.db);
  const waiting: Found[] = [];
  const files = found.map((one): FolderFile => {
    const { name, seen: held, reason } = one;
    if (!held || reason) return { name, state: "unreadable", notes: 0, fresh: 0, reason };
    const { notes, prints, digest } = held;
    if (!notes)
      return { name, state: "unreadable", notes, fresh: 0, reason: "It holds headings and no Notes." };
    const known = prints.filter(marks.has).length;
    if (imported.has(digest) || (known > 0 && known === prints.length)) {
      return { name, state: "imported", notes, fresh: 0, reason: null };
    }
    waiting.push(one);
    return { name, state: known ? "changed" : "new", notes, fresh: notes - known, reason: null };
  });
  return { view: { ...none, files }, folder: place, waiting };
}

export const listFolder = (app: App): FolderView => inspect(app).view;

/** New and changed files, to review. What does not fit stays new. */
export function folderSources(app: App): SourceFile[] {
  const { view, folder, waiting } = inspect(app);
  if (view.problem) throw new AppError("folder_unavailable", 409, view.problem);
  let budget: number = LIMITS.bytes;
  const sources = waiting.flatMap(({ name, target }): SourceFile[] => {
    const bytes = openInside(folder, target, (opened) => (opened.size > budget ? "" : readAllOf(opened)));
    if (typeof bytes === "string") return [];
    budget -= bytes.byteLength;
    return [{ name, origin: "folder", bytes }];
  });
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
    const child = spawn(program, [folder], {
      detached: true,
      stdio: "ignore",
      shell: false,
      env: safeEnv(process.env),
    });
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
