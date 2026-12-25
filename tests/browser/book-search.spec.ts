import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, leaveCrop, openMore, openReady, serve, test as base, type TestServer } from "./support/app";
import { png } from "./support/images";

const RECORDED = JSON.parse(
  fs.readFileSync(path.resolve("tests/fixtures/open-library/search.json"), "utf8"),
) as { docs: object[] };
/** Each result names one edition, as the current search asks for. */
const SEARCH = JSON.stringify({
  ...RECORDED,
  docs: RECORDED.docs.map((doc) => ({
    ...doc,
    series_name: ["Hainish"],
    series_position: ["4"],
    editions: { docs: [{ key: "/books/OL2M", isbn: ["9780441478125"], language: ["eng"] }] },
  })),
});
/** Thirty books about the sea, a page at a time. */
const sea = (from: number, limit: number) =>
  JSON.stringify({
    numFound: 30,
    docs: Array.from({ length: Math.max(0, Math.min(limit, 30 - from)) }, (_, at) => ({
      key: `/works/OL${from + at + 1}W`,
      title: `Sea ${from + at + 1}${at % 3 ? "" : ", with a title that runs on for much longer than one line can hold"}`,
      author_name: at % 2 ? ["A. Vale"] : [],
      cover_i: from + at + 1,
    })),
  });

