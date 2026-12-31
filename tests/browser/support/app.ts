import { type BrowserContext, expect, type Locator, type Page, test as base } from "@playwright/test";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { controlClient, waitReady } from "../../../scripts/lib.mjs";

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

/** The files to check: this checkout's build, or the ones an installer left behind. */
const APP = path.resolve(process.env.ESSAYNAUTS_TEST_APP ?? "dist/app");
const RUNTIME = process.env.ESSAYNAUTS_TEST_RUNTIME ?? process.execPath;

interface ServerOptions {
  /** A stand-in for Open Library on 127.0.0.1. Without it, book search is off for the test profile. */
  lookupUrl?: string;
  /** Where search finds its files, made inside the server's own folder. */
  search?: (folder: string) => string;
}

/** One production server over its own disposable library. */
export class TestServer {
  constructor(private readonly options: ServerOptions = {}) {}

  readonly root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "essaynauts-browser-"));
  readonly secret = randomBytes(32).toString("hex");
  port = 0;
  output = "";
  private child: ChildProcess | null = null;

  get url() {
    return `http://127.0.0.1:${this.port}`;
  }
  private get client() {
    return controlClient(this.secret, this.port);
  }

  async start() {
    this.port ||= await freePort();
    const child = spawn(RUNTIME, [path.join(APP, "start.cjs")], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        HOSTNAME: "127.0.0.1",
        PORT: String(this.port),
        ESSAYNAUTS_PROFILE: "test",
        ESSAYNAUTS_TEST_ROOT: this.root,
        ESSAYNAUTS_CONTROL_SECRET: this.secret,
        ...(this.options.lookupUrl ? { ESSAYNAUTS_TEST_LOOKUP_URL: this.options.lookupUrl } : {}),
        ...(this.options.search
          ? { ESSAYNAUTS_SEARCH: this.options.search(path.join(this.root, "search-files")) }
          : {}),
      },
    });
    this.child = child;
    child.stdout.on("data", (chunk) => (this.output += chunk));
    child.stderr.on("data", (chunk) => (this.output += chunk));
    return waitReady(this.client, () => child.exitCode === null);
  }

  /** Add the synthetic book and Quote. Call this while the server is stopped. */
  seed() {
    const tsx = path.resolve("node_modules/tsx/dist/cli.mjs");
    const run = spawnSync(
      process.execPath,
      [tsx, "--conditions=react-server", "scripts/library.ts", "seed", "test"],
      {
        env: { ...process.env, ESSAYNAUTS_TEST_ROOT: this.root, ESSAYNAUTS_INSTALLED: "" },
        encoding: "utf8",
      },
    );
    if (run.status !== 0) throw new Error(run.stderr);
  }

  /** End the process without its shutdown path. */
  async kill() {
    const child = this.child;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const ended = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGKILL");
    await ended;
  }

  async stop() {
    const child = this.child!;
    const ended = new Promise((resolve) => child.once("exit", resolve));
    const reply = await this.client.call("stop");
    if (reply.status === 200) await ended;
    return reply;
  }

  control = (action: string, query = "") => this.client.call(action, query);
  fault = (kind: "abort" | "hold" | "clear") => this.client.call("fault", `?kind=${kind}`);

  async open(page: Page, next = "/") {
    await page.goto(`${this.url}/open?ticket=${this.client.ticket()}&next=${next}`);
  }

  async dispose() {
    await this.kill();
    fs.rmSync(this.root, { recursive: true, force: true, maxRetries: 10 });
  }
}

/** Record and refuse every request that leaves this device. Some tests run a second server beside the first. */
export async function denyNetwork(context: BrowserContext, server: TestServer): Promise<string[]> {
  const external: string[] = [];
  await context.route(/.*/, (route) => {
    const url = route.request().url();
    if (new URL(url).hostname === new URL(server.url).hostname || /^(data|blob):/.test(url))
      return route.continue();
    external.push(url);
    return route.abort();
  });
  return external;
}

