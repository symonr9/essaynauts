import type { Page } from "@playwright/test";
import { changeSettings, expect, openReady, test } from "./support/app";

const rail = (page: Page) =>
  page.getByRole("banner").filter({ has: page.getByRole("navigation", { name: "Main" }) });
const theme = (page: Page) => rail(page).getByRole("button", { name: /theme\. Switch to/ });
const collapse = (page: Page) => rail(page).getByRole("button", { name: /(Collapse|Expand) navigation/ });
const tooltip = (page: Page) => page.locator(".tooltip");
/** The saved settings, read as the open tab reads them. */
const saved = (page: Page) =>
  page.evaluate(() =>
    fetch("/api/settings", {
      headers: { "x-essaynauts-key": localStorage.getItem("essaynauts-key") ?? "" },
    }).then((reply) => reply.json()),
  );

test("UI-02: no page shows a top bar and the theme switches from the rail", async ({ server, page }) => {
  await openReady(server, page);
  const pages = ["/", "/library", "/essays", "/settings"];
  for (const [index, path] of pages.entries()) {
    await page.goto(server.url + path);
    await expect(page.locator(".topbar")).toHaveCount(0);
    // Nothing sits above the page content, whatever it is called.
    expect((await page.locator("main").boundingBox())!.y).toBeLessThan(4);
    await expect(rail(page).locator(".profile-label")).toBeVisible();
    const before = index % 2 ? "day" : "night";
    const after = before === "night" ? "day" : "night";
    await expect(page.locator("html")).toHaveAttribute("data-theme", before);
    await theme(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", after);
    await expect(theme(page)).toHaveAccessibleName(
      new RegExp(`Switch to ${before === "night" ? "Night" : "Day"}`, "i"),
    );
  }
  expect(await saved(page)).toMatchObject({ theme: "night" });
});

test("UI-02: the rail foot follows the links in keyboard order", async ({ server, page }) => {
  await openReady(server, page);
  await rail(page).getByRole("link", { name: "Field Journal" }).focus();
  await page.keyboard.press("Tab");
  await expect(theme(page)).toBeFocused();
  // The theme has a row of its own above Settings.
  const row = (await theme(page).boundingBox())!;
  const settings = (await rail(page).getByRole("link", { name: "Settings" }).boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual(settings.y);
  await page.keyboard.press("Tab");
  await expect(rail(page).getByRole("link", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(collapse(page)).toBeFocused();
});

test("UI-02: a collapsed rail keeps its names, shows tooltips and survives a restart", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  const button = collapse(page);
  await expect(button).toHaveAccessibleName("Collapse navigation");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await button.click();
  await expect(button).toHaveAccessibleName("Expand navigation");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  const width = async () => (await rail(page).boundingBox())!.width;
  // The width may still be animating.
  await expect.poll(width).toBeLessThan(90);
  // The rail changes before its setting is written, so wait for the save before quitting.
  await expect.poll(() => saved(page)).toMatchObject({ railCollapsed: true });

  await server.kill();
  await server.start();
  await server.open(page, "/library");
  await expect(collapse(page)).toHaveAttribute("aria-expanded", "false");
  // The width may still be animating.
  await expect.poll(width).toBeLessThan(90);
  expect(await saved(page)).toMatchObject({ railCollapsed: true });

  const main = page.getByRole("navigation", { name: "Main" });
  for (const name of [
    "Home",
    "Library",
    "Notes",
    "Essays",
    "Subjects",
    "Prompts",
    "Worlds",
    "Field Journal",
  ]) {
    const link = main.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("data-tip", name);
  }
  await expect(rail(page).getByRole("link", { name: "Settings" })).toHaveAttribute("data-tip", "Settings");
  await expect(rail(page).getByRole("link", { name: "essaynauts" })).toBeVisible();

  await main.getByRole("link", { name: "Notes" }).hover();
  await expect(tooltip(page)).toHaveText("Notes");
  await page.mouse.move(600, 400);
  await expect(tooltip(page)).toBeHidden();

  await main.getByRole("link", { name: "Essays" }).focus();
  await page.keyboard.press("Tab");
  await expect(main.getByRole("link", { name: "Subjects" })).toBeFocused();
  await expect(tooltip(page)).toHaveText("Subjects");
  await page.keyboard.press("Escape");
  await expect(tooltip(page)).toBeHidden();

  await collapse(page).press("Enter");
  await expect(collapse(page)).toHaveAttribute("aria-expanded", "true");
  await expect(main.getByRole("link", { name: "Notes" })).not.toHaveAttribute("data-tip");
});

test("UI-02: a failed save still collapses the rail for this visit", async ({ server, page }) => {
  await openReady(server, page);
  await server.fault("abort");
  await collapse(page).click();
  await expect(collapse(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".shell-alert[role=alert]")).toBeVisible();
  await server.fault("clear");
  await page.reload();
  await expect(collapse(page)).toHaveAttribute("aria-expanded", "true");
});

test("UI-02: the narrow layout and Focus mode show no collapse button or rail", async ({ server, page }) => {
  await openReady(server, page);
  await page.setViewportSize({ width: 600, height: 800 });
  await expect(page.locator(".topbar")).toHaveCount(0);
  await expect(collapse(page)).toBeHidden();
  await expect(theme(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${server.url}/essays/new`);
  await page.getByLabel("Essay title").fill("Room");
  await page.getByRole("button", { name: "Focus", exact: true }).click();
  await expect(rail(page)).toBeHidden();
});

test("UI-02: the settings page saves both layout choices", async ({ server, page }) => {
  await openReady(server, page, "/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  const icons = page.getByRole("checkbox", { name: "Show the navigation rail as icons only" });
  const sidebar = page.getByRole("checkbox", { name: "Start new essays with the writing sidebar shown" });
  await expect(icons).not.toBeChecked();
  await expect(sidebar).toBeChecked();
  await icons.check();
  await expect(collapse(page)).toHaveAttribute("aria-expanded", "false");
  await sidebar.uncheck();
  await expect(page.getByText(/^Saved\.$/)).toBeVisible();
  await page.reload();
  await expect(icons).toBeChecked();
  await expect(sidebar).not.toBeChecked();
});

test("UI-02: the rail animates its width only when motion is allowed", async ({ server, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openReady(server, page);
  const transition = () =>
    page.locator(".shell").evaluate((node) => getComputedStyle(node).transitionDuration);
  expect(await transition()).toMatch(/^0s/);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await transition()).not.toMatch(/^0s/);
  await changeSettings(server, page, { motion: "paused" });
  await page.reload();
  expect(await transition()).toMatch(/^0s/);
});