/** Open Library on 127.0.0.1. It answers searches from the fixture and sends covers through one redirect. */
class OpenLibrary {
  readonly asked: URLSearchParams[] = [];
  readonly covers: string[] = [];
  /** Refuse the details of a result until this is cleared. */
  silent = false;
  private readonly server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/search.json") {
      this.asked.push(url.searchParams);
      const query = url.searchParams.get("q");
      const none = query === "no such book";
      response.writeHead(200, { "content-type": "application/json" });
      if (query === "sea") {
        response.end(sea(Number(url.searchParams.get("offset") ?? 0), Number(url.searchParams.get("limit"))));
        return;
      }
      response.end(none ? JSON.stringify({ numFound: 0, start: 0, docs: [] }) : SEARCH);
      return;
    }
    if (/^\/(works|books)\/OL\d+[WM]\.json$/.test(url.pathname)) {
      if (this.silent) return void response.writeHead(503).end();
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify(
          url.pathname.startsWith("/works/")
            ? {
                description: "An envoy crosses the ice of a frozen planet, and learns whom to trust.",
                subjects: ["Science fiction", "Glaciers", "New York Times bestseller", "Loyalty"],
              }
            : {
                publishers: ["Ace"],
                publish_date: "March 15, 1987",
                number_of_pages: 304,
                physical_format: "Paperback",
              },
        ),
      );
      return;
    }
    const cover = /^\/b\/id\/(\d+)-M\.jpg$/.exec(url.pathname);
    if (cover) {
      this.covers.push(cover[1]!);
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
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await openMore(dialog);
  return dialog;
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

  await expect(dialog.getByRole("status").getByText("4 books found.")).toBeVisible();
  expect(openLibrary.asked.map((asked) => asked.get("q"))).toEqual(["left hand of darkness"]);
  const results = dialog.getByRole("list", { name: "Search results" });
  await expect(results.getByRole("button")).toHaveCount(4);
  await drawn(results.locator("img"), 3);
  const badge = results.getByRole("link", { name: "In library: The Left Hand of Darkness" });
  await expect(badge).toHaveAttribute("href", `/library/${known.id}`);

  await results
    .getByRole("button", { name: /^Choose Ursula K\. Le Guin's the left hand of darkness by Harold Bloom/ })
    .click();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue(
    "Ursula K. Le Guin's the left hand of darkness",
  );
  await expect(dialog.getByLabel("Title (required)")).toBeFocused();
  await expect(dialog.getByLabel("Author", { exact: true })).toHaveValue("Harold Bloom");
  // The rest follows by itself, and the form opens to show it.
  await expect(dialog.getByLabel("What it is about")).toHaveValue(/^An envoy crosses the ice/);
  for (const [label, value] of [
    ["Genre", "Science fiction"],
    ["Series", "Hainish"],
    ["Number in the series", "4"],
    ["First published", "1987"],
    ["ISBN", "9780441478125"],
    ["Format", "Paperback"],
    ["Publisher", "Ace"],
    ["Year of this edition", "1987"],
    ["Pages", "304"],
    ["Language", "English"],
  ] as const)
    await expect(dialog.getByLabel(label, { exact: true })).toHaveValue(value);
  const tags = dialog.getByRole("group", { name: "Tags" });
  await expect(tags.getByRole("listitem")).toHaveText([/^Science fiction/, /^Glaciers/, /^Loyalty/]);
  await tags.getByRole("button", { name: "Remove tag Glaciers" }).click();
  await tags.getByLabel("Tags", { exact: true }).fill("Winter reading");
  await page.keyboard.press("Enter");
  await expect(tags.getByRole("listitem")).toHaveText([/^Science fiction/, /^Loyalty/, /^Winter reading/]);
  await expect(dialog.getByText("Details from Open Library. Check the edition against yours.")).toBeVisible();
  const chosen = results.getByRole("button", { name: /^Choose Ursula K\. Le Guin's/ });
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  await expect(chosen.locator(".found-mark")).toBeVisible();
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
  await page.getByRole("tab", { name: "Book details" }).click();
  for (const tag of ["Science fiction", "Loyalty", "Winter reading"])
    await expect(page.getByRole("button", { name: `Remove tag ${tag}` })).toBeVisible();
  await page.getByRole("link", { name: "Library", exact: true }).first().click();
  const row = page.getByRole("listitem").filter({ hasText: "Harold Bloom (editor)" });
  await drawn(row.locator("img"), 1);
});

test("Chooses a result with the keyboard", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await page.keyboard.type("left hand of darkness");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("status").getByText("4 books found.")).toBeVisible();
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

test("Shows two rows in a box that scrolls, and loads more inside it", async ({
  server,
  page,
  openLibrary,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await search(dialog, "sea");
  const cards = dialog.locator(".found-card");
  await expect(cards).toHaveCount(12);
  await expect(dialog.getByRole("status").getByText("Showing 12 of 30 books.")).toBeVisible();
  const boxes = await cards.evaluateAll((all) =>
    all.map((card) => {
      const { width, height, top } = card.getBoundingClientRect();
      return { size: `${Math.round(width)}x${Math.round(height)}`, top: Math.round(top) };
    }),
  );
  expect(new Set(boxes.map((box) => box.size)).size).toBe(1);
  expect(
    [...new Set(boxes.map((box) => box.top))].map((top) => boxes.filter((box) => box.top === top).length),
  ).toEqual([6, 6]);

  const scroller = dialog.locator(".found-scroll");
  const height = await scroller.evaluate((box) => box.clientHeight);
  await dialog.getByRole("button", { name: "Load more" }).click();
  await expect(cards).toHaveCount(24);
  await expect(cards.nth(12).getByRole("button")).toBeFocused();
  expect((await scroller.evaluate((box) => box.clientHeight)) - height).toBeLessThan(10);
  expect(await scroller.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true);
  // The last row of the new page is out of view, so its covers wait.
  for (const id of ["13", "18"]) await expect.poll(() => openLibrary.covers.includes(id)).toBe(true);
  await page.waitForTimeout(500);
  expect(openLibrary.covers).not.toContain("24");
  await cards.nth(23).scrollIntoViewIfNeeded();
  await expect.poll(() => openLibrary.covers.includes("24")).toBe(true);

  await dialog.getByRole("button", { name: "Load more" }).click();
  await expect(cards).toHaveCount(30);
  await expect(dialog.getByRole("button", { name: "Load more" })).toHaveCount(0);
  expect(openLibrary.asked.map((asked) => [asked.get("limit"), asked.get("offset")])).toEqual([
    ["12", null],
    ["12", "12"],
    ["12", "24"],
  ]);
  // Narrow windows show fewer cards in a row and never scroll sideways.
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await scroller.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
});

test("Fills what it can when the details do not arrive, and tries again", async ({
  server,
  page,
  openLibrary,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await search(dialog, "left hand of darkness");
  openLibrary.silent = true;
  await dialog.getByRole("button", { name: /^Choose The Left Hand of Darkness/ }).click();
  await expect(dialog.getByText("The description and other details did not arrive.")).toBeVisible();
  await expect(dialog.getByLabel("First published")).toHaveValue("1969");
  await dialog.getByLabel("What it is about").fill("My own words");
  openLibrary.silent = false;
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog.getByLabel("Publisher")).toHaveValue("Ace");
  // What the reader wrote in the meantime stays.
  await expect(dialog.getByLabel("What it is about")).toHaveValue("My own words");
});

test("Details that arrive late never land on another book", async ({ server, page }) => {
  await openReady(server, page, "/library");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let asked = 0;
  await page.route("**/api/lookup/details?**", async (route) => {
    if (asked++) return route.continue();
    const reply = await route.fetch();
    const late = { ...(await reply.json()), description: "Late words.", tags: ["Late"] };
    await held;
    await route.fulfill({ response: reply, json: late }).catch(() => {});
  });
  const dialog = await openAdd(page);
  await search(dialog, "left hand of darkness");
  await dialog.getByRole("button", { name: /^Choose The Left Hand of Darkness/ }).click();
  await expect.poll(() => asked).toBe(1);
  await dialog.getByRole("button", { name: /^Choose Earthsea/ }).click();
  const about = dialog.getByLabel("What it is about");
  await expect(about).toHaveValue(/^An envoy crosses/);
  release();
  await page.waitForTimeout(500);
  await expect(about).toHaveValue(/^An envoy crosses/);
  await expect(dialog.getByRole("group", { name: "Tags" })).not.toContainText("Late");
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
  const box = page.getByLabel("Search for details when adding to your library");
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.goto(`${server.url}/library`);
  const dialog = await openAdd(page);
  await expect(dialog.getByLabel("Search Open Library")).toHaveCount(0);
  await expect(dialog.getByText("Library search is off.")).toBeVisible();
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
    dialog.getByText("Library search needs a connection. You can still add the book by hand."),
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
  await leaveCrop(page);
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

  // An edited title is the same book. Another one in its place is not, and takes the details with it.
  await title.press("End");
  await page.keyboard.type(", again");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  const about = dialog.getByLabel("What it is about");
  await expect(about).toHaveValue(/^An envoy crosses/);
  await title.press("Control+a");
  await page.keyboard.type("My own book");
  await expect(title).toHaveValue("My own book");
  await expect(about).toHaveValue("");
  await expect(dialog.getByLabel("Author", { exact: true })).toHaveValue("");
  // A paste over the whole title counts too.
  await title.press("Control+a");
  await title.press("Control+c");
  await title.fill("");
  await first.click();
  await expect(about).toHaveValue(/^An envoy crosses/);
  await title.press("Control+a");
  await title.press("Control+v");
  await expect(title).toHaveValue("My own book");
  await expect(about).toHaveValue("");
  await expect(dialog.getByText(/^(Details from Open Library|Getting the rest)/)).toHaveCount(0);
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
  await expect(dialog.locator(".found-chosen .cover")).toHaveAttribute("data-cover", "missing");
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

test("LIB-29: the cover art follows the result, the reader's own picture and what is left out", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await search(dialog, "left hand of darkness");
  await dialog.getByRole("button", { name: /^Choose The Left Hand of Darkness/ }).click();
  const area = dialog.getByRole("group", { name: "Cover", exact: true });
  const art = area.locator(".cover-now");
  await art.scrollIntoViewIfNeeded();
  await drawn(art.locator("img"), 1);
  await expect(art.locator(".cover")).toHaveAttribute("data-cover", "shown");
  await area.locator('input[type="file"]').setInputFiles({
    name: "mine.png",
    mimeType: "image/png",
    buffer: png(8, 12),
  });
  await leaveCrop(page);
  await expect(art.getByRole("img", { name: "The cover you chose" })).toBeVisible();
  // Nothing about the other cover can be chosen while it is not in use.
  await expect(dialog.getByRole("button", { name: "Leave out the cover" })).toHaveCount(0);
  const choices = area.getByRole("group", { name: "Covers from Open Library" });
  if (await choices.count()) {
    // The newest choice wins.
    await choices.getByRole("button").first().click();
    await expect(art.getByRole("img", { name: "The cover you chose" })).toHaveCount(0);
  } else await area.getByRole("button", { name: "Remove this picture" }).click();
  await drawn(art.locator("img"), 1);
  await dialog.getByRole("button", { name: "Leave out the cover" }).click();
  await expect(art.locator(".cover")).toHaveAttribute("data-cover", "missing");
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
  await page.goto(`${server.url}/library/${book.id}?tab=world`);
  await expect(page.getByRole("heading", { level: 1, name: "The Harbor Clock" })).toBeVisible();
  await drawn(page.locator("header img"), 1);

  await page.goto(`${server.url}/essays/${essay.id}`);
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.locator("details.essay-books").getByRole("button", { name: "Change works" }).click();
  const picker = page.getByRole("dialog", { name: "What is this essay about?" });
  await drawn(picker.getByRole("listitem").filter({ hasText: "The Harbor Clock" }).locator("img"), 1);
});

test("Shows a book's cover among the books in an essay", async ({ server, page }) => {
  const { essay } = await bookWithCover(server, page);
  await page.goto(`${server.url}/essays/${essay.id}`);
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "Properties" }).click();
  // A cover loads once it is near the part of the sidebar in view.
  await side.locator("details.essay-books").scrollIntoViewIfNeeded();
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
    page.getByText("The cover could not be added. You can add one in Book details."),
  ).toBeVisible();
  await expect(page.locator("header img")).toHaveCount(0);
});

test("NF-09: a book found while importing notes is added and gets every Note", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  const source = page.getByRole("group", { name: "Book (optional)" });
  const box = page.getByLabel("Your notes");
  await box.fill("> Light is a question.\n\nI like this.");
  await source.getByRole("button", { name: "Add a new book" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await dialog.getByLabel("Search Open Library").fill("left hand of darkness");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await dialog
    .getByRole("list", { name: "Search results" })
    .getByRole("button", { name: /^Choose Ursula K\. Le Guin's the left hand of darkness by Harold Bloom/ })
    .click();
  await expect(dialog.getByLabel("What it is about")).toHaveValue(/^An envoy crosses the ice/);
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();

  // The reader stays here with the new book chosen and the text in place.
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/notes\/import$/);
  await expect(source.getByRole("button", { name: "Add a new book" })).toBeFocused();
  await expect(source.getByRole("status")).toContainText("the left hand of darkness · Harold Bloom");
  await expect(box).toHaveValue(/Light is a question/);

  // Taking it back and choosing it from the library comes to the same.
  await source.getByRole("button", { name: "Remove" }).click();
  await expect(source.getByRole("button", { name: "Choose from your library" })).toBeFocused();
  await source.getByRole("button", { name: "Choose from your library" }).click();
  await page
    .getByRole("dialog", { name: "What are these notes from?" })
    .getByRole("button", { name: /the left hand of darkness, Harold Bloom/ })
    .click();
  await expect(source.getByRole("button", { name: "Choose another" })).toBeFocused();

  await page.getByRole("button", { name: "Sort my notes" }).click();
  await expect(page.getByRole("region", { name: "Works" })).toContainText("In your library");
  await page.getByRole("button", { name: "Add 2 Notes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 Notes added");
  // The next part is usually from the same book.
  await page.getByRole("button", { name: "Import more" }).click();
  await expect(source.getByRole("status")).toContainText("Harold Bloom");
  await expect(box).toHaveValue("");
});
