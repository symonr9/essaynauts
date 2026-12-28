import type { Page } from "@playwright/test";
import { changeSettings, expect, leaveCrop, openMore, openReady, setDate, test } from "./support/app";

const saved = (page: Page) => expect(page.getByText("Saved.", { exact: true })).toBeVisible();

async function addBook(page: Page, title: string, author = "") {
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await dialog.getByLabel("Title (required)").fill(title);
  await dialog.getByLabel("Author", { exact: true }).fill(author);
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
  await page.getByLabel("Exported file (CSV)").setInputFiles(file);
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
  await page.getByRole("slider", { name: "Rating" }).fill("3.5");
  await page
    .getByRole("group", { name: "Reading status", exact: true })
    .getByRole("radio", { name: "Finished", exact: true })
    .check();
  await setDate(page, "Finished on", "2026-02-18");
  await page.getByLabel("Your reflection").fill("The rope stays with me.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/new Flora grew/)).toBeVisible();
  // The new discoveries join the top of the page and push the tabs down, so a click must wait for them.
  await expect(page.getByRole("group", { name: "This world" }).getByRole("link").nth(1)).toBeVisible();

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
  const search = page.getByLabel("Search by title, creator, series or ISBN");
  await search.fill("nothing like it");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("Nothing matches.", { exact: false })).toBeVisible();
  await search.fill("vale");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("link", { name: "The Orchard Gate" }).click();
  await expect(page.getByText("Finished Feb 18, 2026")).toBeVisible();
  await expect(page.getByRole("img", { name: "Rated 3.5 of 5" })).toBeVisible();
  await expect(page.getByText("The rope stays with me.")).toBeVisible();
  expect(external).toEqual([]);
});

test("LIB-02 and HL-01: exact words, thoughts and highlights stay apart, and one highlight is cited alone", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await addBook(page, "The Orchard Gate", "A. Vale");
  await page.getByRole("link", { name: "Save a Quote" }).first().click();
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
  await page.keyboard.type("x");
  await page.keyboard.press("Delete");
  await expect(words).toHaveValue(passage);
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
  const row = page.getByRole("region", { name: "Find a source" }).getByRole("listitem").filter({
    hasText: "Highlight",
  });
  await page.getByRole("textbox", { name: "Essay text", exact: true }).click();
  await page.getByRole("tab", { name: "Sources" }).click();
  await row.getByRole("button", { name: "Insert Quote" }).click();
  const quoted = page.getByRole("textbox", { name: "Essay text", exact: true }).locator("blockquote");
  await expect(quoted).toContainText("He nodded");
  await expect(quoted).not.toContainText("He knows");
  // Books live under Properties in the sidebar.
  await page.getByRole("tab", { name: "Properties" }).click();
  await expect(page.locator("summary", { hasText: "Works in this essay" })).toContainText("1");
});

