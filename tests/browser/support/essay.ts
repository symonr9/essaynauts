import { expect, type Locator, type Page } from "@playwright/test";

/** Choose one action from the essay header's options menu. */
export async function essayOption(page: Page, name: string) {
  await page.getByRole("button", { name: "Essay options" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

/** Open Linked writing in the sidebar. Books that arrive above can move it while it is pressed, so look and try again. */
export async function openLinkedWriting(side: Locator) {
  const links = side.locator("details.essay-links");
  await expect(async () => {
    if ((await links.getAttribute("open")) === null) await links.locator("summary").click();
    await expect(links).toHaveAttribute("open", "", { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

/** Switch how the text is shown, from the end of the formatting toolbar. */
export async function writeIn(page: Page, view: "Visual" | "Markdown" | "Preview") {
  const button = page.getByRole("group", { name: "View" }).getByRole("button", { name: view, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}
