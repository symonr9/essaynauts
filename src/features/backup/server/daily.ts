import "server-only";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { report } from "@/server/platform/diagnostics";
import { isInside, writeDurably } from "@/server/platform/profile";
import { renamePatiently } from "@/server/platform/swap";
import { BACKUP_EXTENSION, DAILY_KEPT, type DailyStatus } from "../shared/backup";
import { librarySize, needSpace, syncFile, writeBackup } from "./file";

/**
 * The folder belongs to this computer, not to the library. It stays outside the database, so a backup never carries
 * it to another computer and a restored file can never choose where Essaynauts writes.
 */
const stored = z.object({
  folder: z.string(),
  lastAt: z.string().nullable(),
  problem: z.string().nullable(),
  missing: z.number(),
  /** The last file that held every picture. It stays however old it gets, because newer ones lack something. */
  complete: z.string().nullable().default(null),
  /** Kept when turned off, so turning it on again in the same folder still protects that file. */
  isOn: z.boolean().default(true),
});
type Stored = z.output<typeof stored>;
const settingsFile = (app: App) => path.join(app.profile.root, "daily-backup.json");

const HOUR = 60 * 60_000;

/** The status to show. An old date is a problem of its own, because a failure cannot always be written down. */
export function dailyStatus(app: App): DailyStatus | null {
  const status = readStatus(app);
  if (!status?.isOn) return null;
  if (!status.lastAt || status.problem) return status;
  const now = app.clock.now().getTime();
  // After days away, give the first backup time to run before calling it late.
  const isLate = now - Date.parse(status.lastAt) > 48 * HOUR && now - app.openedAt > HOUR;
  return isLate ? { ...status, problem: `No backup has reached ${status.folder} for two days.` } : status;
}

