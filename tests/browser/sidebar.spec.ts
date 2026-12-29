import type { Locator, Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";
import { openLinkedWriting, writeIn } from "./support/essay";

/** Save a Quote through the form, then open a new essay with its sidebar showing. */
async function begin(page: Page, base: string, quote: string, chapter = "") {
  await page.goto(`${base}/notes/new?kind=quote`);
  await page.getByLabel("Exact words (required)").fill(quote);
  await page.getByLabel("Who said it").fill("A. Vale");
  await page.getByLabel("Chapter").fill(chapter);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  const note = new URL(page.url()).pathname;
  await page.goto(`${base}/essays/new`);
  await page.getByLabel("Essay title").fill("Gates");
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  return note;
}
const textOf = (page: Page) => page.getByRole("textbox", { name: "Essay text" });
const sidebar = (page: Page) => page.getByRole("complementary", { name: "Writing sidebar" });

async function selectPart(box: Locator, start: number, end: number) {
  await box.focus();
  await box.press("ControlOrMeta+Home");
  for (let index = 0; index < start; index++) await box.press("ArrowRight");
  for (let index = start; index < end; index++) await box.press("Shift+ArrowRight");
}

/** Drag as a hand does. A browser starts a drag only when the first small moves stay on what is dragged. */
async function drag(page: Page, from: { x: number; y: number }, to: Locator) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 6; step++) await page.mouse.move(from.x - step * 2, from.y);
  const end = (await to.boundingBox())!;
  await page.mouse.move(end.x + 20, end.y + 5, { steps: 5 });
  await page.mouse.move(end.x + 22, end.y + 6);
  await page.mouse.up();
}

async function lookIn(side: Locator, place: string) {
  await side.getByRole("button", { name: /^Look in/ }).click();
  await side.getByRole("menuitemradio", { name: place }).click();
}

