import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, openReady, serve, test as base, type TestServer } from "./support/app";
import { png } from "./support/images";

const SEARCH = fs.readFileSync(path.resolve("tests/fixtures/open-library/search.json"), "utf8");

/** Open Library on 127.0.0.1. It answers searches from the fixture and sends covers through one redirect. */
class OpenLibrary {
  readonly asked: URLSearchParams[] = [];
  private readonly server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/search.json") {
      this.asked.push(url.searchParams);
      const none = url.searchParams.get("q") === "no such book";
      response.writeHead(200, { "content-type": "application/json" });
      response.end(none ? JSON.stringify({ numFound: 0, start: 0, docs: [] }) : SEARCH);
      return;
    }
    const cover = /^\/b\/id\/(\d+)-M\.jpg$/.exec(url.pathname);
    if (cover) {
      response.writeHead(302, { location: `/pictures/${cover[1]}.png` });
      response.end();
      return;
    }
    if (url.pathname.startsWith("/pictures/")) {
      response.writeHead(200, { "content-type": "image/png" });
      response.end(png(20, 30));
      return;
    }
    response.writeHead(404).end();
  });
  url = "";

  async start() {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop() {
    if (!this.server.listening) return;
    const closed = new Promise((resolve) => this.server.close(resolve));
    this.server.closeAllConnections();
    await closed;
  }
}

const test = base.extend<{ openLibrary: OpenLibrary; leaks: string[] }>({
  openLibrary: async ({}, provide) => {
    const openLibrary = new OpenLibrary();
    await openLibrary.start();
    try {
      await provide(openLibrary);
    } finally {
      await openLibrary.stop();
    }
  },
  server: async ({ openLibrary }, provide) => serve(provide, { lookupUrl: openLibrary.url }),
  // The stand-in shares the app's host, so the general check would let the page reach it. Only the server may.
  leaks: [
    async ({ context, openLibrary }, provide) => {
      const leaks: string[] = [];
      await context.route(`${openLibrary.url}/**`, (route) => {
        leaks.push(route.request().url());
        return route.abort();
      });
      await provide(leaks);
      expect(leaks, "requests from the page to Open Library").toEqual([]);
    },
    { auto: true },
  ],
});

