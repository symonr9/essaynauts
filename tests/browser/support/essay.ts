import type { Page } from "@playwright/test";

/** Choose one action from the essay header's options menu. */
export async function essayOption(page: Page, name: string) {
  await page.getByRole("button", { name: "Essay options" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}
