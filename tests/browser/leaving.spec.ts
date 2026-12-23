import type { Page } from "@playwright/test";
import { expect, openReady, test, type TestServer } from "./support/app";
import { writeIn } from "./support/essay";

// Text must survive an essay closing while its save is late, refused or overtaken by another tab.

const body = (page: Page) => page.getByRole("textbox", { name: "Essay text", exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

/** Start from the list, so Back stays inside the application and skips the link guard. */
async function write(server: TestServer, page: Page, text: string) {
  await openReady(server, page, "/essays");
  await page.getByRole("link", { name: "New essay" }).click();
  await page.getByLabel("Essay title").fill("Gate");
  await body(page).click();
  await page.keyboard.type(text);
  await saved(page);
}

test("SAVE-01: going Back during a save keeps what was typed after it", async ({ server, page }) => {
  await write(server, page, "A");
  await server.fault("hold");
  await page.keyboard.type("B");
  await expect(page.locator(".save-status")).toHaveText("Saving…");
  await page.keyboard.type("C");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "My essays" })).toBeVisible();
  await page.waitForTimeout(300);
  await server.fault("clear");
  await page.getByRole("link", { name: "Gate" }).click();
  await expect(body(page)).toHaveText("ABC");
  await saved(page);
  await page.reload();
  await expect(body(page)).toHaveText("ABC");
});

test("DESK-02: Quit waits for text that failed to save before its essay closed", async ({ server, page }) => {
  await write(server, page, "April");
  await server.fault("abort");
  await page.keyboard.type(" May");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "My essays" })).toBeVisible();
  await page.waitForTimeout(500);
  expect((await server.control("stop")).status).toBe(409);
  await server.fault("clear");
  // The tab keeps trying, so nobody has to find the essay again.
  await expect.poll(async () => (await server.control("stop")).status, { timeout: 30_000 }).toBe(200);
  await server.kill();
  await server.start();
  await openReady(server, page, "/essays");
  await page.getByRole("link", { name: "Gate" }).click();
  await expect(body(page)).toHaveText("April May");
});

test("SAVE-02: nobody can type into a tab while a newer version replaces its text", async ({
  server,
  page,
  context,
}) => {
  await write(server, page, "First.");
  await page.route("**/api/**", (route) => route.abort());
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText("Another tab is writing")).toBeVisible();
  await expect(second.getByText("Another tab is writing")).toBeHidden({ timeout: 15_000 });
  await body(second).press("Control+End");
  await second.keyboard.type(" New tab.");
  await saved(second);
  await second.goto(`${server.url}/essays`);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/essays\/[0-9a-f-]+$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.unroute("**/api/**");
  await page.bringToFront();
  await expect(page.locator(".ProseMirror")).toHaveAttribute("contenteditable", "false");
  release();
  await expect(body(page)).toHaveText("First. New tab.");
  await expect(page.locator(".ProseMirror")).toHaveAttribute("contenteditable", "true");
});

test("SAVE-02: a newer version that cannot be opened leaves the text and the writer where they were", async ({
  server,
  page,
}) => {
  await write(server, page, "First.");
  const isOpening = (url: URL) => /^\/api\/essays\/[0-9a-f-]+$/.test(url.pathname);
  let tries = 0;
  // Once, the server says a newer version exists. Reading that version then fails.
  await page.route(isOpening, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    tries++;
    await route.abort();
  });
  await page.route(
    "**/presence",
    (route) => route.fulfill({ json: { writer: true, quitting: false, revision: 99 } }),
    { times: 1 },
  );
  await expect.poll(() => tries).toBeGreaterThan(0);
  await expect(body(page)).toHaveText("First.");
  // Long enough for a tab that kept asking to be caught.
  await page.waitForTimeout(1000);
  expect(tries).toBe(1);
  await expect(page.locator(".ProseMirror")).toHaveAttribute("contenteditable", "true");
  await page.unroute(isOpening);
  // The caret never left the text.
  await page.keyboard.type(" Second.");
  await expect(body(page)).toHaveText("First. Second.");
  await saved(page);
  await page.reload();
  await expect(body(page)).toHaveText("First. Second.");
});

test("SAVE-02: leaving while a newer version fails to open keeps the unsaved text", async ({
  server,
  page,
}) => {
  await write(server, page, "First.");
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  let isAsked = false;
  await page.route(/\/api\/essays\/[0-9a-f-]+$/, async (route) => {
    if (route.request().method() === "PUT")
      return route.fulfill({ status: 500, json: { error: { code: "storage", message: "Not saved." } } });
    isAsked = true;
    await held;
    await route.abort();
  });
  await page.keyboard.type(" Unsaved.");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await page.route("**/presence", (route) =>
    route.fulfill({ json: { writer: true, quitting: false, revision: 99 } }),
  );
  await expect.poll(() => isAsked).toBe(true);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "My essays" })).toBeVisible();
  fail();
  await page.waitForTimeout(300);
  await page.unrouteAll({ behavior: "wait" });
  await page.getByRole("link", { name: "Gate" }).click();
  await expect(page.getByText("A newer version was saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy the unsaved text" })).toBeVisible();
});

