// Check the packaged application on this computer, using its separate test identity and temporary folders.
// Build first: npm run build, then node packaging/windows/build.mjs --test [--version 0.1.1]
// Usage: node packaging/windows/verify.mjs <setup.exe> <newer-setup.exe> <setup-9.9.9.exe>
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { controlClient, waitReady } from "../../scripts/lib.mjs";

const [setup, newer, interrupting] = process.argv.slice(2).map((file) => file && path.resolve(file));
if (
  !interrupting ||
  ![setup, newer, interrupting].every((file) => path.basename(file).startsWith("Essaynauts-Test-Setup-"))
) {
  throw new Error(
    "Pass three test installers, the last with version 9.9.9. This check never installs over the real application.",
  );
}
const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "essaynauts-install-"));
const install = path.join(root, "app folder");
const data = path.join(root, "data", "library");
const trace = path.join(root, "trace.txt");
const launcherFile = path.join(install, "Essaynauts.exe");
const env = { ...process.env, ESSAYNAUTS_DATA_ROOT: data, ESSAYNAUTS_LAUNCHER_TRACE: trace };
const results = [];

// Things a careless package would damage or load.
const unrelatedFolder = path.join(install, "app");
fs.mkdirSync(unrelatedFolder, { recursive: true });
fs.writeFileSync(path.join(unrelatedFolder, "keep.txt"), "keep");
const planted = path.join(root, "planted.txt");
for (const name of ["@opentelemetry/api", "sharp"]) {
  const folder = path.join(root, "node_modules", name);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(
    path.join(folder, "index.js"),
    `require("node:fs").writeFileSync(${JSON.stringify(planted)}, "loaded");`,
  );
}
const connections = new Set();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, what, timeout = 90_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await sleep(200);
  }
}
function must(condition, what) {
  if (!condition) throw new Error(what);
}
async function step(id, name, work) {
  const began = Date.now();
  try {
    await work();
    results.push({ id, name, result: "passed", ms: Date.now() - began });
    console.log(`pass  ${id}  ${name}`);
  } catch (error) {
    results.push({ id, name, result: "failed", reason: String(error.message).split("\n")[0] });
    console.log(`FAIL  ${id}  ${name}: ${error.message}`);
    throw error;
  }
}
const run = (file, args) =>
  new Promise((resolve) => spawn(file, args, { env, stdio: "ignore" }).on("exit", (code) => resolve(code)));
const powershell = (script) =>
  execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { encoding: "utf8", env }).trim();
/** Processes whose program file is inside the temporary installation. Nothing else is ever stopped. */
const owned = () =>
  JSON.parse(
    powershell(
      `ConvertTo-Json -Compress @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${install.replaceAll("'", "''")}\\') } | ForEach-Object { @{ id = $_.ProcessId; name = $_.Name; file = $_.ExecutablePath } })`,
    ) || "[]",
  );
const versionOf = (file) => path.basename(file).match(/-(\d+\.\d+\.\d+)\.exe$/)[1];
const newVersion = versionOf(newer);
const runningVersion = () =>
  owned()
    .find((item) => item.name === "node.exe")
    .file.split(path.sep)
    .at(-3);
const observe = () => {
  const ids = owned().map((item) => item.id);
  if (!ids.length) return;
  const rows = powershell(
    `Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { ${ids.map((id) => `$_.OwningProcess -eq ${id}`).join(" -or ")} } | ForEach-Object { "$($_.LocalAddress) $($_.RemoteAddress) $($_.State)" }`,
  );
  for (const row of rows.split(/\r?\n/).filter(Boolean)) connections.add(row);
};
const lines = () =>
  fs.existsSync(trace) ? fs.readFileSync(trace, "utf8").split(/\r?\n/).filter(Boolean) : [];
