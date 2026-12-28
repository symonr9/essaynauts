// Build the Windows installer from dist/app.
// Usage: node packaging/windows/build.mjs [--test] [--version 1.2.3]
// --test uses a separate application identity so a check never replaces the installed copy.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { wordnetLicense } from "../../scripts/words.mjs";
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
for (const file of ["server.js", "search/vec0.dll"]) {
  if (!fs.existsSync(path.join("dist/app", file))) throw new Error("Run npm run build first.");
}

// PowerShell 7 hands its module folders to child processes, and Windows PowerShell cannot load them.
for (const name of Object.keys(process.env)) if (/^psmodulepath$/i.test(name)) delete process.env[name];

const here = path.resolve("packaging/windows");
const stage = path.resolve("dist/windows");
const tools = path.resolve("node_modules/innosetup/bin");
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
const compiler = path.join(tools, "ISCC.exe");
for (const file of [compiler, path.join(tools, "ISCmplr.dll")]) {
  if (!/^Valid\|.*Martijn Laan/.test(signer(file)))
    throw new Error("The Inno Setup compiler signature did not verify.");
}
// Inno Setup ships these parts of every installer unsigned, so compare them with the reviewed 6.4.1 files.
const REVIEWED = {
  "Setup.e32": "90aac9e0cdbe2b4e10b38169c7559f28fc039544ea9c77f0aeb28ad99b067e14",
  "SetupLdr.e32": "71fbd8bc7db321b9683d111c0391db25fcedc63add0ebd3fef532963a4b67a1e",
};
for (const [name, expected] of Object.entries(REVIEWED)) {
  if (digest(path.join(tools, name)) !== expected) throw new Error(`${name} differs from the reviewed file.`);
}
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
  // Their files are copied by name, so the lock file lists them as development packages.
  parts.push(`ONNX Runtime Web\n\n${fs.readFileSync("packaging/search/LICENSE.txt", "utf8")}`);
  parts.push(fs.readFileSync("packaging/search/SQLITE-VEC-LICENSE.txt", "utf8"));
  parts.push(`Microsoft.Web.WebView2 ${WEBVIEW2_VERSION}\n\n${sdk.terms}`);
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
const outputName = `${isTest ? "Essaynauts-Test" : "Essaynauts"}-Setup-${version}`;
// A leading brace is written twice because Inno Setup expands single braces.
const identity = isTest ? "EssaynautsTestInstall" : "{{6E1B8C52-3C0B-4B0E-9E0D-5A1F7B0C6D21}";
run(compiler, [
  "/Qp",
  `/DAppVersion=${version}`,
  `/DAppTitle=${title}`,
  `/DAppIdentity=${identity}`,
  `/DSource=${stage}`,
  `/DOutput=${path.resolve("dist")}`,
  `/DOutputName=${outputName}`,
  path.join(here, "essaynauts.iss"),
]);
const setup = path.resolve("dist", `${outputName}.exe`);
const record = {
  file: path.basename(setup),
  version,
  bytes: fs.statSync(setup).size,
  sha256: digest(setup),
  node: process.versions.node,
  innoSetup: JSON.parse(fs.readFileSync("node_modules/innosetup/package.json", "utf8")).version,
  webView2: WEBVIEW2_VERSION,
  signed: false,
};
fs.writeFileSync(`${setup}.json`, JSON.stringify(record, null, 2) + "\n");
console.log(record);