test("SAVE-02: two reports of a newer version open it once and keep what is typed next", async ({
  server,
  page,
}) => {
  await write(server, page, "First.");
  const asked: (() => Promise<void>)[] = [];
  await page.route(/\/api\/essays\/[0-9a-f-]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    asked.push(() => (asked.length === 1 ? route.abort() : route.continue()));
  });
  let reports = 0;
  await page.route("**/presence", async (route) => {
    reports++;
    await route.fulfill({ json: { writer: true, quitting: false, revision: 99 } });
  });
  await expect.poll(() => asked.length).toBe(1);
  // Hiding the tab reports again while the first reading is still on its way.
  const before = reports;
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "visibilityState");
  });
  await expect.poll(() => reports).toBeGreaterThan(before);
  await page.waitForTimeout(300);
  expect(asked).toHaveLength(1);
  await page.unroute("**/presence");
  await asked[0]!();
  await expect(page.locator(".ProseMirror")).toHaveAttribute("contenteditable", "true");
  await page.keyboard.type(" Second.");
  await expect(body(page)).toHaveText("First. Second.");
  await saved(page);
});

test("SAVE-02: text from a tab that lost its turn never replaces newer text", async ({
  server,
  page,
  context,
}) => {
  await write(server, page, "First.");
  // This tab goes silent with unsaved text, as a sleeping computer would.
  await page.route("**/api/**", (route) => route.abort());
  await page.keyboard.type(" Old tab.");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText("Another tab is writing")).toBeVisible();
  await expect(second.getByText("Another tab is writing")).toBeHidden({ timeout: 15_000 });
  await body(second).press("Control+End");
  await second.keyboard.type(" New tab.");
  await saved(second);
  await page.unroute("**/api/**");
  await page.getByRole("button", { name: "Write here instead" }).click();
  await expect(page.getByText("A newer version was saved")).toBeVisible();
  await expect(body(page)).toHaveText("First. New tab.");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download the unsaved text" }).click(),
  ]);
  const stream = await file.createReadStream();
  let text = "";
  for await (const chunk of stream) text += String(chunk);
  expect(text).toContain("First. Old tab.");
  // Editing the newer version and leaving at once must not push the older text out.
  await body(page).press("Control+End");
  await page.keyboard.type(" More.");
  await page.goBack();
  await page.getByRole("link", { name: "Gate" }).click();
  await expect(body(page)).toHaveText("First. New tab. More.");
  await expect(page.getByText("A newer version was saved")).toBeVisible();
  await page.getByRole("button", { name: "Discard it" }).click();
  await saved(page);
  await page.reload();
  await expect(body(page)).toHaveText("First. New tab. More.");
});

test("SAVE-02: a reading tab loads the newest text before its turn begins", async ({
  server,
  page,
  context,
}) => {
  await write(server, page, "First.");
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText("Another tab is writing")).toBeVisible();
  await page.keyboard.type(" Second.");
  await saved(page);
  await page.close();
  await expect(second.getByText("Another tab is writing")).toBeHidden({ timeout: 15_000 });
  await expect(body(second)).toHaveText("First. Second.");
  await body(second).press("Control+End");
  await second.keyboard.type(" Third.");
  await saved(second);
  await second.reload();
  await expect(body(second)).toHaveText("First. Second. Third.");
});

test("SAVE-01: leaving again before the essay reopens does not stop its save", async ({ server, page }) => {
  await write(server, page, "A");
  await server.fault("hold");
  await page.keyboard.type("B");
  await expect(page.locator(".save-status")).toHaveText("Saving…");
  await page.keyboard.type("C");
  await page.goBack();
  await page.getByRole("link", { name: "Gate" }).click();
  await page.waitForURL(/\/essays\/[0-9a-f-]{36}$/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "My essays" })).toBeVisible();
  await server.fault("clear");
  await page.waitForTimeout(2500);
  // A forced stop proves that the server had the text, not only the tab.
  await server.kill();
  await server.start();
  await openReady(server, page, "/essays");
  await page.getByRole("link", { name: "Gate" }).click();
  await expect(body(page)).toHaveText("ABC");
});

test("SAVE-02: a reading tab cannot change the essay", async ({ server, page, context }) => {
  await write(server, page, "First.");
  const second = await context.newPage();
  const writes: string[] = [];
  second.on("request", (request) => {
    if (["PUT", "PATCH"].includes(request.method())) writes.push(request.method());
  });
  await second.goto(page.url());
  await expect(second.getByText("Another tab is writing")).toBeVisible();
  // A visual essay has no views to choose from here.
  await expect(second.getByRole("group", { name: "View" })).toHaveCount(0);
  await second.getByRole("tab", { name: "Properties" }).click();
  await second.getByRole("button", { name: "Set a 500-word target" }).click({ force: true });
  await second.waitForTimeout(800);
  await expect(second.getByLabel("Essay text in Markdown")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("ED-07: a lost reply to Mark complete can be retried and writing continues", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await writeIn(page, "Markdown");
  const source = page.getByLabel("Essay text in Markdown");
  await source.fill("gate ".repeat(500));
  await saved(page);
  await page.getByRole("tab", { name: "Properties" }).click();
  await page.route("**/api/essays/*", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await page.unroute("**/api/essays/*");
  await page.getByRole("button", { name: "Retry" }).click();
  await saved(page);
  await expect(page.getByRole("button", { name: "Return to Draft" })).toBeVisible();
  await source.press("Control+End");
  await page.keyboard.type("more");
  await saved(page);
});
