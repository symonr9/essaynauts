import type { Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";

// SIDE-06 and CHAL-01. Text, messages and selected words survive a quick change of place.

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
const sidebar = (page: Page) => page.getByRole("complementary", { name: "Writing sidebar" });

test("SIDE-06: typed tags and searches stay while the sidebar is hidden", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/essays\/(?!new)/);
  const side = sidebar(page);
  await side.getByRole("tab", { name: "Sources" }).click();
  await side.getByLabel("Search saved Quotes").fill("half a sea");
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.getByLabel("Add a tag").fill("tid");
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(side).toHaveCount(0);
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(side.getByLabel("Add a tag")).toHaveValue("tid");
  await side.getByRole("tab", { name: "Sources" }).click();
  await expect(side.getByLabel("Search saved Quotes")).toHaveValue("half a sea");
  // Adding the tag uses the typed name up.
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.getByLabel("Add a tag").fill("tide");
  await side.getByRole("button", { name: "Add tag" }).click();
  await expect(side.getByRole("button", { name: "Remove tag tide" })).toBeVisible();
  await expect(side.getByLabel("Add a tag")).toHaveValue("");
});

test("SIDE-06: a change that fails late is still reported", async ({ server, page }) => {
  await openReady(server, page, "/");
  await call(page, "POST", "/books", { title: "The Slow Harbor", author: "A. Vale" });
  await page.goto(`${server.url}/essays/new`);
  await page.waitForURL(/essays\/(?!new)/);
  const side = sidebar(page);
  let answer = () => {};
  await page.route("**/api/essays/*/books", async (route) => {
    await new Promise<void>((resolve) => (answer = resolve));
    await route.fulfill({
      status: 507,
      json: { error: { code: "disk_full", message: "The books were not saved." } },
    });
  });
  const change = async () => {
    await side.getByRole("tab", { name: "Properties" }).click();
    const sent = page.waitForRequest("**/api/essays/*/books");
    await side.getByRole("button", { name: /^(Add|Change) books$/ }).click();
    const picker = page.getByRole("dialog", { name: "Which books is this essay about?" });
    await picker.getByRole("checkbox", { name: "The Slow Harbor, A. Vale" }).check();
    await picker.getByRole("button", { name: "Done" }).click();
    await sent;
  };
  await change();
  await side.getByRole("tab", { name: "Dictionary" }).click();
  answer();
  await expect(side.getByRole("alert")).toHaveText("The books were not saved.");

  await change();
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(side).toHaveCount(0);
  answer();
  await expect(page.locator(".essay-main").getByText("The books were not saved.")).toBeVisible();
});

test("CHAL-01: words selected a moment before the press still become the claim", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/essays\/(?!new)/);
  const text = page.getByRole("textbox", { name: "Essay text" });
  await text.click();
  await page.keyboard.type("Leaving the gate open proves trust.");
  // The browser reports a new selection later, so both happen before the editor hears of it.
  await page.evaluate(() => {
    const words = document.querySelector(".essay-text p")!.firstChild!;
    getSelection()!.setBaseAndExtent(words, 0, words, words.textContent!.length);
    document.querySelector<HTMLElement>('.essay-header [aria-label="Challenge my thinking"]')!.click();
  });
  await page.getByRole("button", { name: "Write down what you think" }).click();
  await expect(page.getByLabel("The claim (required)")).toHaveValue("Leaving the gate open proves trust.");
});

test("CHAL-01: a newer selection replaces one the editor already knew", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/essays\/(?!new)/);
  await page.getByRole("textbox", { name: "Essay text" }).click();
  await page.keyboard.type("Leaving the gate open proves trust.");
  await page.keyboard.press("Home");
  for (let index = 0; index < "Leaving".length; index++) await page.keyboard.press("Shift+ArrowRight");
  await page.evaluate(() => {
    const words = document.querySelector(".essay-text p")!.firstChild!;
    getSelection()!.setBaseAndExtent(words, 8, words, 21);
    document.querySelector<HTMLElement>('.essay-header [aria-label="Challenge my thinking"]')!.click();
  });
  await page.getByRole("button", { name: "Write down what you think" }).click();
  await expect(page.getByLabel("The claim (required)")).toHaveValue("the gate open");
});
