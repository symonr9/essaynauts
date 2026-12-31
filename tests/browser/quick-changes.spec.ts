import type { Page } from "@playwright/test";
import { expect, openReady, setDate, test, type TestServer } from "./support/app";

/** Save something through the page's own session. */
async function send(server: TestServer, page: Page, path: string, data: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.post(`${server.url}/api${path}`, {
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status(), await reply.text()).toBe(200);
  return (await reply.json()) as { id: string };
}
/** Nothing on the page is wider than the window. */
const fits = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);

test("UI-11 Home shows what is being read, and marks it finished", async ({ page, server }) => {
  await openReady(server, page);
  const gate = await send(server, page, "/books", { title: "The Orchard Gate", status: "reading" });
  await page.reload();
  const now = page.getByRole("region", { name: "Reading now" });
  await expect(now.getByRole("link", { name: /^The Orchard Gate/ })).toBeVisible();
  await expect(now.getByRole("link", { name: "Save a quote from The Orchard Gate" })).toHaveAttribute(
    "href",
    `/notes/new?kind=quote&book=${gate.id}`,
  );
  // Another kind beside it makes the heading a plain one.
  await send(server, page, "/books", { title: "Low Tide", medium: "film", status: "reading" });
  await page.reload();
  const both = page.getByRole("region", { name: "In progress" });
  await expect(both.getByRole("listitem")).toHaveCount(2);
  await page.setViewportSize({ width: 320, height: 700 });
  await fits(page);
  // A hidden box takes no room. A table ignores the size that hides it, so its caption can widen the page.
  const widths = await page
    .locator(".visually-hidden")
    .evaluateAll((hidden) => hidden.map((one) => one.getBoundingClientRect().width));
  expect(widths.length).toBeGreaterThan(0);
  expect(Math.max(...widths)).toBeLessThanOrEqual(1);

  await both.getByRole("button", { name: "Mark The Orchard Gate finished" }).click();
  const dialog = page.getByRole("dialog", { name: "The Orchard Gate" });
  await expect(dialog.getByRole("radio", { name: "Finished" })).toBeChecked();
  await expect(dialog.getByLabel("Year")).toHaveValue(/^\d{4}$/);
  await setDate(dialog, "Finished on", "2025-11");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved The Orchard Gate.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Watching now" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.locator(":focus")).not.toHaveCount(0);
  await page.goto(`${server.url}/library/${gate.id}`);
  await page.getByRole("tab", { name: "Your reading" }).click();
  await expect(page.getByRole("group", { name: "Finished on" }).getByLabel("Month")).toHaveValue("11");
});

test("UI-11 and LIB-30 a card changes status and rating, and Library sorts and filters by the date finished", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  await send(server, page, "/books", { title: "Early", status: "finished", finishedOn: "2024-03" });
  await send(server, page, "/books", { title: "Late", status: "finished", finishedOn: "2025" });
  await send(server, page, "/books", { title: "Waiting" });
  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Actions for Waiting" }).click();
  await page.getByRole("menuitem", { name: "Status and rating" }).click();
  const dialog = page.getByRole("dialog", { name: "Waiting" });
  await dialog.getByRole("radio", { name: "Finished" }).check({ force: true });
  await expect(dialog.getByLabel("Year")).toHaveValue(/^\d{4}$/);
  await setDate(dialog, "Finished on", "2025-06-01");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved Waiting.")).toBeVisible();

  await page.getByRole("button", { name: "Filter" }).click();
  const year = page.getByLabel("Finished in");
  await expect(year.getByRole("option")).toHaveText(["Any year", "2025", "2024"]);
  await year.selectOption("2025");
  await page.getByRole("button", { name: "Apply filters" }).click();
  const titles = page.locator(".library-list h2");
  await expect(titles).toHaveCount(2);
  await expect(page.getByText("Finished Jun 1, 2025")).toBeVisible();
});

