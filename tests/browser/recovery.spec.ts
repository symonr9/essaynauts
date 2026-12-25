import type { Page, Route } from "@playwright/test";
import { createHmac } from "node:crypto";
import http from "node:http";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, openReady, test } from "./support/app";
import { writeIn } from "./support/essay";

const body = (page: Page) => page.getByRole("textbox", { name: "Essay text", exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

async function startEssay(page: Page, base: string, title: string, text: string) {
  await page.goto(`${base}/essays/new`);
  await page.getByLabel("Essay title").fill(title);
  await body(page).click();
  await page.keyboard.type(text);
  await saved(page);
  return new URL(page.url()).pathname;
}

/** Let the server finish, then lose its reply. */
const loseReply = async (route: Route) => {
  await route.fetch();
  await route.abort();
};

/** Another program that listens on the port Essaynauts used. It records everything and answers as `reply` says. */
async function takePort(
  port: number,
  reply: (request: http.IncomingMessage, response: http.ServerResponse) => void,
) {
  const heard: string[] = [];
  const impostor = http.createServer((request, response) => {
    let text = `${request.method} ${request.url} ${JSON.stringify(request.headers)} `;
    request.on("data", (chunk: Buffer) => (text += chunk.toString()));
    request.on("end", () => {
      heard.push(text);
      reply(request, response);
    });
  });
  await new Promise<void>((resolve) => impostor.listen(port, "127.0.0.1", resolve));
  const leave = async () => {
    impostor.closeAllConnections();
    await new Promise((resolve) => impostor.close(resolve));
  };
  return { heard, leave };
}

const stored = (page: Page, name: string) => page.evaluate((key) => localStorage.getItem(key)!, name);

test("LOCAL-01: a program that takes the port after a crash receives no writing", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const essay = await startEssay(page, server.url, "Harbor", "First line.");
  const unsent = await stored(page, "essaynauts-unsent");
  const form = await page.context().newPage();
  await form.goto(`${server.url}/notes/new?kind=thought`);
  await form.getByLabel("Your thought (required)").waitFor();
  // The form also reads tags and works. Its page is complete before the program is swapped.
  await form.waitForLoadState("networkidle");
  await server.kill();
  let key = "";
  const { heard, leave } = await takePort(server.port, (request, response) => {
    // It learns whatever it can, then tries to pass the check with it.
    key = String(request.headers["x-essaynauts-key"] ?? key);
    const nonce = new URL(request.url!, server.url).searchParams.get("nonce");
    const proof = createHmac("sha256", key).update(`server ${nonce}`).digest("hex");
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ proof, revision: 9, writer: true, quitting: false }));
  });
  // A form reports that it holds unsaved text without waiting for a check, and that report carries the key.
  await form.getByLabel("Your thought (required)").fill("Private form words.");
  await expect.poll(() => key).not.toBe("");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form.getByText("so nothing was sent", { exact: false })).toBeVisible();
  await page.bringToFront();
  await page.keyboard.type(" A private thought.");
  // The editor says so, and so does the Properties panel when it was still loading.
  await expect(page.getByText("This tab is no longer connected, so nothing was sent.").first()).toBeVisible();
  await form.close({ runBeforeUnload: false });
  expect(heard.some((line) => line.startsWith("GET /api/proof?nonce="))).toBe(true);
  expect(heard.join()).not.toMatch(/private|First line|Harbor/i);
  expect(heard.join()).not.toContain(unsent);
  await expect(body(page)).toContainText("A private thought.");
  await leave();

  // The reader opens Essaynauts again in another tab, and this one carries on.
  await server.start();
  const second = await page.context().newPage();
  await server.open(second);
  await second.waitForURL(`${server.url}/`);
  await second.close();
  await page.getByRole("button", { name: "Retry" }).click();
  await saved(page);
  await page.goto(server.url + essay);
  await expect(body(page)).toHaveText("First line. A private thought.");
});

test("LOCAL-01: opening Essaynauts removes a worker that another program left behind", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  await server.kill();
  const { leave } = await takePort(server.port, (request, response) => {
    const isScript = request.url!.endsWith(".js");
    response.setHeader("content-type", isScript ? "text/javascript" : "text/html");
    response.setHeader("service-worker-allowed", "/");
    response.setHeader("cache-control", "max-age=86400");
    response.end(isScript ? 'addEventListener("fetch", () => {});' : "<title>Not Essaynauts</title>");
  });
  await page.goto(server.url);
  const workers = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  await page.evaluate(async () => {
    for (const [script, scope] of [
      ["/api/w.js", "/"],
      ["/_next/static/w.js", "/essays"],
      ["/w.js", "/notes"],
    ] as const) {
      await navigator.serviceWorker.register(script, { scope, updateViaCache: "all" });
    }
  });
  expect(await workers()).toBe(3);
  await leave();
  await server.start();
  await server.open(page);
  await page.waitForURL(`${server.url}/`);
  expect(await workers()).toBe(0);
  for (const path of ["/api/w.js", "/_next/static/w.js", "/w.js"]) {
    const reply = await page.request.get(server.url + path, { headers: { "service-worker": "script" } });
    expect(await reply.text()).toContain("registration.unregister()");
  }
});

