import type { Locator, Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";
import { png } from "./support/images";

const popup = (page: Page) => page.getByRole("dialog", { name: "Crop the cover" });
const shape = (area: Locator) => area.locator(".cover").first();
const file = (width: number, height: number) => ({
  name: "cover.png",
  mimeType: "image/png",
  buffer: png(width, height),
});
const ratio = async (box: Locator) => {
  const { width, height } = (await box.boundingBox())!;
  return width / height;
};
/** The part of the picture that its frame shows, measured on the page. */
const shows = async (cover: Locator) => {
  await expect(cover.locator("img")).toBeVisible();
  const frame = (await cover.boundingBox())!;
  const image = (await cover.locator("img").boundingBox())!;
  return {
    x: (frame.x - image.x) / image.width,
    y: (frame.y - image.y) / image.height,
    width: frame.width / image.width,
    height: frame.height / image.height,
  };
};
const near = (part: Record<"x" | "y" | "width" | "height", number>) =>
  Object.fromEntries(Object.entries(part).map(([name, value]) => [name, expect.closeTo(value, 1)]));

test("LIB-37 a cover is cropped on the way into the library, and its shape lays out the card", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await page.getByRole("button", { name: "Add to library" }).click();
  const form = page.getByRole("dialog", { name: "Add to library" });
  await form.getByLabel("Title (required)").fill("Harbor Lights");
  const area = form.getByRole("group", { name: "Cover", exact: true });
  await expect(area.getByRole("button", { name: "Crop" })).toHaveCount(0);
  await area.locator('input[type="file"]').setInputFiles(file(300, 300));

  // The popup opens by itself, in the shape a book usually has.
  await expect(popup(page).getByRole("radio", { name: "Tall" })).toBeChecked();
  await expect(popup(page).getByRole("radio", { name: "Tall" })).toBeFocused();
  await expect(popup(page).getByLabel("Vertical position")).toBeDisabled();
  await popup(page).getByRole("radio", { name: "Wide" }).press("Space");
  const down = popup(page).getByLabel("Vertical position");
  await expect(down).toBeEnabled();
  await expect(popup(page).getByLabel("Horizontal position")).toBeDisabled();
  await down.press("Home");
  await expect(down).toHaveAttribute("aria-valuetext", "Top");

  // A drag does the same as the sliders. The picture follows the pointer.
  const stage = (await popup(page).locator(".crop-stage").boundingBox())!;
  const [x, y] = [stage.x + stage.width / 2, stage.y + stage.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 300, { steps: 4 });
  await page.mouse.up();
  await expect(down).toHaveAttribute("aria-valuetext", "Bottom");

  // What was set is not lost by accident.
  await page.keyboard.press("Escape");
  const question = page.getByRole("dialog", { name: "Are you sure you want to close this?" });
  await question.getByRole("button", { name: "Keep editing" }).click();
  await popup(page).getByRole("button", { name: "Use this crop" }).click();
  await expect(popup(page)).toBeHidden();
  await expect(form).toBeVisible();
  await expect(shape(area)).toHaveAttribute("data-shape", "wide");
  const sent = page.waitForRequest((one) => one.method() === "PUT" && one.url().includes("/cover"));
  await form.getByRole("button", { name: "Add book", exact: true }).click();
  const asked = new URL((await sent).url()).searchParams.get("crop")!;
  expect(JSON.parse(asked)).toEqual({ shape: "wide", x: 0, y: 0.5, width: 1, height: 0.5 });
  await expect(page.getByRole("heading", { level: 1, name: "Harbor Lights" })).toBeVisible();
  await expect(shape(page.locator("header.book-header"))).toHaveAttribute("data-shape", "wide");

  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Relaxed cards" }).click();
  const card = page.getByRole("list", { name: "Your library" }).getByRole("listitem");
  await expect(card.locator(".cover img")).toBeVisible();
  const [whole, art, title] = await Promise.all(
    [card, card.locator(".cover"), card.getByRole("heading")].map(async (one) => (await one.boundingBox())!),
  );
  expect(await shows(card.locator(".cover"))).toEqual(near({ x: 0, y: 0.5, width: 1, height: 0.5 }));
  expect(art!.width).toBeGreaterThan(whole!.width - 4);
  expect(title!.y).toBeGreaterThanOrEqual(art!.y + art!.height);
  expect(title!.x - whole!.x).toBeLessThan(24);
});