async function addBook(server: TestServer, page: Page, title: string, author = "") {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.post(`${server.url}/api/books`, {
    data: { title, author },
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.ok()).toBe(true);
  return (await reply.json()) as { id: string };
}

/** Every picture inside has arrived and can be drawn. */
async function drawn(images: Locator, count: number) {
  await expect(images).toHaveCount(count);
  for (const image of await images.all()) {
    await expect
      .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
      .toBeGreaterThan(0);
  }
}

async function openAdd(page: Page) {
  await page.getByRole("button", { name: "Add a book" }).click();
  return page.getByRole("dialog", { name: "Add a book" });
}

async function search(dialog: Locator, text: string) {
  await dialog.getByLabel("Search Open Library").fill(text);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
}

test("Adds a book from a search result with its cover", async ({ server, page, openLibrary }) => {
  await openReady(server, page, "/library");
  const known = await addBook(server, page, "The Left Hand of Darkness", "Ursula K. Le Guin");
  await page.reload();
  const dialog = await openAdd(page);
  await expect(dialog.getByLabel("Search Open Library")).toBeFocused();
  await dialog.getByLabel("Search Open Library").fill("left hand of darkness");
  // Typing alone asks nothing.
  expect(openLibrary.asked).toHaveLength(0);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();

  await expect(dialog.getByRole("status").getByText("Showing 4 of 113 books.")).toBeVisible();
  expect(openLibrary.asked.map((asked) => asked.get("q"))).toEqual(["left hand of darkness"]);
  const results = dialog.getByRole("list", { name: "Search results" });
  await expect(results.getByRole("button")).toHaveCount(4);
  await drawn(results.locator("img"), 3);
  await expect(dialog.getByText("Results from Open Library")).toBeVisible();
  const badge = results.getByRole("link", { name: "In your library: The Left Hand of Darkness" });
  await expect(badge).toHaveAttribute("href", `/library/${known.id}`);

  await results
    .getByRole("button", { name: /^Choose Ursula K\. Le Guin's the left hand of darkness by Harold Bloom/ })
    .click();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue(
    "Ursula K. Le Guin's the left hand of darkness",
  );
  await expect(dialog.getByLabel("Title (required)")).toBeFocused();
  await expect(dialog.getByLabel("Author", { exact: true })).toHaveValue("Harold Bloom");
  await dialog.getByText("Edition details").click();
  await expect(dialog.getByLabel("Year published")).toHaveValue("1987");
  await expect(dialog.getByLabel("Pages")).toHaveValue("150");
  await expect(dialog.getByText("Details and cover from Open Library.")).toBeVisible();
  await expect(dialog.getByText("The year is when the book first appeared.")).toBeVisible();
  const chosen = results.getByRole("button", { name: /^Choose Ursula K\. Le Guin's/ });
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  await expect(chosen.getByText("Chosen")).toBeVisible();
  // The reader can still change what came from the search, and choosing the same card again keeps it.
  await dialog.getByLabel("Author", { exact: true }).fill("Harold Bloom (editor)");
  await chosen.click();
  await expect(page.getByRole("dialog", { name: /^Replace what you typed/ })).toHaveCount(0);
  await expect(dialog.getByLabel("Author", { exact: true })).toHaveValue("Harold Bloom (editor)");
  await dialog.getByRole("button", { name: "Add book" }).click();

  const heading = page.getByRole("heading", {
    level: 1,
    name: "Ursula K. Le Guin's the left hand of darkness",
  });
  await expect(heading).toBeVisible();
  await drawn(page.locator("header img"), 1);
  await page.getByRole("link", { name: "Library", exact: true }).first().click();
  const row = page.getByRole("listitem").filter({ hasText: "Harold Bloom (editor)" });
  await drawn(row.locator("img"), 1);
});

test("Chooses a result with the keyboard", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await page.keyboard.type("left hand of darkness");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status").getByText("Showing 4 of 113 books.")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const first = dialog.getByRole("button", {
    name: /^Choose The Left Hand of Darkness by Ursula K\. Le Guin/,
  });
  await expect(first).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel("Title (required)")).toBeFocused();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("The Left Hand of Darkness");
  await expect(dialog.getByLabel("Author", { exact: true })).toHaveValue("Ursula K. Le Guin");
});

test("Says when no book matches", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await search(dialog, "no such book");
  await expect(
    dialog.getByRole("status").getByText("No books match. Try fewer words, or add the book by hand."),
  ).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Search results" })).toHaveCount(0);
});

