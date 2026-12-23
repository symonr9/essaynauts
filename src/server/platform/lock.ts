import "server-only";
import Database from "better-sqlite3";
import path from "node:path";

export class ProfileBusyError extends Error {
  readonly code = "profile_busy";
  constructor() {
    super("This library is already open in another Essaynauts process.");
  }
}

/**
 * Hold a profile for this process. The operating system drops a SQLite file lock when its process dies,
 * so a crash never leaves a stale lock file for the reader to clean up.
 */
export function lockProfile(root: string): () => void {
  const lock = new Database(path.join(root, "lock.sqlite"), { timeout: 0 });
  try {
    lock.pragma("locking_mode = EXCLUSIVE");
    lock.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    lock.close();
    if ((error as { code?: string }).code?.startsWith("SQLITE_BUSY")) throw new ProfileBusyError();
    throw error;
  }
  return () => lock.close();
}