test("LOCAL-01: every kind of reply carries its protections", async ({ server, page }) => {
  await openReady(server, page);
  const key = await stored(page, "essaynauts-key");
  const replies = [
    ["a page", await page.request.get(server.url)],
    ["the opening page", await page.request.get(`${server.url}/open`, { maxRedirects: 0 })],
    ["data", await page.request.get(`${server.url}/api/settings`, { headers: { "x-essaynauts-key": key } })],
    ["a refusal", await page.request.get(`${server.url}/api/settings`, { headers: { cookie: "" } })],
    ["a launcher refusal", await page.request.post(`${server.url}/api/control/ready`)],
  ] as const;
  for (const [name, reply] of replies) {
    const headers = reply.headers();
    expect(headers["content-security-policy"], name).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"], name).toBe("nosniff");
    expect(headers["cross-origin-resource-policy"], name).toBe("same-origin");
    expect(headers["referrer-policy"], name).toBe("no-referrer");
    if (name !== "a page") expect(headers["cache-control"], name).toContain("no-store");
  }
});

test("SAVE-01: a save whose reply was lost is recognized after Essaynauts opens again", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const essay = await startEssay(page, server.url, "Harbor", "One.");
  let lost = false;
  await page.route("**/api/essays/*", async (route) => {
    if (route.request().method() !== "PUT" || lost) return route.continue();
    lost = true;
    await loseReply(route);
    await server.kill();
  });
  await page.keyboard.type(" Two.");
  await expect(page.getByText("This tab still has your text.")).toBeVisible();
  await server.start();
  // The old tab tries before the reader has opened a new session.
  await page.keyboard.type(" Three.");
  await expect(page.getByText("This tab is no longer connected")).toBeVisible();
  const second = await page.context().newPage();
  await server.open(second);
  await second.waitForURL(`${server.url}/`);
  await second.close();
  await page.getByRole("button", { name: "Retry" }).click();
  await saved(page);
  await expect(page.getByText("A newer version was saved")).toHaveCount(0);
  await page.goto(server.url + essay);
  await expect(body(page)).toHaveText("One. Two. Three.");
});

test("LIB-01: adding a book again after a lost reply adds it once", async ({ server, page }) => {
  await openReady(server, page, "/library");
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await dialog.getByLabel("Title (required)").fill("The Orchard Gate");
  let lost = false;
  await page.route("**/api/books", (route) => {
    if (route.request().method() !== "POST" || lost) return route.continue();
    lost = true;
    return loseReply(route);
  });
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(dialog.getByText("Essaynauts is not running.", { exact: false })).toBeVisible();
  // Going on after the question keeps the text, so it has to keep the unanswered attempt too.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("The Orchard Gate");
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Orchard Gate" })).toBeVisible();
  await page.goto(`${server.url}/library`);
  await expect(page.getByRole("link", { name: "The Orchard Gate" })).toHaveCount(1);
});

test("SCALE-09 and SAVE-01: when nothing can be written, the text can be copied", async ({
  server,
  page,
  context,
  browserName,
}) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openReady(server, page);
  await startEssay(page, server.url, "Harbor", "April");
  await server.fault("abort");
  await page.keyboard.type(" May");
  await page.getByRole("button", { name: "Copy this text" }).click();
  await expect(page.getByText(/^(Copied as Markdown|The browser did not allow copying)/)).toBeVisible();
  if (browserName === "chromium") {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("April May");
  }
  await server.fault("clear");
  await page.getByRole("button", { name: "Retry" }).click();
  await saved(page);
});

