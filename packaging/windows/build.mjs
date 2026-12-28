// Build the Windows installer from dist/app.
// Usage: node packaging/windows/build.mjs [--test] [--version 1.2.3]
// --test uses a separate application identity so a check never replaces the installed copy.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { wordnetLicense } from "../../scripts/words.mjs";
import { pinned } from "./pinned.mjs";
import { WEBVIEW2_VERSION, webview2 } from "./webview2.mjs";

if (process.platform !== "win32" || process.arch !== "x64")
  throw new Error("Build the installer on 64-bit Windows.");
const option = (name) => {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] : undefined;
};
const isTest = process.argv.includes("--test");
const version = option("--version") ?? JSON.parse(fs.readFileSync("package.json", "utf8")).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Use a version such as 1.2.3.");
const wantedNode = fs.readFileSync(".nvmrc", "utf8").trim().replace(/^v/, "");
if (process.versions.node !== wantedNode) throw new Error(`Run this build with Node.js ${wantedNode}.`);
if (!fs.existsSync("dist/app/server.js")) throw new Error("Run npm run build first.");

const here = path.resolve("packaging/windows");
const stage = path.resolve("dist/windows");
const run = (file, args) =>
  execFileSync(file, args, { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });

const powershell = path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
const digest = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const signer = (file) =>
  run(powershell, [
    "-NoProfile",
    "-Command",
    `$s = Get-AuthenticodeSignature -LiteralPath '${file.replaceAll("'", "''")}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`,
  ]).trim();
// WiX runs on the .NET Framework in Windows. Update the version and checksum together, by hand.
const WIX_VERSION = "3.14.1";
const wix = await pinned({
  name: "wix",
  version: WIX_VERSION,
  url: "https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip",
  sha256: "6ac824e1642d6f7277d0ed7ea09411a508f6116ba6fae0aa5f2c7daa2ff43d31",
});
if (!/^Valid\|.*OpenJS Foundation/.test(signer(process.execPath))) {
  throw new Error("This Node.js runtime is not the signed OpenJS Foundation build.");
}

fs.rmSync(stage, { recursive: true, force: true, maxRetries: 5 });
const program = path.join(stage, "versions", version);
fs.mkdirSync(path.join(program, "runtime"), { recursive: true });
fs.cpSync("dist/app", path.join(program, "app"), { recursive: true });
fs.copyFileSync(process.execPath, path.join(program, "runtime/node.exe"));
const sdk = await webview2();
fs.mkdirSync(path.join(program, "window"));
for (const file of sdk.files) {
  if (!/^Valid\|.*O=Microsoft Corporation/.test(signer(file)))
    throw new Error(`${path.basename(file)} is not signed by Microsoft.`);
  fs.copyFileSync(file, path.join(program, "window", path.basename(file)));
}
fs.copyFileSync("LICENSE", path.join(stage, "LICENSE.txt"));

/** Standard terms for packages that name their license without shipping its text. */
const STANDARD = {
  "Apache-2.0": () => fs.readFileSync("node_modules/typescript/LICENSE.txt", "utf8"),
  MIT: () => fs.readFileSync("LICENSE", "utf8").replace(/Copyright.*/g, "Copyright the package's authors"),
};

/** Collect the license text of every package whose code is in the installer. */
function notices() {
  const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8")).packages;
  const parts = [];
  // Copied from the Node.js repository at the version in .nvmrc. Replace it when that version changes.
  parts.push(`Node.js\n\n${fs.readFileSync(path.join(here, "node-license.txt"), "utf8")}`);
  parts.push(`WordNet, the source of the thesaurus\n\n${wordnetLicense()}`);
  // Its files are copied by name, so the lock file lists it as a development package.
  parts.push(`ONNX Runtime Web\n\n${fs.readFileSync("packaging/search/LICENSE.txt", "utf8")}`);
  parts.push(`Microsoft.Web.WebView2 ${WEBVIEW2_VERSION}\n\n${sdk.terms}`);
  parts.push(`WiX Toolset ${WIX_VERSION}\n\n${fs.readFileSync(path.join(wix, "LICENSE.TXT"), "utf8")}`);
  for (const [location, entry] of Object.entries(lock)) {
    if (!location || entry.dev || entry.optional || entry.devOptional || !fs.existsSync(location)) continue;
    const name = location.split("node_modules/").at(-1);
    const texts = fs.readdirSync(location).filter((file) => /^(licen[cs]e|notice|copying|ofl)/i.test(file));
    const body = texts.map((file) => fs.readFileSync(path.join(location, file), "utf8").trim()).join("\n\n");
    const text = body || STANDARD[entry.license]?.();
    if (!text) throw new Error(`Add the license text for ${name}.`);
    parts.push(`${name} ${entry.version} (${entry.license ?? "see text"})\n\n${text}`);
  }
  return parts.join(`\n\n${"=".repeat(72)}\n\n`);
}
fs.writeFileSync(path.join(stage, "THIRD-PARTY-NOTICES.txt"), notices());