test("LIB-31 several notes are tagged, moved to Trash and brought back together", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  for (const text of ["Three", "Two", "One"])
    await send(server, page, "/notes", { kind: "thought", text: `Thought ${text}` });
  await page.goto(`${server.url}/notes`);
  await page.getByRole("button", { name: "Select notes" }).click();
  const box = (name: string) => page.getByRole("checkbox", { name: `Select thought: Thought ${name}` });
  await expect(box("One")).toBeFocused();
  await page.keyboard.press("Space");
  await box("Two").check();
  const bar = page.getByRole("group", { name: "Selected notes" });
  await expect(bar).toContainText("2 selected");
  await page.setViewportSize({ width: 320, height: 700 });
  await fits(page);

  await bar.getByRole("button", { name: "Change them" }).click();
  await page.getByRole("menuitem", { name: "Add a tag" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a tag to 2 notes" });
  await dialog.getByLabel("Tag").fill("gates");
  await dialog.getByRole("button", { name: "Add tag" }).click();
  await expect(bar).toContainText("Added “gates” to 2 notes.");

  await bar.getByRole("button", { name: "Change them" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(bar).toContainText("2 notes moved to Trash.");
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await expect(bar.getByRole("button", { name: "Undo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await expect(bar).toContainText("2 notes restored.");
  // The same when nothing is left in the list.
  await bar.getByRole("button", { name: "Select all on this page" }).click();
  await bar.getByRole("button", { name: "Change them" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Undo" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: /^Open thought: Thought One/ })).toBeFocused();
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Select notes" })).toBeFocused();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

test("LIB-31 several works get a tag, and lose it", async ({ page, server }) => {
  await openReady(server, page);
  await send(server, page, "/books", { title: "One" });
  await send(server, page, "/books", { title: "Two" });
  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Select works" }).click();
  const bar = page.getByRole("group", { name: "Selected works" });
  await bar.getByRole("button", { name: "Select all on this page" }).click();
  await bar.getByRole("button", { name: "Change them" }).click();
  await page.getByRole("menuitem", { name: "Add a tag" }).click();
  await page.getByRole("dialog").getByLabel("Tag").fill("sea");
  await page.getByRole("dialog").getByRole("button", { name: "Add tag" }).click();
  await expect(bar).toContainText("Added “sea” to 2 works.");
  await bar.getByRole("button", { name: "Change them" }).click();
  await page.getByRole("menuitem", { name: "Remove a tag" }).click();
  await page.getByRole("dialog").getByLabel("Tag").selectOption("sea");
  await page.getByRole("dialog").getByRole("button", { name: "Remove tag" }).click();
  await expect(bar).toContainText("Removed “sea” from 2 works.");
});

test("LIB-31 what leaves a filtered list says so, and focus stays near", async ({ page, server }) => {
  await openReady(server, page);
  await send(server, page, "/books", { title: "One", tags: ["sea"] });
  await send(server, page, "/notes", { kind: "thought", text: "Low", tags: ["sea"] });
  for (const [path, what] of [
    ["library", "works"],
    ["notes", "Notes"],
  ]) {
    await page.goto(`${server.url}/${path}`);
    await page.getByRole("button", { name: "Filters" }).click();
    await page.getByLabel("Tag", { exact: true }).selectOption({ label: "sea" });
    await page.getByRole("button", { name: "Apply filters" }).click();
    await page.getByRole("button", { name: `Select ${what}` }).click();
    await page.getByRole("checkbox", { name: /^Select/ }).check();
    const bar = page.getByRole("group", { name: `Selected ${what}` });
    await bar.getByRole("button", { name: "Change them" }).click();
    await page.getByRole("menuitem", { name: "Remove a tag" }).click();
    await page.getByRole("dialog").getByLabel("Tag").selectOption("sea");
    await page.getByRole("dialog").getByRole("button", { name: "Remove tag" }).click();
    await expect(page.getByText(/^(No results|No notes found)/)).toBeVisible();
    await expect(bar).toContainText("Removed “sea” from 1");
    await expect(bar.getByRole("button", { name: "Done" })).toBeFocused();
  }
});

test("LIB-32 two entries become one, after the reader sees what moves", async ({ page, server }) => {
  await openReady(server, page);
  const into = await send(server, page, "/books", { title: "The Orchard Gate", author: "A. Vale" });
  const from = await send(server, page, "/books", { title: "The Orchard Gate: A Novel", genre: "Novel" });
  await send(server, page, "/books", { title: "The Orchard Gate", medium: "film" });
  await send(server, page, "/notes", { kind: "quote", text: "I left the gate open.", bookId: from.id });
  await page.goto(`${server.url}/library/${into.id}`);
  await page.getByRole("button", { name: "Actions for The Orchard Gate" }).click();
  await page.getByRole("menuitem", { name: "Merge with another entry" }).click();
  const picker = page.getByRole("dialog", { name: "Which other book is the same?" });
  // Only another book is offered: not this one, and not the film.
  await expect(picker.getByRole("listitem")).toHaveCount(1);
  await picker.getByRole("button", { name: /The Orchard Gate: A Novel/ }).click();
  const question = page.getByRole("dialog", { name: "Merge these two?" });
  await expect(question).toContainText("That moves 1 note");
  await question.getByRole("button", { name: "Merge" }).click();
  await expect(page.getByText(/^Merged\. Everything from/)).toBeVisible();
  await expect(page.getByRole("link", { name: /^Open quote: I left the gate open/ })).toBeVisible();
  await page.goto(`${server.url}/library`);
  await expect(page.locator(".library-list h2")).toHaveCount(2);
});

test("LIB-33 one quote after another keeps the book and the chapter", async ({ page, server }) => {
  await openReady(server, page);
  const book = await send(server, page, "/books", { title: "The Orchard Gate" });
  await page.goto(`${server.url}/notes/new?kind=quote&book=${book.id}`);
  const words = page.getByLabel("Exact words (required)");
  await words.fill("The first words.");
  await page.getByLabel("Chapter").fill("Four");
  await page.getByRole("textbox", { name: "Page", exact: true }).fill("12");
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(page.getByRole("link", { name: "Open it" })).toBeVisible();
  await expect(words).toBeFocused();
  await expect(words).toHaveValue("");
  await expect(page.getByLabel("Chapter")).toHaveValue("Four");
  await expect(page.getByRole("textbox", { name: "Page", exact: true })).toHaveValue("");
  await words.fill("The second words.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/);
  const quote = page.getByRole("dialog", { name: "Quote" });
  await expect(quote.getByText(/The Orchard Gate.*Four/)).toBeVisible();
  await quote.getByRole("button", { name: "Close", exact: true }).click();
  await expect(quote).toHaveCount(0);
  // A Thought written later takes nothing from that Quote, however the reader gets to it.
  const nav = page.getByRole("navigation", { name: "Main" });
  const open = async () => {
    await nav.getByRole("link", { name: "Notes", exact: true }).click();
    await page.getByRole("link", { name: "New note" }).click();
  };
  await open();
  await page.getByRole("radio", { name: /^Quote/ }).check({ force: true });
  await words.fill("A third.");
  await page.getByLabel("Chapter").fill("Nine");
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(words).toHaveValue("");
  await page
    .getByRole("dialog", { name: "New note" })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await open();
  const thought = page.getByLabel("Your thought (required)");
  await thought.fill("Only a thought");
  // Back leaves without a question, because the words wait in this tab.
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await open();
  await expect(thought).toHaveValue("Only a thought");
  // A new Quote later starts empty.
  await page.goto(`${server.url}/notes/new?kind=quote&book=${book.id}`);
  await expect(words).toHaveValue("");
  await expect(page.getByLabel("Chapter")).toHaveValue("");
});