test("Shows only the form when book search is off", async ({ server, page, openLibrary }) => {
  await openReady(server, page, "/settings");
  const box = page.getByLabel("Search Open Library when adding a book");
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.goto(`${server.url}/library`);
  const dialog = await openAdd(page);
  await expect(dialog.getByLabel("Search Open Library")).toHaveCount(0);
  await expect(dialog.getByText("Book search is off.")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  await expect(dialog.getByLabel("Title (required)")).toBeFocused();
  expect(openLibrary.asked).toHaveLength(0);
});

test("Keeps the contact email only when it is an address", async ({ server, page }) => {
  await openReady(server, page, "/settings");
  const field = page.getByLabel("Contact email for Open Library");
  await field.fill("not an address");
  await field.blur();
  await expect(page.getByText("Use an email address, such as name@example.com.")).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("reader@example.com");
  await page.getByRole("button", { name: "Save the email" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Contact email for Open Library")).toHaveValue("reader@example.com");
});

test("Says search needs a connection and still adds a book by hand", async ({
  server,
  page,
  openLibrary,
}) => {
  await openReady(server, page, "/library");
  await openLibrary.stop();
  const dialog = await openAdd(page);
  await search(dialog, "left hand of darkness");
  await expect(
    dialog.getByText("Book search needs a connection. You can still add the book by hand."),
  ).toBeVisible();
  await dialog.getByLabel("Title (required)").fill("The Harbor Clock");
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Harbor Clock" })).toBeVisible();
});

async function details(server: TestServer, page: Page) {
  await openReady(server, page, "/library");
  const book = await addBook(server, page, "The Harbor Clock", "R. Moss");
  await page.goto(`${server.url}/library/${book.id}`);
  await page.getByRole("tab", { name: "Book details" }).click();
  return page.getByRole("group", { name: "Cover" });
}

test("Uploads, shows and removes a cover", async ({ server, page }) => {
  const area = await details(server, page);
  await expect(area.getByText(/No cover yet/)).toBeVisible();
  await area.locator('input[type="file"]').setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: png(30, 45),
  });
  await expect(area.getByText("Cover saved.")).toBeVisible();
  await drawn(area.locator("img"), 1);
  await drawn(page.locator("header img"), 1);

  await page.getByRole("link", { name: "Library", exact: true }).first().click();
  await drawn(page.getByRole("listitem").filter({ hasText: "The Harbor Clock" }).locator("img"), 1);
  await page.getByRole("button", { name: "List" }).click();
  await drawn(page.getByRole("listitem").filter({ hasText: "The Harbor Clock" }).locator("img"), 1);
  await page.getByRole("link", { name: "The Harbor Clock" }).click();
  await page.getByRole("tab", { name: "Book details" }).click();

  await area.getByRole("button", { name: "Remove cover" }).click();
  const confirm = page.getByRole("dialog", { name: "Remove this cover?" });
  await expect(confirm.getByRole("button", { name: "Keep the cover" })).toBeFocused();
  await confirm.getByRole("button", { name: "Remove cover" }).click();
  await expect(area.getByText("Cover removed.")).toBeVisible();
  await expect(area.getByRole("button", { name: "Upload cover" })).toBeFocused();
  await expect(area.locator("img")).toHaveCount(0);
  await expect(page.locator("header img")).toHaveCount(0);
  await expect(area.getByRole("button", { name: "Remove cover" })).toHaveCount(0);
});

test("Asks before a result replaces a typed title, and leaves out a cover on request", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await search(dialog, "left hand of darkness");
  const results = dialog.getByRole("list", { name: "Search results" });
  const first = results.getByRole("button", { name: /^Choose The Left Hand of Darkness/ });
  await first.click();
  const title = dialog.getByLabel("Title (required)");
  await expect(title).toHaveValue("The Left Hand of Darkness");

  // A new title is a different book, so the result no longer applies.
  await title.fill("My own book");
  await expect(dialog.getByText("Details and cover from Open Library.")).toHaveCount(0);
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await first.click();
  const ask = page.getByRole("dialog", {
    name: "Replace what you typed with the details of The Left Hand of Darkness?",
  });
  await expect(ask.getByRole("button", { name: "Keep what I typed" })).toBeFocused();
  await ask.getByRole("button", { name: "Keep what I typed" }).click();
  await expect(title).toHaveValue("My own book");
  await expect(first).toBeFocused();

  await results.getByRole("button", { name: /^Choose Earthsea/ }).click();
  await ask
    .or(page.getByRole("dialog", { name: /^Replace what you typed/ }))
    .getByRole("button", { name: "Replace" })
    .click();
  await expect(title).toHaveValue("Earthsea & The Left Hand of Darkness");
  await expect(title).toBeFocused();

  const leave = dialog.getByRole("button", { name: "Leave out the cover" });
  await leave.click();
  const use = dialog.getByRole("button", { name: "Use the cover" });
  await expect(use).toBeFocused();
  await expect(dialog.getByText("Details from Open Library. The cover is left out.")).toBeVisible();
  await use.click();
  await expect(dialog.getByRole("button", { name: "Leave out the cover" })).toBeFocused();
  await dialog.getByRole("button", { name: "Leave out the cover" }).click();
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Earthsea & The Left Hand of Darkness" }),
  ).toBeVisible();
  await expect(page.locator("header .cover")).toHaveAttribute("data-cover", "missing");
  await expect(page.locator("header img")).toHaveCount(0);
});

