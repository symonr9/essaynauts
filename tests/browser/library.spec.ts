import type { Page } from "@playwright/test";
import { changeSettings, expect, openReady, test } from "./support/app";

const saved = (page: Page) => expect(page.getByText("Saved on this device.", { exact: true })).toBeVisible();

async function addBook(page: Page, title: string, author = "") {
  await page.getByRole("button", { name: "Add a book" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByLabel("Title (required)").fill(title);
  await dialog.getByLabel("Author").fill(author);
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

const HEADER =
  "Book Id,Title,Author,ISBN,ISBN13,My Rating,Binding,Publisher,Year Published,Date Read,Exclusive Shelf,Read Count";
const ROWS = {
  harbor: '101,The Harbor Clock,R. Moss,"=""0000000001""","",4,Paperback,Tern,1999,2025/02/03,read,1',
  quiet: '102,A Quiet Ledger,J. Finch,"","",0,Hardcover,Tern,2001,,to-read,0',
  second: '103,The Second Tide,R. Moss,"","",5,Paperback,Tern,2003,2025/04/05,read,1',
};
const csv = (...rows: string[]) => ({
  name: "goodreads.csv",
  mimeType: "text/csv",
  buffer: Buffer.from([HEADER, ...rows].join("\n")),
});
async function preview(page: Page, file: ReturnType<typeof csv>, exported = "2026-05-01") {
  await page.getByLabel("Goodreads export (CSV)").setInputFiles(file);
  await page.getByLabel("When you exported it").fill(exported);
  await page.getByRole("button", { name: "Preview the import" }).click();
  await expect(page.getByRole("heading", { name: "Check before anything changes" })).toBeFocused();
}

test("LIB-01: a book added by hand keeps its rating, dates and editions, and can be found", async ({
  server,
  page,
  external,
}) => {
  await openReady(server, page, "/library");
  await addBook(page, "The Orchard Gate", "A. Vale");
  await page.getByRole("tab", { name: "Your reading" }).click();
  await page.getByLabel("Rating").selectOption("4");
  await page.getByLabel("Reading status").selectOption("finished");
  await page.getByLabel("Finished on").fill("2026-02-18");
  await page.getByLabel("Your reflection").fill("The rope stays with me.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Your reading grew/)).toBeVisible();

  await page.getByRole("tab", { name: "Book details" }).click();
  await page.getByRole("button", { name: "Add an edition" }).click();
  const dialog = page.getByRole("dialog", { name: "Add an edition" });
  await dialog.getByLabel("ISBN").fill("0-00-000000-1");
  await dialog.getByLabel("Publisher").fill("Tern");
  await dialog.getByRole("button", { name: "Save edition" }).click();
  await page.getByRole("button", { name: "Prefer Tern, ISBN 0000000001" }).click();
  await expect(page.getByText("New Quotes will use this edition.", { exact: false })).toBeVisible();

  await server.kill();
  await server.start();
  await openReady(server, page, "/library");
  const search = page.getByLabel("Title, author or ISBN");
  await search.fill("nothing like it");
  await page.getByRole("button", { name: "Show books" }).click();
  await expect(page.getByText("No books match.", { exact: false })).toBeVisible();
  await search.fill("vale");
  await page.getByRole("button", { name: "Show books" }).click();
  await page.getByRole("link", { name: "The Orchard Gate" }).click();
  await expect(page.getByText("Finished 2026-02-18")).toBeVisible();
  await expect(page.getByRole("img", { name: "Rated 4 of 5" })).toBeVisible();
  await expect(page.getByText("The rope stays with me.")).toBeVisible();
  expect(external).toEqual([]);
});

test("LIB-02 and HL-01: exact words, thoughts and highlights stay apart, and one highlight is cited alone", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await addBook(page, "The Orchard Gate", "A. Vale");
  await page.getByRole("link", { name: "Save a Quote" }).click();
  const passage = "🌊 He nodded. He nodded again,\nand tied the gate shut.";
  await page.getByLabel("Exact words (required)").fill(passage);
  await page.getByLabel("Chapter").fill("3");
  await page.getByLabel("Page", { exact: true }).fill("17");
  await page.getByLabel("Your thoughts about it").fill("He knows.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Quote" })).toBeVisible();
  await expect(page.getByText(/Chapter 3, p\. 17/)).toBeVisible();

  // Keyboard only: choose the second "He nodded".
  await page.getByRole("button", { name: "Highlight words" }).click();
  const dialog = page.getByRole("dialog", { name: "Highlight words" });
  await dialog.getByRole("button", { name: "Save highlight" }).click();
  await expect(dialog.getByText("Select some words first.")).toBeVisible();
  const words = dialog.getByLabel("Select the words");
  await expect(words).toBeFocused();
  const start = passage.indexOf("He nodded again");
  await words.evaluate(
    (area: HTMLTextAreaElement, at) => area.setSelectionRange(at as number, at as number),
    start,
  );
  for (let key = 0; key < "He nodded".length; key++) await page.keyboard.press("Shift+ArrowRight");
  await dialog.getByRole("button", { name: "Save highlight" }).click();
  await expect(page.locator("mark")).toHaveText("He nodded");
  const before = await page
    .locator(".quote-text")
    .evaluate((quote) => quote.textContent.indexOf(quote.querySelector("mark")!.nextSibling!.textContent!));
  expect(before).toBe(start + "He nodded".length);

  await page.goto(`${server.url}/notes`);
  await page.getByRole("tab", { name: "All quotes" }).click();
  await expect(page.getByRole("tabpanel").getByRole("listitem")).toHaveCount(2);

  await page.goto(`${server.url}/essays/new`);
  const row = page.getByRole("region", { name: "Saved Quotes" }).getByRole("listitem").filter({
    hasText: "Highlight",
  });
  await page.getByRole("textbox", { name: "Essay text", exact: true }).click();
  await row.getByRole("button", { name: "Insert Quote" }).click();
  const quoted = page.getByRole("textbox", { name: "Essay text", exact: true }).locator("blockquote");
  await expect(quoted).toContainText("He nodded");
  await expect(quoted).not.toContainText("He knows");
  await expect(page.locator("summary", { hasText: "Books in this essay" })).toContainText("1");
});

test("LIB-03: one tag covers a book, a Note and an essay, and can be renamed or removed", async ({
  server,
  page,
}) => {
  const add = async (name: string) => {
    await page.getByLabel("Add a tag").fill(name);
    await page.getByRole("button", { name: "Add tag" }).click();
    await expect(page.getByRole("button", { name: /^Remove tag/ })).toHaveCount(1);
  };
  await openReady(server, page, "/library");
  await addBook(page, "The Orchard Gate");
  await page.getByRole("tab", { name: "Book details" }).click();
  await add("silence");
  await page.goto(`${server.url}/notes/new`);
  await page.getByLabel("Your thought (required)").fill("Nobody says it.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await add("Silence");
  await page.goto(`${server.url}/essays/new`);
  await page.getByRole("tab", { name: "This essay" }).click();
  await add("silence");

  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Edit tags" }).click();
  const dialog = page.getByRole("dialog", { name: "Tags" });
  await dialog.getByLabel("Name, used 3 times").fill("quiet");
  await dialog.getByRole("button", { name: "Rename silence" }).click();
  await expect(dialog.getByText("Renamed to quiet.")).toBeVisible();

  await page.goto(`${server.url}/notes`);
  await page.getByLabel("Tag").selectOption({ label: "quiet" });
  await page.getByRole("button", { name: "Show Notes" }).click();
  await page.getByRole("link", { name: /Nobody says it/ }).click();
  await page.getByRole("button", { name: "Remove tag quiet" }).click();
  await expect(page.getByLabel("Add a tag")).toBeFocused();
  await page.goto(`${server.url}/essays`);
  await page.getByLabel("Tag").selectOption({ label: "quiet" });
  await expect(page.getByRole("link", { name: "Untitled essay" })).toBeVisible();
});

test("LIB-05 and TRASH-01: a Note starts an essay, loses one link and survives Trash", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await addBook(page, "One");
  await page.goto(`${server.url}/library`);
  await addBook(page, "Two");
  await page.goto(`${server.url}/notes/new?kind=anecdote`);
  await page.getByLabel("What happened (required)").fill("I tied the gate myself.");
  const choose = async (...names: string[]) => {
    await page.getByRole("button", { name: /Link books|Change books/ }).click();
    const dialog = page.getByRole("dialog", { name: "Which books is this about?" });
    for (const name of names) await dialog.getByRole("checkbox", { name }).click();
    await dialog.getByRole("button", { name: "Done" }).click();
  };
  await choose("One", "Two");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await choose("One");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const books = page.getByRole("region", { name: "Books", exact: true });
  await expect(books.getByRole("link")).toHaveText(["Two"]);
  const note = page.url();

  await page.getByRole("link", { name: "Start an essay from this" }).click();
  await expect(page.getByText("Began from")).toBeVisible();
  await page.goto(note);
  await expect(page.getByRole("region", { name: "Essays" })).toContainText("Began here");
  await page.getByRole("button", { name: "Move to Trash" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByText("Save a thought, a Quote", { exact: false })).toBeVisible();
  await page.getByRole("tab", { name: "Trash" }).click();
  await page.getByRole("button", { name: /^Restore Anecdote/ }).click();
  await expect(page.getByText("The Note is restored.")).toBeVisible();
  await page.goto(note);
  await expect(books.getByRole("link")).toHaveText(["Two"]);
  await expect(page.getByRole("region", { name: "Essays" })).toContainText("Began here");

  await page.getByRole("button", { name: "Move to Trash" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Move to Trash" }).click();
  await page.getByRole("tab", { name: "Trash" }).click();
  await page.getByRole("button", { name: /^Delete forever Anecdote/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByText("1 Note was deleted.")).toBeVisible();
  await expect(page.getByText("Trash is empty.")).toBeVisible();
});

test("Unsaved form text survives leaving the page, and Quit waits for it", async ({ server, page }) => {
  await openReady(server, page, "/notes/new");
  const thought = page.getByLabel("Your thought (required)");
  await thought.fill("Half a thought");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Notes" }).click();
  await page.getByRole("link", { name: "New Note" }).click();
  await expect(thought).toHaveValue("Half a thought");
  await expect(page.getByText("It is not saved yet.", { exact: false })).toBeVisible();
  expect((await server.stop()).status).toBe(409);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Thought" })).toBeVisible();
  expect((await server.stop()).status).toBe(200);
});

test("A change made in another tab is never replaced silently", async ({ server, page, context }) => {
  await openReady(server, page, "/library");
  await addBook(page, "The Orchard Gate");
  const other = await context.newPage();
  await other.goto(page.url());
  for (const tab of [page, other]) await tab.getByRole("tab", { name: "Your reading" }).click();
  await other.getByLabel("Rating").selectOption("5");
  await other.getByLabel("Your reflection").fill("Second tab");
  await other.getByRole("button", { name: "Save", exact: true }).click();
  await saved(other);
  await page.getByLabel("Your reflection").fill("First tab");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Reload the saved version" }).click();
  await expect(page.getByText("was also changed elsewhere", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Rating")).toHaveValue("5");
  await expect(page.getByLabel("Your reflection")).toHaveValue("First tab");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await saved(page);
});

test("IMP-01 and I-04: preview, shelves, apply, reveal and a later refresh with a conflict", async ({
  server,
  page,
  external,
}) => {
  await openReady(server, page, "/library/import");
  await preview(page, csv(ROWS.harbor, ROWS.quiet, ROWS.second));
  await expect(page.getByLabel(/Read \(2 of 2 selected\)/)).toBeChecked();
  await page.getByLabel("Import The Second Tide, R. Moss").uncheck();
  await expect(page.getByRole("button", { name: "Apply 1 row" })).toBeVisible();
  await page.getByRole("button", { name: "Apply 1 row" }).click();
  await expect(page.getByRole("heading", { name: "Your books are in the library" })).toBeFocused();
  await page.getByRole("link", { name: "See what you found" }).click();
  await expect(page.getByText("1 world and 2 Flora from your books.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /^Reveal: A new world/ }).click();
  await expect(page.getByText("2 Flora from your books.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Reveal all" }).click();
  await expect(page.getByText("You have seen everything you found.")).toBeVisible();

  await page.goto(`${server.url}/library`);
  await page.getByRole("link", { name: "The Harbor Clock" }).click();
  await page.getByRole("tab", { name: "Your reading" }).click();
  await page.getByLabel("Rating").selectOption("2");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await saved(page);

  await page.goto(`${server.url}/library/import`);
  await preview(page, csv(ROWS.harbor.replace(",4,", ",5,"), ROWS.quiet), "2026-06-01");
  const row = page.getByRole("article", { name: "The Harbor Clock, R. Moss" });
  await expect(row).toContainText("yours is 2 of 5, the file says 5 of 5");
  await row.getByLabel("Use the file’s").check();
  await page.getByRole("button", { name: /^Apply 1/ }).click();
  await expect(page.getByRole("heading", { name: "Your books are in the library" })).toBeVisible();
  await page.getByRole("link", { name: "Open the library" }).click();
  await expect(page.getByRole("img", { name: "Rated 5 of 5" })).toBeVisible();
  expect(external).toEqual([]);
});

test("I-01: a file that is not a Goodreads export explains itself, and Cancel changes nothing", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library/import");
  await page.getByRole("button", { name: "Preview the import" }).click();
  await expect(page.getByText("Choose your Goodreads export first.")).toBeVisible();
  await page
    .getByLabel("Goodreads export (CSV)")
    .setInputFiles({ name: "other.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2") });
  await page.getByRole("button", { name: "Preview the import" }).click();
  await expect(page.locator(".field-error")).toBeVisible();
  await preview(page, csv(ROWS.harbor));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Check before anything changes" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Nothing was imported" })).toBeVisible();
  await page.getByRole("link", { name: "Open the library" }).click();
  await expect(page.getByText("Your books will appear here.", { exact: false })).toBeVisible();
});

test("DESK-01: the guided example saves nothing and leads to a real start", async ({ server, page }) => {
  await server.open(page);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.getByLabel(/told him the wind/).check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Your thought").fill("A kind lie.");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("article", { name: "Example essay" })).toContainText("A kind lie.");
  await page.getByRole("link", { name: "Add my first book" }).click();
  await expect(page.getByText("Your books will appear here.", { exact: false })).toBeVisible();
  await page.goto(`${server.url}/essays`);
  await expect(page.getByText("Your essays will appear here.", { exact: false })).toBeVisible();
});

for (const theme of ["night", "day"]) {
  test(`Library screens fit 320 pixels and stay readable in ${theme}`, async ({ server, page }) => {
    await server.kill();
    server.seed();
    await server.start();
    await page.setViewportSize({ width: 320, height: 700 });
    await openReady(server, page, "/library");
    await changeSettings(server, page, { theme });
    const book = await page.getByRole("link", { name: "The Orchard Gate" }).getAttribute("href");
    for (const path of [
      "/library",
      book!,
      "/library/import",
      "/notes",
      "/notes/new?kind=quote",
      "/example",
    ]) {
      await page.goto(server.url + path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(wide, path).toBeLessThanOrEqual(0);
      const unnamed = await page
        .locator("button")
        .evaluateAll(
          (buttons) => buttons.filter((button) => !button.textContent && !button.ariaLabel).length,
        );
      expect(unnamed, path).toBe(0);
    }
  });
}
