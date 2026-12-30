import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { expect, leaveCrop, openMore, openReady, serve, setDate, test as base } from "./support/app";
import { png } from "./support/images";

const SHOW = {
  id: 82,
  name: "The Slow Tide",
  genres: ["Drama"],
  status: "Ended",
  averageRuntime: 52,
  premiered: "2004-05-01",
  network: { name: "Harbor One" },
  summary: "<p>A harbor and its <b>keeper</b>.</p>",
};

/** Every source on 127.0.0.1, with synthetic records. */
const test = base.extend<{ sources: { url: string; asked: string[] } }>({
  sources: async ({}, provide) => {
    const asked: string[] = [];
    const server = http.createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      asked.push(url.pathname);
      const send = (body: unknown) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(body));
      };
      if (url.pathname === "/search/shows") return send([{ show: SHOW }]);
      if (url.pathname === "/shows/82")
        return send({
          ...SHOW,
          _embedded: {
            seasons: [{ premiereDate: "2004-05-01", episodeOrder: 8 }],
            crew: [{ type: "Creator", person: { name: "A. Vale" } }],
          },
        });
      if (url.pathname === "/works/OL9W.json") return send({ covers: [5, 7] });
      if (url.pathname.startsWith("/b/id/")) {
        response.writeHead(200, { "content-type": "image/png" });
        return response.end(png(20, 30));
      }
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    await provide({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked });
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  },
  server: async ({ sources }, provide) => serve(provide, { lookupUrl: sources.url }),
});

async function openAdd(page: Page, medium: string) {
  await page.getByRole("button", { name: "Add to library" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await dialog.getByRole("radio", { name: medium, exact: true }).check();
  await openMore(dialog);
  return dialog;
}
const call = (page: Page, method: string, url: string, data?: object) =>
  page.evaluate(
    async ([way, to, body]) => {
      const reply = await fetch(`/api${to}`, {
        method: way,
        headers: { "x-essaynauts-key": localStorage.getItem("essaynauts-key") ?? "" },
        body,
      });
      return reply.json();
    },
    [method, url, data && JSON.stringify(data)] as const,
  );
/**
 * Copy a picture, or words when there is none, as the reader would. Only Chromium can grant the clipboard to a test, so
 * the other browsers answer the app's read with the same content.
 */
async function copy(page: Page, browserName: string, picture: Buffer | null) {
  const isReal = browserName === "chromium";
  if (isReal) await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(
    async ([data, real]) => {
      const type = data ? "image/png" : "text/plain";
      const blob = new Blob([data ? new Uint8Array(data) : "just words"], { type });
      if (real) return navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
      const item = { types: [type], getType: async () => blob } as unknown as ClipboardItem;
      navigator.clipboard.read = async () => [item];
    },
    [picture && [...picture], isReal] as const,
  );
}
/** Nothing is wider than the page. */
const expectNoSpill = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);

test("MED-01, MED-06, MED-10 and MED-11: a movie is added by hand with a copied cover, and found again", async ({
  server,
  page,
  browserName,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page, "Movie");
  // Details that belong to other media are not asked for.
  await expect(dialog.getByLabel("ISBN")).toHaveCount(0);
  await expect(dialog.getByLabel("Pages", { exact: true })).toHaveCount(0);
  await dialog.getByLabel("Title (required)").fill("Harbor Light");
  await dialog.getByLabel("Director").fill("A. Vale");
  await dialog.getByLabel("Released", { exact: true }).fill("1997");
  await dialog.getByLabel("Minutes", { exact: true }).fill("109");
  const link = dialog.getByRole("link", { name: /^Search the web/ });
  const address = new URL((await link.getAttribute("href"))!);
  expect(address.searchParams.get("q")).toBe("Harbor Light 1997 movie poster");
  await expect(link).toHaveAttribute("rel", /noopener/);

  await copy(page, browserName, null);
  await dialog.getByRole("button", { name: "Paste cover" }).click();
  await expect(
    dialog.getByRole("alert").getByText("There’s no picture to paste.", { exact: false }),
  ).toBeVisible();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("Harbor Light");
  await copy(page, browserName, png(24, 36));
  await dialog.getByRole("button", { name: "Paste cover" }).click();
  await leaveCrop(page);
  await expect(dialog.getByRole("img", { name: "The cover you chose" })).toBeVisible();
  await expect(dialog.getByText("Cover added. It’ll be saved when you add the movie.")).toBeAttached();
  await dialog
    .getByRole("group", { name: "Status", exact: true })
    .getByRole("radio", { name: "Watched", exact: true })
    .check();
  await setDate(dialog, "Finished on", "2026-01-02");
  await dialog.getByRole("button", { name: "Add movie", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Harbor Light" })).toBeVisible();
  await expect(page.locator("header img")).toHaveCount(1);
  await expect(page.getByText("Movie · A. Vale · 1997")).toBeVisible();
  await expect(page.getByText("Watched Jan 2, 2026")).toBeVisible();
  await page.getByRole("tab", { name: "Movie details" }).click();
  await expect(page.getByLabel("Minutes", { exact: true })).toHaveValue("109");
  await page.getByRole("tab", { name: "World" }).click();
  await expect(page.getByRole("list", { name: "How it changed" })).toContainText("Finished");
  // Moons count the pages of a book.
  await expect(page.getByText(/moon/i)).toHaveCount(0);

  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Relaxed cards" }).click();
  await expect(page.getByText(/resident/).first()).toBeVisible();
  await expect(page.getByText(/moon/i)).toHaveCount(0);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Show", { exact: true }).selectOption("game");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("No results.", { exact: false })).toBeVisible();
  await page.getByLabel("Show", { exact: true }).selectOption("film");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("link", { name: /Harbor Light/ }).first()).toBeVisible();
});

test("MED-10: the clipboard is read only after a press, and a refusal keeps the cover", async ({
  server,
  page,
}) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { reads: number };
    seen.reads = 0;
    navigator.clipboard.read = () => {
      seen.reads++;
      return Promise.reject(new DOMException("No", "NotAllowedError"));
    };
  });
  await openReady(server, page, "/library");
  const { id } = await call(page, "POST", "/books", { medium: "film", title: "Harbor Light" });
  await page.goto(`${server.url}/library/${id}?tab=details`);
  const area = page.getByRole("group", { name: "Cover", exact: true });
  await area.locator('input[type="file"]').setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: png(20, 30),
  });
  await leaveCrop(page);
  await expect(area.getByText("Cover saved.")).toBeVisible();
  const reads = () => page.evaluate(() => (window as unknown as { reads: number }).reads);
  expect(await reads()).toBe(0);
  await area.getByRole("button", { name: "Paste cover" }).click();
  await expect(area.getByText(/Ctrl\+V/)).toBeVisible();
  expect(await reads()).toBe(1);
  await expect(page.locator("header img")).toHaveCount(1);
});