test("SIDE-01: whole or selected words go in by button, keyboard or drag, and lead back to the source", async ({
  server,
  page,
}) => {
  // Tall enough that nothing scrolls. Otherwise the toolbar can cover the place where the Quote is dropped.
  await page.setViewportSize({ width: 1280, height: 1100 });
  await openReady(server, page, "/");
  const note = await begin(page, server.url, "I left the gate open all night.", "3");
  const side = sidebar(page);
  const text = textOf(page);
  await side.getByRole("tab", { name: "Sources" }).click();
  await expect(side.getByText("A. Vale, Chapter 3")).toBeVisible();
  await side.getByRole("button", { name: /^Insert Quote/ }).click();
  await expect(text.locator("blockquote")).toHaveText(/I left the gate open all night\./);

  // Inserting hands focus to the text, so press the button itself.
  await side.getByRole("button", { name: /^Insert some words/ }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Insert some words" });
  await selectPart(dialog.getByLabel("Select the words"), 7, 20);
  await dialog.getByRole("button", { name: "Insert these words" }).press("Enter");
  await expect(text.locator("blockquote").nth(1)).toHaveText(/^the gate open/);

  const quotes = text.locator("blockquote");
  const handle = side.locator(".drag-handle");
  // The list of citations grows above the handle, so let it settle before aiming.
  await side.getByText("Quotations in this essay: 2").click();
  await expect(side.getByText("Matches its source")).toHaveCount(2);
  await handle.hover();
  const grip = (await handle.boundingBox())!;
  await drag(page, { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }, quotes.first());
  await expect(quotes).toHaveCount(3);
  await expect(side.getByText("Matches its source")).toHaveCount(3);
  await side.locator(".quote-words").hover();
  // Dragging a selection carries only those words.
  await side.locator(".quote-words span").evaluate((span) => {
    getSelection()!.setBaseAndExtent(span.firstChild!, 21, span.firstChild!, 30);
  });
  const box = await side.locator(".quote-words span").evaluate(() => {
    const { x, y, width, height } = getSelection()!.getRangeAt(0).getClientRects()[0]!;
    return { x: x + width / 2, y: y + height / 2 };
  });
  await drag(page, box, quotes.first());
  await expect(quotes).toHaveCount(4);
  await expect(quotes.filter({ hasText: /^all night/ })).toHaveCount(1);
  await expect(side.getByText("Matches its source")).toHaveCount(4);

  // Changing the cited words is noticed. So is a later change to the saved Quote.
  await quotes.first().click();
  await page.keyboard.press("Home");
  await page.keyboard.type("Perhaps ");
  await expect(side.getByText("Words changed")).toHaveCount(1);
  await side
    .getByRole("link", { name: /^Open the Quote behind/ })
    .first()
    .click();
  await expect(page).toHaveURL(server.url + note);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Exact words (required)").fill("I shut the gate.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("link", { name: "Gates" }).click();
  await side.getByRole("tab", { name: "Sources" }).click();
  await side.getByText("Quotations in this essay: 4, 4 to check").click();
  await expect(side.getByText("The saved Quote has changed since you cited it.")).toHaveCount(4);
  await expect(side.getByText("Matches what you cited")).toHaveCount(3);
});

test("SIDE-02: word tools leave the draft alone until the writer chooses a word", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  await begin(page, server.url, "Any words.");
  const text = textOf(page);
  const side = sidebar(page);
  await text.click();
  const draft = "Her tenderness was the the reason. Nobody else saw tenderness.";
  await page.keyboard.type(draft);
  await text.getByText("Her tenderness").dblclick({ position: { x: 60, y: 12 } });
  expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe("tenderness");
  await side.getByRole("tab", { name: "Dictionary" }).click();
  await side.getByRole("button", { name: "Look up the selected word" }).click();
  await expect(side.getByText("Showing “tenderness”.")).toBeVisible();
  await expect(text).toHaveText(draft);
  await side.getByRole("button", { name: "Replace with “affection”" }).first().click();
  await expect(text).toHaveText(draft.replace("tenderness", "affection"));
  await page.keyboard.press("ControlOrMeta+z");
  await expect(text).toHaveText(draft);

  await side.getByRole("button", { name: "Check this essay" }).click();
  await expect(side.getByText("2 repeated words found.")).toBeVisible();
  await side.getByRole("button", { name: "Show 1 of 2: “the” in the essay" }).click();
  await expect.poll(() => page.evaluate(() => getSelection()!.toString())).toBe("the");
  await side.getByRole("button", { name: "Show 1 of 2: “tenderness” in the essay" }).click();
  await side.getByRole("button", { name: "Show 2 of 2: “tenderness” in the essay" }).click();
  await expect(text).toBeFocused();
  await page.keyboard.type("it");
  await expect(text).toHaveText(draft.replace("saw tenderness", "saw it"));
  await side.getByRole("button", { name: "Show 1 of 2: “tenderness” in the essay" }).click();
  await side.getByRole("button", { name: "Show 2 of 2: “tenderness” in the essay" }).click();
  await expect(side.getByText("The essay changed there. Look again.")).toBeVisible();

  await side.getByLabel("Word to look up").fill("qqzzqq");
  await side.getByRole("button", { name: "Look up", exact: true }).click();
  await expect(side.getByText("Nothing for “qqzzqq”.", { exact: false })).toBeVisible();
  await page.route("**/api/words", (route) => route.abort());
  await side.getByLabel("Word to look up").fill("gate");
  await side.getByRole("button", { name: "Look up", exact: true }).click();
  await expect(side.getByRole("alert")).toBeVisible();
});

