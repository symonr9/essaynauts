import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import type { App } from "@/server/platform/app";
import { RESTORE_ID } from "@/server/platform/swap";
import {
  BACKUP_EXTENSION,
  type BackupStatus,
  dailyInput,
  earlierInput,
  type PreparedBackup,
} from "../shared/backup";
import { chooseDaily, dailyStatus, suggestedFolder, workFolder } from "./daily";
import { writeBackup } from "./file";
import { applyRestore, cancelRestore, checkEarlier, checkUpload, listEarlier } from "./restore";

const status = (app: App): BackupStatus => ({
  daily: dailyStatus(app),
  suggested: suggestedFolder(),
  earlier: listEarlier(app),
});

async function prepare(app: App): Promise<PreparedBackup> {
  const { id, missing } = await app.maintain(async () => {
    const folder = workFolder(app);
    // An earlier backup that was never downloaded is not needed any more.
    for (const name of fs.readdirSync(folder)) fs.rmSync(path.join(folder, name), { force: true });
    const id = randomUUID();
    return { id, ...(await writeBackup(app, path.join(folder, id + BACKUP_EXTENSION))) };
  });
  await app.write((tx) => app.audit(tx, "backup.made", null)).catch(() => {});
  return { id, missing };
}

function send(app: App, id: string): Response {
  const file = path.join(workFolder(app), id + BACKUP_EXTENSION);
  if (!RESTORE_ID.test(id) || !fs.existsSync(file)) {
    throw new AppError("not_found", 404, "This backup isn’t available anymore. Make a new one.");
  }
  const stream = fs.createReadStream(file);
  stream.once("close", () => fs.rm(file, { force: true }, () => {}));
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: { "content-type": "application/octet-stream", "content-length": String(fs.statSync(file).size) },
  });
}

export const backupRoutes = [
  route("GET /backup", {}, ({ app }) => status(app)),
  route("POST /backup", {}, ({ app }) => prepare(app)),
  route("GET /backup/files/:id", {}, ({ app, params }) => send(app, params.id!)),
  route("PUT /backup/daily", { input: dailyInput }, async ({ app, input }) => {
    await chooseDaily(app, input.folder);
    return status(app);
  }),
  route("POST /restore", { raw: true }, ({ app, request }) => checkUpload(app, request)),
  route("POST /restore/earlier", { input: earlierInput }, ({ app, input }) => checkEarlier(app, input.name)),
  route("POST /restore/:id/apply", {}, ({ app, params }) => applyRestore(app, params.id!)),
  route("DELETE /restore", {}, ({ app }) => cancelRestore(app)),
];
