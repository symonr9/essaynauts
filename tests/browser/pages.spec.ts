import type { Locator, Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";

/** Call the local API as the open tab would. */
async function call(page: Page, method: string, path: string, data?: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const { origin } = new URL(page.url());
  const reply = await page.request.fetch(`${origin}/api${path}`, {
    method,
    data,
    headers: { origin, "x-essaynauts-key": key },
  });
  expect(reply.status(), `${method} ${path}`).toBe(200);
}

const filtersButton = (page: Page) => page.getByRole("button", { name: /^Filters/ });
const sortButton = (page: Page, name: string) =>
  page.getByRole("group", { name: "Sort" }).getByRole("button", { name, exact: true });
const viewButton = (page: Page, name: string) =>
  page.getByRole("group", { name: "View" }).getByRole("button", { name, exact: true });
const titles = (list: Locator) => list.getByRole("heading").allTextContents();

/** The detail starts below its label rather than beside it. */
async function expectBelow(label: Locator, detail: Locator) {
  const top = await label.boundingBox();
  const under = await detail.boundingBox();
  expect(top && under).toBeTruthy();
  expect(under!.y).toBeGreaterThanOrEqual(top!.y + top!.height - 1);
  expect(under!.x).toBeLessThanOrEqual(top!.x + 1);
}

test("LIB-07 and UI-03: the library keeps its search in view, counts filters and sorts by icon", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  for (const [title, author, status] of [
    ["Bravo Harbour", "Zed Moss", "unread"],
    ["Alpha Orchard", "Moss Lane", "finished"],
    ["Charlie Gate", "Avery Vale", "finished"],
  ]) {
    await call(page, "POST", "/books", { title, author, status });
  }
  await page.reload();

  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  await expect(page.getByRole("button", { name: "About Library" })).toBeVisible();
  const search = page.getByLabel("Search by title, creator, series or ISBN");
  await expect(search).toBeVisible();
  await expect(page.getByLabel("Status", { exact: true })).toBeHidden();
  await expect(filtersButton(page)).toHaveAccessibleName("Filters");
  await expect(filtersButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Clear filters" })).toBeHidden();

  const books = page.getByRole("list", { name: "Your library" });
  await sortButton(page, "Title, ascending").click();
  await expect(sortButton(page, "Title, ascending")).toHaveAttribute("aria-pressed", "true");
  await expect(sortButton(page, "Date changed, descending")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => titles(books)).toEqual(["Alpha Orchard", "Bravo Harbour", "Charlie Gate"]);
  // Pressing the chosen order turns it around, and pressing again turns it back.
  await sortButton(page, "Title, ascending").click();
  await expect(sortButton(page, "Title, descending")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => titles(books)).toEqual(["Charlie Gate", "Bravo Harbour", "Alpha Orchard"]);
  await expect(page.locator(".tooltip")).toHaveText("Title DESC");
  await sortButton(page, "Title, descending").click();
  await expect.poll(() => titles(books)).toEqual(["Alpha Orchard", "Bravo Harbour", "Charlie Gate"]);
  await sortButton(page, "Author or creator, ascending").click();
  await expect.poll(() => titles(books)).toEqual(["Charlie Gate", "Alpha Orchard", "Bravo Harbour"]);

  // A different view shows the same books in the same order.
  await viewButton(page, "List").click();
  await expect(viewButton(page, "List")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => titles(books)).toEqual(["Charlie Gate", "Alpha Orchard", "Bravo Harbour"]);

  await filtersButton(page).click();
  await expect(filtersButton(page)).toHaveAttribute("aria-expanded", "true");
  await page.getByLabel("Status", { exact: true }).selectOption("Finished");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(filtersButton(page)).toHaveAccessibleName(/^Filters\s*1 on$/);
  await expect(page.getByText("2 works", { exact: true })).toBeVisible();
  await expect.poll(() => titles(books)).toEqual(["Charlie Gate", "Alpha Orchard"]);
  await expect(sortButton(page, "Author or creator, ascending")).toHaveAttribute("aria-pressed", "true");

  await page.getByLabel("Only hidden works").check();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(filtersButton(page)).toHaveAccessibleName(/^Filters\s*2 on$/);
  await expect(page.getByText("Nothing matches.", { exact: false })).toBeVisible();
  await page.getByLabel("Only hidden works").uncheck();
  await page.getByRole("button", { name: "Apply filters" }).click();

  // Keyboard order: search, Search, Filters, Clear filters, then the switches.
  await search.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(filtersButton(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Clear filters" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sortButton(page, "Date changed, descending")).toBeFocused();

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toBeFocused();
  await expect(filtersButton(page)).toHaveAccessibleName("Filters");
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("");
  await expect(page.getByText("3 works", { exact: true })).toBeVisible();
  // Sort and view are not filters, so clearing keeps them.
  await expect(sortButton(page, "Author or creator, ascending")).toHaveAttribute("aria-pressed", "true");
  await expect(viewButton(page, "List")).toHaveAttribute("aria-pressed", "true");

  await search.fill("moss");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("2 works", { exact: true })).toBeVisible();
  await expect(filtersButton(page)).toHaveAccessibleName("Filters");
  await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();
});

test("UI-03: a click outside closes a guide, and never a form", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const help = page.getByRole("button", { name: "About Library" });
  const border = (button: typeof help) => button.evaluate((one) => getComputedStyle(one).borderTopColor);
  expect(await border(help)).toBe("rgba(0, 0, 0, 0)");
  await help.click();
  const guide = page.getByRole("dialog", { name: "Library" });
  await expect(guide).toBeVisible();
  await guide.getByRole("heading", { name: "Library" }).click();
  await expect(guide).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(guide).toBeHidden();
  await page.getByRole("button", { name: "Add to library" }).click();
  const form = page.getByRole("dialog", { name: "Add to library" });
  await form.getByLabel("Title (required)").fill("Half typed");
  await page.mouse.click(5, 5);
  await expect(form.getByLabel("Title (required)")).toHaveValue("Half typed");
});

test("LIB-07: paging keeps the filters, and a new sort starts again at the first page", async ({
  server,
  page,
}) => {
  test.setTimeout(120_000);
  await openReady(server, page, "/library");
  for (let index = 1; index <= 52; index += 1) {
    const title = `Finished ${String(index).padStart(2, "0")}`;
    await call(page, "POST", "/books", { title, status: "finished" });
  }
  await call(page, "POST", "/books", { title: "Not begun", status: "unread" });
  await page.reload();
  await filtersButton(page).click();
  await page.getByLabel("Status", { exact: true }).selectOption("Finished");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await sortButton(page, "Title, ascending").click();
  await expect(page.getByText("52 works", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  const books = page.getByRole("list", { name: "Your library" });
  await expect.poll(() => titles(books)).toEqual(["Finished 51", "Finished 52"]);
  await expect(filtersButton(page)).toHaveAccessibleName(/^Filters\s*1 on$/);
  await sortButton(page, "Date changed, descending").click();
  await expect(page.getByRole("button", { name: "Previous page" })).toBeHidden();
  await expect.poll(async () => (await titles(books))[0]).toBe("Finished 52");
});

test("LIB-07: Notes filter by kind behind Filters and sort and view by icon", async ({ server, page }) => {
  await openReady(server, page, "/notes");
  await call(page, "POST", "/notes", { kind: "thought", text: "First thought" });
  await call(page, "POST", "/notes", { kind: "quote", text: "Second, a quote" });
  await call(page, "POST", "/notes", { kind: "quote", text: "Third, a quote" });
  await page.reload();

  await expect(page.getByRole("heading", { level: 1, name: "Notes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "About Notes" })).toBeVisible();
  await expect(page.getByLabel("Kind")).toBeHidden();
  const notes = page.getByRole("list", { name: "Notes" });
  const opened = () => notes.getByRole("link").evaluateAll((links) => links.map((link) => link.ariaLabel));
  await expect
    .poll(opened)
    .toEqual(["Open Quote: Third, a quote", "Open Quote: Second, a quote", "Open Thought: First thought"]);
  await sortButton(page, "Date added, descending").click();
  await sortButton(page, "Date added, descending").click();
  await expect
    .poll(opened)
    .toEqual(["Open Thought: First thought", "Open Quote: Second, a quote", "Open Quote: Third, a quote"]);
  await viewButton(page, "List").click();
  await expect
    .poll(opened)
    .toEqual(["Open Thought: First thought", "Open Quote: Second, a quote", "Open Quote: Third, a quote"]);

  await filtersButton(page).click();
  await page.getByLabel("Kind").selectOption("quote");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(filtersButton(page)).toHaveAccessibleName(/^Filters\s*1 on$/);
  await expect(page.getByText("2 Notes", { exact: true })).toBeVisible();
  await expect.poll(opened).toEqual(["Open Quote: Second, a quote", "Open Quote: Third, a quote"]);

  await page.getByLabel("Search by words or source").fill("nothing like it");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No Notes match.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Search by words or source")).toHaveValue("");
  await expect(filtersButton(page)).toHaveAccessibleName("Filters");
  await expect(page.getByText("3 Notes", { exact: true })).toBeVisible();
  await expect(sortButton(page, "Date added, ascending")).toHaveAttribute("aria-pressed", "true");
});

test("LIB-07: subjects sit with Notes and prompts with essays, with search alone in view", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/subjects");
  await expect(page.getByRole("heading", { level: 1, name: "Notes" })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveText([
    "All Notes",
    "All quotes",
    "All subjects",
    "All reflections",
    "Trash",
  ]);
  await expect(page.getByRole("tab", { name: "All subjects" })).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("New subject").fill("The sea");
  await page.getByRole("button", { name: "Add subject" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The sea" })).toBeVisible();
  const main = page.getByRole("navigation", { name: "Main" });
  await expect(main.getByRole("link", { name: "Notes" })).toHaveAttribute("aria-current", "page");
  await page.goto(`${server.url}/subjects`);
  // Subjects have nothing to filter but their names.
  await expect(filtersButton(page)).toHaveCount(0);
  await page.getByLabel("Search subjects").fill("trust");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No subject matches that.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("link", { name: "The sea" })).toBeVisible();

  await page.goto(`${server.url}/prompts`);
  await expect(page.getByRole("heading", { level: 1, name: "My essays" })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveText([
    "Essays",
    "New prompt",
    "Saved prompts",
    "Archive",
    "Trash",
  ]);
  await expect(page.getByRole("tab", { name: "New prompt" })).toHaveAttribute("aria-selected", "true");
});

test("UI-03: a choice's detail sits on its own line under the label", async ({ server, page }) => {
  await openReady(server, page, "/prompts");
  await page.getByRole("button", { name: "Custom" }).click();
  const anything = page.locator("label.choice", { hasText: "Anything" });
  await expectBelow(
    anything.getByText("Anything", { exact: true }),
    anything.getByText("Something you have begun, or with a saved Quote."),
  );
});

test("LIB-07: the filters take one row, and at the width of a phone nothing scrolls sideways", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  for (const [title, kind] of [
    ["The Harbor Hour", "podcast"],
    ["Still Waters", "sermon"],
  ]) {
    await call(page, "POST", "/books", { title, medium: "talk", facts: { kind } });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  const panel = page.locator(".filter-panel");
  for (const path of ["/library", "/notes", "/essays", "/journal"]) {
    await page.goto(`${server.url}${path}`);
    await filtersButton(page).click();
    await expect(panel).toBeVisible();
    // A label, a control and the edges.
    expect((await panel.boundingBox())!.height).toBeLessThan(100);
  }
  await page.goto(`${server.url}/library`);
  await page.setViewportSize({ width: 320, height: 700 });
  if (!(await panel.isVisible())) await filtersButton(page).click();
  await page.getByLabel("Show", { exact: true }).selectOption("Sermons");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("1 work", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Still Waters" })).toBeVisible();
  await expect(filtersButton(page)).toHaveAccessibleName(/^Filters\s*1 on$/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});
