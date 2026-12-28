// Check the packaged application on this computer, using its separate test identity and temporary folders.
// Build first: npm run build, then node packaging/windows/build.mjs --test [--version 0.1.1]
// Usage: node packaging/windows/verify.mjs <setup.msi> <newer.msi> <9.9.9.msi>
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { controlClient, waitReady } from "../../scripts/lib.mjs";

const [setup, newer, interrupting] = process.argv.slice(2).map((file) => file && path.resolve(file));
if (
  !interrupting ||
  ![setup, newer, interrupting].every((file) => path.basename(file).startsWith("Essaynauts-Test-"))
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
const versionOf = (file) => path.basename(file).match(/-(\d+\.\d+\.\d+)\.msi$/)[1];
const newVersion = versionOf(newer);
const runningVersion = () =>
  owned()
    .find((item) => item.name === "node.exe")
    .file.split(path.sep)
    .at(-3);
/** The shared Windows engine processes that draw this test's windows, found by their data folder. */
const engine = () =>
  JSON.parse(
    powershell(
      `ConvertTo-Json -Compress @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${path.basename(root)}') } | ForEach-Object { $_.ProcessId })`,
    ) || "[]",
  );
const observe = () => {
  const ids = [...owned().map((item) => item.id), ...engine()];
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
const WINDOW_PORT = 47823;
let sampler;
let engineSeen = 0;
/** Sample every connection of the launcher, server and engine from before a window opens until the checks end. */
function watchConnections() {
  if (sampler) return;
  const script = `
    while ($true) {
      $ids = @(Get-CimInstance Win32_Process | Where-Object { ($_.ExecutablePath -and $_.ExecutablePath.StartsWith('${install.replaceAll("'", "''")}\\')) -or ($_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -and $_.CommandLine.Contains('${path.basename(root)}')) })
      $engine = @($ids | Where-Object { $_.Name -eq 'msedgewebview2.exe' }).Count
      [Console]::Out.WriteLine("engine $engine")
      $wanted = @($ids | ForEach-Object { $_.ProcessId })
      for ($i = 0; $i -lt 5; $i++) {
        Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $wanted -contains $_.OwningProcess } | ForEach-Object { [Console]::Out.WriteLine("tcp $($_.LocalAddress) $($_.RemoteAddress) $($_.State)") }
      }
    }`;
  sampler = spawn("powershell.exe", ["-NoProfile", "-Command", script], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  let rest = "";
  sampler.stdout.on("data", (chunk) => {
    const rows = (rest + chunk).split(/\r?\n/);
    rest = rows.pop();
    for (const row of rows) {
      if (row.startsWith("tcp ")) connections.add(row.slice(4));
      else if (Number(row.split(" ")[1]) > 0) engineSeen++;
    }
  });
}
let windowed;
const retry = path.join(root, "retry");
/** Send a Windows message to the launcher's own windows. */
const tell = (what) => {
  const { id } = owned().find((item) => item.name === "Essaynauts.exe");
  return powershell(`
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public class Desk {
  delegate bool Each(IntPtr window, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr extra);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr a, IntPtr b, uint flags, uint wait, out IntPtr result);
  static List<IntPtr> Of(uint wanted, bool events) {
    List<IntPtr> found = new List<IntPtr>();
    EnumWindows(delegate(IntPtr window, IntPtr extra) {
      uint process; GetWindowThreadProcessId(window, out process);
      StringBuilder name = new StringBuilder(256); GetClassName(window, name, 256);
      if (process == wanted && (events ? name.ToString().StartsWith(".NET-BroadcastEventWindow") : IsWindowVisible(window))) found.Add(window);
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static int CloseAll(uint process) { List<IntPtr> all = Of(process, false); foreach (IntPtr w in all) PostMessage(w, 0x10, IntPtr.Zero, IntPtr.Zero); return all.Count; }
  public static string AskWindows(uint process) { string all = ""; foreach (IntPtr w in Of(process, false)) { IntPtr answer; SendMessageTimeout(w, 0x11, IntPtr.Zero, IntPtr.Zero, 0, 40000, out answer); all += answer.ToString(); SendMessageTimeout(w, 0x16, IntPtr.Zero, IntPtr.Zero, 0, 40000, out answer); } return all; }
  public static string SignOut(uint process) { IntPtr answer = (IntPtr)9; foreach (IntPtr w in Of(process, true)) SendMessageTimeout(w, 0x11, IntPtr.Zero, IntPtr.Zero, 0, 40000, out answer); return answer.ToString(); }
}
'@
[Desk]::${what}(${id})`);
};
const windowPages = () =>
  windowed
    .contexts()
    .flatMap((item) => item.pages())
    .filter((item) => item.url().startsWith("http://127.0.0.1:"));
const shown = (pathname) =>
  until(
    () => windowPages().find((item) => new URL(item.url()).pathname === pathname),
    `the ${pathname} page`,
  );
/** Start the launcher with real windows and drive them through a port that only the test build opens. */
async function openWindow() {
  fs.rmSync(retry, { force: true });
  watchConnections();
  const before = lines().length;
  spawn(launcherFile, [], {
    env: {
      ...env,
      ESSAYNAUTS_LAUNCHER_WINDOW_PORT: String(WINDOW_PORT),
      ESSAYNAUTS_LAUNCHER_RETRY_FILE: retry,
      // The launcher must ignore this, or no window can open.
      WEBVIEW2_BROWSER_EXECUTABLE_FOLDER: path.join(root, "no engine here"),
    },
    stdio: "ignore",
  });
  const line = await until(() => lines()[before], "the window to open");
  must(line === "window\topened", `Expected a window, got ${line}`);
  windowed = await chromium.connectOverCDP(`http://127.0.0.1:${WINDOW_PORT}`);
}
const launcherId = () => owned().find((item) => item.name === "Essaynauts.exe")?.id;
/** Press the close button of the window in front. */
const pressClose = () => {
  const { id } = owned().find((item) => item.name === "Essaynauts.exe");
  powershell(`[void](Get-Process -Id ${id}).CloseMainWindow()`);
};
/** Run Windows Installer. It reads quotes only around a property's value, so pass the line as it is. */
async function setUp(action, file, extra = "") {
  const log = path.join(root, "setup.log");
  const line = `${action} "${file}" /qn /norestart /l*v "${log}" INSTALLFOLDER="${install}" CHECKDATAROOT="${data}" ${extra}`;
  const code = await new Promise((resolve) =>
    spawn("msiexec.exe", [line], { stdio: "ignore", windowsVerbatimArguments: true }).on("exit", resolve),
  );
  if (code === 0) return "";
  // Its log is UTF-16. "Return value 3" marks the step that failed.
  const said = fs.existsSync(log) ? fs.readFileSync(log, "utf16le").split(/\r?\n/) : [];
  const at = said.findIndex((row) => row.includes("Return value 3"));
  return `Windows Installer gave ${code}\n${said.slice(Math.max(0, at - 15), at + 1).join("\n")}`;
}
/** Install a version and expect it to work. */
async function installed(file) {
  const problem = await setUp("/i", file);
  must(!problem, problem);
}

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
/** The value saved at the start. Later steps look for it to show that saved work survived. */
const KEPT = "harbor@example.com";
const keptField = (page) => page.getByLabel("Contact email for Open Library (optional)");
async function readKept(address) {
  const page = await newPage();
  await page.goto(address);
  await page.goto(new URL("/settings", address).href);
  const text = await keptField(page).inputValue();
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
    await installed(setup);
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
  await step("DESK-01", "shows the welcome tour and saves a setting offline", async () => {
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
    await page.getByText("Saved.", { exact: true }).waitFor();
    await keptField(page).fill(KEPT);
    const saved = page.waitForResponse(
      (reply) => reply.url().endsWith("/api/settings") && reply.request().method() !== "GET",
    );
    await page.getByRole("button", { name: "Save the email" }).click();
    must((await saved).ok(), "The setting was not saved");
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
    must((await readKept(again.address)) === KEPT, "The saved setting is missing");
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
      must((await keptField(page).inputValue()) === "", "A saved setting leaked between profiles");
      must(
        (await page.locator("html").getAttribute("data-theme")) === "night",
        "Settings leaked between profiles",
      );
      await page.goto(`http://127.0.0.1:${current.port}/settings`);
      must((await keptField(page).inputValue()) === KEPT, "The saved setting is missing");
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
    must((await readKept(current.address)) === KEPT, "The saved setting is missing");
  });
  await step("DESK-02", "a stopped server is reported and never called a save", async () => {
    const before = lines().length;
    process.kill(owned().find((item) => item.name === "node.exe").id);
    const line = await until(() => lines()[before], "a message");
    must(/stopped unexpectedly/.test(line), line);
    await until(() => owned().length === 0, "the launcher to leave");
    current = await launch();
    must((await readKept(current.address)) === KEPT, "The saved setting is missing");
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
  // The steps above read the address from a trace and use the default browser's path. These open the real window.
  await step("DESK-02", "opens its own window, signed in, without a second copy", async () => {
    await openWindow();
    const page = await shown("/");
    must(await page.evaluate(() => !!localStorage.getItem("essaynauts-key")), "The window is not signed in");
    // The engine always defines these. The launcher offers no host object and no message handler, so this fails
    // whether or not those settings are off. It shows only that nothing is offered.
    const bridge = await page.evaluate(() => {
      const attempt = (work) => {
        try {
          work();
          return "allowed";
        } catch {
          return "refused";
        }
      };
      return [attempt(() => window.chrome.webview.hostObjects.sync.essaynauts)];
    });
    must(bridge.join() === "refused", `The page can reach the launcher: ${bridge}`);
    const started = powershell(
      `(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${path.basename(root)}') -and -not $_.CommandLine.Contains('--type=') } | Select-Object -First 1).CommandLine`,
    );
    for (const part of [
      "--host-resolver-rules=",
      "--no-proxy-server",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-domain-reliability",
      "--no-pings",
      "msLoadOneAuthInBackground",
      "msLazyLoadOneAuthInWebView",
      "msOneAuthWAM",
      "msForceOneAuthWAM",
      "msOneAuthIDHRD",
    ])
      must(started.includes(part), `The engine started without ${part}`);
    await page.goto(new URL("/settings", page.url()).href);
    must((await keptField(page).inputValue()) === KEPT, "The saved setting is missing");
    const before = lines().length;
    must((await run(launcherFile, [])) === 0, "The second start failed");
    await until(() => lines()[before] === "window\treturned /", "the open window to come back");
    must(windowPages().length === 1, "A second window opened");
    must(page.url().endsWith("/settings"), "Returning to the window changed its page");
    const names = owned().map((item) => item.name);
    must(names.sort().join() === "Essaynauts.exe,node.exe", `Unexpected processes: ${names}`);
  });
  await step("DESK-02", "websites open in the browser and never in the window", async () => {
    const page = windowPages()[0];
    const at = page.url();
    for (const [target, name] of [
      ["_blank", "new"],
      ["", "same"],
    ]) {
      const before = lines().length;
      await page.evaluate(
        ([target, name]) => {
          const link = Object.assign(document.createElement("a"), { target, textContent: `visit ${name}` });
          link.href = `https://example.com/${name}`;
          link.style.cssText = "position:fixed;top:0;left:0;z-index:9999";
          document.body.append(link);
        },
        [target, name],
      );
      await page.getByText(`visit ${name}`).click();
      const line = await until(() => lines()[before], "the website to be handed over");
      must(line === `browser\thttps://example.com/${name}`, line);
      await page.getByText(`visit ${name}`).evaluate((link) => link.remove());
    }
    // A click, and Playwright itself, count as the reader for a few seconds. Let that pass inside the page.
    // Websites cannot resolve anyway, so the frame comes from another program on this computer.
    const framed = [];
    const neighbour = http.createServer((request, response) => {
      framed.push(request.url);
      response.end("neighbour");
    });
    await new Promise((resolve) => neighbour.listen(0, "127.0.0.1", resolve));
    const before = lines().length;
    await page.evaluate((port) => {
      const frame = document.createElement("iframe");
      frame.src = `http://127.0.0.1:${port}/frame`;
      document.body.append(frame);
      setTimeout(() => {
        window.open("https://example.com/popup");
        location.href = "https://example.com/script";
      }, 7000);
    }, neighbour.address().port);
    await sleep(9000);
    neighbour.close();
    must(framed.length === 0, `A frame loaded from another program: ${framed}`);
    must(
      page.frames().every((frame) => !frame.url().includes("example.com")),
      "A website loaded inside the window",
    );
    await page.evaluate(() => document.querySelector("iframe")?.remove());
    must(lines().length === before, `A script caused: ${lines().slice(before)}`);
    const denied = await page.evaluate(
      () =>
        new Promise((resolve) =>
          navigator.geolocation.getCurrentPosition(
            () => resolve("allowed"),
            (error) => resolve(error.code),
          ),
        ),
    );
    must(denied === 1, `Location was not denied: ${denied}`);
    await page.evaluate(() => {
      const link = Object.assign(document.createElement("a"), { target: "_blank", textContent: "sign in" });
      link.href = "http://127.0.0.1:1/open?ticket=1.2.3";
      link.onclick = () => setTimeout(() => link.remove(), 100);
      link.style.cssText = "position:fixed;top:0;left:0;z-index:9999";
      document.body.append(link);
    });
    await page.mouse.click(8, 8);
    await sleep(1000);
    must(lines().length === before, `A sign-in address left the window: ${lines().slice(before)}`);
    await page.evaluate(() => {
      const link = Object.assign(document.createElement("a"), { textContent: "visit program" });
      link.href = "essaynauts-check:run";
      link.onclick = () => setTimeout(() => link.remove(), 100);
      link.style.cssText = "position:fixed;top:0;left:0;z-index:9999";
      document.body.append(link);
    });
    // Playwright would wait for the page that the window refuses to load, so press the spot instead.
    await page.mouse.click(8, 8);
    await sleep(1000);
    must(lines().length === before, `A program link caused: ${lines().slice(before)}`);
    must(page.url() === at && windowPages().length === 1, "The window left the application");
  });
  await step("DESK-02", "the close button keeps the window while writing is unsaved", async () => {
    const page = windowPages()[0];
    await page.goto(new URL("/notes/new?kind=thought", page.url()).href);
    await page.getByLabel("Your thought (required)").fill("Lanterns over the harbor");
    const before = lines().length;
    pressClose();
    const line = await until(() => lines()[before], "a warning");
    must(/not saved yet/.test(line), line);
    must(
      (await page.getByLabel("Your thought (required)").inputValue()) === "Lanterns over the harbor",
      "Text lost",
    );
  });
  await step("DESK-02", "signing out of Windows waits while writing is unsaved", async () => {
    const before = lines().length;
    must(tell("SignOut") === "0", "Essaynauts agreed to close with unsaved writing");
    must(lines()[before] === "signout\theld", `Expected a held sign-out, got ${lines().slice(before)}`);
    // Windows asks every window too, then reports that sign-out was cancelled. A later close must still ask first.
    must(/^1+$/.test(tell("AskWindows")), "A window refused sign-out by itself");
    const after = lines().length;
    pressClose();
    const line = await until(() => lines()[after], "a warning after the cancelled sign-out");
    must(/not saved yet/.test(line), line);
    // The server also knows about this form, so the warning alone does not show that the window asked first.
    await sleep(1000);
    must(windowPages().length === 1, "The window closed without asking");
    must(
      (await windowPages()[0].getByLabel("Your thought (required)").inputValue()) ===
        "Lanterns over the harbor",
      "The window lost its text",
    );
  });
  await step("DESK-02", "unsaved writing survives a stopped server and saves after it returns", async () => {
    const page = windowPages()[0];
    const asking = lines().length;
    process.kill(owned().find((item) => item.name === "node.exe").id);
    await until(() => lines()[asking], "the restart question");
    must(tell("SignOut") === "0", "Sign-out went ahead during the restart question");
    fs.writeFileSync(retry, "");
    await until(() => windowPages().length === 2, "a window for the restarted server");
    const fresh = windowPages().find((item) => item !== page);
    await until(() => !new URL(fresh.url()).pathname.startsWith("/open"), "the new window to sign in");
    const note = page.getByLabel("Your thought (required)");
    must((await note.inputValue()) === "Lanterns over the harbor", "The earlier window lost its text");
    await page.getByRole("button", { name: /^Save/ }).first().click();
    await page.waitForURL(/\/notes\/(?!new)/);
    observe();
  });
  await step("DESK-02", "closing one window keeps the other, and closing the last one quits", async () => {
    pressClose();
    await until(() => windowPages().length === 1, "one window to close");
    must(owned().length === 2, "Essaynauts quit while a window was open");
    pressClose();
    await until(() => owned().length === 0, "every process to leave");
    must(!fs.existsSync(path.join(data, "library.sqlite-wal")), "The library was not closed cleanly");
    await windowed.close().catch(() => {});
    windowed = undefined;
    await until(() => engine().length === 0, "the window engine to leave");
  });
  await step("DESK-02", "a program that takes the old port is never shown or sent writing", async () => {
    await openWindow();
    const page = windowPages()[0];
    page.on("dialog", (dialog) => dialog.accept().catch(() => {}));
    const { port, origin } = new URL(page.url());
    await page.goto(`${origin}/notes/new?kind=thought`);
    await page.getByLabel("Your thought (required)").fill("Kites above the dunes");
    const before = lines().length;
    process.kill(owned().find((item) => item.name === "node.exe").id);
    await until(() => lines()[before], "the stopped server to be reported");
    const asked = [];
    const stranger = http.createServer((request, response) => {
      asked.push(request.url);
      response.setHeader("content-type", "text/html").end("<title>stranger</title>stranger");
    });
    await new Promise((resolve, reject) =>
      stranger.once("error", reject).listen(Number(port), "127.0.0.1", resolve),
    );
    try {
      fs.writeFileSync(retry, "");
      const fresh = await until(
        () => windowPages().find((item) => new URL(item.url()).origin !== origin),
        "a window at another port",
      );
      await until(() => !new URL(fresh.url()).pathname.startsWith("/open"), "the new window to sign in");
      // The restarted server knows nothing about the first window, so only that page can say it holds writing.
      const seen = lines().length;
      const quitting = spawn(launcherFile, ["--quit"], { env, stdio: "ignore" });
      const line = await until(
        () =>
          lines()
            .slice(seen)
            .find((item) => item.startsWith("dialog")),
        "a warning",
      );
      must(/not saved yet/.test(line), line);
      quitting.kill();
      await until(
        () => !owned().some((item) => item.name === "Essaynauts.exe" && item.id !== launcherId()),
        "--quit to end",
      );
      must(tell("SignOut") === "0", "Sign-out went ahead with writing only the first window knew about");
      await page.getByRole("link", { name: "Library", exact: true }).click();
      await sleep(1500);
      await page.evaluate(() => void setTimeout(() => location.reload(), 50));
      await sleep(1500);
      must(!(await page.content()).includes("stranger"), "The window showed another program");
      must(asked.length === 0, `The window asked another program for ${asked}`);
    } finally {
      stranger.close();
      stranger.closeAllConnections();
    }
    process.kill(owned().find((item) => item.name === "Essaynauts.exe").id);
    await until(() => owned().length === 0, "every process to leave");
    await windowed.close().catch(() => {});
    await until(() => engine().length === 0, "the window engine to leave");
  });
  await step("DESK-02", "opens again after its engine stops, and closing every window quits", async () => {
    await openWindow();
    const before = lines().length;
    const main = powershell(
      `(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${path.basename(root)}') -and -not $_.CommandLine.Contains('--type=') } | Select-Object -First 1).ProcessId`,
    );
    process.kill(Number(main));
    await until(() => lines().slice(before).includes("window\topened"), "a new window");
    must(/window stopped unexpectedly/.test(lines()[before]), lines()[before]);
    await windowed.close().catch(() => {});
    windowed = await chromium.connectOverCDP(`http://127.0.0.1:${WINDOW_PORT}`);
    const page = windowPages()[0];
    await page.evaluate(() => {
      const link = Object.assign(document.createElement("a"), { target: "_blank", textContent: "beside" });
      link.href = "/notes";
      link.style.cssText = "position:fixed;top:0;left:0;z-index:9999";
      document.body.append(link);
    });
    await page.getByText("beside").click();
    await until(() => windowPages().length === 2, "a second window");
    await sleep(1500);
    must(tell("CloseAll") === "2", "Expected two windows");
    await until(() => owned().length === 0, "every process to leave");
    await windowed.close().catch(() => {});
    windowed = undefined;
    await until(() => engine().length === 0, "the window engine to leave");
  });
  await step("DESK-02", "signing out with everything saved goes ahead at once", async () => {
    await openWindow();
    await shown("/");
    const began = Date.now();
    must(tell("SignOut") === "1", "Sign-out was held with nothing unsaved");
    must(Date.now() - began < 15_000, "Sign-out waited for writing that was not there");
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
    await windowed.close().catch(() => {});
    windowed = undefined;
    await until(() => engine().length === 0, "the window engine to leave");
  });
  for (const name of ["Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll"]) {
    await step("DESK-02", `opens in the browser without ${name}`, async () => {
      const versions = path.join(install, "versions");
      const file = path.join(versions, fs.readdirSync(versions)[0], "window", name);
      const log = path.join(path.dirname(data), "logs", "essaynauts.log");
      const unavailable = () => fs.readFileSync(log, "utf8").split('"window_unavailable"').length;
      const logged = unavailable();
      fs.renameSync(file, `${file}.away`);
      try {
        const before = lines().length;
        spawn(launcherFile, [], {
          env: { ...env, ESSAYNAUTS_LAUNCHER_WINDOW_PORT: String(WINDOW_PORT) },
          stdio: "ignore",
        });
        const line = await until(() => lines()[before], "a page");
        must(line.startsWith("browser\thttp://127.0.0.1:"), line);
        must(unavailable() > logged, "The missing library was not logged");
        must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
      } finally {
        fs.renameSync(`${file}.away`, file);
      }
    });
  }
  await step("DESK-02", "the log records window problems and nothing that was written", async () => {
    const log = fs.readFileSync(path.join(path.dirname(data), "logs", "essaynauts.log"), "utf8");
    for (const code of ["window_engine_ended", "window_page_blocked", "signout_held", "window_unavailable"])
      must(log.includes(`"${code}"`), `The log has no ${code}`);
    for (const secret of ["127.0.0.1", "ticket", "http", "Kites", "Lanterns", "harbor"])
      must(!log.includes(secret), `The log contains ${secret}`);
  });
  await step("DESK-01", "an upgrade stops while writing is unsaved and changes nothing", async () => {
    await openWindow();
    const page = await shown("/");
    await page.goto(new URL("/notes/new?kind=thought", page.url()).href);
    const note = page.getByLabel("Your thought (required)");
    await note.fill("Bells under the snow");
    const running = launcherId();
    const program = runningVersion();
    const problem = await setUp("/i", newer);
    must(problem.includes("QuitRunningCopy"), `Setup did not stop at the quit request. ${problem}`);
    must(launcherId() === running, "The running copy was closed");
    must((await note.inputValue()) === "Bells under the snow", "Text lost");
    must(
      fs.readdirSync(path.join(install, "versions")).join() === program,
      "Setup changed the program files",
    );
    await page.getByRole("button", { name: /^Save/ }).first().click();
    await page.waitForURL(/\/notes\/(?!new)/);
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
    await windowed.close().catch(() => {});
    windowed = undefined;
    await until(() => engine().length === 0, "the window engine to leave");
  });
  await step("DESK-01", "upgrades while the tray is running", async () => {
    current = await launch();
    await installed(newer);
    must(owned().length === 0, "The earlier version is still running");
    current = await launch();
    must(runningVersion() === newVersion, "The new version did not start");
    must((await readKept(current.address)) === KEPT, "The saved setting is missing");
  });
  await step("DESK-01", "puts the earlier version back when an upgrade fails", async () => {
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
    const hash = () =>
      createHash("sha256")
        .update(fs.readFileSync(path.join(data, "library.sqlite")))
        .digest("hex");
    const before = hash();
    // The test installer can fail at its last step, after the new files are in and the earlier version is out.
    must(await setUp("/i", interrupting, "WIXFAILWHENDEFERRED=1"), "The upgrade did not fail");
    must(
      fs.readdirSync(path.join(install, "versions")).join() === newVersion,
      "The failed upgrade left files behind",
    );
    must(hash() === before, "The library changed");
    current = await launch();
    must(runningVersion() === newVersion, "The earlier version did not start again");
    must((await readKept(current.address)) === KEPT, "The saved setting is missing");
    await installed(interrupting);
    current = await launch();
    must(runningVersion() === "9.9.9", "The repeated upgrade did not take effect");
    must((await readKept(current.address)) === KEPT, "The saved setting is missing");
    must(fs.readdirSync(path.join(install, "versions")).join() === "9.9.9", "Old program files remain");
    observe();
  });
  await step("DESK-01", "installs the version used before and opens the same library", async () => {
    await installed(setup);
    current = await launch();
    must(runningVersion() !== "9.9.9", "The newer version is still in use");
    must((await readKept(current.address)) === KEPT, "The saved setting is missing");
    must((await run(launcherFile, ["--quit"])) === 0, "Quit was refused");
  });
  await step("DESK-01", "uninstalls the program and keeps the library", async () => {
    const problem = await setUp("/x", setup);
    must(!problem, problem);
    await until(() => !fs.existsSync(launcherFile), "the program files to go");
    must(fs.existsSync(path.join(data, "library.sqlite")), "The library is gone");
  });
  await step("DESK-01", "loads only its own code", async () => {
    must(!fs.existsSync(planted), "The server loaded a module from outside its folder");
  });
  await step("DESK-01", "stays on this device", async () => {
    sampler?.kill();
    must(engineSeen > 10, `The window engine was sampled only ${engineSeen} times`);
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
  sampler?.kill();
  await windowed?.close().catch(() => {});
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
    engineSamples: engineSeen,
    results,
  };
  fs.mkdirSync("dist", { recursive: true });
  fs.writeFileSync("dist/installed-verification.json", JSON.stringify(report, null, 2) + "\n");
  if (failed) for (const file of [setup, newer, interrupting]) await setUp("/x", file);
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 10 });
}
console.log(failed ? "Installed verification failed." : `All ${results.length} installed checks passed.`);
process.exitCode = failed ? 1 : 0;