function readStatus(app: App): Stored | null {
  try {
    return stored.parse(JSON.parse(fs.readFileSync(settingsFile(app), "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    // An unreadable setting must show up as a problem, never as backups that quietly stopped.
    return {
      folder: "",
      lastAt: null,
      problem: "Your daily backup folder is not known. Choose it again.",
      missing: 0,
      complete: null,
      isOn: true,
    };
  }
}

const record = (app: App, status: Stored) => writeDurably(settingsFile(app), JSON.stringify(status));

/** Note how a backup went, unless the reader changed the folder or turned backups off while it ran. */
function recordResult(app: App, status: Stored): void {
  try {
    const now = readStatus(app);
    if (now?.isOn && now.folder === status.folder) record(app, status);
  } catch {
    // The profile's disk may be full. dailyStatus notices when the last success is too old.
  }
}

/** Where unfinished and downloadable backups wait. */
export function workFolder(app: App): string {
  const folder = path.join(app.profile.caches, "backups");
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

export function tidyBackups(app: App): void {
  try {
    fs.rmSync(path.join(app.profile.caches, "backups"), { recursive: true, force: true });
    for (const name of fs.readdirSync(app.profile.recovery)) {
      if (/^before-restore-.*\.partial(-journal|-wal|-shm)?$/.test(name))
        fs.rmSync(path.join(app.profile.recovery, name));
    }
  } catch {
    // Only wasted space. The next start tries again.
  }
}

export function suggestedFolder(): string {
  const home = os.homedir();
  return (
    [path.join(home, "OneDrive", "Documents"), path.join(home, "Documents")].find((folder) =>
      fs.existsSync(folder),
    ) ?? home
  );
}

const unusable = (message: string) => new AppError("invalid_folder", 400, message);

/** Accept only a folder on this computer that exists and can be written to. */
function checkFolder(app: App, folder: string): string {
  // Opening a network address would send this Windows account's sign-in to whoever answers there.
  if (/^[\\/]{2}/.test(folder)) throw unusable("Choose a folder on this computer or a drive with a letter.");
  if (!path.isAbsolute(folder)) throw unusable("Enter the whole path, such as D:\\Backups.");
  const target = path.resolve(folder);
  let place: string;
  try {
    if (!fs.statSync(target).isDirectory()) throw new Error("Not a folder");
    place = fs.realpathSync.native(target);
  } catch {
    throw unusable("That folder does not exist. Create it first or check its spelling.");
  }
  if (place === app.profile.root || isInside(place, app.profile.root)) {
    throw unusable("Choose a folder outside your library, so losing one does not lose both.");
  }
  const probe = path.join(target, `essaynauts-${randomUUID()}.partial`);
  try {
    fs.writeFileSync(probe, "", { flag: "wx" });
    fs.rmSync(probe);
  } catch {
    throw unusable("Essaynauts cannot save files in that folder. Choose another one.");
  }
  return target;
}

export async function chooseDaily(app: App, folder: string | null): Promise<void> {
  const before = readStatus(app);
  if (folder === null) {
    if (before?.folder) record(app, { ...before, isOn: false });
    else fs.rmSync(settingsFile(app), { force: true });
    await app.write((tx) => app.audit(tx, "backup.daily_off", null));
    return;
  }
  const target = checkFolder(app, folder);
  const complete = before?.folder === target ? before.complete : null;
  record(app, { folder: target, lastAt: null, problem: null, missing: 0, complete, isOn: true });
  await app.write((tx) => app.audit(tx, "backup.daily_on", null));
  // Make the first one now, so the reader sees whether it works.
  await dailyBackup(app);
}

const dayOf = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

const sum = async (file: string) => {
  const digest = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) digest.update(chunk as Buffer);
  return digest.digest("hex");
};

/** Make today's backup if there is a folder and today has none yet. Never throws, and records what went wrong. */
export async function dailyBackup(app: App): Promise<void> {
  const status = readStatus(app);
  if (!status?.folder || !status.isOn) return;
  const now = app.clock.now();
  const today = dayOf(now);
  if (status.lastAt && dayOf(new Date(status.lastAt)) === today) return;
  // Two computers may share one synced folder, so each names and removes only its own files.
  const prefix = `essaynauts-daily-${app.profile.id.slice(0, 8)}-`;
  const name = `${prefix}${today}${BACKUP_EXTENSION}`;
  const partial = path.join(status.folder, `${name}.partial`);
  let { complete } = status;
  try {
    await app.maintain(async () => {
      const made = path.join(workFolder(app), `${randomUUID()}${BACKUP_EXTENSION}`);
      try {
        const isReady = await fs.promises.access(status.folder).then(
          () => true,
          () => false,
        );
        if (!isReady) {
          throw unusable(`${status.folder} is not available. Connect that drive or choose another folder.`);
        }
        await needSpace(status.folder, librarySize(app));
        const { missing } = await writeBackup(app, made);
        await fs.promises.copyFile(made, partial);
        await syncFile(partial);
        if ((await sum(partial)) !== (await sum(made))) {
          throw new AppError(
            "backup_failed",
            500,
            "The copy in your backup folder did not match. It was removed.",
          );
        }
        // Today's file may be the last that held every picture. Keep it, and save a new one tomorrow.
        const isKept = missing > 0 && name === complete && fs.existsSync(path.join(status.folder, name));
        if (!isKept) renamePatiently(partial, path.join(status.folder, name));
        if (!missing) complete = name;
        recordResult(app, { ...status, lastAt: now.toISOString(), problem: null, missing, complete });
      } finally {
        // Leftovers only take space, so they must not turn a good backup into a failed one.
        for (const file of [made, partial]) await fs.promises.rm(file, { force: true }).catch(() => {});
      }
    });
  } catch (error) {
    // Essaynauts closed while it ran. The next start tries again.
    if (!app.library.sqlite.open) return;
    const known = error instanceof AppError;
    // Another backup is running. The next try comes in a few minutes.
    if (known && error.code === "backup_busy") return;
    report({ event: "daily_backup_failed", code: known ? error.code : "unexpected" });
    const problem = known ? error.message : `Essaynauts could not save a backup in ${status.folder}.`;
    recordResult(app, { ...status, problem });
    return;
  }
  await app.write((tx) => app.audit(tx, "backup.daily_made", null)).catch(() => {});
  try {
    const all = (await fs.promises.readdir(status.folder)).filter(
      (file) => file.startsWith(prefix) && file !== name && file !== complete,
    );
    // Today's file always stays. The clock may once have been ahead. Files dated after today go first.
    const isLater = (file: string) => Number(file > name);
    const own = all
      .filter((file) => /^\d{4}-\d{2}-\d{2}\.essaynauts$/.test(file.slice(prefix.length)))
      .sort((a, b) => isLater(a) - isLater(b) || b.localeCompare(a));
    const unfinished = all.filter((file) =>
      /^\d{4}-\d{2}-\d{2}\.essaynauts\.partial$/.test(file.slice(prefix.length)),
    );
    for (const old of [...own.slice(DAILY_KEPT - 1), ...unfinished]) {
      await fs.promises.rm(path.join(status.folder, old));
    }
  } catch {
    // An old backup that cannot be removed now is tried again tomorrow.
  }
}
