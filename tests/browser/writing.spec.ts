import type { Page } from "@playwright/test";
import fs from "node:fs";
import { expect, openReady, test } from "./support/app";
import { essayOption, writeIn } from "./support/essay";

const body = (page: Page) => page.getByRole("textbox", { name: "Essay text", exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

async function startEssay(page: Page, title: string) {
  await page.getByLabel("Essay title").fill(title);
  await body(page).click();
}

async function downloaded(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), essayOption(page, "Download Markdown")]);
  return { name: file.suggestedFilename(), text: fs.readFileSync(await file.path(), "utf8") };
}

test("W-01: a formatted essay survives a forced stop", async ({ server, page, external }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/\/essays\/[0-9a-f-]{36}$/);
  await startEssay(page, "Trust");
  await page.keyboard.type("## A gate\nThe **gate** stays open.\n");
  await saved(page);
  const url = page.url();
  await server.kill();
  await server.start();
  await openReady(server, page, new URL(url).pathname);
  await expect(page.getByLabel("Essay title")).toHaveValue("Trust");
  await expect(body(page).getByRole("heading", { name: "A gate" })).toBeVisible();
  await expect(body(page).locator("strong")).toHaveText("gate");
  expect((await downloaded(page)).text).toContain("# Trust\n\n## A gate\n\nThe **gate** stays open.");
  expect(external).toEqual([]);
});

test("SAVE-01: a title typed as the editor appears is saved", async ({ server, page }) => {
  await openReady(server, page, "/");
  // Type as soon as the field exists, which is before the page has finished starting.
  await page.addInitScript(() => {
    const look = new MutationObserver(() => {
      const field = document.querySelector<HTMLInputElement>('input[aria-label="Essay title"]');
      if (!field) return;
      look.disconnect();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "Typed early");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    look.observe(document, { childList: true, subtree: true });
  });
  await page.goto(`${server.url}/essays/new`);
  await expect(page.getByLabel("Essay title")).toHaveValue("Typed early");
  await saved(page);
  await page.goto(`${server.url}/essays`);
  await expect(page.getByRole("link", { name: "Typed early" })).toBeVisible();
});

test("W-02 and SAVE-01: a failed save keeps the text open, downloadable and unconfirmed", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await startEssay(page, "April");
  await page.keyboard.type("April");
  await saved(page);
  await server.fault("abort");
  await page.keyboard.type(" May");
  await expect(page.getByRole("alert").filter({ hasText: "out of space" })).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
  expect((await downloaded(page)).text).toContain("April May");
  // Leaving is refused while the text is unsaved, and Quit is refused too.
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(body(page)).toContainText("April May");
  await page.getByRole("link", { name: "Back to Home" }).click();
  await expect(body(page)).toContainText("April May");
  expect((await server.control("stop")).status).toBe(409);
  await server.fault("clear");
  // The refused Quit asks the tab to save once more. That save may succeed before Retry is needed.
  const status = page.locator(".save-status");
  await expect(status).toHaveText(/^(Not saved|Saved)$/);
  if ((await status.innerText()) === "Not saved") {
    await page
      .getByRole("button", { name: "Retry" })
      .click({ timeout: 3000 })
      .catch(() => {});
  }
  await saved(page);
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  await page.getByRole("link", { name: "April" }).click();
  await expect(body(page)).toHaveText("April May");
});

test("DESK-02: Quit saves open text before it stops", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await startEssay(page, "Last");
  await page.keyboard.type("last words");
  expect((await server.stop()).status).toBe(200);
  await server.start();
  await openReady(server, page, "/essays");
  await page.getByRole("link", { name: "Last" }).click();
  await expect(body(page)).toHaveText("last words");
});

test("SAVE-02: a second tab reads until it takes over", async ({ server, page, context }) => {
  await openReady(server, page, "/essays/new");
  await startEssay(page, "One writer");
  await page.keyboard.type("first");
  await saved(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText("Another tab is writing")).toBeVisible();
  await expect(body(second)).toHaveAttribute("contenteditable", "false");
  await second.getByRole("button", { name: "Write here instead" }).click();
  await expect(body(second)).toHaveAttribute("contenteditable", "true");
  await expect(page.getByText("Another tab is writing")).toBeVisible();
});

test("ED-08: unfinished Markdown survives, switches both ways unchanged and converts when fixed", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await startEssay(page, "Source");
  await writeIn(page, "Markdown");
  const source = page.getByLabel("Essay text in Markdown");
  await source.fill("- one\n  - two\n\nWaiting.[^gate]");
  await saved(page);
  await page.reload();
  await expect(source).toHaveValue("- one\n  - two\n\nWaiting.[^gate]");
  await writeIn(page, "Visual");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(body(page)).toContainText("Waiting.");
  await saved(page);
  await writeIn(page, "Markdown");
  await expect(source).toHaveValue("- one\n  - two\n\nWaiting.[^gate]");
  await source.fill("- one\n  - two\n\nWaiting.[^gate]\n\n[^gate]: Who waits?");
  await saved(page);
  await writeIn(page, "Visual");
  await expect(body(page).getByRole("listitem").filter({ hasText: "two" }).last()).toBeVisible();
  await expect(body(page).locator("sup")).toHaveText("[gate]");
  await saved(page);
  expect((await downloaded(page)).text).toContain("[^gate]: Who waits?");
});

