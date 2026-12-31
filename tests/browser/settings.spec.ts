import type { Page } from "@playwright/test";
import { expect, openReady, serve, test as base, type TestServer } from "./support/app";
import { putModel, standInParts } from "./support/meaning";

const test = base.extend({
  server: async ({}, provide) => serve(provide, { search: standInParts }),
});

const CATEGORIES = ["General", "Writing", "Search and AI", "Planets", "Your data"];
const nav = (page: Page) => page.getByRole("navigation", { name: "Settings" });
const open = (page: Page, name: string) => nav(page).getByRole("link", { name }).click();
const smart = (page: Page) => page.getByRole("region", { name: "Smart search" });
const summaries = (page: Page) => page.getByRole("region", { name: "AI summaries" });
const suggestions = (page: Page) => page.getByRole("switch", { name: "Suggestions as you write" });

async function send(server: TestServer, page: Page, path: string, data: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.patch(`${server.url}/api${path}`, {
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status()).toBe(200);
}
/** Choose who writes, as the open tab would. */
const useOllama = (server: TestServer, page: Page) =>
  send(server, page, "/answers", { provider: "ollama", ollamaModel: "small:latest" });

/** Stand in for a model in some state, whatever this library has. */
const holdModel = (page: Page, state: () => string) =>
  page.route("**/api/search/status", async (route) => {
    const status = await (await route.fetch()).json();
    await route.fulfill({ json: { ...status, model: { ...status.model, state: state() } } });
  });

test("UI-09 shows one category at a time, keeps words typed in another, and follows Back", async ({
  page,
  server,
}) => {
  const sent: string[] = [];
  await openReady(server, page, "/settings");
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(request.url());
  });
  for (const name of CATEGORIES) {
    await open(page, name);
    await expect(nav(page).getByRole("link", { name })).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("heading", { level: 2 }).filter({ visible: true })).toHaveText(name);
  }
  await open(page, "Search and AI");
  await page.getByLabel("AI provider").selectOption("claude");
  await page.getByLabel("Claude API key").fill("half a key");
  await open(page, "Planets");
  await page.locator('.rail a[href="/library"]').click();
  await expect(page.getByRole("heading", { name: "Library", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Planets", level: 2 })).toBeVisible();
  await page.goBack();
  await page.getByLabel("AI provider").selectOption("claude");
  await page.getByLabel("Claude API key").fill("half a key");
  await open(page, "Planets");
  await expect(page.getByLabel("Claude API key")).toBeHidden();
  await page.goBack();
  await expect(page.getByLabel("Claude API key")).toHaveValue("half a key");
  // Looking around saves nothing.
  expect(sent).toEqual([]);
  // The menu beside the page leads back to the start.
  await page.locator('.rail a[href="/settings"]').click();
  await expect(page.getByLabel("Theme", { exact: true })).toBeVisible();
});

for (const [address, category, label, isAdvanced] of [
  ["?search=meaning#answers", "Search and AI", "AI provider", false],
  ["?search=answers", "Search and AI", "AI provider", false],
  ["#backup", "Your data", "Backup file", false],
  ["#export-writing", "Your data", "Backup file", false],
  ["#note-import", "Your data", "Long quotes", true],
  ["#completion", "Writing", "Words needed to finish an essay", true],
  ["#book-search", "General", "Look up details online", true],
  ["#cover-search", "General", "Search for covers on", true],
  ["#appearance", "General", "Theme", false],
] as const) {
  test(`UI-09 the older link /settings${address} still leads to its setting`, async ({ page, server }) => {
    await openReady(server, page, `/settings${address}`);
    await expect(nav(page).getByRole("link", { name: category })).toHaveAttribute("aria-current", "true");
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();
    const advanced = page.locator("details.advanced").filter({ visible: true }).first();
    if (isAdvanced) await expect(advanced).toHaveAttribute("open");
    if (isAdvanced || address === "#backup" || address === "#export-writing") {
      await expect(page.locator(address)).toBeFocused();
      await expect(page.locator(address)).toBeInViewport();
    }
  });
}

test("UI-09 Advanced is closed, and says when something in it was changed", async ({ page, server }) => {
  await openReady(server, page);
  await page.goto(`${server.url}/settings`);
  const summary = page.locator("details.advanced > summary").filter({ visible: true });
  await expect(summary).toHaveText("Advanced");
  await expect(page.getByLabel("Search for covers on")).toBeHidden();
  await send(server, page, "/settings", { noteCovers: false, completionMinimum: 300 });
  await page.reload();
  await expect(summary).toHaveText("AdvancedChanged");
  await open(page, "Writing");
  await expect(summary).toHaveText("AdvancedChanged");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Words needed to finish an essay")).toHaveValue("300");
  await page.getByLabel("Words needed to finish an essay").fill("20");
  await expect(page.getByText("Essaynauts will use 100, the lowest possible.")).toBeVisible();
  await page.getByLabel("Words needed to finish an essay").fill("500");
  await page.getByRole("button", { name: "Save word minimum" }).click();
  await expect(summary).toHaveText("Advanced");
});

test("UI-06 Settings keeps fields short and fits a narrow window in every category", async ({
  page,
  server,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openReady(server, page, "/settings#completion");
  const width = async (label: string | RegExp) => (await page.getByLabel(label).boundingBox())!.width;
  expect(await width(/^Words needed/)).toBeLessThan(200);
  await page.goto(`${server.url}/settings#book-search`);
  expect(await width(/^Contact email/)).toBeLessThan(700);
  await open(page, "Your data");
  for (const label of ["Backup folder", "Backup file"]) expect(await width(label)).toBeLessThan(700);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.locator("details").evaluateAll((all) => all.forEach((one) => one.setAttribute("open", "")));
  for (const name of CATEGORIES) {
    await open(page, name);
    // The panel clips nothing, so a control that is too wide would reach past its edge.
    const past = await page.evaluate(() => {
      const panel = [...document.querySelectorAll<HTMLElement>(".settings-panel")].find(
        (one) => !one.hidden,
      )!;
      const edge = panel.getBoundingClientRect().right;
      return [...panel.querySelectorAll("input, select, button, label, p")]
        .filter((one) => one.getBoundingClientRect().right > edge)
        .map((one) => one.outerHTML.slice(0, 80));
    });
    expect(past, name).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

for (const { model, writer } of [
  { model: false, writer: false },
  { model: true, writer: false },
  { model: false, writer: true },
  { model: true, writer: true },
]) {
  test(`SEARCH-05 says that smart search is ${model ? "on" : "off"} and AI summaries are ${writer ? "on" : "off"}`, async ({
    page,
    server,
  }) => {
    if (model) putModel(server);
    await openReady(server, page);
    if (writer) await useOllama(server, page);
    await page.goto(`${server.url}/settings#answers`);
    // The state is a word, so it does not rest on color.
    await expect(smart(page).getByRole("status").first()).toHaveText(model ? "On" : "Off");
    await expect(summaries(page).getByRole("status").first()).toHaveText(writer ? "On" : "Off");
    await expect(page.getByRole("button", { name: "Turn on smart search" })).toHaveCount(model ? 0 : 1);
    await expect(page.locator(".settings")).not.toContainText(/\b(vectors?|RAG|retrieval)\b/i);
  });
}

test("SEARCH-05 and SIDE-08: suggestions follow smart search, and turning it off steps back in place", async ({
  page,
  server,
}) => {
  putModel(server);
  await openReady(server, page, "/settings#writing");
  await expect(suggestions(page)).toBeChecked();
  const kept = page.waitForResponse((reply) => reply.request().method() === "PATCH");
  await suggestions(page).uncheck();
  await kept;
  await page.reload();
  await expect(suggestions(page)).toBeEnabled();
  await expect(suggestions(page)).not.toBeChecked();
  await open(page, "Search and AI");
  await page.getByRole("button", { name: "Turn off smart search" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(smart(page).getByRole("status").first()).toHaveText("Off");
  await expect(page.getByRole("button", { name: "Turn on smart search" })).toBeVisible();
  await open(page, "Writing");
  await expect(suggestions(page)).toBeDisabled();
  await expect(suggestions(page)).toHaveAccessibleDescription(/Needs smart search\.$/);
  await page.getByRole("link", { name: "smart search" }).click();
  await expect(smart(page)).toBeVisible();
});

test("SEARCH-05 follows a download from another category", async ({ page, server }) => {
  let state = "downloading";
  await holdModel(page, () => state);
  await openReady(server, page, "/settings#answers");
  await expect(smart(page).getByRole("status").first()).toHaveText("Downloading");
  await open(page, "Writing");
  await expect(suggestions(page)).toBeDisabled();
  await expect(suggestions(page)).toHaveAccessibleDescription(
    "Ready when smart search finishes downloading.",
  );
  state = "ready";
  await expect(suggestions(page)).toBeEnabled();
});

test("SEARCH-05 says when smart search cannot run, and what still works", async ({ page, server }) => {
  await holdModel(page, () => "unavailable");
  await openReady(server, page, "/settings#answers");
  await expect(smart(page)).toContainText("Not available");
  await expect(smart(page)).toContainText("You can still search for exact words.");
  await expect(page.getByRole("button", { name: "Turn on smart search" })).toHaveCount(0);
  await expect(page.getByLabel("AI provider")).toBeEnabled();
});

test("SEARCH-05 says what is in use while another provider is being set up", async ({ page, server }) => {
  await openReady(server, page);
  await useOllama(server, page);
  await page.goto(`${server.url}/settings#answers`);
  await page.getByLabel("AI provider").selectOption("claude");
  await expect(
    page.getByText("Add your key to start using Claude. Until then, you’re still using Ollama."),
  ).toBeVisible();
  await expect(summaries(page).getByRole("status").first()).toHaveText("On");
  await page.getByLabel("AI provider").selectOption("off");
  await expect(summaries(page).getByRole("status").first()).toHaveText("Off");
  await expect(page.getByText("Add your key", { exact: false })).toHaveCount(0);
});

test("UI-09 a choice that fails to save goes back, and a later one that saves does not hide that", async ({
  page,
  server,
}) => {
  await openReady(server, page, "/settings");
  await page.route("**/api/settings", async (route) => {
    if (route.request().method() !== "PATCH" || !route.request().postData()?.includes("railCollapsed"))
      return route.fallback();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.abort();
  });
  const compact = page.getByRole("switch", { name: "Compact menu" });
  const covers = page.getByRole("switch", { name: "Show covers on quotes" });
  const kept = page.waitForResponse((reply) => reply.request().method() === "PATCH");
  await compact.click();
  await covers.click();
  await kept;
  await expect(page.locator(".settings-said")).toContainText("Essaynauts isn’t running");
  await expect(compact).not.toBeChecked();
  await expect(covers).not.toBeChecked();
});

test("BACKUP-01 the question before a restore still shows from another category", async ({
  page,
  server,
}) => {
  await openReady(server, page, "/settings#data");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/restore", async (route) => {
    await held;
    await route.fulfill({
      json: {
        id: "00000000-0000-4000-8000-000000000000",
        madeAt: "2026-01-02T03:04:05.000Z",
        missing: 0,
        current: { books: 0, notes: 0, essays: 0, images: 0 },
        backup: { books: 1, notes: 0, essays: 0, images: 0 },
      },
    });
  });
  await page
    .getByLabel("Backup file")
    .setInputFiles({ name: "a.essaynauts", mimeType: "application/octet-stream", buffer: Buffer.from("a") });
  await page.getByRole("button", { name: "Continue" }).click();
  await open(page, "Planets");
  release();
  const question = page.getByRole("dialog", { name: "Replace your library?" });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Keep my library" }).click();
  await expect(question).toBeHidden();
  await open(page, "General");
  await expect(page.getByLabel("Theme", { exact: true })).toBeVisible();
});

test("UI-09 moving to another category by keyboard starts at the setting", async ({ page, server }) => {
  await openReady(server, page, "/settings#note-import");
  await page.getByRole("link", { name: "Turn on AI" }).press("Enter");
  await expect(page.getByRole("heading", { name: "AI summaries" })).toBeFocused();
  // Removing the pressed control returns focus to its heading.
  await page.getByLabel("AI provider").selectOption("ollama");
  await expect(summaries(page).getByRole("status").last()).toContainText("Saved");
});

test("UI-09 a link reached while Settings loads keeps the keyboard", async ({ page, server }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/backup", async (route) => {
    await held;
    await route.continue();
  });
  await openReady(server, page, "/settings#backup");
  const link = page.getByRole("link", { name: "Import notes", exact: true });
  await link.focus();
  const loaded = page.waitForResponse("**/api/backup");
  release();
  await loaded;
  await expect(page.getByLabel("Backup folder")).toBeVisible();
  await expect(link).toBeFocused();
});

test("UI-09 a contact email refused after moving on is still reported", async ({ page, server }) => {
  await openReady(server, page, "/settings");
  await page.getByText("Advanced", { exact: true }).filter({ visible: true }).click();
  await page.getByLabel(/^Contact email/).fill("name@");
  // The field saves when the press begins, and the refusal can arrive before it ends.
  const link = nav(page).getByRole("link", { name: "Writing" });
  await link.hover();
  const refused = page.waitForResponse((reply) => reply.request().method() === "PATCH");
  await page.mouse.down();
  await refused;
  await page.waitForTimeout(100);
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: "Writing", level: 2 })).toBeVisible();
  await expect(page.getByText("Your contact email wasn’t saved.")).toBeVisible();
  await open(page, "General");
  await expect(page.getByLabel(/^Contact email/)).toHaveValue("name@");
});

