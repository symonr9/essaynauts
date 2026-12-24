import type { Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { expect, openReady, type TestServer, test } from "./support/app";

/** Where an import looks for files, inside the disposable library of the test. */
async function folderOf(page: Page) {
  const folder = await page.locator(".import-path code").textContent();
  fs.mkdirSync(folder!, { recursive: true });
  return folder!;
}

async function call(server: TestServer, page: Page, method: string, where: string, data?: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.fetch(`${server.url}/api${where}`, {
    method,
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.ok(), await reply.text()).toBe(true);
  return reply.json();
}

const paste = async (page: Page, text: string) => {
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByLabel("Your notes").fill(text);
  await page.getByRole("form", { name: "Paste text" }).getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Review your import" })).toBeFocused();
};
const importButton = (page: Page) => page.getByRole("button", { name: /^Import [\d,]+ Notes?$/ });

const SAND = `book: Dunes of Glass
author: Ada Example
tags: sand

## A quiet start
The desert is a character here.

## Chapter 3

> The wind kept no promises.
page: 12
note: Compare the opening.

## Book: Glas Dunes
An afterthought.
`;

test("NF-04 NF-05 NF-15: review files from the folder, import, repeat and undo", async ({ server, page }) => {
  await openReady(server, page, "/notes");
  await call(server, page, "POST", "/books", { title: "Dunes of Glass", author: "Ada Example" });
  await page.getByRole("link", { name: "Import notes" }).click();
  const folder = await folderOf(page);
  fs.writeFileSync(path.join(folder, "sand.md"), SAND);
  fs.writeFileSync(path.join(folder, "picture.png"), "x");
  await page.getByRole("button", { name: "Check again" }).click();
  const files = page.getByRole("list", { name: "Files in the folder" });
  await expect(files.getByRole("listitem")).toHaveCount(2);
  await expect(files).toContainText("Cannot be read");
  await page.getByRole("button", { name: "Review 3 Notes" }).click();

  await expect(page.getByRole("heading", { name: "1 work to match" })).toBeVisible();
  await expect(importButton(page)).toHaveText("Import 2 Notes");
  // Choosing a Note changes nothing about what is imported.
  await page.getByRole("checkbox", { name: "Select: The wind kept no promises." }).check();
  await expect(importButton(page)).toHaveText("Import 2 Notes");

  await page.getByRole("button", { name: "Work for “Glas Dunes”" }).click();
  await page.getByRole("menuitem", { name: "Choose from your library…" }).click();
  await page.getByRole("dialog").getByText("Dunes of Glass").click();
  await expect(page.getByRole("heading", { name: "Every work is matched" })).toBeVisible();
  await expect(importButton(page)).toHaveText("Import 3 Notes");

  await page.getByRole("button", { name: /^Open: .*The desert is a character/ }).click();
  await expect(page.getByRole("heading", { name: "Edit this Note" })).toBeFocused();
  await expect(page.getByRole("region", { name: "What the file says" })).toContainText("A quiet start");
  const text = page.getByLabel("Text", { exact: true });
  await text.fill("The desert is a character.");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByLabel("Exact words")).toHaveValue("The wind kept no promises.");
  await expect(page.getByLabel("Page", { exact: true })).toHaveValue("12");
  await page.getByRole("button", { name: "Back to the list" }).click();
  await expect(page.getByRole("button", { name: "Open: The wind kept no promises." })).toBeFocused();

  // The review is still there after leaving.
  await page.goto(`${server.url}/notes`);
  await page.getByRole("link", { name: "Continue import" }).click();
  await expect(page.getByRole("button", { name: "Open: The desert is a character." })).toBeVisible();
  expect((await call(server, page, "GET", "/notes")).total).toBe(0);

  await importButton(page).click();
  await expect(page.getByRole("heading", { name: "3 Notes imported" })).toBeFocused();

  // Editing an imported Thought keeps the work it is from.
  await page.getByRole("link", { name: "The desert is a character." }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("group", { name: "Where it is from" })).toContainText("Dunes of Glass");
  await page.getByLabel("Your thought (required)").fill("The desert speaks.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  const { notes } = await call(server, page, "GET", "/notes");
  const edited = notes.find((note: { title?: string; text?: string }) =>
    JSON.stringify(note).includes("The desert speaks."),
  );
  expect(await call(server, page, "GET", `/notes/${edited.id}`)).toMatchObject({
    source: { title: "Dunes of Glass" },
  });

  // The folder offers only what is new.
  await page.goto(`${server.url}/notes/import`);
  await expect(files).toContainText("Imported");
  await expect(page.getByRole("button", { name: /^Review/ })).toHaveCount(0);
  fs.appendFileSync(path.join(folder, "sand.md"), "\n## Book: Dunes of Glass\nSomething new.\n");
  await page.getByRole("button", { name: "Check again" }).click();
  await page.getByRole("button", { name: "Review 1 Note" }).click();
  await expect(importButton(page)).toHaveText("Import 1 Note");
  await expect(page.getByRole("tab", { name: "Already imported 3" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel import" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel import" }).click();

  await page.getByRole("button", { name: "See it" }).click();
  await page.getByRole("button", { name: "Move these to Trash" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByRole("heading", { name: "2 Notes moved to Trash" })).toBeVisible();
  await expect(page.getByText("1 Note stayed")).toBeVisible();
});

test("NF-13: change many Notes over more than one page, then undo", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  const many = (name: string, count: number) =>
    Array.from({ length: count }, (_, index) => `## ${name} ${index + 1}\nBody.`).join("\n\n");
  await paste(page, `tags: a\n\n${many("First", 70)}\n\ntags: b\n\n`);
  const status = page.getByRole("group", { name: "Change the selected Notes" }).getByRole("status");
  const boxes = page.getByRole("list").getByRole("checkbox");
  await boxes.nth(1).check();
  await boxes.nth(4).click({ modifiers: ["Shift"] });
  await expect(status).toHaveText("4 selected");
  await page.getByRole("button", { name: "Select all 70", exact: true }).click();
  await expect(status).toHaveText("70 selected");

  await page.getByRole("button", { name: "Tags", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Add").fill("later");
  await page.getByRole("button", { name: "Change tags" }).click();
  await expect(page.locator("[data-row]").first()).toContainText("later");
  // The Notes stay in this list, so they stay selected for the next change.
  await expect(status).toHaveText("70 selected");
  await page.getByRole("button", { name: "Undo last change" }).click();
  await expect(page.locator("[data-row]").first()).not.toContainText("later");

  // No Quote stands above these.
  await boxes.nth(0).check();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Make it the comment of the Quote above" }).click();
  await expect(page.getByRole("dialog")).toContainText("Some Notes cannot take this change");
  await page.getByRole("dialog").getByRole("button", { name: "OK" }).click();

  await page.getByRole("button", { name: "Leave out", exact: true }).click();
  await expect(importButton(page)).toHaveText("Import 69 Notes");
  await page.getByRole("searchbox", { name: "Find in these Notes" }).fill("First 7");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Select all 2", exact: true })).toBeVisible();
  await importButton(page).click();
  await expect(page.getByRole("heading", { name: "69 Notes imported" })).toBeVisible();
  await expect(page.getByText("1 Note left out.")).toBeVisible();
});

test("NF-04: the keyboard and a 320 px window are enough", async ({ server, page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openReady(server, page, "/notes/import");
  const fits = () =>
    expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(0);
  await fits();
  const press = async (
    name: string | RegExp,
    role: "button" | "checkbox" | "menuitem" | "tab" = "button",
  ) => {
    await page.getByRole(role, { name }).first().focus();
    await page.keyboard.press(role === "checkbox" ? "Space" : "Enter");
  };
  await press("Paste text");
  await expect(page.getByLabel("Your notes")).toBeFocused();
  await page.keyboard.insertText(`book: Unknown Work\n\n## One\nA line.\n\n## Two\nAnother.`);
  await page.getByRole("form", { name: "Paste text" }).getByRole("button", { name: "Review" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Review your import" })).toBeFocused();
  await fits();
  await expect(page.getByRole("tab", { name: "Needs a choice 2" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await fits();
  await press(/^Select: /, "checkbox");
  await press("Change selected");
  await fits();
  await press("Leave out", "menuitem");
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await press("Work for “Unknown Work”");
  await press("No work", "menuitem");
  await expect(importButton(page)).toHaveText("Import 1 Note");
  await press("Ready 1", "tab");
  await press(/^Open: /);
  await expect(page.getByRole("heading", { name: "Edit this Note" })).toBeFocused();
  await fits();
  await press("Back to the list");
  await press("Import 1 Note");
  await expect(page.getByRole("heading", { name: "1 Note imported" })).toBeFocused();
  await fits();
});

test("NF-14: the page and Help give the same steps, and the example imports", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  const example = (await page.getByRole("region", { name: "An example file" }).textContent())!;
  const steps = await page.locator(".import-guide li").allTextContents();
  expect(steps.length).toBeGreaterThan(5);
  await paste(page, example);
  await page.getByRole("button", { name: "Work for “Dune, Frank Herbert”" }).click();
  await page.getByRole("menuitem", { name: "Add to your library…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(importButton(page)).toHaveText("Import 2 Notes");
  await importButton(page).click();
  await expect(page.getByText("1 work was added to your library.")).toBeVisible();

  await page.getByRole("button", { name: "About Notes" }).click();
  const help = page.getByRole("dialog");
  let all = "";
  for (;;) {
    all += await help.innerText();
    const next = help.getByRole("button", { name: "Next" });
    if (!(await next.isVisible()) || (await next.isDisabled())) break;
    if ((await next.getAttribute("aria-disabled")) === "true") break;
    await next.click();
  }
  for (const step of steps) expect(all).toContain(step);
});

test("NF-04: typing that was not saved is never left out without a word", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  await paste(page, "## One\nA line.\n\n## Two\nAnother.");
  await page
    .getByRole("button", { name: /^Open: / })
    .first()
    .click();
  await page.getByLabel("Text", { exact: true }).fill("My own words.");
  await page.getByRole("button", { name: "Back to the list" }).click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await page.getByRole("link", { name: "Notes", exact: true }).first().click();
  await page.getByRole("link", { name: "Continue import" }).click();
  await expect(page.getByText("What you typed in 1 Note is not saved yet.")).toBeVisible();
  await importButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "Open it" }).click();
  await expect(page.getByLabel("Text", { exact: true })).toHaveValue("My own words.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await importButton(page).click();
  await expect(page.getByRole("heading", { name: "2 Notes imported" })).toBeFocused();
  await expect(page.getByRole("link", { name: "My own words." })).toBeVisible();
  // The box is empty again, so nothing warns when the tab closes.
  await page.getByRole("button", { name: "Import more" }).click();
  await expect(page.getByRole("heading", { name: "Import notes", level: 1 })).toBeFocused();
  await expect(page.getByLabel("Your notes")).toHaveCount(0);
});

test("NF-13: focus and selection follow the list", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  await paste(page, "# A\nOne.\n\n# B\nTwo.\n\n# C\nThree.");
  const box = (name: RegExp) => page.getByRole("checkbox", { name });
  await box(/Select: A/).check();
  await page.getByRole("button", { name: "Leave out", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await expect(box(/Select: B/)).toBeFocused();
  // Reading the files another way gives Notes other places, so nothing stays chosen.
  await box(/Select: C/).check();
  await page.getByText("How this was read").click();
  await page.getByLabel("Each heading starts a Note").click();
  const again = page.getByRole("button", { name: "Read again" });
  await again.click();
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await expect(page.getByText("None selected")).toBeVisible();
});

test("NF-04: replacing an import from another tab shows the new one", async ({ server, page, context }) => {
  await openReady(server, page, "/notes/import");
  const other = await context.newPage();
  await other.goto(`${server.url}/notes/import`);
  await expect(other.getByRole("button", { name: "Paste text" })).toBeVisible();
  await paste(page, "The first one.");
  await other.route("**/api/note-imports?replace=yes", async (route) => {
    // Long enough for anything that wrongly asks for the old import to be answered first.
    await other.waitForTimeout(500);
    await route.continue();
  });
  await other.getByRole("button", { name: "Paste text" }).click();
  await other.getByLabel("Your notes").fill("The second one.");
  await other.getByRole("form", { name: "Paste text" }).getByRole("button", { name: "Review" }).click();
  await other.getByRole("button", { name: "Replace it" }).click();
  await expect(other.getByRole("button", { name: "Open: The second one." })).toBeVisible();
});

test("NF-13: losing unsaved text and losing saved edits are two questions", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  await call(server, page, "POST", "/books", { title: "Emma", author: "Jane Austen" });
  await paste(page, "# A\nOne.\n\n# B\nTwo.");
  const text = page.getByLabel("Text", { exact: true });
  await page.getByRole("button", { name: /^Open: A/ }).click();
  await text.fill("Saved words.");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(text).toHaveValue(/Two\./);
  await page.getByRole("button", { name: "Choose from your library" }).click();
  await page.getByRole("dialog").getByText("Emma").click();
  await expect(page.getByRole("button", { name: "Change work" })).toBeVisible();
  await page.getByRole("link", { name: "Notes", exact: true }).first().click();
  await page.getByRole("link", { name: "Continue import" }).click();

  // The work that was chosen is still named.
  await page.getByRole("button", { name: "Open it" }).click();
  await expect(page.getByRole("group", { name: "Work", exact: true })).toContainText("Emma, Jane Austen");
  await page.getByRole("link", { name: "Notes", exact: true }).first().click();
  await page.getByRole("link", { name: "Continue import" }).click();

  await page.getByText("How this was read").click();
  await page.getByLabel("Each heading starts a Note").click();
  await expect(page.getByRole("dialog")).toContainText("is not saved and would be lost");
  await page.getByRole("button", { name: "Read again" }).click();
  await expect(page.getByRole("dialog")).toContainText(/1 Note/);
  await expect(page.getByRole("dialog")).not.toContainText("is not saved");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open: Saved words." })).toBeVisible();
});

test("NF-13: a late Select all does not select in another list", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  await paste(page, "One.\n\n> Two.");
  let answer = () => {};
  const waited = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/positions?**", async (route) => {
    await waited;
    await route.continue();
  });
  await page
    .getByRole("button", { name: /^Select all/ })
    .first()
    .click();
  await page.getByRole("tab", { name: /^Left out/ }).click();
  const reply = page.waitForResponse(/positions/);
  answer();
  await (await reply).finished();
  await page.getByRole("tab", { name: /^Ready/ }).click();
  await expect(page.locator("[data-row] input").first()).not.toBeChecked();
  await expect(page.getByText("None selected")).toBeVisible();
});

test("NF-16 NF-17: passages with blank lines, joined and cleaned up", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  const passage = "A line that a camera read from the page of a book, again and again. ".repeat(8).trim();
  await paste(
    page,
    `The Quiet Harbor\nAda Example\n\n${passage}\n\n${passage} Twice.\n\n${passage} Thrice.\n\n# Storms\n\nA com-munity of “gulls.”24 I's loud,\n\nand it goes on.`,
  );
  // Nothing has to be chosen for a note that looks like this.
  await expect(page.locator("[data-row]")).toHaveCount(5);
  await expect(page.getByRole("checkbox", { name: /^Decide from/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /^Each blank line starts a Note/ }).click();
  await expect(page.getByRole("checkbox", { name: /^Decide from/ })).not.toBeChecked();
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await page.getByRole("checkbox", { name: /^Decide from/ }).click();
  await expect(page.locator("[data-row]")).toHaveCount(5);
  await expect(page.getByText("“The Quiet Harbor, Ada Example”")).toBeVisible();
  await expect(page.locator("[data-row]").last()).toContainText("Storms");

  const rows = page.getByRole("checkbox", { name: /^Select: / });
  await rows.nth(3).check();
  await rows.nth(4).check();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Join/ }).click();
  await expect(page.locator("[data-row]")).toHaveCount(4);

  await rows.nth(3).check();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Clean up/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Mend words/ }).check();
  await expect(dialog.getByRole("status")).toHaveText("1 repair");
  await dialog.getByRole("checkbox", { name: /^Remove footnote/ }).check();
  await dialog.getByRole("checkbox", { name: /^Fix letters/ }).check();
  await expect(dialog.getByRole("status")).toHaveText("3 repairs");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/clean.png` });
  await dialog.getByRole("checkbox", { name: /^com-munity becomes community$/ }).uncheck();
  await dialog.getByRole("button", { name: "Clean up 1 Note" }).click();
  await expect(page.locator("[data-row]").last()).toContainText(
    "A com-munity of “gulls.” It's loud, and it goes on.",
  );
  await page.getByRole("button", { name: "Undo last change" }).click();
  await expect(page.locator("[data-row]").last()).toContainText("24 I's loud");
  if (process.env.SHOTS) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${process.env.SHOTS}/passages.png`, fullPage: true });
  }
});