test("ED-06 and ED-05: each essay keeps its sidebar, type and target", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await startEssay(page, "Closed");
  await saved(page);
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(page.getByRole("complementary", { name: "Writing sidebar" })).toHaveCount(0);
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  await page.getByRole("button", { name: "Type or outline" }).click();
  await page.getByRole("radio", { name: /Book review/ }).check();
  await page.getByRole("checkbox", { name: /Mini-essay/ }).check();
  await page.getByRole("button", { name: "Start writing" }).click();
  await page.getByRole("tab", { name: "Properties" }).click();
  await expect(page.getByLabel("Essay type")).toHaveValue("review");
  await page.getByRole("button", { name: "Expand to essay" }).click();
  await expect(page.getByRole("button", { name: "Set a 500-word target" })).toBeVisible();
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  await page.getByRole("link", { name: "Closed" }).click();
  await expect(page.getByRole("button", { name: "Show sidebar" })).toBeVisible();
});

test("TRASH-01: an essay goes to Trash, returns and is deleted only after a choice", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await startEssay(page, "Kept");
  await page.evaluate(() => navigator.clipboard?.writeText("").catch(() => {}));
  await writeIn(page, "Markdown");
  await page.getByLabel("Essay text in Markdown").fill("gate ".repeat(500));
  await saved(page);
  await page.getByRole("tab", { name: "Properties" }).click();
  await page.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect(page.getByText("Fauna unlocked")).toBeVisible();
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  const choose = async (item: string) => {
    await page.getByRole("button", { name: "Actions for Kept" }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  await choose("Delete");
  await page.getByRole("dialog").getByRole("button", { name: "Move to Trash" }).click();
  await page.getByRole("tab", { name: "Trash" }).click();
  await choose("Delete forever");
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Delete forever" });
  await expect(confirm).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await choose("Restore");
  await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
  await page.getByRole("tab", { name: "Essays" }).click();
  await expect(page.getByRole("link", { name: "Kept" })).toBeVisible();
});

test("AUTO-06 and ED-08: pasted pages keep structure and lose scripts and trackers", async ({
  server,
  page,
  external,
}) => {
  await openReady(server, page, "/essays/new");
  await startEssay(page, "Paste");
  await body(page).evaluate((element) => {
    const data = new DataTransfer();
    data.setData(
      "text/html",
      `<h2>Títle</h2><p onclick="x()">שלום <b>bold</b> <a href="https://example.test/a?utm_source=x&id=1">link</a></p>
       <script>window.ran = true</script><img src="https://example.test/pixel.gif" width="1" height="1">
       <table><tr><td align="left;position:fixed;inset:0" colspan="5000000">cell</td></tr></table>`,
    );
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    // Firefox ignores clipboard data given to the constructor.
    Object.defineProperty(event, "clipboardData", { value: data });
    element.dispatchEvent(event);
  });
  await saved(page);
  await expect(body(page).getByRole("heading", { name: "Títle" })).toBeVisible();
  await expect(body(page).locator("td")).toHaveCSS("position", "static");
  await saved(page);
  const { text } = await downloaded(page);
  expect(text).toContain("## Títle");
  expect(text).toContain("שלום **bold** [link](https://example.test/a?id=1)");
  expect(text).not.toContain("pixel");
  expect(await page.evaluate(() => "ran" in window)).toBe(false);
  await body(page).press("Control+z");
  await expect(body(page)).not.toContainText("bold");
  expect(external).toEqual([]);
});

test("ED-01: a table can be added to a reopened essay that ends with a footnote", async ({
  server,
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openReady(server, page, "/essays/new");
  await startEssay(page, "Ends with a note");
  await writeIn(page, "Markdown");
  await page.getByLabel("Essay text in Markdown").fill("Waiting.[^1]\n\n[^1]: Who waits?");
  await saved(page);
  await writeIn(page, "Visual");
  await expect(body(page).locator("aside")).toHaveText("Who waits?");
  await saved(page);
  await page.reload();
  // Safari takes focus in the middle of this command.
  await page.getByRole("button", { name: "Table" }).click();
  await expect(body(page).locator("table")).toBeVisible();
  await saved(page);
  expect((await downloaded(page)).text).toContain("[^1]: Who waits?");
  expect(errors).toEqual([]);
});
