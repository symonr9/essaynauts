import type { Page } from "@playwright/test";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { changeSettings, expect, openReady, test, TestServer } from "./support/app";

/** Text and boundary contrast for the colors actually painted on a control. */
const contrast = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const rgb = (color: string) => {
        canvas.clearRect(0, 0, 1, 1);
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        return [...canvas.getImageData(0, 0, 1, 1).data];
      };
      const light = ([r = 0, g = 0, b = 0]: number[]) => {
        const [x, y, z] = [r, g, b].map((v) =>
          v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!;
      };
      let behind: Element | null = element;
      while (behind && rgb(getComputedStyle(behind).backgroundColor)[3] === 0) behind = behind.parentElement;
      const [a, b] = [getComputedStyle(element).color, getComputedStyle(behind!).backgroundColor].map((c) =>
        light(rgb(c)),
      );
      return (Math.max(a!, b!) + 0.05) / (Math.min(a!, b!) + 0.05);
    });

test("DESK-01 and UI-01: the tour works by keyboard and remembers that it finished", async ({
  server,
  page,
  external,
}) => {
  await server.open(page);
  await expect(page).toHaveURL(`${server.url}/`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bring your books together");
  await page.getByRole("button", { name: "Next" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.getByRole("button", { name: "Back" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bring your books together");
  await page.getByRole("button", { name: "Next" }).press("Enter");
  await page.getByRole("button", { name: "Next" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Test what you think");
  await page.getByRole("button", { name: "Next" }).press("Enter");
  await page.getByRole("button", { name: "Finish" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Make something");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.reload();
  await page.getByRole("link", { name: "Take the tour again" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Start a blank essay" }).click();
  await expect(page.getByLabel("Essay title")).toBeVisible();
  expect(external).toEqual([]);
});

test("ED-04: Day survives a forced stop and stays in its own profile", async ({ server, page }) => {
  await openReady(server, page, "/settings");
  await page.getByRole("radio", { name: /Day/ }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await server.kill();
  await server.start();
  await server.open(page, "/settings");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
  const other = new TestServer();
  try {
    await other.start();
    await other.open(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  } finally {
    await other.dispose();
  }
});

test("W-01 and W-02: confirmed text survives, failed text stays in the field", async ({ server, page }) => {
  await openReady(server, page, "/settings");
  const word = page.getByLabel("Word to save");
  await word.fill("April");
  await page.getByRole("button", { name: "Save the word" }).click();
  await expect(page.getByText("(revision 1)")).toBeVisible();

  await server.fault("abort");
  await word.fill("May");
  await page.getByRole("button", { name: "Save the word" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "out of space" })).toBeVisible();
  await expect(page.getByText("Saved on this device.")).toHaveCount(0);
  await expect(word).toHaveValue("May");

  await server.kill();
  await server.start();
  await server.open(page, "/settings");
  await expect(page.getByText("Last saved word: April")).toBeVisible();
  await word.fill("May");
  await page.getByRole("button", { name: "Save the word" }).click();
  await expect(page.getByText("Last saved word: May")).toBeVisible();
  for (const secret of ["April", "May", server.secret, server.root])
    expect(server.output).not.toContain(secret);
});

test("LOCAL-01: a tab without a session sees no library", async ({ server, page, browser }) => {
  await openReady(server, page);
  const stranger = await browser.newPage();
  await stranger.goto(server.url);
  await expect(stranger.getByRole("heading")).toHaveText("Open Essaynauts from its icon");
  expect((await stranger.request.get(`${server.url}/api/settings`)).status()).toBe(401);
  await stranger.goto(`${server.url}/open?ticket=1.2.3&next=//evil.example`);
  await expect(stranger).toHaveURL(`${server.url}/`);
  await stranger.close();
  const [cookie] = await page.context().cookies();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });
});

test("LOCAL-03: a cookie seen by another local port opens nothing", async ({ server, page }) => {
  await openReady(server, page, "/settings");
  let received = "";
  const neighbor = http.createServer((request, response) => {
    received ||= request.headers.cookie ?? "";
    response.end("<p>neighbor</p>");
  });
  await new Promise<void>((resolve) => neighbor.listen(0, "127.0.0.1", resolve));
  const { port } = neighbor.address() as AddressInfo;
  await page.goto(`http://127.0.0.1:${port}/`);
  expect(received, "browsers share cookies between ports").toContain("essaynauts-");
  expect(await page.evaluate(() => localStorage.getItem("essaynauts-key"))).toBeNull();
  const replay = (method: string) =>
    page.request.fetch(`${server.url}/api/storage-check`, {
      method,
      headers: { cookie: received, origin: server.url },
      data: method === "GET" ? undefined : { baseRevision: 0, marker: "stolen" },
    });
  expect((await replay("GET")).status()).toBe(401);
  expect((await replay("PUT")).status()).toBe(401);
  neighbor.close();
});

test("a running library cannot be opened by a second server", async ({ server }) => {
  const second = new TestServer();
  Object.defineProperty(second, "root", { value: server.root });
  try {
    expect(await second.start()).toMatchObject({ status: "failed", code: "profile_busy" });
  } finally {
    await second.kill();
  }
  expect((await server.control("ready")).body).toMatchObject({ status: "ready" });
});

for (const theme of ["night", "day"] as const) {
  test(`UI-01: ${theme} stays readable, reachable and within a narrow window`, async ({
    server,
    page,
  }, info) => {
    await openReady(server, page, "/settings");
    if (theme === "day") await page.getByRole("radio", { name: /Day/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const selector of ["h1", ".quiet", ".rail-link", ".button", ".message", ".profile-label"]) {
      if (selector === ".message" && theme === "night") continue;
      expect(await contrast(page, selector), selector).toBeGreaterThanOrEqual(4.5);
    }
    for (const path of ["/settings", "/welcome"]) {
      await page.goto(server.url + path);
      for (const width of [1440, 720, 320]) {
        await page.setViewportSize({ width, height: 800 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow, `${path} at ${width}`).toBeLessThanOrEqual(0);
        await page.screenshot({
          path: info.outputPath(`${theme}${path.replace("/", "-")}-${width}.png`),
          fullPage: true,
        });
      }
    }
  });
}

test("reduced motion shows the final state at once", async ({ server, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await server.open(page);
  const animation = () => page.locator(".settle").evaluate((node) => getComputedStyle(node).animationName);
  expect(await animation()).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await animation()).toBe("settle");
  await changeSettings(server, page, { motion: "paused" });
  await page.reload();
  expect(await animation()).toBe("none");
});

test("O-04: the skip link keeps the layout and reaches the page", async ({ server, page }) => {
  await openReady(server, page);
  // Home finishes loading its summary first.
  await expect(page.getByRole("list", { name: "Your library" })).toBeVisible();
  const before = await page.locator("main").boundingBox();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  expect(await page.locator("main").boundingBox()).toEqual(before);
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("SAVE-02: a stale tab sees the newer word and keeps its own text", async ({ server, page, context }) => {
  await openReady(server, page, "/settings");
  const other = await context.newPage();
  await other.goto(`${server.url}/settings`);
  await expect(other.getByText("Nothing saved yet.")).toBeVisible();
  const save = async (tab: Page, word: string) => {
    await tab.getByLabel("Word to save").fill(word);
    await tab.getByRole("button", { name: "Save the word" }).click();
  };
  await save(page, "first");
  await expect(page.getByText("Last saved word: first")).toBeVisible();
  await save(other, "second");
  await expect(other.getByText("Last saved word: first")).toBeVisible();
  await expect(other.getByLabel("Word to save")).toHaveValue("second");
  await other.getByRole("button", { name: "Save the word" }).click();
  await expect(other.getByText("Last saved word: second")).toBeVisible();
});

test("O-04: focus stays visible on the current page link in forced colors", async ({ server, page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openReady(server, page);
  const link = page.getByRole("link", { name: "Home", exact: true });
  const outline = () => link.evaluate((node) => getComputedStyle(node).outlineStyle);
  expect(await outline()).toBe("none");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  expect(await outline()).toBe("solid");
});
