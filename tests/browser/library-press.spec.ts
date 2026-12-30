import type { Book } from "../../src/features/library/shared/library";
import { expect, openReady, test } from "./support/app";
import { addBook, call } from "./support/finds";

test("PLANET-07: a planet that arrives during a press does not swallow the click", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/worlds/settle", async (route) => {
    await held;
    await route.continue();
  });
  await addBook(page, "The Orchard Gate");
  await page.goto(`${server.url}/planets`);
  const link = page.locator(".planet-card .card-link");
  const card = page.locator(".planet-card");
  const before = await link.boundingBox();
  // The link covers the whole card, its picture included.
  await card.locator(".art-missing").first().hover({ force: true });
  await page.mouse.down();
  const settled = page.waitForResponse((reply) => reply.url().endsWith("/worlds/settle"));
  arrive();
  await (await settled).finished();
  // Long enough for the planet to be drawn. It waits for the press to end, so nothing moves under it.
  await page.waitForTimeout(500);
  expect(await link.boundingBox()).toEqual(before);
  await expect(card.locator("canvas")).toHaveCount(0);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/planets\/[0-9a-f-]+$/);
});

test("PLANET-07: art that arrives on a work's page neither moves its tabs nor swallows a press", async ({
  server,
  page,
}) => {
  await server.kill();
  server.seed();
  await server.start();
  await openReady(server, page, "/library");
  const { books } = await call<{ books: Book[] }>(page, "GET", "/books");
  await call(page, "POST", "/notes", { kind: "thought", text: "A gate left open.", books: [books[0]!.id] });
  const href = await page.getByRole("link", { name: "The Orchard Gate" }).getAttribute("href");
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/books/*/related", async (route) => {
    if (route.request().method() === "GET") await held;
    await route.continue();
  });
  // Narrow enough that everything in the header is on rows of its own.
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto(server.url + href);
  const tab = page.getByRole("tab", { name: "Your reading" });
  const related = page.getByRole("button", { name: /^Related planets and Flora/ });
  await expect(tab).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const before = await tab.boundingBox();
  await tab.hover();
  await page.mouse.down();
  const reply = page.waitForResponse((response) => /\/related$/.test(response.url()));
  arrive();
  await (await reply).finished();
  // Long enough for the answer to be drawn, and shorter than the longest press the page waits for.
  await page.waitForTimeout(500);
  await expect(related.locator("canvas")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByRole("group", { name: "Reading status", exact: true })).toBeVisible();
  await expect(related.locator("canvas")).toBeVisible();
  expect(await tab.boundingBox()).toEqual(before);
});