const generated = path.resolve("dist/AssemblyVersion.cs");
fs.writeFileSync(
  generated,
  `[assembly: System.Reflection.AssemblyVersion("${version}.0")]\n[assembly: System.Reflection.AssemblyFileVersion("${version}.0")]\n[assembly: System.Reflection.AssemblyInformationalVersion("${version}")]\n`,
);
run(path.join(process.env.SystemRoot, "Microsoft.NET/Framework64/v4.0.30319/csc.exe"), [
  "/nologo",
  "/target:winexe",
  "/platform:x64",
  "/optimize+",
  "/warnaserror+",
  ...(isTest ? ["/define:CHECKS"] : []),
  "/reference:System.Windows.Forms.dll",
  "/reference:System.Drawing.dll",
  ...sdk.files.filter((file) => !file.endsWith("Loader.dll")).map((file) => `/reference:${file}`),
  `/win32icon:${path.join(here, "essaynauts.ico")}`,
  `/win32manifest:${path.join(here, "app.manifest")}`,
  `/out:${path.join(stage, "Essaynauts.exe")}`,
  path.join(here, "Launcher.cs"),
  path.join(here, "Window.cs"),
  generated,
]);

// The test switches name these variables. A released launcher must not contain them.
const switches = fs
  .readFileSync(path.join(stage, "Essaynauts.exe"))
  .includes(Buffer.from("ESSAYNAUTS_LAUNCHER_", "utf16le"));
if (switches !== isTest)
  throw new Error(isTest ? "The test launcher lacks its switches." : "The launcher contains test switches.");

const title = isTest ? "Essaynauts Test" : "Essaynauts";
const setup = path.resolve("dist", `${isTest ? "Essaynauts-Test" : "Essaynauts"}-${version}.msi`);
const rtf = fs
  .readFileSync("LICENSE", "utf8")
  .replace(/[\\{}]/g, "\\$&")
  .replace(/\r?\n/g, "\\par\n");
fs.writeFileSync(path.join(stage, "license.rtf"), `{\\rtf1\\ansi{\\fonttbl{\\f0 Segoe UI;}}\\fs18 ${rtf}}`);
const parts = path.resolve("dist/msi");
fs.rmSync(parts, { recursive: true, force: true });
fs.mkdirSync(parts);
const versions = path.join(parts, "versions.wxs");
/** WiX explains a failure on its normal output. */
const tool = (name, args) => {
  try {
    run(path.join(wix, `${name}.exe`), ["-nologo", ...args]);
  } catch (error) {
    throw new Error(`${name} failed.\n${error.stdout}`);
  }
};
const fromStage = "-ag -scom -sreg -sfrag -dr INSTALLFOLDER -cg Versions -var var.Versions".split(" ");
tool("heat", ["dir", path.join(stage, "versions"), ...fromStage, "-out", versions]);
tool("candle", [
  ..."-arch x64 -out".split(" "),
  `${parts}\\`,
  `-dTitle=${title}`,
  `-dVersion=${version}`,
  `-dUpgradeCode=${isTest ? "0B0F6C0B-2B55-4B8C-9E0A-4C7E3D1A5F22" : "A4D9B7E3-61F2-4C58-8E1B-93C5D07F2A16"}`,
  `-dTest=${isTest ? "yes" : "no"}`,
  // Setup starts the launcher with the account's own settings, so the test copy needs to be told its library.
  `-dQuitCommand=--quit${isTest ? ' "--data=[CHECKDATAROOT]"' : ""}`,
  `-dStage=${stage}`,
  `-dVersions=${path.join(stage, "versions")}`,
  `-dHere=${here}`,
  path.join(here, "essaynauts.wxs"),
  versions,
]);
tool("light", [
  ..."-spdb -cultures:en-us -ext WixUIExtension -ext WixUtilExtension".split(" "),
  // These rules expect a registry entry for each file in an account's own folder, for accounts that roam.
  ..."-sice:ICE38 -sice:ICE64 -sice:ICE91".split(" "),
  "-out",
  setup,
  path.join(parts, "essaynauts.wixobj"),
  path.join(parts, "versions.wixobj"),
]);
const record = {
  file: path.basename(setup),
  version,
  bytes: fs.statSync(setup).size,
  sha256: digest(setup),
  node: process.versions.node,
  wix: WIX_VERSION,
  webView2: WEBVIEW2_VERSION,
  signed: false,
};
fs.writeFileSync(`${setup}.json`, JSON.stringify(record, null, 2) + "\n");
console.log(record);
