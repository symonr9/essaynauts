import type { Locator, Page } from "@playwright/test";
import { expect, leaveCrop, openMore, openReady, setDate, test } from "./support/app";

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const outside = (page: Page) => page.mouse.click(4, 4);
const openAdd = async (page: Page) => {
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await openMore(dialog);
  return dialog;
};
const asks = (page: Page) => page.getByRole("dialog", { name: "Are you sure you want to close this?" });
const date = (on: Page | Locator, name: string) => on.getByRole("group", { name, exact: true });

test("LIB-28: a reading date can be a year, a month or a day", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await dialog.getByLabel("Title (required)").fill("The Slow Tide");
  const started = date(dialog, "Started on");
  const finished = date(dialog, "Finished on");
  await expect(started.getByLabel("Day")).toBeDisabled();
  await started.getByLabel("Year").fill("2019");
  await finished.getByLabel("Month").selectOption("02");
  // A month needs its year, and the form says so before anything is sent.
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();
  await expect(finished.getByLabel("Year")).toBeFocused();
  await finished.getByLabel("Year").fill("2020");
  await finished.getByLabel("Day").selectOption("29");
  // 2021 has no such day, so only the day goes.
  await finished.getByLabel("Year").fill("2021");
  await expect(finished.getByLabel("Day")).toHaveValue("");
  await expect(finished.getByLabel("Month")).toHaveValue("02");
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();

  await expect(page.getByText("Finished Feb 2021")).toBeVisible();
  await page.getByRole("tab", { name: "Your reading" }).click();
  await expect(date(page, "Started on").getByLabel("Year")).toHaveValue("2019");
  await expect(date(page, "Started on").getByLabel("Month")).toHaveValue("");
  const again = date(page, "Finished on");
  await again.getByRole("button", { name: /^Today/ }).click();
  await expect(again.getByLabel("Day")).not.toHaveValue("");
  await again.getByLabel("Month").selectOption("");
  await expect(again.getByLabel("Day")).toBeDisabled();
  await again.getByLabel("Year").fill("2022");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Finished 2022")).toBeVisible();
});

test("LIB-29: the cover art shows the picture that will be saved, the newest first", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  const area = dialog.getByRole("group", { name: "Cover", exact: true });
  const art = area.locator(".cover-now .cover");
  await expect(art).toHaveAttribute("data-cover", "missing");
  await expect(area.getByLabel("Search with")).toHaveCount(0);
  await area.locator('input[type="file"]').setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: PIXEL,
  });
  await leaveCrop(page);
  await expect(art).toHaveAttribute("data-cover", "shown");
  // The browser's own file box said that no file was chosen while a picture was in use.
  await expect(area.locator('input[type="file"]')).toBeHidden();
  await expect(area.getByRole("button", { name: "Upload cover" })).toBeVisible();
  await area.getByRole("button", { name: "Remove this picture" }).click();
  await expect(art).toHaveAttribute("data-cover", "missing");
  await expect(area.getByRole("button", { name: "Upload cover" })).toBeFocused();
});

test("UI-10: a click outside closes a window, and asks first when something was entered", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  let dialog = await openAdd(page);
  await outside(page);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Add to library" })).toBeFocused();

  dialog = await openAdd(page);
  const title = dialog.getByLabel("Title (required)");
  await title.fill("The Slow Tide");
  for (const leave of [
    () => outside(page),
    () => page.keyboard.press("Escape"),
    () => dialog.getByRole("button", { name: "Close", exact: true }).click(),
  ]) {
    await leave();
    await expect(asks(page).getByRole("button", { name: "Keep editing" })).toBeFocused();
    await asks(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(title).toHaveValue("The Slow Tide");
  }
  // A press outside the question answers no. Chrome closes both windows on a second Escape, so nothing may be lost.
  await outside(page);
  await outside(page);
  await expect(asks(page)).toBeHidden();
  await title.press("End");
  for (let press = 0; press < 6; press++) await page.keyboard.press("Escape");
  await expect(title).toHaveValue("The Slow Tide");
  if (!(await asks(page).isVisible())) {
    await expect(title).toBeFocused();
    await outside(page);
  }
  await asks(page).getByRole("button", { name: "Discard and close" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Add to library" })).toBeFocused();
  dialog = await openAdd(page);
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("");
  await outside(page);
  await expect(dialog).toBeHidden();
});

test("UI-10: a window asks again when it is closed the moment its question was answered", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await dialog.getByLabel("Title (required)").fill("The Slow Tide");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  // Both presses arrive before the browser reports that the question closed.
  await asks(page)
    .getByRole("button", { name: "Keep editing" })
    .evaluate(async (keep: HTMLButtonElement) => {
      const question = keep.closest("dialog")!;
      const close = question.parentElement!.closest("dialog")!.querySelector("h2 ~ button")!;
      keep.click();
      // The question is gone, and the event that says so is still on its way.
      for (let turn = 0; turn < 20 && question.open; turn++) await Promise.resolve();
      (close as HTMLButtonElement).click();
    });
  await expect(asks(page).getByRole("button", { name: "Keep editing" })).toBeFocused();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("The Slow Tide");
});

test("UI-10: a window without a draft asks too, and one that saves as it goes does not", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays");
  await page.getByRole("button", { name: "Type or outline" }).click();
  const essay = page.getByRole("dialog", { name: "New essay" });
  await essay.getByRole("radio").nth(2).check();
  await outside(page);
  await asks(page).getByRole("button", { name: "Discard and close" }).click();
  await expect(essay).toBeHidden();

  await page.goto(`${server.url}/library`);
  const dialog = await openAdd(page);
  await dialog.getByLabel("Title (required)").fill("The Slow Tide");
  const tag = dialog.getByRole("combobox", { name: "Tags" });
  await tag.fill("sea");
  await tag.press("Enter");
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Slow Tide" })).toBeVisible();
  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Edit tags" }).click();
  const tags = page.getByRole("dialog", { name: "Tags" });
  await tags.getByLabel(/^Name of sea/).fill("ocean");
  await tags.getByRole("button", { name: "Rename sea" }).click();
  await expect(tags.getByLabel(/^Name of ocean/)).toHaveValue("ocean");
  await outside(page);
  await expect(tags).toBeHidden();
});