test("ED-02: switching views never waits, and keeps a picture that arrived at the last moment", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  await startEssay(page, server.url, "Harbor", "Before the picture.");
  await writeIn(page, "Markdown");
  // An unfinished code block has no exact visual form, and the switch still happens at once.
  const source = page.getByLabel("Essay text in Markdown");
  await source.fill("Before.\n\n```\ncode\n");
  await saved(page);
  // The words arrive after the switch was asked for, while it still waits for a save.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let asked = 0;
  await page.route("**/api/essays/*", async (route) => {
    if (route.request().method() === "PUT" && !asked++) await held;
    await route.continue();
  });
  await source.press("Control+End");
  await page.keyboard.type("more\n");
  await expect.poll(() => asked).toBe(1);
  await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Visual" }).dblclick();
  await source.evaluate((area: HTMLTextAreaElement) => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(area, `${area.value}\nArrived late.\n`);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  release();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(body(page)).toContainText("Arrived late.");
  // Going back without a change returns exactly what was typed.
  await writeIn(page, "Markdown");
  await expect(source).toHaveValue("Before.\n\n```\ncode\nmore\n\nArrived late.\n");
});

test("IMP-01: a large export arrives whole", async ({ server, page }) => {
  test.slow();
  await openReady(server, page, "/library/import");
  const filler = "x".repeat(90_000);
  const rows = Array.from({ length: 142 }, (_, at) => `${at},Volume ${at},A. Vale,read,${filler}`);
  const csv = ["Book Id,Title,Author,Exclusive Shelf,My Review", ...rows, "999,The Last Row,A. Vale,read,"];
  const buffer = Buffer.from(csv.join("\n"));
  expect(buffer.length).toBeGreaterThan(12 * 1024 * 1024);
  await page
    .getByLabel("Exported file (CSV)")
    .setInputFiles({ name: "goodreads.csv", mimeType: "text/csv", buffer });
  await page.getByLabel("When you exported it").fill("2026-05-01");
  await page.getByRole("button", { name: "Preview the import" }).click();
  await expect(page.getByRole("button", { name: "Import 143 books", exact: true })).toBeVisible();
});

test("W-01: an essay can be found by its title", async ({ server, page }) => {
  await openReady(server, page);
  await startEssay(page, server.url, "The harbor lamp", "One.");
  await startEssay(page, server.url, "Who waits", "Two.");
  await page.goto(`${server.url}/essays`);
  await page.getByLabel("Search titles").fill("LAMP");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: "Who waits" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "The harbor lamp" })).toBeVisible();
  await page.getByLabel("Search titles").fill("nothing");
  await page.getByLabel("Search titles").press("Enter");
  await expect(page.getByText("No essay here matches.", { exact: false })).toBeVisible();
});

test("ED-01: a Quote can be inserted again after its reply was lost", async ({ server, page }) => {
  await server.kill();
  server.seed();
  await server.start();
  await openReady(server, page);
  await startEssay(page, server.url, "Harbor", "One.");
  let lost = false;
  await page.route("**/api/essays/*/citations", (route) => {
    if (lost) return route.continue();
    lost = true;
    return loseReply(route);
  });
  await page.getByRole("tab", { name: "Sources" }).click();
  const insert = page.getByRole("button", { name: /^Insert Quote/ });
  await insert.press("Enter");
  await expect(page.getByText("Essaynauts is not running.", { exact: false }).first()).toBeVisible();
  await insert.press("Enter");
  await expect(body(page).locator("blockquote")).toHaveCount(1);
  await expect(page.locator("details", { hasText: "Quotations in this essay" })).toContainText(
    "Matches its source",
  );
});

test("LOCAL-02: a failed upgrade names the checked copy and how to keep writing", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  await startEssay(page, server.url, "Harbor", "Kept.");
  await server.kill();
  const file = path.join(server.root, "library.sqlite");
  const forget = new Database(file);
  // The last step has to run again, and it cannot, because its tables exist.
  const last = forget.prepare("SELECT max(id) AS id, hash, created_at FROM __drizzle_migrations").get() as {
    id: number;
    hash: string;
    created_at: number;
  };
  forget.prepare("DELETE FROM __drizzle_migrations WHERE id = ?").run(last.id);
  forget.close();
  await server.start();
  await server.open(page);
  await expect(page.getByRole("heading", { name: "Your library did not open" })).toBeVisible();
  await expect(page.getByText("The checked copy is", { exact: false })).toBeVisible();
  await expect(page.getByText("install the version you used before", { exact: false })).toBeVisible();
  // The version that made this library can still open it.
  await server.kill();
  const restore = new Database(file);
  restore
    .prepare("INSERT INTO __drizzle_migrations (id, hash, created_at) VALUES (?, ?, ?)")
    .run(last.id, last.hash, last.created_at);
  restore.close();
  await server.start();
  await openReady(server, page, "/essays");
  await page.getByRole("link", { name: "Harbor" }).click();
  await expect(body(page)).toHaveText("Kept.");
});
