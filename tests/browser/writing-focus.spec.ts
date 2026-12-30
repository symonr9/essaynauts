import type { Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";
import { writeIn } from "./support/essay";

// O-04: keyboard and screen reader users keep their place, and problems stay in view.

const body = (page: Page) => page.getByRole("textbox", { name: "Essay text", exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

test("O-04: a failed save stays in view without flicker and gives focus back", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await writeIn(page, "Markdown");
  await page.getByLabel("Essay text in Markdown").fill("A line.\n\n".repeat(80));
  await saved(page);
  await writeIn(page, "Visual");
  await saved(page);
  // PLANET-11: Properties counts the words until Fauna. It changes with the words and is never read aloud.
  await page.getByRole("tab", { name: "Properties" }).click();
  await expect(page.getByRole("region", { name: "Fauna" })).toContainText("160 of 500 words");
  await page.evaluate(() => {
    const counts = { alerts: 0, spoken: 0 };
    Object.assign(window, { counts });
    new MutationObserver((changes) => {
      for (const change of changes) {
        const target = change.target as HTMLElement;
        if (target.parentElement?.closest('[role="status"]')) counts.spoken++;
        for (const node of change.addedNodes) {
          if (node instanceof HTMLElement && node.querySelector('[role="alert"]')) counts.alerts++;
        }
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  for (const word of ["one", "two", "three"]) {
    await body(page).locator("p").nth(40).click();
    await page.keyboard.type(word);
    await saved(page);
  }
  expect(await page.evaluate(() => (window as never as { counts: object }).counts)).toEqual({
    alerts: 0,
    spoken: 0,
  });
  await server.fault("abort");
  for (const word of [" four", " five", " six"]) {
    await page.keyboard.type(word);
    await page.waitForTimeout(700);
  }
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeInViewport();
  expect(await page.evaluate(() => (window as never as { counts: { alerts: number } }).counts.alerts)).toBe(
    1,
  );
  await server.fault("clear");
  await retry.focus();
  await page.keyboard.press("Enter");
  await saved(page);
  await expect(retry).toHaveCount(0);
  await expect(body(page)).toBeFocused();
});

test("O-04: list actions move focus to the next essay", async ({ server, page }) => {
  for (const title of ["Third", "Second", "First"]) {
    await openReady(server, page, "/essays/new");
    await page.getByLabel("Essay title").fill(title);
    await saved(page);
  }
  await page.goto(`${server.url}/essays`);
  /** Open an essay's menu by keyboard and choose an item. */
  const choose = async (title: string, item: string) => {
    await page.getByRole("button", { name: `Actions for ${title}` }).press("Enter");
    await page.getByRole("menuitem", { name: item }).press("Enter");
  };
  await choose("Second", "Delete");
  await page.getByRole("dialog").getByRole("button", { name: "Move to Trash" }).press("Enter");
  await expect(page.getByRole("link", { name: "Third" })).toBeFocused();
  await choose("Third", "Delete");
  await page.getByRole("dialog").getByRole("button", { name: "Move to Trash" }).press("Enter");
  await expect(page.getByRole("link", { name: "First" })).toBeFocused();
  await page.getByRole("tab", { name: "Trash" }).click();
  await choose("Third", "Delete forever");
  await page.getByRole("dialog").getByRole("button", { name: "Delete forever" }).press("Enter");
  await expect(page.getByText("1 essay was deleted.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Actions for Second" })).toBeFocused();
});

test("O-04: the toolbar keeps one tab stop and its style menu keeps focus", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  const style = toolbar.getByRole("button", { name: /^Text style/ });
  await body(page).click();
  await page.keyboard.type("gate");
  await expect(style).toHaveAccessibleName("Text style: Normal text");
  await style.focus();
  await page.keyboard.press("Enter");
  const styles = page.getByRole("menu", { name: "Text style" });
  await expect(styles.getByRole("menuitemradio", { name: "Normal text" })).toBeFocused();
  await expect(styles.getByRole("menuitemradio", { name: "Normal text" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(style).toBeFocused();
  await page.keyboard.press("Enter");
  await styles.getByRole("menuitemradio", { name: "Heading 2" }).press("Enter");
  await expect(style).toHaveAccessibleName("Text style: Heading 2");
  await expect(body(page).getByRole("heading", { level: 2 })).toHaveText("gate");
  await toolbar.getByRole("button", { name: "Bold" }).focus();
  await body(page).press("Control+End");
  await toolbar.getByRole("button", { name: "Table" }).click();
  await expect(toolbar.getByRole("button", { name: "Add row" })).toBeVisible();
  const stops = () =>
    toolbar
      .locator("button, select")
      .evaluateAll((all) => all.filter((item) => (item as HTMLElement).tabIndex === 0).length);
  await expect.poll(stops).toBe(1);
});