test("UI-09 a style that fails to save goes back, and choosing it again works", async ({ page, server }) => {
  await openReady(server, page, "/settings#worlds");
  await expect(page.getByRole("radio", { name: "Balanced" })).toBeChecked();
  await page.route("**/api/settings", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.fallback(),
  );
  await page.getByRole("radio", { name: "Dreamlike" }).click();
  await expect(page.locator(".settings-panel:not([hidden]) [role=alert]")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Balanced" })).toBeChecked();
  await page.unroute("**/api/settings");
  await page.getByRole("radio", { name: "Dreamlike" }).click();
  await expect(page.locator(".settings-panel:not([hidden]) [role=alert]")).toHaveCount(0);
  await expect(page.locator(".settings-said")).toContainText("Saved.");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Dreamlike" })).toBeChecked();
});

test("UI-09 a change that fails after moving on is still reported", async ({ page, server }) => {
  await openReady(server, page, "/settings#worlds");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/settings", async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await held;
    await route.abort();
  });
  await page.getByRole("radio", { name: "Dreamlike" }).click();
  await open(page, "Writing");
  release();
  await expect(page.getByText("Your change in Planets wasn’t saved.")).toBeVisible();
});

test("SEARCH-05 asks for a key when none was pasted", async ({ page, server }) => {
  await openReady(server, page, "/settings#ai-summaries");
  await page.getByLabel("AI provider").selectOption("claude");
  await summaries(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Paste your key first.")).toBeVisible();
  await expect(page.getByLabel("Claude API key")).toBeFocused();
  await page.keyboard.type("a");
  await expect(page.getByText("Paste your key first.")).toHaveCount(0);
});
