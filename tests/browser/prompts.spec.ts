import type { Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";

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

test("PRM-01 and PRM-02: a prompt stays within the chosen book and starts an empty draft", async ({
  server,
  page,
}) => {
  await server.kill();
  server.seed();
  await server.start();
  await openReady(server, page, "/prompts");
  await page.getByRole("radio", { name: /Books I choose/ }).check();
  await page.getByRole("button", { name: "Show a prompt" }).click();
  await expect(page.getByText("Choose at least one book first.")).toBeVisible();
  await page.getByRole("button", { name: "Choose books" }).click();
  const box = page.getByRole("dialog", { name: "Choose books" });
  await box.getByRole("checkbox").first().check();
  await box.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Show a prompt" }).click();
  await expect(prompt(page)).toBeFocused();
  await expect(prompt(page)).toContainText("From the books you chose: 1 book and 1 saved Quote.");

  const words = await prompt(page).locator(".quote-text").textContent();
  await page.getByRole("button", { name: "Save for later" }).click();
  await expect(page.getByText("Saved. Find it under Saved.")).toBeVisible();
  await page.getByRole("button", { name: "Show another" }).click();
  await expect(prompt(page).locator(".quote-text")).not.toHaveText(words!);

  await page.getByRole("tab", { name: "Saved" }).click();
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

  await page.goto(`${server.url}/prompts`);
  await page.getByRole("tab", { name: "Saved" }).click();
  await saved.getByRole("button", { name: /^Remove/ }).click();
  await expect(page.getByText("Prompts you save for later appear here.")).toBeVisible();
});

test("PRM-04: a prompt set aside stays away, and an empty library still gets a question", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/prompts");
  await expect(page.getByRole("link", { name: "Start a blank essay" })).toBeVisible();
  await page.getByRole("button", { name: "Show a prompt" }).click();
  await expect(prompt(page)).toContainText("This one needs no book.");
  const words = await prompt(page).locator(".quote-text").textContent();
  await page.getByRole("button", { name: "Do not show this again" }).press("Enter");
  await expect(page.getByText("That prompt will not come up again.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo: allow that prompt again" })).toBeFocused();
  const seen: (string | null)[] = [];
  while (seen.length < 60) {
    const answered = page.waitForResponse((reply) => reply.url().endsWith("/api/prompts/next"));
    await page.getByRole("button", { name: /^Show (a prompt|another)$/ }).click();
    const next = (await (await answered).json()) as { prompt: { text: string } | null };
    if (!next.prompt) break;
    seen.push(next.prompt.text);
  }
  expect(seen.length).toBeGreaterThan(3);
  expect(new Set(seen).size).toBe(seen.length);
  expect(seen).not.toContain(words);
  await expect(prompt(page)).toContainText("You have seen every prompt that fits.");
  await page.getByRole("button", { name: "Go through them again" }).click();
  await expect(prompt(page).getByRole("button", { name: "Start a draft" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  await prompt(page).getByRole("button", { name: "Show another" }).press("Enter");
  await expect(prompt(page).getByRole("button", { name: "Start a draft" })).toBeVisible();
});

test("CHAL-01: a claim from the essay is weighed against a chosen Quote, and the draft never changes", async ({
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
  const form = page.getByRole("form", { name: "New reflection" });
  await expect(form.getByLabel("The claim (required)")).toHaveValue(claim);
  await expect(form.getByLabel("The claim (required)")).toBeFocused();
  const question = region(page, "A question about the claim").locator("p");
  const first = await question.textContent();
  await form.getByRole("button", { name: "Ask another question" }).press("Enter");
  await expect(question).not.toHaveText(first!);

  // The narrowest place comes first, and only the reader looks wider.
  await form.getByRole("button", { name: "Add a Quote" }).press("Enter");
  const box = page.getByRole("dialog", { name: "Add a Quote" });
  await expect(box).toContainText("No Quote is linked to this essay yet. Choose All quotes to look further.");
  await expect(box.getByText("She broke her word")).toHaveCount(0);
  await box.getByLabel("Look in").selectOption({ label: "All quotes" });
  await box.getByRole("button", { name: /She broke her word/ }).press("Enter");
  await form.getByLabel("What you think (required)").fill("I need to say who was owed loyalty.");
  await form.getByLabel("It needs a qualification").check();
  const asked = await question.textContent();
  await form.getByRole("button", { name: "Save reflection" }).press("Enter");
  await expect(page.getByText("Reflection saved with today’s date.")).toBeVisible();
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
  await expect(card).toContainText("It needs a qualification");
  await expect(card).toContainText(asked!);
  await card.locator("summary").click();
  await expect(card.locator("blockquote")).toHaveText("She broke her word to keep him safe.");
});

test("CHAL-02: dismissing a challenge leaves nothing behind", async ({ server, page }) => {
  await openReady(server, page, "/");
  await addQuote(page, server.url, "The soup was cold.");
  await addEssay(page, server.url, "Loyalty has a price.");
  const text = page.getByRole("textbox", { name: "Essay text" });
  await page.getByRole("tab", { name: "Challenge" }).click();
  await text.press("Control+a");
  const start = region(page, "Challenge my thinking").getByRole("button", { name: "Challenge my thinking" });
  await start.click();
  const form = page.getByRole("form", { name: "New reflection" });
  await expect(form).not.toContainText("The soup was cold.");
  await form.getByRole("button", { name: "Close" }).click();
  await expect(form).toBeHidden();
  await expect(start).toBeFocused();
  await expect(page.getByRole("button", { name: "Continue your reflection" })).toHaveCount(0);

  // A reflection already begun is never replaced by the next claim.
  await start.click();
  await form.getByLabel("What you think (required)").fill("Only sometimes.");
  await form.getByRole("button", { name: "Close" }).click();
  await text.press("Control+End");
  await text.press("Enter");
  await page.keyboard.type("First line");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("second line");
  await page.keyboard.press("Shift+Home");
  await page.keyboard.press("Shift+ArrowUp");
  await page.getByRole("button", { name: "Challenge my thinking" }).first().click();
  await expect(form.getByLabel("What you think (required)")).toHaveValue("Only sometimes.");
  await expect(form).toContainText("You began this reflection earlier.");
  await form.getByRole("button", { name: "Discard reflection" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard", exact: true }).click();
  await expect(form).toBeHidden();

  // Lines stay apart in the claim, and saving one challenge keeps the next.
  await page.getByRole("button", { name: "Challenge my thinking" }).first().click();
  await expect(form.getByLabel("The claim (required)")).toHaveValue("First line\nsecond line");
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
  await page.getByRole("button", { name: "Challenge my thinking" }).first().click();
  await expect(form.getByLabel("What you think (required)")).toHaveValue("Saved slowly.");
  release();
  await expect(page.getByText("Reflection saved with today’s date.")).toBeVisible();
  await expect(form.getByLabel("The claim (required)")).toHaveValue("Loyalty has a price.");
  await expect(form.getByLabel("What you think (required)")).toHaveValue("");
  await expect(text).toContainText("Loyalty has a price.");
});

test("WIKI-03: a highlight, a Note and a subject can each start a challenge", async ({ server, page }) => {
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
  const form = page.getByRole("form", { name: "New reflection" });
  await expect(form.locator("q")).toHaveText("Nobody thanked her.");
  await form.getByLabel("The claim (required)").fill("Kindness goes unseen.");
  await form.getByLabel("What you think (required)").fill("Here it did.");
  await form.getByRole("button", { name: "Save reflection" }).click();
  await expect(page.getByText("Reflection saved with today’s date.")).toBeVisible();
  await page.reload();
  const card = region(page, "Reflections").locator("li.card").first();
  await card.locator("summary").click();
  await expect(card.locator("blockquote")).toHaveText("Nobody thanked her.");
  await region(page, "Reflections")
    .getByRole("button", { name: "Challenge my thinking", exact: true })
    .click();
  await expect(form.locator("q")).toHaveText("She broke her word to keep him safe. Nobody thanked her.");
  await form.getByRole("button", { name: "Close" }).click();

  await page.goto(`${server.url}/subjects`);
  await page.getByLabel("New subject").fill("Trust");
  await page.getByRole("button", { name: "Add subject" }).click();
  await region(page, "Reflections").getByRole("button", { name: "Challenge my thinking" }).click();
  await expect(form.getByLabel("The claim (required)")).toHaveValue("");
  await expect(region(page, "A question about the claim").locator("p")).not.toBeEmpty();
});

test("PRM-02: a Quote moved to Trash is gone from Prompts", async ({ server, page }) => {
  await openReady(server, page, "/");
  await addQuote(page, server.url, "The gate stood open.");
  await page.getByRole("link", { name: "Prompts", exact: true }).click();
  await page.getByRole("button", { name: "Show a prompt" }).click();
  const shown = prompt(page).getByText("The gate stood open.");
  await expect(prompt(page)).toBeFocused();
  for (let turn = 0; turn < 120 && !(await shown.count()); turn++) {
    // Wait until the next one is drawn, or the turn after it could pass the Quote by.
    const before = await prompt(page).innerText();
    await prompt(page).getByRole("button", { name: "Show another" }).click();
    await expect.poll(() => prompt(page).innerText()).not.toBe(before);
    await expect(prompt(page)).toBeFocused();
  }
  await expect(shown).toBeVisible();
  await page.getByRole("link", { name: "Open the Quote" }).click();
  await page.getByRole("button", { name: "Move to Trash" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Move to Trash" }).click();
  await expect(page).toHaveURL(/notes$/);
  await page.getByRole("link", { name: "Prompts", exact: true }).click();
  await expect(page.getByRole("button", { name: "Show a prompt" })).toBeVisible();
  await expect(page.getByText("The gate stood open.")).toHaveCount(0);
});
