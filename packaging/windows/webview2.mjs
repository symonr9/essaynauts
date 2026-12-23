// Get the pinned WebView2 SDK and copy the files the Windows launcher needs.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const WEBVIEW2_VERSION = "1.0.4402.50";
const SHA256 = "ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b";
const FILES = [
  "lib/net462/Microsoft.Web.WebView2.Core.dll",
  "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
  "runtimes/win-x64/native/WebView2Loader.dll",
];
const TERMS = ["LICENSE.txt", "NOTICE.txt"];

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Downloads once, then works offline. A package that differs from the reviewed one is never unpacked. */
export async function webview2() {
  const cache = path.resolve("node_modules/.cache/webview2", WEBVIEW2_VERSION);
  // Windows tar reads a ZIP file whatever its name.
  const archive = path.join(cache, "sdk.zip");
  if (!fs.existsSync(archive) || digest(fs.readFileSync(archive)) !== SHA256) {
    const name = "microsoft.web.webview2";
    const response = await fetch(
      `https://api.nuget.org/v3-flatcontainer/${name}/${WEBVIEW2_VERSION}/${name}.${WEBVIEW2_VERSION}.nupkg`,
    );
    if (!response.ok) throw new Error(`The WebView2 SDK did not download (${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== SHA256) throw new Error("The WebView2 SDK differs from the reviewed package.");
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(archive, bytes);
  }
  const unpacked = path.join(cache, "files");
  fs.rmSync(unpacked, { recursive: true, force: true });
  fs.mkdirSync(unpacked);
  execFileSync(path.join(process.env.SystemRoot, "System32/tar.exe"), [
    "-xf",
    archive,
    "-C",
    unpacked,
    ...FILES,
    ...TERMS,
  ]);
  return {
    files: FILES.map((file) => path.join(unpacked, file)),
    terms: TERMS.map((file) => fs.readFileSync(path.join(unpacked, file), "utf8").trim()).join("\n\n"),
  };
}
