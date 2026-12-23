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
  const before = await link.boundingBox();
  await link.locator(".art-missing").hover();
  await page.mouse.down();
  arrive();
  await expect(link.locator("canvas")).toBeVisible();
  expect(await link.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(page.getByRole("heading", { level: 1, name: "The Orchard Gate" })).toBeVisible();
});
