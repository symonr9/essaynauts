// Get a pinned ZIP package that the Windows build needs.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * Downloads once, then works offline. A package that differs from the reviewed one is never unpacked.
 * Returns the folder with its files, or only the named ones.
 */
export async function pinned({ name, version, url, sha256, files = [] }) {
  const cache = path.resolve("node_modules/.cache", name, version);
  // Windows tar reads a ZIP file whatever its name.
  const archive = path.join(cache, "package.zip");
  if (!fs.existsSync(archive) || digest(fs.readFileSync(archive)) !== sha256) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${name} did not download (${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== sha256) throw new Error(`${name} differs from the reviewed package.`);
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(archive, bytes);
  }
  const unpacked = path.join(cache, "files");
  fs.rmSync(unpacked, { recursive: true, force: true });
  fs.mkdirSync(unpacked);
  const tar = path.join(process.env.SystemRoot, "System32/tar.exe");
  execFileSync(tar, ["-xf", archive, "-C", unpacked, ...files]);
  return unpacked;
}