test("MED-07: a show is found, filled in and credited", async ({ server, page, sources }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page, "TV show");
  await dialog.getByLabel("Search TVmaze by title").fill("tide");
  await dialog.getByLabel("Search TVmaze by title").press("Enter");
  await expect(dialog.getByRole("status").getByText("1 TV show found.")).toBeVisible();
  await dialog.getByRole("button", { name: /^Choose The Slow Tide/ }).click();
  await expect(dialog.getByLabel("What it’s about")).toHaveValue("A harbor and its keeper.");
  await expect(dialog.getByLabel("Creator", { exact: true })).toHaveValue("A. Vale");
  await expect(dialog.getByLabel("Seasons", { exact: true })).toHaveValue("1");
  await expect(dialog.getByLabel("Network", { exact: true })).toHaveValue("Harbor One");
  // Another medium lets the result go.
  await dialog.getByRole("radio", { name: "Movie", exact: true }).check();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("");
  await dialog.getByRole("radio", { name: "TV show", exact: true }).check();
  await dialog.getByLabel("Search TVmaze by title").fill("tide");
  await dialog.getByLabel("Search TVmaze by title").press("Enter");
  await dialog.getByRole("button", { name: /^Choose The Slow Tide/ }).click();
  await expect(dialog.getByLabel("Seasons", { exact: true })).toHaveValue("1");
  await dialog.getByRole("button", { name: "Add TV show", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Slow Tide" })).toBeVisible();
  await page.getByRole("tab", { name: "TV show details" }).click();
  await expect(page.getByRole("link", { name: "TVmaze" }).first()).toHaveAttribute(
    "href",
    "https://www.tvmaze.com/shows/82",
  );
  await expect(page.getByRole("link", { name: "CC BY-SA 4.0" })).toBeVisible();
  expect(new Set(sources.asked)).toEqual(new Set(["/search/shows", "/shows/82"]));
});

test("MED-17: a work that is not in the library is suggested, added and picked in one go", async ({
  server,
  page,
  sources,
}) => {
  await openReady(server, page, "/import/notes");
  await page.getByRole("textbox", { name: /notes/i }).fill("Book: The Slow Tide\n\nThe keeper waits.");
  await page.getByRole("button", { name: "Sort my notes" }).click();
  await page.getByRole("button", { name: "Choose from your library: The Slow Tide" }).click();
  const dialog = page.getByRole("dialog");
  // Nothing is sent until the reader says what it is.
  await expect(dialog.getByText("Look online for “The Slow Tide”:")).toBeVisible();
  await dialog.getByLabel("Search your library").fill("slow tide");
  await dialog.getByLabel("Search your library").press("Enter");
  await expect(dialog.getByText("Not in your library.", { exact: false })).toBeVisible();
  expect(sources.asked).toEqual([]);
  await dialog.getByRole("button", { name: "TV show" }).click();
  await dialog.getByRole("button", { name: /^Add The Slow Tide/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("In your library", { exact: false }).first()).toBeVisible();
  const { books } = (await call(page, "GET", "/books?sort=title")) as { books: object[] };
  expect(books).toMatchObject([{ title: "The Slow Tide", author: "A. Vale", medium: "show" }]);
});

test("MED-09: a book here already can take another of its covers", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const { id } = await call(page, "POST", "/books", { title: "Harbor Light", lookupKey: "/works/OL9W" });
  await page.goto(`${server.url}/library/${id}?tab=details`);
  const area = page.getByRole("group", { name: "Cover", exact: true });
  await area.getByRole("button", { name: "Covers from Open Library" }).press("Enter");
  // The covers take the button's place, so the keyboard goes on from the first one.
  await expect(area.getByRole("button", { name: "Cover 1 of 2" })).toBeFocused();
  await area.getByRole("button", { name: "Cover 2 of 2" }).click();
  await expect(area.getByText("Cover saved.")).toBeVisible();
  await expect(area.getByRole("button", { name: "Cover 2 of 2" })).toHaveAttribute("aria-pressed", "true");
  // A cover that could not be saved is not shown as chosen, and can be tried again.
  await page.route("**/cover/lookup", (route) => route.abort(), { times: 1 });
  const first = area.getByRole("button", { name: "Cover 1 of 2" });
  await first.click();
  await expect(area.getByRole("alert")).toBeVisible();
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("header img")).toHaveCount(1);
  // With search off, nothing offers to ask Open Library.
  await call(page, "PATCH", "/settings", { bookSearch: false });
  await page.reload();
  await expect(area.getByRole("button", { name: "Upload cover" })).toBeVisible();
  await expect(area.getByRole("button", { name: "Covers from Open Library" })).toHaveCount(0);
});