interface Fixtures {
  server: TestServer;
  external: string[];
}

/** Start a server for one test and remove its library afterwards. */
export async function serve(provide: (server: TestServer) => Promise<void>, options: ServerOptions = {}) {
  const server = new TestServer(options);
  try {
    await server.start();
    await provide(server);
  } finally {
    await server.dispose();
  }
}

/**
 * The server sends a page before React runs in it. What is typed or pressed in between shows but does nothing, and a slow
 * computer makes that moment long. Wait until React holds every control.
 */
async function waitUntilLive(page: Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll("main :is(input, textarea, select, button)")].every((control) =>
      Object.keys(control).some((key) => key.startsWith("__reactProps")),
    ),
  );
}

export const test = base.extend<Fixtures>({
  page: async ({ page }, provide) => {
    const [goto, reload] = [page.goto.bind(page), page.reload.bind(page)];
    page.goto = async (...where) => {
      const reply = await goto(...where);
      await waitUntilLive(page);
      return reply;
    };
    page.reload = async (...how) => {
      const reply = await reload(...how);
      await waitUntilLive(page);
      return reply;
    };
    await provide(page);
  },
  server: async ({}, provide) => serve(provide),
  // Runs for every test, so no feature can start calling out unnoticed.
  external: [
    async ({ context, server }, provide) => {
      const external = await denyNetwork(context, server);
      await provide(external);
      expect(external, "requests that left this device").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Change settings as the open tab would, with both halves of its session. */
export async function changeSettings(server: TestServer, page: Page, data: Record<string, unknown>) {
  await page.waitForURL((url) => url.pathname !== "/open");
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.patch(`${server.url}/api/settings`, {
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status()).toBe(200);
}

/** Skip the tour when a test is about something else. */
export async function openReady(server: TestServer, page: Page, next = "/") {
  await server.open(page);
  await changeSettings(server, page, { welcomed: true });
  await page.goto(server.url + next);
}

/** Enter a reading date, such as 2026, 2026-02 or 2026-02-18. */
export async function setDate(on: Page | Locator, name: string, date: string) {
  const [year, month = "", day = ""] = date.split("-");
  const group = on.getByRole("group", { name, exact: true });
  await group.getByLabel("Year").fill(year!);
  await group.getByLabel("Month").selectOption(month);
  if (month) await group.getByLabel("Day").selectOption(day);
}

const sortGroup = (page: Page) => page.getByRole("group", { name: "Sort", exact: true });
/** The button that names the order of a list, and opens the others. */
export const sortMenu = (page: Page) => sortGroup(page).getByRole("button", { name: /^Sort: / });
/** The button that turns the order around, named by the order now, such as "A to Z". */
export const sortOrder = (page: Page) => sortGroup(page).getByRole("button", { name: /Reverse the order$/ });

/** Choose what a list is sorted by. */
export async function sortBy(page: Page, name: string) {
  await sortMenu(page).click();
  await sortGroup(page).getByRole("menuitemradio", { name, exact: true }).click();
  await expect(sortMenu(page)).toHaveAccessibleName(`Sort: ${name}`);
}

/** Show the fields under More details, however the form was left. */
export const openMore = (form: Locator) =>
  // Focus stays where the form put it.
  form.locator("details.add-more").evaluate((more) => void ((more as HTMLDetailsElement).open = true));

/** A picture the reader brings opens the crop popup. Leave it as it came. */
export async function leaveCrop(page: Page) {
  const popup = page.getByRole("dialog", { name: "Crop the cover" });
  await popup.getByRole("button", { name: "Skip cropping" }).click();
  await expect(popup).toBeHidden();
}

/** The first work brings a planet, and its window waits to be closed. Close it wherever it is in the way. */
export const dismissPlanets = (page: Page) =>
  page.addLocatorHandler(page.getByRole("dialog", { name: "You discovered a planet" }), (found) =>
    found.getByRole("button", { name: "Done" }).click(),
  );