async function bookWithCover(server: TestServer, page: Page) {
  await openReady(server, page, "/library");
  const book = await addBook(server, page, "The Harbor Clock", "R. Moss");
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const headers = { origin: server.url, "x-essaynauts-key": key };
  const put = await page.request.put(`${server.url}/api/books/${book.id}/cover`, {
    data: png(20, 30),
    headers,
  });
  expect(put.ok()).toBe(true);
  const made = await page.request.post(`${server.url}/api/essays`, {
    data: { title: "Harbor", books: [book.id] },
    headers,
  });
  expect(made.ok()).toBe(true);
  return { book, essay: (await made.json()) as { id: string } };
}

test("Shows a book's cover on its world and in the book picker", async ({ server, page }) => {
  const { book, essay } = await bookWithCover(server, page);
  await page.goto(`${server.url}/worlds/${book.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "The Harbor Clock" })).toBeVisible();
  await drawn(page.locator("header img"), 1);

  await page.goto(`${server.url}/essays/${essay.id}`);
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "This essay" }).click();
  await side.locator("details.essay-books").getByRole("button", { name: "Change books" }).click();
  const picker = page.getByRole("dialog", { name: "Which books is this essay about?" });
  await drawn(picker.getByRole("listitem").filter({ hasText: "The Harbor Clock" }).locator("img"), 1);
});

test("Shows a book's cover among the books in an essay", async ({ server, page }) => {
  const { essay } = await bookWithCover(server, page);
  await page.goto(`${server.url}/essays/${essay.id}`);
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "This essay" }).click();
  await drawn(side.locator("details.essay-books").locator("img"), 1);
});

test("Says when a paste holds no picture", async ({ server, page }) => {
  const area = await details(server, page);
  await area.focus();
  await area.evaluate((element) => {
    const transfer = new DataTransfer();
    transfer.setData("text/plain", "just words");
    element.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }),
    );
  });
  await expect(area.getByRole("alert")).toHaveText(
    "The clipboard has no picture. Copy a PNG, JPEG or WebP picture and paste again.",
  );
});

test("Asks for words before searching", async ({ server, page, openLibrary }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await search(dialog, "   ");
  await expect(dialog.getByText("Type a title, an author or an ISBN.")).toBeVisible();
  await expect(dialog.getByLabel("Search Open Library")).toHaveAttribute("aria-invalid", "true");
  expect(openLibrary.asked).toHaveLength(0);
});

test("Pastes a cover into the cover area", async ({ server, page }) => {
  const area = await details(server, page);
  await area.focus();
  const bytes = [...png(24, 36)];
  await area.evaluate((element, data) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(data)], "pasted.png", { type: "image/png" }));
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    // Firefox leaves files out of a paste event that a script makes, so hand them over directly.
    Object.defineProperty(event, "clipboardData", { value: transfer });
    element.dispatchEvent(event);
  }, bytes);
  await expect(area.getByText("Cover saved.")).toBeVisible();
  await drawn(area.locator("img"), 1);
});

test("Refuses a file that is not a picture", async ({ server, page }) => {
  const area = await details(server, page);
  await area.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a picture"),
  });
  await expect(area.getByRole("alert")).toHaveText("Choose a PNG, JPEG or WebP picture.");
  await expect(area.locator("img")).toHaveCount(0);
});

test("Keeps the book when its chosen cover cannot be added", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await search(dialog, "left hand of darkness");
  await dialog.getByRole("button", { name: /^Choose Earthsea/ }).click();
  await page.route("**/api/books/*/cover/lookup", (route) => route.fulfill({ status: 502, body: "{}" }));
  await dialog.getByRole("button", { name: "Add book" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Earthsea & The Left Hand of Darkness" }),
  ).toBeVisible();
  await expect(
    page.getByText("The cover could not be added. You can upload one in Book details."),
  ).toBeVisible();
  await expect(page.locator("header img")).toHaveCount(0);
});
