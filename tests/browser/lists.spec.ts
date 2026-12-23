import type { Page } from "@playwright/test";
import type { Book } from "../../src/features/library/shared/library";
import type { EssayPage } from "../../src/features/essays/shared/essays";
import { expect, openReady, test } from "./support/app";

// TRASH-03, TRASH-04, LIB-07 and UI-03 on the Essays and Worlds lists.

const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

/** Call the local API as the open tab would. */
async function call<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const { origin } = new URL(page.url());
  const reply = await page.request.fetch(`${origin}/api${path}`, {
    method,
    data,
    headers: { origin, "x-essaynauts-key": key },
  });
  expect(reply.status(), `${method} ${path}`).toBe(200);
  return (await reply.json()) as T;
}

/** Titles the server keeps in one view, whatever the page shows. */
const stored = async (page: Page, view: "active" | "archive" | "trash") =>
  (await call<EssayPage>(page, "GET", `/essays?view=${view}`)).essays.map((essay) => essay.title);

async function writeEssays(server: { url: string }, page: Page, titles: string[]) {
  for (const title of titles) {
    await openReady(server as never, page, "/essays/new");
    await page.getByLabel("Essay title").fill(title);
    await saved(page);
  }
}

const menuButton = (page: Page, title: string) => page.getByRole("button", { name: `Actions for ${title}` });

async function choose(page: Page, title: string, item: string) {
  await menuButton(page, title).click();
  await page.getByRole("menu").getByRole("menuitem", { name: item }).click();
}

test("TRASH-03: each move asks first, names the essay and cancel changes nothing", async ({
  server,
  page,
}) => {
  await writeEssays(server, page, ["Third", "Second", "First"]);
  await page.goto(`${server.url}/essays`);
  await expect(page.locator("main .essay-card h2")).toHaveText(["First", "Second", "Third"]);

  const steps = [
    { tab: "Essays", item: "Archive", title: 'Archive "Second"?', from: "active", to: "archive" },
    { tab: "Archive", item: "Unarchive", title: 'Unarchive "Second"?', from: "archive", to: "active" },
    { tab: "Essays", item: "Delete", title: 'Delete "Second"?', from: "active", to: "trash" },
    { tab: "Trash", item: "Restore", title: 'Restore "Second"?', from: "trash", to: "active" },
  ] as const;
  for (const step of steps) {
    await page.getByRole("tab", { name: step.tab }).click();
    await choose(page, "Second", step.item);
    const dialog = page.getByRole("dialog", { name: step.title });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep it here" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(menuButton(page, "Second")).toBeFocused();
    expect(await stored(page, step.from)).toContain("Second");

    await choose(page, "Second", step.item);
    await page
      .getByRole("dialog", { name: step.title })
      .getByRole("button", { name: step.item === "Delete" ? "Move to Trash" : step.item })
      .click();
    await expect(page.getByRole("status").filter({ hasText: "Second" })).toBeVisible();
    expect(await stored(page, step.to)).toContain("Second");
    expect(await stored(page, step.from)).not.toContain("Second");
    // Focus moves to whatever took its place, never back to the top of the page.
    await expect(page.locator("main :focus")).toHaveCount(1);
  }
});