test("MED-14: a Letterboxd file is previewed as movies and brought in", async ({ server, page }) => {
  await openReady(server, page, "/library/import");
  await page.getByLabel("Exported file (CSV)").setInputFiles({
    name: "ratings.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Name,Year,Letterboxd URI,Rating\n2026-01-01,Slow Games,1997,a,4.5\n2026-01-01,Slow Games,2007,b,2",
    ),
  });
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText("This file has 2 movies", { exact: false })).toBeVisible();
  // Letterboxd has no shelves to choose between.
  await expect(page.getByRole("group", { name: /to import$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Import 2 movies", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your movies are in the library" })).toBeVisible();
});

test("MED-01 and UI-03: the new screens fit 320 pixels and work by keyboard", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const { id } = await call(page, "POST", "/books", {
    medium: "show",
    title: "The Slow Tide",
    facts: { seasons: 2 },
  });
  await page.setViewportSize({ width: 320, height: 700 });
  const dialog = await openAdd(page, "Book");
  await dialog.getByRole("radio", { name: "Book", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("radio", { name: "Movie", exact: true })).toBeChecked();
  await expect(dialog.getByLabel("Director")).toBeVisible();
  expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(
    0,
  );
  await page.keyboard.press("Escape");
  await page.goto(`${server.url}/library/${id}?tab=details`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSpill(page);
});

test("MED-08: a long list of movies suggests adding the year, and a short one does not", async ({
  page,
  server,
}) => {
  const works = Array.from({ length: 12 }, (_, at) => ({
    key: `wikidata:Q${at + 1}`,
    title: `Tidewrack ${at + 1}`,
    authors: ["Ada Vale"],
    year: 1990 + at,
    pages: null,
    coverId: null,
    editions: null,
    inLibrary: null,
  }));
  await page.route(/\/lookup\/books\?/, (route) => {
    const isNamed = new URL(route.request().url()).searchParams.get("q") === "tidewrack 1990";
    return route.fulfill({
      json: isNamed
        ? { total: 1, results: works.slice(0, 1), next: null }
        : { total: 40, results: works, next: 2 },
    });
  });
  await openReady(server, page, "/library");
  const dialog = await openAdd(page, "Movie");
  const box = dialog.getByRole("searchbox");
  await box.fill("tidewrack");
  await box.press("Enter");
  const status = dialog.getByRole("status").filter({ hasText: "Showing" });
  await expect(status).toHaveText("Showing 12 of 40 movies. Add the year to find the right movie sooner.");
  await box.fill("tidewrack 1990");
  await box.press("Enter");
  await expect(dialog.getByRole("status").getByText("1 movie found.")).toBeVisible();
});
