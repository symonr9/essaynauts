import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AppError, notFound, storageError } from "@/server/errors";
import { finderOf } from "@/features/search/server/finder";
import type { App } from "@/server/platform/app";
import {
  commitRestore,
  isCommitted,
  RESTORE_ID,
  renamePatiently,
  restoreFolder,
} from "@/server/platform/swap";
import { holdDesigns } from "@/features/answers/server/settings";
import { BACKUP_EXTENSION, type CheckedRestore, EARLIER_KEPT } from "../shared/backup";
import { buildFromBackup, countLibrary, librarySize, needSpace, writeBackup } from "./file";

/** Larger than any library this version is designed for. The free space check is the usual limit. */
const MAX_BACKUP_BYTES = 8 * 1024 ** 3;

const EARLIER = /^before-restore-(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3}Z)\.essaynauts$/;

/** Libraries set aside by earlier restores, newest first. */
export function listEarlier(app: App): { name: string; madeAt: string }[] {
  return fs
    .readdirSync(app.profile.recovery)
    .flatMap((name) => {
      const at = EARLIER.exec(name);
      return at ? [{ name, madeAt: `${at[1]}:${at[2]}:${at[3]}.${at[4]}` }] : [];
    })
    .sort((a, b) => b.madeAt.localeCompare(a.madeAt));
}

/** Save the request body to a file as it arrives, so a large backup never sits in memory. */
async function receive(request: Request, target: string): Promise<void> {
  const promised = request.headers.get("content-length");
  const tooLarge = () => new AppError("too_large", 413, "This file is too large to restore.");
  if (Number(promised ?? 0) > MAX_BACKUP_BYTES) throw tooLarge();
  // Room for the file and for the library built from it.
  await needSpace(path.dirname(target), Number(promised ?? 0) * 2);
  const file = await fs.promises.open(target, "wx");
  let size = 0;
  try {
    for await (const chunk of (request.body ?? []) as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > MAX_BACKUP_BYTES) throw tooLarge();
      await file.writeFile(chunk);
    }
  } finally {
    await file.close();
  }
  if (promised !== null && Number(promised) !== size) {
    throw new AppError(
      "incomplete",
      400,
      "The file didn’t load completely. Your library hasn’t changed. Try again.",
    );
  }
}

/** Build and check a library from a backup without touching the open one. */
async function check(app: App, bring: (folder: string) => Promise<string>): Promise<CheckedRestore> {
  return app.maintain(async () => {
    const folder = restoreFolder(app.profile.root);
    // Only one checked backup waits at a time.
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    fs.mkdirSync(folder);
    const id = randomUUID();
    const upload = path.join(folder, "upload");
    try {
      const file = await bring(upload);
      const { madeAt, counts, missing } = await buildFromBackup(app, file, path.join(folder, id));
      fs.rmSync(upload, { force: true });
      return { id, madeAt, backup: counts, current: countLibrary(app.library.sqlite), missing };
    } catch (error) {
      fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
      throw error instanceof AppError ? error : storageError(error);
    }
  });
}

export const checkUpload = (app: App, request: Request) =>
  check(app, async (upload) => {
    await receive(request, upload);
    return upload;
  });

export const checkEarlier = (app: App, name: string) =>
  check(app, async (upload) => {
    if (!listEarlier(app).some((kept) => kept.name === name)) throw notFound("library");
    // Work on a copy, so the kept file stays as it is.
    await fs.promises.copyFile(path.join(app.profile.recovery, name), upload);
    return upload;
  });

export function cancelRestore(app: App) {
  return app.maintain(async () => {
    fs.rmSync(restoreFolder(app.profile.root), { recursive: true, force: true, maxRetries: 5 });
    return {};
  });
}

/** Keep the open library in the recovery folder, then put the checked one in its place. */
export async function applyRestore(app: App, id: string) {
  const { root, recovery } = app.profile;
  if (!RESTORE_ID.test(id) || !fs.existsSync(path.join(restoreFolder(root), id, "library.sqlite"))) {
    throw new AppError(
      "not_found",
      404,
      "This backup isn’t ready to restore anymore. Your library hasn’t changed. Choose the backup again.",
    );
  }
  let missing = 0;
  let kept = "";
  const next = await app.maintain(() =>
    app.replace(async () => {
      await needSpace(recovery, librarySize(app));
      kept = `before-restore-${app.timestamp().replace(/[:.]/g, "-")}${BACKUP_EXTENSION}`;
      const partial = path.join(recovery, `${kept}.partial`);
      ({ missing } = await writeBackup(app, partial, path.join(recovery, "damaged-pictures")));
      renamePatiently(partial, path.join(recovery, kept));
      let release = () => {};
      try {
        // Before the commit, so it also holds when the restore finishes at the next start.
        release = holdDesigns(app);
        commitRestore(root, id);
      } catch (error) {
        // Nothing was replaced, so a copy in the list of earlier libraries would be untrue.
        if (!isCommitted(root)) {
          try {
            fs.rmSync(path.join(recovery, kept), { force: true });
          } finally {
            try {
              release();
            } catch {
              // The reader can resume in Settings. What stopped the restore matters more.
            }
          }
        }
        throw error;
      }
    }),
  );
  // The restore is done. A failure to record or tidy must not report it as failed.
  await next.write((tx) => next.audit(tx, "library.restored", null)).catch(() => {});
  try {
    // The words of the library that was replaced leave the search index now, and not at the next search.
    finderOf(next);
  } catch {
    // A search tries again.
  }
  try {
    // The clock may have been set back, so the newest name is not always the copy just made.
    const older = listEarlier(next).filter(({ name }) => name !== kept);
    for (const { name } of older.slice(EARLIER_KEPT - 1))
      fs.rmSync(path.join(recovery, name), { force: true });
  } catch {
    // Another program holds an old copy. The next restore tries again.
  }
  return { restored: true, missing };
}