test("S-04 and PATH-01: a slow or failed search never disturbs typing, and scopes follow links", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  await begin(page, server.url, "The lantern went out.");
  const side = sidebar(page);
  const text = textOf(page);
  const release: (() => void)[] = [];
  await page.route("**/api/quotes?*", async (route) => {
    if (route.request().url().includes("lantern"))
      await new Promise<void>((resolve) => release.push(resolve));
    await route.continue();
  });
  await side.getByRole("tab", { name: "Sources" }).click();
  await lookIn(side, "All quotes");
  await side.getByLabel("Search saved Quotes").fill("lantern");
  await side.getByRole("button", { name: "Search" }).click();
  await text.click();
  await page.keyboard.type("I keep typing");
  release.forEach((run) => run());
  await expect(side.getByText("The lantern went out.")).toBeVisible();
  await page.keyboard.type(" through it.");
  await expect(text).toHaveText("I keep typing through it.");
  await expect(text).toBeFocused();
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();

  await page.unroute("**/api/quotes?*");
  await side.getByLabel("Search saved Quotes").fill("harbor");
  await side.getByRole("button", { name: "Search" }).click();
  await expect(side.getByText("No Quote matches that.")).toBeVisible();
  await side.getByLabel("Search saved Quotes").fill("");
  await side.getByRole("button", { name: "Search" }).click();
  await lookIn(side, "Quotes linked to this essay");
  await expect(
    side.getByText("No Quote is linked to this essay yet. Link one under Properties."),
  ).toBeVisible();
  await side.getByRole("tab", { name: "Properties" }).click();
  await openLinkedWriting(side);
  await side.getByRole("button", { name: "Link writing" }).click();
  const picker = page.getByRole("dialog", { name: "Link writing" });
  await picker.getByLabel("Look in").selectOption({ label: "Notes" });
  await picker.getByRole("button", { name: "The lantern went out." }).click();
  await expect(page.getByText("Linked. It shows on both.")).toBeVisible();
  await side.getByRole("tab", { name: "Sources" }).click();
  await lookIn(side, "Quotes linked to this essay");
  await expect(side.getByText("The lantern went out.")).toBeVisible();
  await page.route("**/api/quotes?*", (route) => route.abort());
  await side.getByLabel("Search saved Quotes").fill("rope");
  await side.getByRole("button", { name: "Search" }).click();
  await expect(side.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(text).toHaveText("I keep typing through it.");
});

test("NOTE-01: a new Note offers its boxes only once they can keep what is typed", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const html = await (await page.request.get(`${server.url}/notes/new?kind=quote`)).text();
  expect(html).toContain("New Note");
  expect(html).not.toContain("<textarea");
});

test("SIDE-01: inserting a Quote never costs the writer any words", async ({ server, page }) => {
  await openReady(server, page, "/");
  await begin(page, server.url, "I left the gate open all night.");
  const side = sidebar(page);
  const text = textOf(page);
  await side.getByRole("tab", { name: "Sources" }).click();
  await text.click();
  await page.keyboard.type("Keep this word");
  await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
  await side.getByRole("button", { name: /^Insert Quote/ }).click();
  await expect(text.locator("blockquote")).toHaveCount(1);
  await expect(text).toContainText("Keep this word");

  // Markdown: the Quote goes after a code block, and one undo takes it out again.
  await writeIn(page, "Markdown");
  const source = page.getByLabel("Essay text in Markdown");
  // The new view places its caret once. Typing before that would join the old text.
  await expect(source).toBeFocused();
  await source.fill("Before\n\n```\ncode here\n```\n\nAfter");
  await source.evaluate((box: HTMLTextAreaElement) => box.setSelectionRange(16, 16));
  await side.getByRole("button", { name: /^Insert Quote/ }).click();
  await expect(source).toHaveValue(/code here\n```\n\n> I left the gate open all night\.\[\^/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(source).toHaveValue("Before\n\n```\ncode here\n```\n\nAfter");

  // A slow reply finds the essay in its other view.
  const release: (() => void)[] = [];
  await page.route("**/citations", async (route) => {
    await new Promise<void>((resolve) => release.push(resolve));
    await route.continue();
  });
  await side.getByRole("button", { name: /^Insert Quote/ }).click();
  await expect.poll(() => release.length).toBe(1);
  await writeIn(page, "Visual");
  await expect(text).toContainText("After");
  release.forEach((run) => run());
  await expect(text.locator("blockquote")).toHaveCount(1);
  await expect(text).toContainText("Before");
  await expect(page.getByText("[object Object]")).toHaveCount(0);
});

test("SIDE-02: a word that grew since it was looked up is left alone", async ({ server, page }) => {
  await openReady(server, page, "/");
  await begin(page, server.url, "Any words.");
  const side = sidebar(page);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type("Good art");
  await side.getByRole("tab", { name: "Dictionary" }).click();
  await side.getByRole("button", { name: "Look up the selected word" }).click();
  await expect(side.getByText("Showing “art”.")).toBeVisible();
  await text.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("ist");
  await side.getByRole("list").getByRole("button").first().click();
  await expect(side.getByText("The essay changed there. Look again.")).toBeVisible();
  await expect(text).toHaveText("Good artist");
});