test("LIB-03: one tag covers a book, a Note and an essay, and can be renamed or removed", async ({
  server,
  page,
}) => {
  const add = async (name: string) => {
    await page.getByRole("combobox", { name: "Add a tag" }).fill(name);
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
  await page.getByRole("button", { name: "Add a tag" }).click();
  await add("Silence");
  await page.goto(`${server.url}/essays/new`);
  await page.getByRole("tab", { name: "Properties" }).click();
  await add("silence");

  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Edit tags" }).click();
  const dialog = page.getByRole("dialog", { name: "Tags" });
  await dialog.getByLabel("Name of silence, used 3 times").fill("quiet");
  await dialog.getByRole("button", { name: "Rename silence" }).click();
  await expect(dialog.getByText("Renamed to quiet.")).toBeVisible();

  await page.goto(`${server.url}/notes`);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Tag", { exact: true }).selectOption({ label: "quiet" });
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page.getByRole("link", { name: /Nobody says it/ }).click();
  await page.getByRole("button", { name: "Remove tag quiet" }).click();
  await expect(page.getByRole("combobox", { name: "Add a tag" })).toBeFocused();
  await page.goto(`${server.url}/essays`);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByLabel("Tag", { exact: true }).selectOption({ label: "quiet" });
  await page.getByRole("button", { name: "Apply filters" }).click();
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
    await page.getByRole("button", { name: /Link from your library|Change links/ }).click();
    const dialog = page.getByRole("dialog", { name: "What is this about?" });
    for (const name of names) await dialog.getByRole("checkbox", { name }).click();
    await dialog.getByRole("button", { name: "Done" }).click();
  };
  await choose("One", "Two");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await choose("One");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const books = page.getByRole("region", { name: "From your library", exact: true });
  await expect(books.getByRole("link")).toHaveText(["Two"]);
  const note = page.url();

  await page.getByRole("link", { name: "Start an essay from this" }).click();
  await page.getByRole("tab", { name: "Properties" }).click();
  await expect(page.getByText("Began from")).toBeVisible();
  await page.goto(note);
  await expect(page.getByRole("region", { name: "Essays" })).toContainText("Began here");
  await page.getByRole("button", { name: "Move to Trash" }).click();
  // It goes at once. The page stays, with the way back where the button was.
  await expect(page.getByText("This Note is in Trash.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore", exact: true })).toBeFocused();
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await page.getByRole("tab", { name: "Trash" }).click();
  await page.getByRole("button", { name: /^Restore Anecdote/ }).click();
  await expect(page.getByText("The Note is restored.")).toBeVisible();
  await page.goto(note);
  await expect(books.getByRole("link")).toHaveText(["Two"]);
  await expect(page.getByRole("region", { name: "Essays" })).toContainText("Began here");

  await page.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByText("This Note is in Trash.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Notes", exact: true }).click();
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
  await other.getByRole("slider", { name: "Rating" }).fill("5");
  await other.getByLabel("Your reflection").fill("Second tab");
  await other.getByRole("button", { name: "Save", exact: true }).click();
  await saved(other);
  await page.getByLabel("Your reflection").fill("First tab");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Load the newer version" }).click();
  await expect(page.getByText("was also changed elsewhere", { exact: false })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Rating" })).toHaveValue("5");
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
  await page.getByRole("button", { name: "Import 1 book", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your books are in the library" })).toBeFocused();
  await page.getByRole("link", { name: "See what you found" }).click();
  await expect(page.getByText("1 world and 2 Flora from your library.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /^Reveal: A new world/ }).click();
  await expect(page.getByText("2 Flora from your library.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Reveal all" }).click();
  await expect(page.getByText("You have seen everything you found.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Discoveries" })).toBeFocused();

  await page.goto(`${server.url}/library`);
  await page.getByRole("link", { name: "The Harbor Clock" }).click();
  await page.getByRole("tab", { name: "Your reading" }).click();
  await page.getByRole("slider", { name: "Rating" }).fill("2");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await saved(page);

  await page.goto(`${server.url}/library/import`);
  await preview(page, csv(ROWS.harbor.replace(",4,", ",5,"), ROWS.quiet), "2026-06-01");
  const row = page.getByRole("article", { name: "The Harbor Clock, R. Moss" });
  await expect(row).toContainText("yours is 2 of 5, the file says 5 of 5");
  await expect(row).toContainText("Read Feb 3, 2025");
  await row.getByLabel("Use the file’s").check();
  await page.getByRole("button", { name: /^Import 1/ }).click();
  await expect(page.getByRole("heading", { name: "Your books are in the library" })).toBeVisible();
  await page.getByRole("link", { name: "Open the library" }).click();
  await expect(page.getByRole("img", { name: "Rated 5 of 5" })).toBeVisible();
  expect(external).toEqual([]);
});

test("LIB-02: finding a Quote's book does not save the Note, and Cancel asks before discarding", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await addBook(page, "The Orchard Gate", "A. Vale");
  await page.goto(`${server.url}/notes/new?kind=quote`);
  await page.getByLabel("Exact words (required)").fill("The gate stood open.");
  await page.getByRole("button", { name: "Choose from your library" }).click();
  const dialog = page.getByRole("dialog", { name: "Where is this Quote from?" });
  await expect(dialog.getByLabel("Search your library")).toBeFocused();
  await dialog.getByLabel("Search your library").fill("orchard");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText("1 work", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "The Orchard Gate, A. Vale" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New Note" })).toBeVisible();
  await expect(page.getByText("Not saved yet")).toBeVisible();
  await page.getByRole("button", { name: "Not from my library" }).click();
  await expect(page.getByRole("button", { name: "Choose from your library" })).toBeFocused();

  await page.getByLabel("Your thoughts about it").fill("Mine");
  await page.getByRole("radio", { name: "Thought" }).check();
  await expect(page.getByText("is not part of this kind of Note", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  const ask = page.getByRole("dialog", { name: "Discard what you typed?" });
  await expect(ask.getByRole("button", { name: "Keep editing" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Your thought (required)")).toHaveValue("The gate stood open.");
  await page.getByRole("button", { name: "Clear" }).click();
  await ask.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page.locator("main textarea").first()).toBeFocused();
  await expect(page.locator("main textarea").first()).toHaveValue("");
  await page.goto(`${server.url}/notes`).catch(() => {});
  await expect(page.getByText("0 Notes", { exact: true })).toBeVisible();
});

test("Words typed while a save runs stay, and a dialog asks before it lets go of its text", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  // Book search comes first, so the dialog starts there.
  await expect(dialog.getByLabel("Search Open Library")).toBeFocused();
  await dialog.getByLabel("Title (required)").fill("The Orchard Gate");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("The Orchard Gate");
  await dialog.getByRole("button", { name: "Add book" }).click();

  await page.getByRole("tab", { name: "Your reading" }).click();
  let arrive = () => {};
  let send = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  const held = new Promise<void>((resolve) => (send = resolve));
  await page.route("**/api/books/*", async (route) => {
    if (route.request().method() === "PATCH") {
      arrive();
      await held;
    }
    await route.continue();
  });
  const reflection = page.getByLabel("Your reflection");
  await reflection.fill("First");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await arrived;
  await reflection.press("End");
  await reflection.pressSequentially(" and later");
  send();
  await expect(page.getByText("Not saved yet")).toBeVisible();
  await expect(reflection).toHaveValue("First and later");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await saved(page);
  await page.reload();
  await page.getByRole("tab", { name: "Your reading" }).click();
  await expect(reflection).toHaveValue("First and later");
});

test("A field set back to its old value while it saves stays set back", async ({ server, page }) => {
  await openReady(server, page, "/library");
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await dialog.getByLabel("Title (required)").fill("The Orchard Gate");
  await dialog.getByRole("button", { name: "Add book" }).click();
  await page.getByRole("tab", { name: "Your reading" }).click();
  let send = () => {};
  const held = new Promise<void>((resolve) => (send = resolve));
  await page.route("**/api/books/*", async (route) => {
    if (route.request().method() === "PATCH") await held;
    await route.continue();
  });
  const reflection = page.getByLabel("Your reflection");
  await reflection.fill("A mistake");
  const sent = page.waitForRequest((request) => request.method() === "PATCH");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await sent;
  await reflection.fill("");
  send();
  await expect(page.getByText("Not saved yet")).toBeVisible();
  await expect(reflection).toHaveValue("");
});

test("LIB-03: deleting a tag asks first, and a list keeps its filters when the reader returns", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await addBook(page, "The Orchard Gate");
  await page.getByRole("tab", { name: "Book details" }).click();
  await page.getByLabel("Add a tag").fill("silence");
  await page.getByRole("button", { name: "Add tag" }).click();
  await expect(page.getByRole("button", { name: "Remove tag silence" })).toBeVisible();
  await page.getByRole("link", { name: "Library", exact: true }).first().click();
  await page.getByLabel("Search by title, creator, series or ISBN").fill("orchard");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("1 work", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "The Orchard Gate" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Orchard Gate" })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Search by title, creator, series or ISBN")).toHaveValue("orchard");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Search by title, creator, series or ISBN")).toBeFocused();

  await page.getByRole("button", { name: "Edit tags" }).click();
  const tags = page.getByRole("dialog", { name: "Tags" });
  await tags.getByRole("button", { name: "Delete tag silence" }).click();
  const ask = page.getByRole("dialog", { name: "Delete tag" });
  await expect(ask).toContainText("silence is on 1 item.");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await tags.getByRole("button", { name: "Delete tag silence" }).click();
  await ask.getByRole("button", { name: "Delete tag" }).click();
  await expect(tags.getByText("You have no tags yet.").or(tags.getByText(/Deleted silence/))).toBeVisible();
});

test("IMP-01: a shelf tick counts at once, keeps choices on single books, and a lost choice stops the import", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library/import");
  await preview(page, csv(ROWS.harbor, ROWS.quiet, ROWS.second));
  await page.getByLabel("Import The Second Tide, R. Moss").uncheck();
  await expect(page.getByLabel(/^Read \(1 of 2/)).toBeChecked({ indeterminate: true });
  await page.getByLabel(/^Want to read/).check();
  await expect(page.getByRole("button", { name: "Import 2 books", exact: true })).toBeVisible();
  await expect(page.getByLabel("Import The Second Tide, R. Moss")).not.toBeChecked();
  // The count changes before the list does. Clearing a box that is not ticked yet would do nothing.
  await expect(page.getByLabel("Import A Quiet Ledger, J. Finch")).toBeChecked();

  await page.route(
    "**/choices",
    async (route) => {
      await page.waitForTimeout(1000);
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByLabel("Import A Quiet Ledger, J. Finch").uncheck();
  await page.getByRole("button", { name: /^Import \d books?$/ }).click();
  await expect(page.getByText("Your last choice was not saved", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check before anything changes" })).toBeVisible();
  await expect(page.getByLabel("Import A Quiet Ledger, J. Finch")).toBeChecked();
  await page.getByRole("button", { name: "Import 2 books", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your books are in the library" })).toBeVisible();
  await expect(page.getByText("2 books were saved.", { exact: false })).toBeVisible();
});

test("I-01: a file that is not a Goodreads export explains itself, and Cancel changes nothing", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library/import");
  await page.getByRole("button", { name: "Preview the import" }).click();
  await expect(page.getByText("Choose a file first.")).toBeVisible();
  await page
    .getByLabel("Exported file (CSV)")
    .setInputFiles({ name: "other.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2") });
  await page.getByRole("button", { name: "Preview the import" }).click();
  await expect(page.locator(".field-error")).toBeVisible();
  await preview(page, csv(ROWS.harbor));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Check before anything changes" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Nothing was imported" })).toBeVisible();
  await page.getByRole("link", { name: "Open the library" }).click();
  await expect(
    page.getByText("Books, movies, TV shows, games, articles and talks will appear here.", { exact: false }),
  ).toBeVisible();
});

test("DESK-01: the guided example saves nothing and leads to a real start", async ({ server, page }) => {
  await server.open(page);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.getByLabel(/told him the wind/).check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Your thought").fill("A kind lie.");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("radio", { name: "It needs a qualification" }).check();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("article", { name: "Example essay" })).toContainText("A kind lie.");
  await page.getByRole("link", { name: "Add my first work" }).click();
  await expect(
    page.getByText("Books, movies, TV shows, games, articles and talks will appear here.", { exact: false }),
  ).toBeVisible();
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
      "/subjects",
      "/example",
    ]) {
      await page.goto(server.url + path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // The page says when it is still reading. Waiting for a silent network can last forever in Firefox.
      await expect(page.getByRole("status").filter({ hasText: /^Loading/ })).toHaveCount(0);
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

test("LIB-08: stars take half steps by click, drag and keys, and a new book keeps all of its details", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await openMore(dialog);
  const stars = dialog.getByRole("slider", { name: "Rating" });
  await stars.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await stars.boundingBox())!;
  /** The middle of a half star, counted in halves. The first place on the track means no rating. */
  const at = (halves: number) => x + (width * (halves + 0.5)) / 11;
  const middle = y + height / 2;
  await page.mouse.move(at(9), middle);
  await expect(dialog.getByText("4.5 of 5")).toBeVisible();
  // Pointing shows what a click would choose and changes nothing.
  await expect(stars).toHaveValue("0");
  for (let halves = 1; halves <= 10; halves++) {
    await page.mouse.click(at(halves), middle);
    await expect(stars).toHaveValue(String(halves / 2));
  }
  await page.mouse.move(at(10), middle);
  await page.mouse.down();
  await page.mouse.move(at(5), middle, { steps: 4 });
  await expect(stars).toHaveValue("2.5");
  await page.mouse.move(at(7), middle, { steps: 4 });
  await page.mouse.up();
  await expect(stars).toHaveValue("3.5");
  await expect(stars).toHaveAttribute("aria-valuetext", "3.5 of 5 stars");
  // The stars are drawn by the style alone, so look at the pixels: more than one color must be there.
  const picture = `data:image/png;base64,${(await stars.screenshot()).toString("base64")}`;
  const colors = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [image.width, image.height];
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const line = context.getImageData(0, Math.floor(image.height / 2), image.width, 1).data;
    return new Set(Array.from({ length: image.width }, (_, at) => line.slice(at * 4, at * 4 + 3).join()))
      .size;
  }, picture);
  expect(colors).toBeGreaterThan(2);
  await dialog.getByRole("button", { name: "Clear rating" }).click();
  await expect(stars).toHaveAttribute("aria-valuetext", "No rating");
  await expect(stars).toBeFocused();
  for (let step = 0; step < 7; step++) await page.keyboard.press("ArrowRight");
  await expect(stars).toHaveValue("3.5");

  await dialog.getByLabel("Title (required)").fill("The Harbor Lamp");
  await dialog
    .getByRole("group", { name: "Reading status", exact: true })
    .getByRole("radio", { name: "Finished", exact: true })
    .check();
  await setDate(dialog, "Started on", "2026-01-02");
  await setDate(dialog, "Finished on", "2026-02-18");
  await dialog.getByLabel("Your reflection").fill("Slow, then all at once.");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await leaveCrop(page);
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Harbor Lamp" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Rated 3.5 of 5" })).toBeVisible();
  await expect(page.locator("main .cover img").first()).toBeVisible();
  // Each way to add to a work is there once.
  for (const name of ["Save a Quote", "Add a Note", "Start an essay"])
    await expect(page.locator("main").getByRole("link", { name })).toHaveCount(1);
  await page.getByRole("tab", { name: "Your reading" }).click();
  for (const [name, month, day] of [
    ["Started on", "01", "02"],
    ["Finished on", "02", "18"],
  ] as const) {
    const date = page.getByRole("group", { name, exact: true });
    await expect(date.getByLabel("Year")).toHaveValue("2026");
    await expect(date.getByLabel("Month")).toHaveValue(month);
    await expect(date.getByLabel("Day")).toHaveValue(day);
  }
  await expect(page.getByLabel("Times read")).toHaveValue("1");
  await expect(page.getByLabel("Your reflection")).toHaveValue("Slow, then all at once.");
});

test("UI-06: short fields keep a short width", async ({ server, page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openReady(server, page, "/settings");
  const width = async (label: string | RegExp) => (await page.getByLabel(label).boundingBox())!.width;
  expect(await width(/^Words needed/)).toBeLessThan(200);
  for (const label of [/^Contact email/, "Folder for daily backups", "Backup file"]) {
    expect(await width(label)).toBeLessThan(700);
  }
});