test("LIB-37 a saved cover is cropped again from its whole picture", async ({ server, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openReady(server, page);
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const headers = { origin: server.url, "x-essaynauts-key": key };
  const made = await page.request.post(`${server.url}/api/books`, {
    headers,
    data: { title: "The Harbor Hour", medium: "talk" },
  });
  const { id } = await made.json();
  await page.goto(`${server.url}/library/${id}`);
  await page.getByRole("tab", { name: "Talk details" }).click();
  const area = page.getByRole("group", { name: "Cover", exact: true });
  await area.locator('input[type="file"]').setInputFiles(file(400, 200));
  await expect(area.getByRole("status")).toHaveText("Cover saved.");
  await expect(popup(page).getByRole("radio", { name: "Wide" })).toBeChecked();
  // Leaving the popup keeps the cover as it came.
  await popup(page).getByRole("button", { name: "Skip cropping" }).click();
  await expect(popup(page)).toBeHidden();
  await expect(shape(area)).toHaveAttribute("data-shape", "wide");
  expect(await ratio(shape(area))).toBeCloseTo(2, 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  const crop = area.getByRole("button", { name: "Crop" });
  await crop.click();
  await popup(page).getByRole("radio", { name: "Tall" }).press("Space");
  await popup(page).getByLabel("Zoom").fill("2");
  // A save that fails says so and keeps what was set.
  await page.route("**/cover/crop", (route) => route.abort(), { times: 1 });
  await popup(page).getByRole("button", { name: "Use this crop" }).click();
  await expect(popup(page).getByRole("alert")).toBeVisible();
  await popup(page).getByRole("button", { name: "Use this crop" }).click();
  await expect(popup(page)).toBeHidden();
  await expect(crop).toBeFocused();
  await expect(area.getByRole("status")).toHaveText("Crop saved.");
  await page.reload();
  await expect(shape(area)).toHaveAttribute("data-shape", "tall");
  expect(await ratio(shape(area))).toBeCloseTo(2 / 3, 1);
  expect(await shows(shape(area))).toEqual(near({ x: 5 / 12, y: 0.25, width: 1 / 6, height: 0.5 }));
  // Nothing was cut away, so it can be made wide again from where it was left.
  await crop.click();
  await expect(popup(page).getByRole("radio", { name: "Tall" })).toBeChecked();
  await expect(popup(page).getByLabel("Zoom")).toHaveValue("2");
  await popup(page).getByLabel("Zoom").fill("1");
  await popup(page).getByRole("radio", { name: "Wide" }).press("Space");
  await expect(popup(page).getByLabel("Horizontal position")).toBeDisabled();
});

test("LIB-37 a wide cover that cannot load keeps its place, and a new picture gets a new crop", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const headers = { origin: server.url, "x-essaynauts-key": key };
  const made = await page.request.post(`${server.url}/api/books`, {
    headers,
    data: { title: "How harbors remember", medium: "article", status: "finished" },
  });
  const { id } = await made.json();
  const put = await page.request.put(`${server.url}/api/books/${id}/cover`, { headers, data: png(400, 200) });
  expect(put.ok()).toBe(true);
  await page.route(`**/api/books/${id}/cover`, (route) => route.abort());
  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Relaxed cards", exact: true }).click();
  const art = page.getByRole("list", { name: "Your library" }).locator(".cover");
  await expect(art).toHaveAttribute("data-cover", "missing");
  await page.waitForLoadState("networkidle");
  expect(await ratio(art)).toBeCloseTo(2, 1);
  await page.unroute(`**/api/books/${id}/cover`);

  // The clipboard answers late, while the popup is open for the picture before it.
  await page.addInitScript(
    (bytes) => {
      navigator.clipboard.read = () =>
        new Promise((resolve) => {
          const blob = new Blob([new Uint8Array(bytes)], { type: "image/png" });
          const item = { types: ["image/png"], getType: () => Promise.resolve(blob) };
          Object.assign(window, { answer: () => resolve([item as unknown as ClipboardItem]) });
        });
    },
    [...png(100, 300)],
  );
  await page.goto(`${server.url}/library/${id}?tab=details`);
  const area = page.getByRole("group", { name: "Cover", exact: true });
  await area.getByRole("button", { name: "Paste cover" }).click();
  await area.getByRole("button", { name: "Crop" }).click();
  await popup(page).getByLabel("Zoom").fill("3");
  await page.evaluate(() => (window as unknown as { answer: () => void }).answer());
  await expect(popup(page).getByLabel("Zoom")).toHaveValue("1");
  await expect(popup(page).getByLabel("Horizontal position")).toBeDisabled();
  await popup(page).getByRole("button", { name: "Use this crop" }).click();
  await expect(area.getByRole("status")).toHaveText("Crop saved.");
  const { coverCrop } = await (await page.request.get(`${server.url}/api/books/${id}`, { headers })).json();
  expect(coverCrop).toMatchObject({ shape: "wide", width: 1, height: 0.1667 });
});