test("TRASH-03 and UI-03: the essay menu works by keyboard and an untitled essay is named", async ({
  server,
  page,
}) => {
  // Opening a new page makes an essay with no title.
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/\/essays\/[0-9a-f-]{36}$/);
  await page.goto(`${server.url}/essays`);
  const trigger = menuButton(page, "Untitled essay");
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("menuitem", { name: "Open" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Archive" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: 'Delete "Untitled essay"?' });
  await expect(dialog).toContainText("Fauna");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(await stored(page, "trash")).toEqual([]);
});

test("TRASH-04: Empty Trash removes every page after one question", async ({ server, page }) => {
  await openReady(server, page, "/");
  for (let index = 0; index < 33; index++) {
    const { id } = await call<{ id: string }>(page, "POST", "/essays", { title: `Essay ${index}` });
    await call(page, "POST", `/essays/${id}/move/trash`);
  }
  await page.goto(`${server.url}/essays`);
  await page.getByRole("tab", { name: "Trash" }).click();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.locator("main .essay-card")).toHaveCount(3);
  const open = page.getByRole("button", { name: "Empty Trash" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Delete 33 essays forever?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(page.locator("main .essay-card")).toHaveCount(3);
  await open.click();
  await dialog.getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByText("33 essays were deleted.")).toBeVisible();
  await expect(page.getByText("Trash is empty.")).toBeVisible();
  await expect(page.locator("main :focus")).toHaveCount(1);
});

test("TRASH-04: a stopped Empty Trash updates the list, counts on retry and names an unsaved reflection", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const ids: string[] = [];
  for (let index = 0; index < 101; index++) {
    ids.push((await call<{ id: string }>(page, "POST", "/essays", { title: `Essay ${index}` })).id);
  }
  // The draft lives in this tab, so every move from here stays inside the app.
  await page.goto(`${server.url}/essays/${ids[0]}`);
  await page.getByRole("button", { name: "Challenge my thinking" }).first().click();
  await page.getByRole("button", { name: "Write down what you think" }).click();
  await page.getByLabel("The claim (required)").fill("An unsaved claim.");
  for (const id of ids) await call(page, "POST", `/essays/${id}/move/trash`);
  await page.getByRole("link", { name: "All essays" }).click();
  await page.getByRole("tab", { name: "Trash" }).click();
  let posts = 0;
  await page.route("**/api/trash/essays/empty", (route) =>
    ++posts === 2
      ? route.fulfill({ status: 500, json: { error: { code: "x", message: "It stopped." } } })
      : route.continue(),
  );
  await page.getByRole("button", { name: "Empty Trash" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete 101 essays forever?");
  await expect(dialog).toContainText("A reflection you began on one of these was not saved.");
  await dialog.getByRole("button", { name: "Delete forever" }).click();
  await expect(dialog).toContainText("100 essays were deleted before it stopped.");
  await expect(dialog).toContainText("Delete 1 essay forever?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("main .essay-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Empty Trash" }).click();
  await dialog.getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByText("1 essay was deleted.")).toBeVisible();
  await expect(page.getByText("Trash is empty.")).toBeVisible();
});

test("LIB-07: essays keep search in view and the same order in grid and list", async ({ server, page }) => {
  await writeEssays(server, page, ["Bell", "Ash", "Cove"]);
  await page.goto(`${server.url}/essays`);
  const titles = page.locator("main .essay-card h2");
  await expect(page.getByLabel("Search titles")).toBeVisible();
  const filters = page.getByRole("button", { name: /^Filters/ });
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Tag")).toBeHidden();
  await filters.click();
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Tag")).toBeVisible();

  const sort = page.getByRole("group", { name: "Sort" });
  await expect(sort.getByRole("button", { name: "Date changed, descending" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(titles).toHaveText(["Cove", "Ash", "Bell"]);
  await sort.getByRole("button", { name: "Title" }).click();
  await expect(sort.getByRole("button", { name: "Title" })).toHaveAttribute("aria-pressed", "true");
  await expect(sort.getByRole("button", { name: "Date changed, descending" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);
  await sort.getByRole("button", { name: "Title" }).click();
  await expect(titles).toHaveText(["Cove", "Bell", "Ash"]);
  await sort.getByRole("button", { name: "Title" }).click();
  await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);

  const view = page.getByRole("group", { name: "View" });
  for (const name of ["List", "Grid"]) {
    await view.getByRole("button", { name }).click();
    await expect(view.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);
  }

  await page.getByLabel("Search titles").fill("o");
  await page.getByLabel("Search titles").press("Enter");
  await expect(titles).toHaveText(["Cove"]);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);

  await page.getByRole("tab", { name: "Trash" }).click();
  await expect(page.getByText("Trash is empty.")).toBeVisible();
  await page.getByRole("tab", { name: "Archive" }).click();
  await expect(page.getByText("Archived essays keep their status and links.")).toBeVisible();
});

test("LIB-07 and UI-03: the library searches in view, filters behind Filters and switches by icon", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  const addBook = (title: string, more: object = {}) =>
    call<Book>(page, "POST", "/books", { title, author: "A. Vale", ...more });
  await addBook("The Night Ferry (Harbors, #3)", { status: "finished" });
  await addBook("A Winter Orchard", { status: "reading" });
  await addBook("The Slow Harbor (Harbors, #1)");
  await page.reload();
  const titles = page.locator("main li .world-link .serif");
  const added = ["The Slow Harbor (Harbors, #1)", "A Winter Orchard", "The Night Ferry (Harbors, #3)"];
  await expect(titles).toHaveText(added);

  const sort = page.getByRole("group", { name: "Sort" });
  await sort.getByRole("button", { name: "Title" }).click();
  const byTitle = ["A Winter Orchard", "The Night Ferry (Harbors, #3)", "The Slow Harbor (Harbors, #1)"];
  await expect(titles).toHaveText(byTitle);
  await sort.getByRole("button", { name: "Title" }).click();
  await expect(titles).toHaveText(byTitle.toReversed());
  await sort.getByRole("button", { name: "Title" }).click();
  await expect(titles).toHaveText(byTitle);

  const view = page.getByRole("group", { name: "View" });
  await expect(view.getByRole("button", { name: "Relaxed cards" })).toHaveAttribute("aria-pressed", "true");
  for (const name of ["Compact grid", "Relaxed cards", "List", "Map"]) {
    await view.getByRole("button", { name }).click();
    await expect(view.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(view.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await expect(titles).toHaveText(byTitle);
  }

  await page.getByLabel("Search by title, creator, series or ISBN").fill("harbor");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(titles).toHaveText(["The Night Ferry (Harbors, #3)", "The Slow Harbor (Harbors, #1)"]);

  const filters = page.getByRole("button", { name: /^Filters/ });
  await expect(page.getByLabel("Status", { exact: true })).toBeHidden();
  await filters.click();
  await page
    .getByRole("group", { name: "Status", exact: true })
    .getByRole("radio", { name: "Finished", exact: true })
    .check();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(titles).toHaveText(["The Night Ferry (Harbors, #3)"]);
  await expect(filters).toContainText("1");

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(titles).toHaveText(byTitle);
  await expect(page.getByLabel("Search by title, creator, series or ISBN")).toHaveValue("");
  await expect(filters).not.toContainText("1");
  await expect(sort.getByRole("button", { name: "Title" })).toHaveAttribute("aria-pressed", "true");
});

test("BW-25: an essay's card shows its book, that world and its creature, with the menu in its corner", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const book = await call<Book>(page, "POST", "/books", { title: "The Slow Harbor", status: "finished" });
  await call(page, "POST", "/essays", { title: "Tides", books: [book.id] });
  await page.goto(`${server.url}/essays`);
  const card = page.locator(".essay-card");
  await expect(card.getByText("About The Slow Harbor")).toBeVisible();
  // The planet, two plants and an empty place for the creature.
  await expect(card.locator("canvas")).toHaveCount(3);
  await expect(card.locator(".art-unshaped")).toHaveCount(1);
  const [edge, menu] = [(await card.boundingBox())!, (await menuButton(page, "Tides").boundingBox())!];
  expect(menu.width).toBeLessThanOrEqual(32);
  expect(edge.x + edge.width - (menu.x + menu.width)).toBeLessThanOrEqual(8);
  expect(menu.y - edge.y).toBeLessThanOrEqual(8);
});

test("BW-25: art that arrives late never brings back an earlier order", async ({ server, page }) => {
  await openReady(server, page, "/");
  for (const title of ["Alpha", "Beta"]) {
    const book = await call<Book>(page, "POST", "/books", { title: `Book ${title}` });
    await call(page, "POST", "/essays", { title, books: [book.id] });
  }
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/worlds/settle", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${server.url}/essays`);
  const titles = page.locator("main .essay-card h2");
  await expect(titles).toHaveText(["Beta", "Alpha"]);
  await page.getByRole("group", { name: "Sort" }).getByRole("button", { name: "Title" }).click();
  await expect(titles).toHaveText(["Alpha", "Beta"]);
  release();
  await expect(page.locator(".essay-card canvas").first()).toBeVisible();
  await expect(titles).toHaveText(["Alpha", "Beta"]);
});
