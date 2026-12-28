import { expect, openReady, test } from "./support/app";

test("BW-03: a planet that arrives during a press does not swallow the click", async ({ server, page }) => {
  await openReady(server, page);
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/worlds/settle", async (route) => {
    await held;
    await route.continue();
  });
  const added = await page.request.post(`${server.url}/api/books`, {
    data: { title: "The Orchard Gate", author: "A. Vale" },
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(added.ok()).toBe(true);
  await page.goto(`${server.url}/library`);
  const link = page.getByRole("link", { name: "The Orchard Gate" });
  const card = page.locator(".work");
  const before = await link.boundingBox();
  // The link covers the whole card, its picture included.
  await card.locator(".art-missing").first().hover({ force: true });
  await page.mouse.down();
  arrive();
  await expect(card.locator("canvas").first()).toBeVisible();
  expect(await link.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(page.getByRole("heading", { level: 1, name: "The Orchard Gate" })).toBeVisible();
});

test("BW-03: a world that arrives on a work's page neither moves its tabs nor swallows a press", async ({
  server,
  page,
}) => {
  await server.kill();
  server.seed();
  await server.start();
  await openReady(server, page, "/library");
  const href = await page.getByRole("link", { name: "The Orchard Gate" }).getAttribute("href");
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/worlds/*", async (route) => {
    if (route.request().method() === "GET") await held;
    await route.continue();
  });
  // Narrow enough that everything in the header is on rows of its own.
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto(server.url + href);
  const tab = page.getByRole("tab", { name: "Your reading" });
  const world = page.getByRole("group", { name: "This world" });
  await expect(tab).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const before = await tab.boundingBox();
  await tab.hover();
  await page.mouse.down();
  const reply = page.waitForResponse((response) => /\/api\/worlds\/[0-9a-f-]+$/.test(response.url()));
  arrive();
  await (await reply).finished();
  // Long enough for the answer to be drawn, and shorter than the longest press the page waits for.
  await page.waitForTimeout(500);
  await expect(world).toBeHidden();
  await page.mouse.up();
  await expect(page.getByRole("group", { name: "Reading status", exact: true })).toBeVisible();
  await expect(world).toBeVisible();
  expect(await tab.boundingBox()).toEqual(before);
});
