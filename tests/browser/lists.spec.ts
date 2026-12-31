import type { Page } from "@playwright/test";
import type { Book } from "../../src/features/library/shared/library";
import type { EssayPage } from "../../src/features/essays/shared/essays";
import { expect, openReady, sortBy, sortMenu, sortOrder, type TestServer, test } from "./support/app";
import { unlockFauna } from "./support/finds";

// TRASH-03, TRASH-04, LIB-07 and UI-03 on the Essays and Worlds lists.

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

async function addEssays(server: TestServer, page: Page, titles: string[]) {
  await openReady(server, page);
  for (const title of titles) await call(page, "POST", "/essays", { title });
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
  await addEssays(server, page, ["Third", "Second", "First"]);
  await page.goto(`${server.url}/essays`);
  await expect(page.locator("main .essay-card h2")).toHaveText(["First", "Second", "Third"]);

  const steps = [
    { tab: "Essays", item: "Archive", title: "Archive “Second”?", from: "active", to: "archive" },
    { tab: "Archive", item: "Unarchive", title: "Unarchive “Second”?", from: "archive", to: "active" },
    { tab: "Essays", item: "Delete", title: "Delete “Second”?", from: "active", to: "trash" },
    { tab: "Trash", item: "Restore", title: "Restore “Second”?", from: "trash", to: "active" },
  ] as const;
  for (const step of steps) {
    await page.getByRole("tab", { name: step.tab }).click();
    await choose(page, "Second", step.item);
    const dialog = page.getByRole("dialog", { name: step.title });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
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
  const dialog = page.getByRole("dialog", { name: "Delete “Untitled essay”?" });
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
  await page.getByRole("button", { name: "Write your answer" }).click();
  await page.getByLabel("The idea (required)").fill("An unsaved claim.");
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
  await expect(dialog).toContainText("You have an unsaved reflection on one of these.");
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

test("W-01 and LIB-07: essays keep search in view and the same order in grid and list", async ({
  server,
  page,
}) => {
  await addEssays(server, page, ["Bell", "Ash", "Cove"]);
  await page.goto(`${server.url}/essays`);
  const titles = page.locator("main .essay-card h2");
  await expect(page.getByLabel("Search titles")).toBeVisible();
  const filters = page.getByRole("button", { name: /^Filters/ });
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Tag")).toBeHidden();
  await filters.click();
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Tag")).toBeVisible();

  await expect(sortMenu(page)).toHaveAccessibleName("Sort: Date changed");
  await expect(sortOrder(page)).toHaveAccessibleName("Newest first. Reverse the order");
  await expect(titles).toHaveText(["Cove", "Ash", "Bell"]);
  await sortBy(page, "Title");
  await expect(sortOrder(page)).toHaveAccessibleName("A to Z. Reverse the order");
  await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);
  await sortOrder(page).click();
  await expect(titles).toHaveText(["Cove", "Bell", "Ash"]);
  await sortOrder(page).click();
  await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);

  const view = page.getByRole("group", { name: "View" });
  for (const name of ["List", "Grid"]) {
    await view.getByRole("button", { name }).click();
    await expect(view.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);
  }

  await page.getByLabel("Search titles").fill("COV");
  await page.getByLabel("Search titles").press("Enter");
  await expect(titles).toHaveText(["Cove"]);
  await page.getByLabel("Search titles").fill("nothing");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No essays found.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(titles).toHaveText(["Ash", "Bell", "Cove"]);

  await page.getByRole("tab", { name: "Trash" }).click();
  await expect(page.getByText("Trash is empty.")).toBeVisible();
  await page.getByRole("tab", { name: "Archive" }).click();
  await expect(page.getByText("Essays you archive will show up here.")).toBeVisible();
});

test("BW-25: an essay's card shows its Fauna and that planet, with the menu in its corner", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const book = await call<Book>(page, "POST", "/books", { title: "The Slow Harbor", status: "finished" });
  const { id } = await call<{ id: string }>(page, "POST", "/essays", { title: "Tides", books: [book.id] });
  await page.goto(`${server.url}/essays`);
  const card = page.locator(".essay-card");
  await expect(card.getByText("Fauna not found yet")).toBeVisible();
  await expect(card).not.toContainText("The Slow Harbor");
  const [edge, menu] = [(await card.boundingBox())!, (await menuButton(page, "Tides").boundingBox())!];
  expect(menu.width).toBeLessThanOrEqual(32);
  expect(edge.x + edge.width - (menu.x + menu.width)).toBeLessThanOrEqual(8);
  expect(menu.y - edge.y).toBeLessThanOrEqual(8);

  await unlockFauna(page, id, "Tides");
  await page.reload();
  await expect(card.getByText(/isn’t placed yet$/)).toBeVisible();
  await card.getByRole("button", { name: /^Place / }).click();
  const picker = page.getByRole("dialog", { name: /^Place / });
  await picker.getByRole("radio").first().check();
  await picker.getByRole("button", { name: /^Place on / }).click();
  await expect(card.getByText(/ lives on /)).toBeVisible();
  await expect(card.locator("canvas")).toHaveCount(2);
  await card
    .getByText(/ lives on /)
    .getByRole("link")
    .click();
  await expect(page.getByRole("region", { name: "Lives here" }).getByRole("listitem")).toHaveCount(1);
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
  await sortBy(page, "Title");
  await expect(titles).toHaveText(["Alpha", "Beta"]);
  release();
  await expect(page.locator(".essay-card .art-unshaped").first()).toBeVisible();
  await expect(titles).toHaveText(["Alpha", "Beta"]);
});
