import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { dismissPlanets, expect, leaveCrop, openMore, openReady, serve, test as base } from "./support/app";
import { png } from "./support/images";

const page = (body: string) => `<!doctype html><html><head>${body}</head><body></body></html>`;
const STORY = page(`<title>The Slow Tide | Harbor Review</title>
  <meta property="og:site_name" content="Harbor Review">
  <meta property="og:title" content="The Slow Tide">
  <meta property="og:description" content="A lighthouse and its keeper.">
  <meta property="og:image" content="/tide.png">
  <meta property="article:published_time" content="2025-03-04T09:00:00Z">
  <meta name="author" content="A. Vale">`);

const HOUR = page(`<meta property="og:title" content="The Harbor Hour">
  <meta property="og:image" content="/tide.png">
  <script type="application/ld+json">${JSON.stringify({
    "@type": "PodcastSeries",
    name: "The Harbor Hour",
    author: { "@type": "Person", name: "R. Moss" },
  })}</script>`);

/** The whole web, on 127.0.0.1. */
const test = base.extend<{ web: { url: string; asked: string[]; release: () => void } }>({
  web: async ({}, provide) => {
    const asked: string[] = [];
    /** Lets the slow page answer. */
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    const server = http.createServer((request, response) => {
      const path = request.url ?? "/";
      asked.push(path);
      const send = (type: string, body: string | Buffer) => {
        response.writeHead(200, { "content-type": type });
        response.end(body);
      };
      if (path === "/story" || path === "/story/") return send("text/html", STORY);
      if (path === "/hour") return send("text/html", HOUR);
      if (path === "/slow") return void released.then(() => send("text/html", STORY));
      if (path === "/broken") return send("text/html", STORY.replace("/tide.png", "/closed"));
      if (path === "/plain") return send("text/html", page("<title>Notes on ebb</title>"));
      if (path === "/tide.png") return send("image/png", png(160, 90));
      response.writeHead(403).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    await provide({
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      asked,
      release: () => release(),
    });
    release();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  },
  server: async ({ web }, provide) => serve(provide, { lookupUrl: web.url }),
});

async function openAdd(on: Page, kind = "Article") {
  await on.getByRole("button", { name: "Add to library" }).click();
  const dialog = on.getByRole("dialog", { name: "Add to library" });
  await dialog.getByRole("radio", { name: kind, exact: true }).check();
  return dialog;
}

// These are about works. The window for a new planet has tests of its own.
test.beforeEach(async ({ page }, { title }) => {
  if (!title.startsWith("ART-02: an article counts")) await dismissPlanets(page);
});

test("ART-04 and ART-07: a link fills in an article, which opens again in a new window", async ({
  server,
  web,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await expect(dialog.getByLabel("ISBN")).toHaveCount(0);
  await dialog.getByLabel("Web address").fill(`${web.url}/story?utm_source=mail`);
  // Nothing is asked until the reader says so, however long they take or wherever they go next.
  await dialog.getByLabel("Writer").focus();
  await page.waitForTimeout(1200);
  expect(web.asked).toEqual([]);
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("The Slow Tide");
  await expect(dialog.getByLabel("Title (required)")).toBeFocused();
  await expect(dialog.getByLabel("Writer")).toHaveValue("A. Vale");
  await expect(dialog.getByLabel("Website or magazine")).toHaveValue("Harbor Review");
  await expect(dialog.getByLabel("Date published")).toHaveValue("2025-03-04");
  // The section says what it holds once it is closed.
  await dialog.getByText("More details").click();
  await expect(dialog.getByText(/Filled in: cover/)).toBeVisible();
  await openMore(dialog);
  await expect(dialog.getByRole("img", { name: "The cover you chose" })).toBeVisible();

  // The picture comes back with the words of a form on a page that was left, as the browser's Back does.
  await page.locator('nav a[href="/notes"]').first().dispatchEvent("click");
  await expect(page).toHaveURL(/\/notes$/);
  await page.locator('nav a[href="/library"]').first().click();
  await page.getByRole("button", { name: "Add to library" }).click();
  await expect(dialog.getByLabel("Writer")).toHaveValue("A. Vale");
  await expect(dialog.getByRole("img", { name: "The cover you chose" })).toBeVisible();
  const saved = page.waitForRequest(
    (request) => request.method() === "PUT" && request.url().includes("/cover"),
  );
  await dialog.getByRole("button", { name: "Add article", exact: true }).click();
  expect((await saved).url()).toContain("from=page");

  await expect(page.getByRole("heading", { level: 1, name: "The Slow Tide" })).toBeVisible();
  await expect(page.getByText("Article · A. Vale · 2025")).toBeVisible();
  await expect(page.locator("header .cover img")).toHaveCount(1);
  await page.getByRole("tab", { name: "Article details" }).click();
  const link = page.getByRole("link", { name: "Open article (opens in a new window)" });
  await expect(link).toHaveAttribute("href", `${web.url}/story`);
  await expect(link).toHaveAttribute("rel", /noopener/);
  const [opened] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  await expect(opened).toHaveURL(`${web.url}/story`);
  expect(await opened.evaluate(() => window.opener)).toBeNull();
  await opened.close();
  await expect(page.getByRole("heading", { level: 1, name: "The Slow Tide" })).toBeVisible();

  // The same link is recognized, however it is written.
  await page.goto(`${server.url}/library`);
  const again = await openAdd(page);
  await openMore(again);
  const before = web.asked.length;
  await again.getByLabel("Web address").fill(`${web.url}/story/#end`);
  await again.getByRole("button", { name: "Get details" }).click();
  await expect(again.getByText("This is already in your library:")).toBeVisible();
  await expect(again.getByRole("link", { name: "The Slow Tide" })).toBeVisible();
  expect(web.asked).toHaveLength(before);
  await again.getByRole("button", { name: "Add it again anyway" }).click();
  await expect(again.getByLabel("Writer")).toHaveValue("A. Vale");
});

test("ART-04: the form stays usable while a page is slow", async ({ server, web, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await openMore(dialog);
  await dialog.getByLabel("Web address").fill(`${web.url}/slow`);
  await dialog.getByRole("button", { name: "Get details" }).click();
  const about = dialog.getByLabel("What it’s about");
  await about.fill("My words");
  await dialog.getByRole("radio", { name: "Book", exact: true }).check();
  await dialog.getByLabel("Title (required)").fill("A book after all");
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "A book after all" })).toBeVisible();

  await page.goto(`${server.url}/library`);
  const again = await openAdd(page);
  await openMore(again);
  await again.getByLabel("Web address").fill(`${web.url}/slow`);
  await again.getByRole("button", { name: "Get details" }).click();
  await about.fill("My words");
  web.release();
  await expect(again.getByLabel("Writer")).toHaveValue("A. Vale");
  // Details that arrive leave the reader where they are typing.
  await expect(about).toBeFocused();
  await expect(about).toHaveValue("My words");
});

test("ART-04: a chosen cover stays, a bad picture is named, and search can be off", async ({
  server,
  web,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await dialog.getByLabel("Web address").fill(`${web.url}/broken`);
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(dialog.getByText("Couldn’t load that cover.")).toBeVisible();
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ name: "mine.png", mimeType: "image/png", buffer: png(8, 12) });
  await leaveCrop(page);
  await expect(dialog.getByRole("img", { name: "The cover you chose" })).toBeVisible();
  await dialog.getByLabel("Web address").fill(`${web.url}/story`);
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(
    dialog.getByRole("status").filter({ hasText: "Filled in the details for The Slow Tide" }),
  ).toHaveCount(1);
  expect(web.asked).not.toContain("/tide.png");
  const saved = page.waitForRequest(
    (request) => request.method() === "PUT" && request.url().includes("/cover"),
  );
  await dialog.getByRole("button", { name: "Add article", exact: true }).click();
  expect((await saved).url()).not.toContain("from=page");
  await expect(page.getByRole("heading", { level: 1, name: "The Slow Tide" })).toBeVisible();

  await page.goto(`${server.url}/settings#book-search`);
  await Promise.all([
    page.waitForResponse((reply) => reply.request().method() === "PATCH" && reply.ok()),
    page.getByRole("switch", { name: "Look up details online" }).uncheck(),
  ]);
  await page.goto(`${server.url}/library`);
  const off = await openAdd(page);
  await expect(off.getByRole("button", { name: "Get details" })).toHaveCount(0);
  await off.getByLabel("Web address").fill("https://harbor.example/ebb");
  await off.getByLabel("Title (required)").fill("Ebb");
  await off.getByRole("button", { name: "Add article", exact: true }).click();
  await expect(page.getByRole("link", { name: /Open article/ })).toHaveAttribute(
    "href",
    "https://harbor.example/ebb",
  );
});

