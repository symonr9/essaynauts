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
  await expect(page.getByRole("heading", { name: "Essays", level: 1 })).toBeVisible();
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
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Essays", level: 1 })).toBeVisible();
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
  await expect(second.getByText("You’re editing this essay in another tab")).toBeVisible();
  await expect(second.getByText("You’re editing this essay in another tab")).toBeHidden({ timeout: 15_000 });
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

test("SAVE-02: text from a tab that lost its turn never replaces newer text", async ({
  server,
  page,
  context,
}) => {
  await write(server, page, "First.");
  // This tab goes silent with unsaved text, as a sleeping computer would.
  await page.route("**/api/**", (route) => route.abort());
  await page.keyboard.type(" Old tab.");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText("You’re editing this essay in another tab")).toBeVisible();
  await expect(second.getByText("You’re editing this essay in another tab")).toBeHidden({ timeout: 15_000 });
  await body(second).press("Control+End");
  await second.keyboard.type(" New tab.");
  await saved(second);
  await page.unroute("**/api/**");
  await page.getByRole("button", { name: "Edit here instead" }).click();
  await expect(page.getByText("This essay was changed somewhere else")).toBeVisible();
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
  await expect(page.getByText("This essay was changed somewhere else")).toBeVisible();
  await page.getByRole("button", { name: "Discard it" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard", exact: true }).click();
  // The text can be read-only for a moment here, and then the title takes focus.
  await expect(page.locator(".essay-title:focus, .essay-text:focus")).toHaveCount(1);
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
  await expect(second.getByText("You’re editing this essay in another tab")).toBeVisible();
  await page.keyboard.type(" Second.");
  await saved(page);
  await page.close();
  await expect(second.getByText("You’re editing this essay in another tab")).toBeHidden({ timeout: 15_000 });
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
  const essay = page.url();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Essays", level: 1 })).toBeVisible();
  await server.fault("clear");
  const id = new URL(essay).pathname.split("/").at(-1);
  const stored = () =>
    page.evaluate(async (path) => {
      const headers = { "x-essaynauts-key": localStorage.getItem("essaynauts-key") ?? "" };
      return JSON.stringify(await (await fetch(path, { headers })).json());
    }, `/api/essays/${id}`);
  await expect.poll(stored).toContain("ABC");
  // A forced stop proves that the server had the text, not only the tab.
  await server.kill();
  await server.start();
  await openReady(server, page, "/essays");
  await page.getByRole("link", { name: "Gate" }).click();
  await expect(body(page)).toHaveText("ABC");
});

test("SAVE-02: a reading tab cannot change the essay until it takes over", async ({
  server,
  page,
  context,
}) => {
  await write(server, page, "First.");
  const second = await context.newPage();
  const writes: string[] = [];
  second.on("request", (request) => {
    if (["PUT", "PATCH"].includes(request.method())) writes.push(request.method());
  });
  await second.goto(page.url());
  await expect(second.getByText("You’re editing this essay in another tab")).toBeVisible();
  // A visual essay has no views to choose from here.
  await expect(second.getByRole("group", { name: "View" })).toHaveCount(0);
  await second.getByRole("tab", { name: "Properties" }).click();
  await second.getByRole("button", { name: "Set a 500-word target" }).click({ force: true });
  await second.waitForTimeout(800);
  await expect(second.getByLabel("Essay text in Markdown")).toHaveCount(0);
  expect(writes).toEqual([]);
  await expect(body(second)).toHaveAttribute("contenteditable", "false");
  await second.getByRole("button", { name: "Edit here instead" }).click();
  await expect(body(second)).toHaveAttribute("contenteditable", "true");
  await expect(page.getByText("You’re editing this essay in another tab")).toBeVisible();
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
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/api/essays/*");
  await page.getByRole("button", { name: "Try again" }).click();
  await saved(page);
  await expect(page.getByRole("button", { name: "Back to draft" })).toBeVisible();
  await source.press("Control+End");
  await page.keyboard.type("more");
  await saved(page);
});