test("NF-19: whose words they are and how long Quotes are divided", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  const long = (word: string) =>
    `${word} keeps the harbor quiet while the boats come home at night. `.repeat(8).trim();
  await paste(
    page,
    `The Quiet Harbor\nAda Example\n\n# After ten winters\n\n${long("Patience")}\n${long("Work")}\n${long("Rest")}\n\n## regret\n\n${long("Regret")}\n\n# from Mara von Example\n\nTo her\n\n${long("Hope")}\n\n${long("Rope")}`,
  );
  await page
    .getByRole("button", { name: /^Add/ })
    .or(page.getByRole("button", { name: /^Work for/ }))
    .first()
    .click();
  await page.getByRole("menuitem", { name: /^Add to your library/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: "Import 4 Notes" })).toBeVisible();
  // The list was read before the change below and arrives after it.
  let release = () => {};
  const changed = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    /\/rows\?.*ready/,
    async (route) => {
      const response = await route.fetch();
      await changed;
      await route.fulfill({ response }).catch(() => {});
    },
    { times: 1 },
  );
  const held = page.waitForRequest(/\/rows\?.*ready/);
  await page.getByRole("tab", { name: /^Ready/ }).click();
  await held;
  const looks = page.getByRole("region", { name: "Worth a look" });
  const whose = looks.getByRole("button", { name: /^Whose words/ });
  await expect(whose).toContainText("Ada Example");
  await whose.click();
  await page.getByRole("menuitemradio", { name: "Mara von Example" }).click();
  await expect(whose).toContainText("Mara von Example");
  release();
  await expect(page.locator("[data-row]").last()).toContainText("Said by Mara von Example");
  const how = looks.getByRole("button", { name: /^How to import/ });
  await expect(how).toContainText("One Quote");
  await how.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(how).toContainText("3 Quotes");
  await expect(how).toBeFocused();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/looks.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  if (process.env.SHOTS) {
    await looks.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.SHOTS}/looks-narrow.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "Import 6 Notes" }).click();
  await expect(page.getByRole("heading", { name: /6 Notes/ })).toBeVisible();
});
