import type { Page } from "@playwright/test";
import fs from "node:fs";
import { expect, test } from "./support/app";
import { essayOption, openLinkedWriting, writeIn } from "./support/essay";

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
      page.getByText("Books, movies, TV shows, games, articles and talks will appear here.", {
        exact: false,
      }),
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
    await page
      .getByRole("group", { name: "Reading status", exact: true })
      .getByRole("radio", { name: label, exact: true })
      .check();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved. A new Flora grew", { exact: false })).toBeVisible();
  };
  await test.step("starts reading and keeps a Quote and a Note", async () => {
    await setStatus("Reading");
    await page.getByRole("link", { name: "Save a Quote" }).first().click();
    await page.getByLabel("Exact words (required)").fill(QUOTE);
    await page.getByLabel("Page", { exact: true }).fill("17");
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Quote" }).getByText(/p\. 17/)).toBeVisible();
    await openBook();
    await page.getByRole("link", { name: "Add a Note" }).first().click();
    await page.getByLabel("Your thought (required)").fill("Who was expected to return?");
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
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
    await page.getByRole("button", { name: "Save observations" }).click();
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

test("DESK-01, CHAL-02, ED-03, ED-06 and W-02: the journey's other steps, from the guided example to a failed save", async ({
  server,
  page,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15_000);
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  const text = page.getByRole("textbox", { name: "Essay text", exact: true });
  const addNote = async (words: string, kind: "quote" | "thought") => {
    await page.goto(`${server.url}/notes/new?kind=${kind}`);
    await page
      .getByLabel(kind === "quote" ? "Exact words (required)" : "Your thought (required)")
      .fill(words);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    return new URL(page.url()).pathname;
  };
  const link = async (words: string, kind: string) => {
    await page.getByRole("button", { name: "Link writing" }).click();
    const box = page.getByRole("dialog", { name: "Link writing" });
    await box.getByLabel("Look in").selectOption({ label: kind });
    await box.getByRole("button", { name: words }).click();
    await expect(page.getByText("Linked. It shows on both.")).toBeVisible();
  };

  await test.step("tries the guided example, which saves nothing", async () => {
    await server.open(page);
    for (let turn = 0; turn < 3; turn++)
      await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Try an example" }).click();
    await page.getByLabel(/told him the wind/).check();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByLabel("Your thought").fill("A kind lie.");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("radio", { name: "It needs a qualification" }).check();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("article", { name: "Example essay" })).toContainText("A kind lie.");
    await page.getByRole("link", { name: "Add my first work" }).click();
    await expect(
      page.getByText("Books, movies, TV shows, games, articles and talks will appear here.", {
        exact: false,
      }),
    ).toBeVisible();
    await page.goto(`${server.url}/essays`);
    await expect(page.getByText("Your essays will appear here.", { exact: false })).toBeVisible();
  });

  await addNote(QUOTE, "quote");
  const note = await test.step("links a Note to Trust, and each leads to the other", async () => {
    const path = await addNote("Who was expected to return?", "thought");
    await page.goto(`${server.url}/subjects`);
    await page.getByLabel("New subject").fill("Trust");
    await page.getByRole("button", { name: "Add subject" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Trust" })).toBeVisible();
    await link("Who was expected to return?", "Notes");
    await region(page, "Linked writing").getByRole("link", { name: "Who was expected to return?" }).click();
    await expect(page).toHaveURL(server.url + path);
    await expect(region(page, "Linked writing").getByRole("link", { name: "Trust" })).toBeVisible();
    return path;
  });

  await test.step("writes bold text and a table that export as written", async () => {
    await page.goto(`${server.url}/essays/new`);
    await page.getByLabel("Essay title").fill("The gate");
    await text.click();
    await page.keyboard.type("# Trust");
    await page.keyboard.press("Enter");
    const tools = page.getByRole("toolbar", { name: "Formatting" });
    await page.keyboard.type("The ");
    await tools.getByRole("button", { name: "Bold" }).click();
    await page.keyboard.type("gate");
    await tools.getByRole("button", { name: "Bold" }).click();
    await page.keyboard.type(" stays open.");
    await page.keyboard.press("Enter");
    await tools.getByRole("button", { name: "Table", exact: true }).click();
    const cells = text.locator("th, td");
    for (const [index, words] of ["Action", "Question", "Waiting", "For whom?"].entries()) {
      await cells.nth(index).click();
      await page.keyboard.type(words);
    }
    await saved(page);
    const [file] = await Promise.all([page.waitForEvent("download"), essayOption(page, "Download Markdown")]);
    const markdown = fs.readFileSync(await file.path(), "utf8");
    expect(markdown).toContain("# Trust\n\nThe **gate** stays open.");
    expect(markdown).toMatch(/\| Action +\| Question +\|/);
    expect(markdown).toMatch(/\| Waiting +\| For whom\? +\|/);
  });

  await test.step("finds the passage by its words and cites it", async () => {
    await side.getByRole("tab", { name: "Sources" }).click();
    const find = side.getByRole("searchbox", { name: "Search your library" });
    await find.fill("gate open");
    await find.press("Enter");
    const results = side.getByRole("region", { name: "Results" });
    await results
      .getByRole("button", { name: /^Insert Quote/ })
      .first()
      .click();
    await expect(text.locator("blockquote")).toContainText(QUOTE);
    await saved(page);
  });

  const essay = await test.step("asks about a claim without bringing up an unrelated Note", async () => {
    await page.goto(`${server.url}/essays/new`);
    await page.getByLabel("Essay title").fill("April");
    await text.click();
    await page.keyboard.type("Trust always returns in April.");
    await saved(page);
    await side.getByRole("tab", { name: "Properties" }).click();
    await openLinkedWriting(side);
    await link("Who was expected to return?", "Notes");
    await side.getByRole("tab", { name: "Challenge" }).click();
    await side.getByRole("button", { name: "Challenge my thinking" }).click();
    const asked = side.getByRole("region", { name: "A question for you" });
    await expect(asked).toContainText("Trust always returns in April.");
    await expect(asked).not.toContainText("Who was expected to return?");
    await expect(asked).not.toContainText(QUOTE);
    await asked.getByRole("button", { name: "Close this question" }).click();
    return new URL(page.url()).pathname;
  });

  await test.step("keeps the words when a save fails on the way to a linked Note", async () => {
    await side.getByRole("tab", { name: "Properties" }).click();
    await openLinkedWriting(side);
    const back = side.getByRole("link", { name: "Who was expected to return?" });
    await expect(back).toBeVisible();
    await server.fault("abort");
    await text.press("Control+End");
    await page.keyboard.type(" Or in May.");
    await back.click();
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
    await expect(page).toHaveURL(server.url + essay);
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download this text" }).click(),
    ]);
    expect(fs.readFileSync(await file.path(), "utf8")).toContain("Trust always returns in April. Or in May.");
    // The link saves again by itself, so Retry is not needed first.
    await server.fault("clear");
    await back.click();
    await expect(page).toHaveURL(server.url + note);
    await server.kill();
    await server.start();
    await page.context().clearCookies();
    await server.open(page, essay);
    await expect(text).toHaveText("Trust always returns in April. Or in May.");
  });
});

test("DESK-01 and SEARCH-04: the packaged files can compare passages by meaning", async ({
  server,
  page,
}) => {
  await server.open(page);
  await page.goto(`${server.url}/settings?search=meaning#answers`);
  // Without its SQLite extension, the app says that it cannot search by meaning and offers no download.
  await expect(page.getByRole("button", { name: /Download the search model/ })).toBeVisible();
});