test("ART-02: an article counts toward a planet when it is read", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await dialog.getByLabel("Title (required)").fill("Ebb");
  await dialog.getByRole("button", { name: "Add article", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ebb" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Open article/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Related planets and Flora/ }).click();
  const related = page.getByRole("dialog", { name: "Related planets and Flora" });
  await expect(related.getByRole("heading", { name: "Planets", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Your reading" }).click();
  await page
    .getByRole("group", { name: "Status", exact: true })
    .getByRole("radio", { name: "Read", exact: true })
    .check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "You discovered a planet" })).toContainText(
    "Inspired by Ebb",
  );
});

test("ART-04: a site that shares nothing leaves the link and the typed words", async ({
  server,
  web,
  page,
}) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page);
  await openMore(dialog);
  const address = dialog.getByLabel("Web address");
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Paste the web address of an article first.");
  await dialog.getByLabel("Title (required)").fill("My own title");
  await address.fill(`${web.url}/closed`);
  await address.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("get the details from that site");
  await expect(address).toHaveValue(`${web.url}/closed`);
  // Another link fills only what is still empty, and the next one takes its details away.
  await address.fill(`${web.url}/story`);
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(dialog.getByLabel("Writer")).toHaveValue("A. Vale");
  await expect(dialog.getByRole("img", { name: "The cover you chose" })).toBeVisible();
  await address.fill(`${web.url}/plain`);
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(dialog.getByLabel("Writer")).toHaveValue("");
  await expect(dialog.getByRole("img", { name: "The cover you chose" })).toHaveCount(0);
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("My own title");
  // Nothing spills at the width of a phone.
  await page.setViewportSize({ width: 360, height: 740 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});

test("ART-08: a link note becomes an article and stays a note", async ({ server, web, page }) => {
  await openReady(server, page, "/notes/new?kind=link");
  await page.getByRole("textbox", { name: "Address (required)" }).fill(`${web.url}/story`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Add as an article" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await expect(dialog.getByRole("radio", { name: "Article", exact: true })).toBeChecked();
  await expect(dialog.getByLabel("Web address")).toHaveValue(`${web.url}/story`);
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(dialog.getByLabel("Writer")).toHaveValue("A. Vale");
  await dialog.getByRole("button", { name: "Add article", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Slow Tide" })).toBeVisible();
  await page.goto(`${server.url}/notes`);
  await expect(page.getByText(`${web.url}/story`).first()).toBeVisible();
});

test("TALK-03: a link fills in a talk with its kind and its cover", async ({ server, web, page }) => {
  await openReady(server, page, "/library");
  const dialog = await openAdd(page, "Talk");
  const kind = dialog.getByLabel("Type of talk");
  await expect(kind.locator("option")).toHaveText([
    "Not recorded",
    "Podcast",
    "Sermon",
    "Lecture",
    "Interview",
    "Video",
  ]);
  await dialog.getByLabel("Web address").fill(`${web.url}/hour`);
  await dialog.getByRole("button", { name: "Get details" }).click();
  await expect(dialog.getByLabel("Title (required)")).toHaveValue("The Harbor Hour");
  await expect(dialog.getByLabel("Speaker or host")).toHaveValue("R. Moss");
  await expect(kind).toHaveValue("podcast");
  await openMore(dialog);
  await expect(dialog.getByRole("img", { name: "The cover you chose" })).toBeVisible();
  await dialog.getByRole("button", { name: "Add talk", exact: true }).click();
  await expect(page.getByText("Podcast · R. Moss")).toBeVisible();
  await expect(page.locator("header .cover img")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Open talk (opens in a new window)" })).toHaveAttribute(
    "href",
    `${web.url}/hour`,
  );
  await page.getByRole("tab", { name: "Talk details" }).click();
  await page.getByLabel("Type of talk").selectOption("Lecture");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Lecture · R. Moss")).toBeVisible();
  await page.goto(`${server.url}/library`);
  await expect(page.getByText("Lecture · R. Moss")).toBeVisible();
  // What an article has too stays when the talk turns out to be one.
  await page.getByRole("link", { name: "The Harbor Hour" }).click();
  await page.getByRole("tab", { name: "Talk details" }).click();
  await page.getByLabel("Website, church or event").fill("Harbor Radio");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
  await page.getByLabel("Type", { exact: true }).selectOption("Article");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Article · R. Moss")).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Article details" }).click();
  await expect(page.getByLabel("Website or magazine")).toHaveValue("Harbor Radio");
  await page.goto(`${server.url}/library`);
  // Six choices fit a phone, and nothing spills.
  await page.setViewportSize({ width: 320, height: 740 });
  await openAdd(page, "Talk");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});