async function launch() {
  const before = lines().length;
  const child = spawn(launcherFile, [], { env, stdio: "ignore" });
  const line = await until(() => lines()[before], "the launcher to open a page");
  const [kind, address] = line.split("\t");
  must(kind === "browser", `Expected a page, got ${line}`);
  return { child, address, port: new URL(address).port };
}
const silent = ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CURRENTUSER", `/DIR=${install}`];

const unrelated = net.createServer((socket) => {
  unrelatedCalls++;
  socket.destroy();
});
let unrelatedCalls = 0;
let holdsPreferred = true;
await new Promise((resolve) => {
  unrelated.once("error", () => {
    holdsPreferred = false;
    resolve();
  });
  unrelated.listen(47821, "127.0.0.1", resolve);
});

const browser = await chromium.launch();
let context = await browser.newContext();
const external = [];
async function newPage() {
  await context.route(/.*/, (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || ["data:", "blob:"].includes(url.protocol)) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  return context.newPage();
}
async function readWord(address) {
  const page = await newPage();
  await page.goto(address);
  await page.goto(new URL("/settings", address).href);
  const text = await page.getByText("Last saved word:").innerText();
  await page.close();
  return text;
}
async function freshBrowser() {
  await context.close();
  context = await browser.newContext();
}

let failed = false;
let current;
try {
  await step("DESK-01", "installs for this user without a prompt", async () => {
    must((await run(setup, silent)) === 0, "Setup failed");
    must(fs.existsSync(launcherFile), "The launcher is missing");
    must(
      fs.readFileSync(path.join(unrelatedFolder, "keep.txt"), "utf8") === "keep",
      "Setup removed a folder it does not own",
    );
    must(!fs.existsSync(data), "Setup must not create a library");
    const [release] = fs.readdirSync(path.join(install, "versions"));
    for (const file of ["THIRD-PARTY-NOTICES.txt", `versions/${release}/app/words/LICENSE.txt`]) {
      const terms = fs.readFileSync(path.join(install, file), "utf8");
      must(terms.includes("Princeton University"), `${file} lacks the WordNet terms`);
    }
  });
  await step("DESK-02", "starts one verified server and leaves a busy port alone", async () => {
    current = await launch();
    must(!holdsPreferred || current.port !== "47821", "Opened a port owned by another program");
    const names = owned()
      .map((item) => item.name)
      .sort();
    must(names.join() === "Essaynauts.exe,node.exe", `Unexpected processes: ${names}`);
  });
  await step("DESK-01", "shows the welcome tour and saves a word offline", async () => {
    const page = await newPage();
    await page.goto(current.address);
    // The first button does nothing until the page's script is running, so press it until the page turns.
    const second = page.getByText("Welcome, page 2 of 4");
    for (let press = 0; press < 20 && !(await second.isVisible()); press++) {
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await second.waitFor({ timeout: 1000 }).catch(() => {});
    }
    for (const name of ["Next", "Next", "Finish"])
      await page.getByRole("button", { name, exact: true }).click();
    must(
      (await page.locator(".profile-label").count()) === 0,
      "The installed library shows a development label",
    );
    await page.goto(new URL("/settings", current.address).href);
    await page.getByRole("radio", { name: /Day/ }).click();
    await page.getByLabel("Word to save").fill("harbor");
    await page.getByRole("button", { name: "Save the word" }).click();
    await page.getByText("Last saved word: harbor").waitFor();
    await page.close();
    observe();
  });
  await step(
    "DESK-01",
    "the reader journey, worlds and recovery checks pass on the installed files",
    async () => {
      const program = path.join(install, "versions", runningVersion());
      const specs = ["journey", "worlds", "recovery"].map((name) => `tests/browser/${name}.spec.ts`);
      // These start the installed server over their own temporary libraries, beside the one that is running.
      const checks = spawn(
        process.execPath,
        [
          "node_modules/@playwright/test/cli.js",
          "test",
          "--project=chromium",
          "--workers=2",
          "--reporter=line",
          ...specs,
        ],
        {
          env: {
            ...process.env,
            ESSAYNAUTS_TEST_APP: path.join(program, "app"),
            ESSAYNAUTS_TEST_RUNTIME: path.join(program, "runtime", "node.exe"),
          },
        },
      );
      let output = "";
      for (const stream of [checks.stdout, checks.stderr]) stream.on("data", (chunk) => (output += chunk));
      const code = await new Promise((resolve) => checks.once("exit", resolve));
      must(code === 0, output.slice(-3000));
    },
  );
  await step("DESK-02", "a second start after every tab closed reuses the running server", async () => {
    const before = owned()
      .map((item) => item.id)
      .sort()
      .join();
    const again = await launch();
    await until(() => again.child.exitCode !== null, "the second launcher to leave");
    must(again.port === current.port, "A second server started");
    must(
      owned()
        .map((item) => item.id)
        .sort()
        .join() === before,
      "Process set changed",
    );
    must((await readWord(again.address)).includes("harbor"), "The word is missing");
  });
  await step("LOCAL-03", "runs beside a checkout profile in the same browser", async () => {
    const key = randomBytes(32).toString("hex");
    const port = 3299;
    const other = spawn(process.execPath, [path.resolve("dist/app/start.cjs")], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        HOSTNAME: "127.0.0.1",
        PORT: String(port),
        ESSAYNAUTS_PROFILE: "test",
        ESSAYNAUTS_TEST_ROOT: path.join(root, "checkout"),
        ESSAYNAUTS_CONTROL_SECRET: key,
      },
      stdio: "ignore",
    });
    try {
      const client = controlClient(key, port);
      await waitReady(client, () => other.exitCode === null);
      const page = await newPage();
      await page.goto(`http://127.0.0.1:${port}/open?ticket=${client.ticket()}&next=/settings`);
      await page.getByText("Nothing saved yet.").waitFor();
      must(
        (await page.locator("html").getAttribute("data-theme")) === "night",
        "Settings leaked between profiles",
      );
      await page.goto(`http://127.0.0.1:${current.port}/settings`);
      await page.getByText("Last saved word: harbor").waitFor();
      await page.close();
    } finally {
      other.kill();
    }
  });
  await step("DESK-02", "ending the launcher also ends its server, and confirmed work remains", async () => {
    current.child.kill();
    await until(() => owned().length === 0, "the server to end with its launcher");
    await freshBrowser();
    current = await launch();
    must((await readWord(current.address)).includes("harbor"), "The word is missing");
  });
  await step("DESK-02", "a stopped server is reported and never called a save", async () => {
    const before = lines().length;
    process.kill(owned().find((item) => item.name === "node.exe").id);
    const line = await until(() => lines()[before], "a message");
    must(/stopped unexpectedly/.test(line), line);
    await until(() => owned().length === 0, "the launcher to leave");
    current = await launch();
    must((await readWord(current.address)).includes("harbor"), "The word is missing");
  });
  await step("DESK-02", "quits cleanly on request", async () => {
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
    await until(() => owned().length === 0, "every process to leave");
    must(!fs.existsSync(path.join(data, "library.sqlite-wal")), "The library was not closed cleanly");
  });
  await step("DESK-02", "opening again while it closes starts a new copy", async () => {
    current = await launch();
    const before = lines().length;
    const quitting = run(launcherFile, ["--quit"]);
    await sleep(60);
    await run(launcherFile, []);
    await quitting;
    const line = await until(() => lines()[before], "a page after closing");
    must(line.startsWith("browser"), line);
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
  });
  await step("DESK-01", "upgrades while the tray is running", async () => {
    current = await launch();
    must((await run(newer, silent)) === 0, "The upgrade failed");
    must(owned().length === 0, "The earlier version is still running");
    current = await launch();
    must(runningVersion() === newVersion, "The new version did not start");
    must((await readWord(current.address)).includes("harbor"), "The word is missing");
  });
  await step("DESK-01", "recovers after an upgrade is interrupted", async () => {
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
    const hash = () =>
      createHash("sha256")
        .update(fs.readFileSync(path.join(data, "library.sqlite")))
        .digest("hex");
    const before = hash();
    const incoming = path.join(install, "versions", "9.9.9", "app");
    const upgrade = spawn(interrupting, silent, { env, stdio: "ignore" });
    await until(() => fs.existsSync(incoming), "the upgrade to begin copying files", 60_000);
    // Setup runs its work in a child process. Stop only that family.
    execFileSync("taskkill.exe", ["/PID", String(upgrade.pid), "/T", "/F"], { stdio: "ignore" });
    await sleep(500);
    must(hash() === before, "The library changed");
    current = await launch();
    must(runningVersion() === newVersion, "The earlier version did not start again");
    must((await readWord(current.address)).includes("harbor"), "The word is missing");
    must((await run(interrupting, silent)) === 0, "The repeated upgrade failed");
    current = await launch();
    must(runningVersion() === "9.9.9", "The repeated upgrade did not take effect");
    must((await readWord(current.address)).includes("harbor"), "The word is missing");
    must(fs.readdirSync(path.join(install, "versions")).join() === "9.9.9", "Old program files remain");
    observe();
  });
  await step("DESK-01", "installs the version used before and opens the same library", async () => {
    must((await run(setup, silent)) === 0, "The earlier version did not install");
    current = await launch();
    must(runningVersion() !== "9.9.9", "The newer version is still in use");
    must((await readWord(current.address)).includes("harbor"), "The word is missing");
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
  });
  await step("DESK-01", "uninstalls the program and keeps the library", async () => {
    must(
      (await run(path.join(install, "unins000.exe"), ["/VERYSILENT", "/SUPPRESSMSGBOXES"])) === 0,
      "Uninstall failed",
    );
    await until(() => !fs.existsSync(launcherFile), "the program files to go");
    must(fs.existsSync(path.join(data, "library.sqlite")), "The library is gone");
  });
  await step("DESK-01", "loads only its own code", async () => {
    must(!fs.existsSync(planted), "The server loaded a module from outside its folder");
  });
  await step("O-04", "stays on this device", async () => {
    must(external.length === 0, `The page asked for ${external}`);
    must(unrelatedCalls === 0, "The launcher contacted another program's port");
    const away = [...connections].filter(
      (row) =>
        !row
          .split(" ")
          .slice(0, 2)
          .every((a) => ["127.0.0.1", "0.0.0.0", "::"].includes(a)),
    );
    must(connections.size > 0 && away.length === 0, `Connections outside loopback: ${away}`);
  });
} catch {
  failed = true;
} finally {
  for (const item of owned()) process.kill(item.id);
  await browser.close();
  unrelated.close();
  const describe = (file) => ({
    file: path.basename(file),
    sha256: createHash("sha256").update(fs.readFileSync(file)).digest("hex"),
  });
  const report = {
    at: new Date().toISOString(),
    packages: [setup, newer, interrupting].map(describe),
    windows: `${os.version()} ${os.release()}`,
    browser: `Chromium ${browser.version()}`,
    note: "A development computer, not a clean Windows system.",
    busyPreferredPort: holdsPreferred,
    connections: [...connections],
    results,
  };
  fs.mkdirSync("dist", { recursive: true });
  fs.writeFileSync("dist/installed-verification.json", JSON.stringify(report, null, 2) + "\n");
  if (failed && fs.existsSync(path.join(install, "unins000.exe"))) {
    await run(path.join(install, "unins000.exe"), ["/VERYSILENT", "/SUPPRESSMSGBOXES"]);
  }
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 10 });
}
console.log(failed ? "Installed verification failed." : `All ${results.length} installed checks passed.`);
process.exitCode = failed ? 1 : 0;