test("UI-10: a window stays while its save runs, and leaves the page free afterwards", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await dialog.getByLabel("Title (required)").fill("The Slow Tide");
  let send = () => {};
  const held = new Promise<void>((resolve) => (send = resolve));
  await page.route("**/api/books", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await held;
    await route.continue();
  });
  await outside(page);
  await expect(asks(page)).toBeVisible();
  await asks(page).getByRole("button", { name: "Keep editing" }).click();
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();
  await outside(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(asks(page)).toBeHidden();
  send();
  await expect(page.getByRole("heading", { level: 1, name: "The Slow Tide" })).toBeVisible();
  await page.getByRole("tab", { name: "Your reading" }).click();
  await expect(page.getByLabel("Your reflection")).toBeVisible();
});

test("UI-10: a new essay cannot be left halfway through its start", async ({ server, page }) => {
  await openReady(server, page, "/essays");
  await page.getByRole("button", { name: "Type or outline" }).click();
  const dialog = page.getByRole("dialog", { name: "New essay" });
  await dialog.getByRole("radio").nth(2).check();
  let send = () => {};
  const held = new Promise<void>((resolve) => (send = resolve));
  await page.route("**/api/essays", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await dialog.getByRole("button", { name: "Start writing" }).click();
  await outside(page);
  await expect(dialog).toBeVisible();
  await expect(asks(page)).toBeHidden();
  send();
  await expect(page).toHaveURL(/\/essays\/[0-9a-f-]+$/);
});

test("LIB-28: an anecdote takes a year, and dates read the same everywhere", async ({ server, page }) => {
  await openReady(server, page, "/notes/new?kind=anecdote");
  await page.getByLabel("What happened (required)").fill("We missed the last boat.");
  await setDate(page, "When it happened", "2019");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Happened 2019 ·", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await setDate(page, "When it happened", "2019-07-04");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Happened Jul 4, 2019 ·", { exact: false })).toBeVisible();
});

test("UI-10: a form's own Cancel and Discard ask first too", async ({ server, page }) => {
  await openReady(server, page, "/library");
  let dialog = await openAdd(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  dialog = await openAdd(page);
  const title = dialog.getByLabel("Title (required)");
  await title.fill("The Slow Tide");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await asks(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(title).toHaveValue("The Slow Tide");
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();
  // A form on a page asks in the same words.
  await page.getByRole("tab", { name: "Your reading" }).click();
  const thoughts = page.getByLabel("Your reflection");
  await thoughts.fill("Patience.");
  const discard = page.getByRole("button", { name: "Discard changes" });
  await discard.click();
  const ask = page.getByRole("dialog", { name: "Discard what you typed?" });
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(thoughts).toHaveValue("Patience.");
  await expect(discard).toBeFocused();
  await discard.click();
  await ask.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(thoughts).toHaveValue("");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeFocused();
});

test("UI-10: renaming a subject asks, and a reflection stays while its save runs", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/subjects");
  await page.getByLabel("New subject").fill("Trust");
  await page.getByRole("button", { name: "Add subject" }).click();
  const rename = page.getByRole("form", { name: "Rename subject" });
  const cancel = page.getByRole("dialog", { name: "Trust" }).getByRole("button", { name: "Cancel" });
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await cancel.click();
  await expect(rename).toBeHidden();
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await rename.getByLabel("Name").fill("Patience");
  await cancel.click();
  const ask = page.getByRole("dialog", { name: "Discard what you typed?" });
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(rename.getByLabel("Name")).toHaveValue("Patience");
  await cancel.click();
  await ask.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(rename).toBeHidden();

  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/reflections", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    await route.abort();
  });
  await page.getByRole("button", { name: "Write a reflection" }).click();
  const form = page.getByRole("form", { name: "New reflection" });
  await form.getByLabel("The claim (required)").fill("Trust takes time.");
  await form.getByLabel("What you think (required)").fill("Often.");
  await form.getByRole("button", { name: "Save reflection" }).click();
  await form.getByRole("button", { name: "Discard reflection" }).click({ force: true });
  await expect(ask).toBeHidden();
  answer();
  await expect(form).toContainText("What you typed is still here.");
  await expect(form.getByLabel("What you think (required)")).toHaveValue("Often.");

  // Closed while it saves, the form goes with the reply and leaves focus somewhere useful.
  await page.unroute("**/api/reflections");
  const slow = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/reflections", async (route) => {
    if (route.request().method() === "POST") await slow;
    await route.fallback();
  });
  await form.getByRole("button", { name: "Save reflection" }).click();
  await form.getByRole("button", { name: "Close" }).click();
  // Longer than the page keeps looking for a place to put focus.
  await page.waitForTimeout(400);
  answer();
  await expect(form).toBeHidden();
  await expect(page.getByRole("button", { name: "Write a reflection" })).toBeFocused();
});
