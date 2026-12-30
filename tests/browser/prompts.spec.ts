import type { Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";
import { writeIn } from "./support/essay";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const prompt = (page: Page) => region(page, "Your prompt");

async function addQuote(page: Page, base: string, text: string) {
  await page.goto(`${base}/notes/new?kind=quote`);
  await page.getByLabel("Exact words (required)").fill(text);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
}

async function addEssay(page: Page, base: string, text: string) {
  await page.goto(`${base}/essays/new`);
  await page.getByLabel("Essay title").fill("Loyalty");
  await page.getByRole("textbox", { name: "Essay text" }).click();
  await page.keyboard.type(text);
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  return new URL(page.url()).pathname;
}

test("PRM-01 and PRM-02: a prompt is there at once, beside its book, and starts an empty draft", async ({
  server,
  page,
}) => {
  await server.kill();
  server.seed();
  await server.start();
  await openReady(server, page, "/essays?tab=prompt");
  const card = prompt(page).getByRole("article", { name: "The Orchard Gate" });
  await expect(prompt(page).locator(".quote-text")).not.toBeEmpty();
  await expect(card).toContainText("A. Vale");
  await expect(card.locator("canvas")).toBeVisible();
  await expect(card.getByRole("link", { name: "View The Orchard Gate" })).toBeVisible();
  // Nothing asks what it should be about until the reader wants to say.
  const custom = page.getByRole("form", { name: "What the prompt is about" });
  await expect(custom).toHaveCount(0);

  const words = await prompt(page).locator(".quote-text").textContent();
  await page.getByRole("button", { name: "Save for later" }).click();
  await expect(page.getByText("Saved. You’ll find it under Saved prompts.")).toBeVisible();
  const again = page.getByRole("button", { name: "New prompt" });
  await again.press("Enter");
  await expect(prompt(page).locator(".quote-text")).not.toHaveText(words!);
  await expect(again).toBeFocused();
  await expect(card).toBeVisible();

  await page.getByRole("tab", { name: "Saved prompts" }).click();
  const saved = page.getByRole("list", { name: "Saved prompts" });
  await expect(saved).toContainText(words!);
  await saved.getByRole("button", { name: /^Start a draft/ }).click();
  await expect(page.getByRole("complementary", { name: "Your prompt" })).toContainText(words!);
  await expect(page.getByRole("textbox", { name: "Essay text" })).toHaveText("");
  const essay = new URL(page.url()).pathname;
  await page.getByLabel("Essay title").fill("From a prompt");
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  await server.stop();
  await server.start();
  await openReady(server, page, essay);
  await expect(page.getByRole("complementary", { name: "Your prompt" })).toContainText(words!);

  await page.goto(`${server.url}/essays?tab=saved`);
  const remove = saved.getByRole("button", { name: /^Remove/ });
  await remove.click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeFocused();
  await expect(saved).toContainText(words!);
  await remove.click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove prompt" }).click();
  await expect(page.getByText("No saved prompts yet.")).toBeVisible();
});

test("PRM-05: another book or none is one press away", async ({ server, page }) => {
  await openReady(server, page, "/library");
  for (const title of ["The Harbor Lamp", "The Night Ferry"]) {
    await page.goto(`${server.url}/library`);
    await page.getByRole("button", { name: "Add to library" }).click();
    const dialog = page.getByRole("dialog", { name: "Add to library" });
    await dialog.getByLabel("Title (required)").fill(title);
    await dialog
      .getByRole("group", { name: "Reading status", exact: true })
      .getByRole("radio", { name: "Finished", exact: true })
      .check();
    await dialog.getByRole("button", { name: "Add book", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
  await page.goto(`${server.url}/essays?tab=prompt`);
  const first = prompt(page).getByRole("article").first().getByRole("heading");
  const title = await first.textContent();
  await page.getByRole("button", { name: "Random work" }).click();
  await expect(first).not.toHaveText(title!);

  // A question that compares two books cannot stay with one, so begin from a question about one.
  const text = prompt(page).locator(".quote-text");
  for (let turn = 0; turn < 30 && (await prompt(page).getByRole("article").count()) > 1; turn++) {
    const before = await text.textContent();
    await page.getByRole("button", { name: "New prompt" }).click();
    await expect(text).not.toHaveText(before!);
  }
  await expect(prompt(page).getByRole("article")).toHaveCount(1);
  const kept = await text.textContent();
  await page.getByRole("button", { name: "Change work" }).click();
  const box = page.getByRole("dialog", { name: "Choose works" });
  await box.getByRole("checkbox", { name: new RegExp(title!) }).check();
  await box.getByRole("button", { name: "Done" }).click();
  await expect(prompt(page).getByRole("article")).toHaveCount(1);
  await expect(first).toHaveText(title!);
  // Choosing a book keeps the question, and one chosen book still leaves a way to a random one.
  await expect(prompt(page).locator(".quote-text")).toHaveText(kept!);
  await page.getByRole("button", { name: "Random work" }).click();
  await expect(first).not.toHaveText(title!);
  await expect(prompt(page).locator(".quote-text")).toHaveText(kept!);

  await page.getByRole("button", { name: "Custom" }).click();
  await page.getByRole("radio", { name: "Not about my library" }).check();
  await expect(prompt(page).getByRole("article")).toHaveCount(0);
  await page.getByRole("radio", { name: "A time period" }).check();
  // Until both days are set, the choice before it still counts.
  await page.getByRole("tab", { name: "Archive" }).click();
  await page.getByRole("tab", { name: "New prompt" }).click();
  await expect(prompt(page).locator(".quote-text")).not.toBeEmpty();
  await page.getByRole("button", { name: "Custom" }).click();
  await page.getByRole("radio", { name: "A time period" }).check();
  await page.getByLabel("First day").fill("2020-01-01");
  await page.getByLabel("Last day").fill("2020-12-31");
  await page.getByRole("button", { name: "Use these dates" }).click();
  await expect(prompt(page)).toContainText("No prompts fit.");
  await expect(prompt(page)).toContainText("2 works have no dates, so they aren’t included.");
});

test("PRM-04: a prompt set aside stays away, and an empty library still gets a question", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays?tab=prompt");
  const text = prompt(page).locator(".quote-text");
  const words = await text.textContent();
  await page.getByRole("button", { name: "Don’t show this again" }).press("Enter");
  await expect(page.getByText("We won’t show that prompt again.")).toBeVisible();
  // Another one takes its place at once.
  await expect(text).not.toHaveText(words!);
  const seen = new Set<string>();
  const again = page.getByRole("button", { name: "New prompt" });
  for (let turn = 0; turn < 20; turn++) {
    const before = await text.textContent();
    seen.add(before!);
    await again.click();
    await expect(text).not.toHaveText(before!);
  }
  expect(seen.size).toBeGreaterThan(3);
  expect(seen).not.toContain(words);
  await page.getByRole("button", { name: "Don’t show this again" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Prompt restored.")).toBeVisible();
});

test("CHAL-01: a claim from the essay is weighed against a chosen quote, and the draft never changes", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  await addQuote(page, server.url, "She broke her word to keep him safe.");
  const claim = "Breaking a promise always shows disloyalty.";
  const essay = await addEssay(page, server.url, claim);
  const text = page.getByRole("textbox", { name: "Essay text" });
  await text.press("Control+a");
  await page.getByRole("button", { name: "Challenge my thinking" }).first().press("Enter");
  // The question comes first, with nothing to fill in.
  const asked = region(page, "A question for you");
  await expect(asked).toContainText(claim);
  await expect(asked.locator(".challenge-question")).toContainText("“always”");
  // Focus moves to the question just after it appears. A key pressed before that would be lost.
  await expect(asked.locator("[data-question]")).toBeFocused();
  const form = page.getByRole("form", { name: "New reflection" });
  await expect(form).toHaveCount(0);
  await asked.getByRole("button", { name: "Another question" }).press("Enter");
  await expect(asked.locator(".challenge-question")).not.toContainText("“always”");
  await asked.getByRole("button", { name: "Write your answer" }).press("Enter");
  await expect(form.getByLabel("The idea (required)")).toHaveValue(claim);
  await expect(form.getByLabel("The idea (required)")).toBeFocused();
  const question = region(page, "A question to think about").locator("p");
  const first = await question.textContent();
  await form.getByRole("button", { name: "Try another question" }).press("Enter");
  await expect(question).not.toHaveText(first!);

  // The narrowest place comes first, and only the reader looks wider.
  await form.getByRole("button", { name: "Add a quote" }).press("Enter");
  const box = page.getByRole("dialog", { name: "Add a quote" });
  await expect(box).toContainText("No quotes linked to this essay yet. Try All quotes instead.");
  await expect(box.getByText("She broke her word")).toHaveCount(0);
  await box.getByLabel("Look in").selectOption({ label: "All quotes" });
  await box.getByRole("button", { name: /She broke her word/ }).press("Enter");
  await form.getByLabel("What you think (required)").fill("I need to say who was owed loyalty.");
  await form.getByLabel("It depends").check();
  const kept = await question.textContent();
  await form.getByRole("button", { name: "Save reflection" }).press("Enter");
  await expect(page.getByText("Reflection saved.")).toBeVisible();
  await expect(text).toHaveText(claim);

  await server.stop();
  await server.start();
  await openReady(server, page, essay);
  await expect(text).toHaveText(claim);
  await page.getByRole("tab", { name: "Challenge" }).click();
  const card = region(page, "Reflections")
    .or(region(page, "Challenge my thinking"))
    .locator("li.card")
    .first();
  await expect(card).toContainText("It depends");
  await expect(card).toContainText(kept!);
  await card.locator("summary").click();
  await expect(card.locator("blockquote")).toHaveText("She broke her word to keep him safe.");
});

/** Ask about the selected words and open the form with them. */
async function weigh(page: Page) {
  await page.getByRole("button", { name: "Challenge my thinking" }).first().click();
  await page.getByRole("button", { name: "Write your answer" }).click();
}

test("CHAL-02: closing a reflection beside an open question keeps the keyboard there", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  await addEssay(page, server.url, "Loyalty has a price.");
  await page.getByRole("tab", { name: "Challenge" }).click();
  await page.getByRole("button", { name: "Write a reflection" }).click();
  await region(page, "Challenge my thinking").getByRole("button", { name: "Challenge my thinking" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await expect(page.getByRole("button", { name: "Close this question" })).toBeFocused();
});

test("CHAL-02: on a slow computer, focus follows the latest press", async ({ server, page }) => {
  await openReady(server, page, "/");
  await addEssay(page, server.url, "Loyalty has a price.");
  await page.getByRole("tab", { name: "Challenge" }).click();
  await page.getByRole("button", { name: "Write a reflection" }).click();
  // The move to the question is still waiting for a frame when the form closes.
  await page.evaluate(() => {
    window.requestAnimationFrame = (run) => window.setTimeout(() => run(performance.now()), 300);
  });
  await region(page, "Challenge my thinking").getByRole("button", { name: "Challenge my thinking" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await expect(page.getByRole("button", { name: "Close this question" })).toBeFocused();
});

test("CHAL-02: dismissing a challenge leaves nothing behind", async ({ server, page }) => {
  await openReady(server, page, "/");
  await addQuote(page, server.url, "The soup was cold.");
  await addEssay(page, server.url, "Loyalty has a price.");
  const text = page.getByRole("textbox", { name: "Essay text" });
  await page.getByRole("tab", { name: "Challenge" }).click();
  const start = region(page, "Challenge my thinking").getByRole("button", { name: "Challenge my thinking" });
  await start.click();
  const asked = region(page, "A question for you");
  await expect(asked).toContainText("Loyalty has a price.");
  await expect(asked).not.toContainText("The soup was cold.");
  await asked.getByRole("button", { name: "Close this question" }).click();
  await expect(asked).toHaveCount(0);
  await expect(start).toBeFocused();
  const form = page.getByRole("form", { name: "New reflection" });
  await weigh(page);
  await form.getByRole("button", { name: "Close" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue your reflection" })).toHaveCount(0);

  // A reflection already begun is never replaced by the next claim.
  await weigh(page);
  await form.getByLabel("What you think (required)").fill("Only sometimes.");
  await form.getByRole("button", { name: "Close" }).click();
  await text.press("Control+End");
  await text.press("Enter");
  await page.keyboard.type("First line");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("second line");
  await page.keyboard.press("Shift+Home");
  await page.keyboard.press("Shift+ArrowUp");
  await weigh(page);
  await expect(form.getByLabel("What you think (required)")).toHaveValue("Only sometimes.");
  await expect(form).toContainText("You already started this reflection.");
  await form.getByRole("button", { name: "Discard reflection" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard", exact: true }).click();
  await expect(form).toBeHidden();

  // Lines stay apart in the claim, and saving one challenge keeps the next.
  await weigh(page);
  await expect(form.getByLabel("The idea (required)")).toHaveValue("First line\nsecond line");
  await form.getByLabel("What you think (required)").fill("Saved slowly.");
  let release = () => {};
  await page.route("**/api/reflections", async (route) => {
    await new Promise<void>((resolve) => (release = resolve));
    await route.continue();
  });
  await form.getByRole("button", { name: "Save reflection" }).click();
  // Just after the text gets focus, the editor may put its earlier selection back over the keys pressed here.
  await text.focus();
  await expect(async () => {
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("Shift+End");
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => getSelection()!.toString())).toBe("Loyalty has a price.");
  }).toPass({ timeout: 10_000 });
  await weigh(page);
  await expect(form.getByLabel("What you think (required)")).toHaveValue("Saved slowly.");
  release();
  await expect(page.getByText("Reflection saved.")).toBeVisible();
  await expect(form.getByLabel("The idea (required)")).toHaveValue("Loyalty has a price.");
  await expect(form.getByLabel("What you think (required)")).toHaveValue("");
  await expect(text).toContainText("Loyalty has a price.");
});

test("WIKI-03: a highlight, a quote and a thought can each start a challenge", async ({ server, page }) => {
  await openReady(server, page, "/");
  await addQuote(page, server.url, "She broke her word to keep him safe. Nobody thanked her.");
  await page.getByRole("button", { name: "Highlight words" }).click();
  const box = page.getByRole("dialog", { name: "Highlight words" });
  await box
    .getByRole("textbox")
    .first()
    .evaluate((area: HTMLTextAreaElement) => {
      area.focus();
      area.setSelectionRange(37, 56);
    });
  await box.getByRole("button", { name: "Save highlight" }).click();
  await expect(page.getByText("Highlight saved.")).toBeVisible();
  await page.getByRole("button", { name: "Challenge my thinking about: Nobody thanked her." }).click();
  await expect(region(page, "A question for you")).toContainText("Nobody thanked her.");
  await expect(page.locator("[data-question]")).toBeFocused();
  await page.getByRole("button", { name: "Write your answer" }).click();
  const form = page.getByRole("form", { name: "New reflection" });
  await expect(form.locator("q")).toHaveText("Nobody thanked her.");
  await form.getByLabel("The idea (required)").fill("Kindness goes unseen.");
  await form.getByLabel("What you think (required)").fill("Here it did.");
  await form.getByRole("button", { name: "Save reflection" }).click();
  await expect(page.getByText("Reflection saved.")).toBeVisible();
  await page.reload();
  const card = region(page, "Reflections").locator("li.card").first();
  await card.locator("summary").click();
  await expect(card.locator("blockquote")).toHaveText("Nobody thanked her.");
  await region(page, "Reflections")
    .getByRole("button", { name: "Challenge my thinking", exact: true })
    .click();
  await expect(region(page, "A question for you")).toContainText("The quote says");
  await page.getByRole("button", { name: "Write your answer" }).click();
  await expect(form.locator("q")).toHaveText("She broke her word to keep him safe. Nobody thanked her.");
  await form.getByRole("button", { name: "Close" }).click();

  await page.goto(`${server.url}/notes/new?kind=thought`);
  await page.getByLabel("Your thought (required)").fill("Trust is slow.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Challenge my thinking", exact: true }).click();
  await page.getByRole("button", { name: "Write your answer" }).click();
  await expect(form.getByLabel("The idea (required)")).toHaveValue("Trust is slow.");
  await expect(region(page, "A question to think about").locator("p")).not.toBeEmpty();
});

test("PRM-02: a quote moved to Trash is gone from Prompts", async ({ server, page }) => {
  await openReady(server, page, "/");
  await addQuote(page, server.url, "The gate stood open.");
  await page.goto(`${server.url}/essays?tab=prompt`);
  const shown = prompt(page).getByText("The gate stood open.");
  const text = prompt(page).locator(".quote-text");
  // Words from no book in the library come up beside the prompts that need no book.
  for (let turn = 0; turn < 120 && !(await shown.count()); turn++) {
    const before = await text.textContent();
    await page.getByRole("button", { name: "New prompt" }).click();
    await expect(text).not.toHaveText(before!);
  }
  await expect(shown).toBeVisible();
  await page.getByRole("link", { name: "Open the quote" }).click();
  await page.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByText("This note is in Trash.", { exact: false })).toBeVisible();
  await page.getByRole("dialog", { name: "Quote" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  // Until that page is there, the tab is still the one that was open.
  await expect(page.getByRole("tab", { name: "New prompt" })).toHaveAttribute("aria-selected", "false");
  await page.getByRole("tab", { name: "New prompt" }).click();
  await expect(text).not.toBeEmpty();
  await expect(page.getByText("The gate stood open.")).toHaveCount(0);
});

test("CHAL-01: a question is about the writer's words, never a cited passage or a heading", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await writeIn(page, "Markdown");
  const markdown =
    "# Promises are always kept here\n\n> Nobody ever breaks a promise in this town.\n\nThe gate stood open last night.";
  await page.getByLabel("Essay text in Markdown").fill(markdown);
  await page.getByRole("tab", { name: "Challenge" }).click();
  const asked = region(page, "A question for you");
  const start = region(page, "Challenge my thinking").getByRole("button", { name: "Challenge my thinking" });
  await start.click();
  await expect(asked.locator("blockquote")).toHaveText("The gate stood open last night.");
  await asked.getByRole("button", { name: "Close this question" }).click();
  await writeIn(page, "Visual");
  await start.click();
  await expect(asked.locator("blockquote")).toHaveText("The gate stood open last night.");
});
