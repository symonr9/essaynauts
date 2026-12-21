import "server-only";
import fs from "node:fs";
import path from "node:path";
import { writeDurably } from "./profile";

const FOLDER = "restore";
const MARKER = "apply.json";
export const RESTORE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Where a restore is prepared. It sits inside the profile, so moving it into place never copies between disks. */
export const restoreFolder = (root: string) => path.join(root, FOLDER);

/** Rename, waiting out a program such as a virus scanner that holds a new file for a moment. Blocks for a second at most. */
export function renamePatiently(from: string, to: string): void {
  for (let tries = 1; ; tries++) {
    try {
      return fs.renameSync(from, to);
    } catch (error) {
      const { code = "" } = error as NodeJS.ErrnoException;
      if (tries === 5 || !["EPERM", "EACCES", "EBUSY"].includes(code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * tries);
    }
  }
}

/** Unlike existsSync, never takes a file that cannot be looked at for one that is not there. */
function isThere(file: string): boolean {
  try {
    fs.statSync(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/** From here on the prepared library replaces the current one, even if the application stops first. */
export const commitRestore = (root: string, id: string) =>
  writeDurably(path.join(root, FOLDER, MARKER), JSON.stringify({ id }));

/** Throws when it cannot tell, so nobody removes a copy that may be needed. */
export const isCommitted = (root: string) => isThere(path.join(root, FOLDER, MARKER));

/**
 * Finish a restore that was committed, or clear one that was not. Every step can run again after a sudden stop.
 * The library being replaced was closed and copied to the recovery folder before the restore was committed.
 */
export function finishRestore(root: string): boolean {
  const folder = path.join(root, FOLDER);
  const marker = path.join(folder, MARKER);
  let id: unknown;
  try {
    ({ id } = JSON.parse(fs.readFileSync(marker, "utf8")) as { id?: unknown });
  } catch (error) {
    // The marker is written whole or not at all. A file that cannot be read now must not be taken for a missing one.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const committed = typeof id === "string" && RESTORE_ID.test(id);
  if (committed) {
    const staged = path.join(folder, id as string);
    const library = path.join(staged, "library.sqlite");
    if (isThere(library)) {
      // A log left by the earlier library must never be replayed into this one.
      for (const suffix of ["-wal", "-shm"])
        fs.rmSync(path.join(root, `library.sqlite${suffix}`), { force: true });
      renamePatiently(library, path.join(root, "library.sqlite"));
    }
    const pictures = path.join(staged, "assets");
    if (isThere(pictures)) {
      const target = path.join(root, "assets");
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
      renamePatiently(pictures, target);
    }
    fs.rmSync(marker);
  }
  try {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  } catch {
    // Leftovers are only wasted space. The next start tries again.
  }
  return committed;
}
