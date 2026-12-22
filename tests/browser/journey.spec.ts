import type { Page } from "@playwright/test";
import fs from "node:fs";
import { expect, test } from "./support/app";
import { essayOption, writeIn } from "./support/essay";

/** The steps and expected words come from docs/phase-1/examples.md, written before the application. */
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
const QUOTE = "I left the gate open.";
const CSV = "Book Id,Title,Author,Exclusive Shelf\n81001,The Orchard Gate,A. Vale,to-read";

async function preview(page: Page, base: string) {
  await page.goto(`${base}/library/import`);
  await page
    .getByLabel("Exported file (CSV)")
    .setInputFiles({ name: "goodreads.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await page.getByLabel("When you exported it").fill("2026-05-01");
  await page.getByRole("button", { name: "Preview the import" }).click();
  await expect(page.getByRole("heading", { name: "Check before anything changes" })).toBeVisible();
}

test("DESK-01, CHAL-01, ED-07 and BW-05: one reader goes from a book to a question, a claim and a discovery", async ({
  server,
  page,
  external,
}) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  // Each address asked for belongs to this device, because the external fixture refuses the rest.
  await server.open(page);
  for (const name of ["Next", "Next", "Next", "Finish"]) {
    await page.getByRole("button", { name, exact: true }).click();
  }
  await expect(page.getByRole("button", { name: "Finish" })).toBeHidden();
  // The tour's own move to Home can still be under way, and Firefox then drops the next address.
  await expect(async () => void (await page.goto(`${server.url}/library`))).toPass({ timeout: 15_000 });

  await test.step("imports one book, once", async () => {
    await preview(page, server.url);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: "Nothing was imported" })).toBeVisible();
    await page.goto(`${server.url}/library`);
    await expect(
      page.getByText("Books, movies, TV shows and games will appear here.", { exact: false }),
    ).toBeVisible();
    await preview(page, server.url);
    await page.getByRole("button", { name: "Import 1 book", exact: true }).click();
    await page.getByRole("link", { name: "See what you found" }).click();
    await expect(page.getByText("1 world from your library.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Reveal all" }).click();
    await expect(page.getByText("You have seen everything you found.")).toBeVisible();
  });

  const openBook = async () => {
    await page.goto(`${server.url}/library`);
    await page.getByRole("link", { name: "The Orchard Gate" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "The Orchard Gate" })).toBeVisible();
  };
  const setStatus = async (label: string) => {
    await openBook();
    await page.getByRole("tab", { name: "Your reading" }).click();
    await page.getByLabel("Reading status").selectOption({ label });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved. A new Flora grew", { exact: false })).toBeVisible();
  };
  await test.step("starts reading and keeps a Quote and a Note", async () => {
    await setStatus("Reading");
    await page.getByRole("link", { name: "Save a Quote" }).first().click();
    await page.getByLabel("Exact words (required)").fill(QUOTE);
    await page.getByLabel("Page", { exact: true }).fill("17");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/p\. 17/)).toBeVisible();
    await openBook();
    await page.getByRole("link", { name: "Add a Note" }).first().click();
    await page.getByLabel("Your thought (required)").fill("Who was expected to return?");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    await page.goto(`${server.url}/journal`);
    await expect(page.locator(".specimen-card")).toHaveCount(1);
  });

  await test.step("imports the same file again and keeps every change", async () => {
    await preview(page, server.url);
    await expect(page.getByRole("button", { name: "Left as they are (1)" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await openBook();
    await expect(page.locator(".badge", { hasText: "Reading" })).toBeVisible();
    await page.getByRole("tab", { name: /Notes/ }).click();
    await expect(page.getByText("Who was expected to return?")).toBeVisible();
    await expect(page.getByText(QUOTE)).toBeVisible();
    await page.goto(`${server.url}/library`);
    await expect(page.locator("main li .world-link")).toHaveCount(1);
  });

  await test.step("starts an empty essay from a prompt about the book and cites the passage", async () => {
    await page.goto(`${server.url}/prompts`);
    await region(page, "Your prompt")
      .getByRole("button", { name: /^Start a draft/ })
      .click();
    const text = page.getByRole("textbox", { name: "Essay text" });
    await expect(text).toHaveText("");
    await page.getByLabel("Essay title").fill("Trust");
    await text.click();
    await page.keyboard.type("# Trust");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Leaving the gate open proves trust.");
    await page.keyboard.press("Enter");
    const side = page.getByRole("complementary", { name: "Writing sidebar" });
    await side.getByRole("tab", { name: "Sources" }).click();
    await side
      .getByRole("button", { name: /^Insert Quote/ })
      .first()
      .click();
    await expect(text.locator("blockquote")).toContainText(QUOTE);
    await saved(page);
  });

  await test.step("tests the claim without changing the essay", async () => {
    const text = page.getByRole("textbox", { name: "Essay text" });
    const before = await text.innerText();
    await text.locator("p", { hasText: "proves trust" }).click({ clickCount: 3 });
    await page.getByRole("button", { name: "Challenge my thinking" }).first().click();
    await page.getByRole("button", { name: "Write down what you think" }).click();
    const form = page.getByRole("form", { name: "New reflection" });
    await expect(form.getByLabel("The claim (required)")).toHaveValue("Leaving the gate open proves trust.");
    await form.getByRole("button", { name: "Add a Quote" }).click();
    const box = page.getByRole("dialog", { name: "Add a Quote" });
    await box.getByLabel("Look in").selectOption({ label: "All quotes" });
    await box.getByRole("button", { name: /I left the gate open/ }).click();
    await form.getByLabel("What you think (required)").fill("It might also have been an accident.");
    await form.getByRole("button", { name: "Save reflection" }).click();
    await expect(page.getByText("Reflection saved with today’s date.")).toBeVisible();
    expect(await text.innerText()).toBe(before);
  });

  await test.step("exports the same words, structure and source", async () => {
    const [file] = await Promise.all([page.waitForEvent("download"), essayOption(page, "Download Markdown")]);
    const markdown = fs.readFileSync(await file.path(), "utf8");
    expect(markdown).toContain("# Trust");
    expect(markdown).toContain("Leaving the gate open proves trust.");
    expect(markdown).toContain(`> ${QUOTE}`);
    expect(markdown).toMatch(/\[\^[^\]]+\]: A\. Vale, The Orchard Gate.*p\. 17/);
  });

  let creature = "";
  const essay = await test.step("unlocks one creature at 500 words and not before", async () => {
    await openBook();
    await page.getByRole("link", { name: "Start an essay" }).first().click();
    const side = page.getByRole("complementary", { name: "Writing sidebar" });
    await writeIn(page, "Markdown");
    const source = page.getByLabel("Essay text in Markdown");
    await source.fill("gate ".repeat(499));
    await saved(page);
    await side.getByRole("tab", { name: "Properties" }).click();
    await expect(side.getByRole("button", { name: "Unlock Fauna" })).toBeDisabled();
    await expect(side.locator(".essay-creature")).toContainText("No Fauna yet.");
    await source.fill("gate ".repeat(500));
    await side.getByRole("button", { name: "Unlock Fauna" }).click();
    await expect(side.getByText(/^You found the/)).toContainText("living in The Orchard Gate");
    creature = (await side.locator(".essay-creature a").textContent())!;
    await saved(page);
    await side.getByRole("button", { name: "Mark complete" }).click();
    await expect(side.getByText("Complete", { exact: true })).toBeVisible();
    return new URL(page.url()).pathname;
  });

  await test.step("finds two plants and one creature after a restart, with its observation", async () => {
    await setStatus("Finished");
    await page.goto(`${server.url}/journal`);
    // Two plants, one creature and the artifact found by weighing a Quote.
    await expect(page.locator(".specimen-card")).toHaveCount(4);
    await page.getByRole("link", { name: creature, exact: true }).click();
    await page.getByLabel("What you noticed").fill("It waits by the gate.");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
    const entry = new URL(page.url()).pathname;
    await server.kill();
    await server.start();
    await page.context().clearCookies();
    await server.open(page, entry);
    await expect(page.getByRole("heading", { level: 1, name: creature })).toBeVisible();
    await expect(page.getByLabel("What you noticed")).toHaveValue("It waits by the gate.");
    await page.goto(server.url + essay);
    // The header names the essay's creature.
    const named = new RegExp(`Fauna: ${creature.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
    await expect(page.getByRole("button", { name: /^Open Properties\. Works: / })).toHaveAccessibleName(
      named,
    );
    await page.goto(`${server.url}/journal`);
    // Two plants, one creature and the artifact found by weighing a Quote.
    await expect(page.locator(".specimen-card")).toHaveCount(4);
    await page.goto(`${server.url}/library`);
    await expect(page.locator("main li .world-link")).toHaveCount(1);
  });
  expect(external).toEqual([]);
});
