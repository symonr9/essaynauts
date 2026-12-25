import type { Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";
import { png } from "./support/images";

const cards = (page: Page) => page.getByRole("list", { name: "Notes" }).getByRole("listitem");
const setting = (page: Page, name: string) => page.getByRole("checkbox", { name });

const sender = async (page: Page, url: string) => {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const headers = { origin: url, "x-essaynauts-key": key };
  return async (method: string, path: string, data: unknown) => {
    const reply = await page.request.fetch(`${url}/api${path}`, { method, headers, data });
    expect(reply.ok()).toBe(true);
    return reply.json();
  };
};

test("LIB-38 Quotes and Notes show the cover of their work, and Settings hides either", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server.url);
  const book = await send("POST", "/books", { title: "The Harbor Clock", author: "R. Moss" });
  const talk = await send("POST", "/books", { title: "The Harbor Hour", medium: "talk" });
  const bare = await send("POST", "/books", { title: "Ebb" });
  await send("PUT", `/books/${book.id}/cover`, png(40, 60));
  await send("PUT", `/books/${talk.id}/cover`, png(80, 40));
  const quote = await send("POST", "/notes", { kind: "quote", text: "Clocks drift.", bookId: book.id });
  await send("POST", "/notes", { kind: "quote", text: "Tides keep time.", bookId: book.id });
  await send("POST", "/notes", { kind: "quote", text: "No picture here.", bookId: bare.id });
  await send("POST", "/notes", { kind: "thought", text: "Bells carry over water.", books: [talk.id] });

  const asked: string[] = [];
  page.on("request", (one) => one.url().endsWith("/cover") && asked.push(one.url()));
  await page.goto(`${server.url}/notes`);
  const card = (words: string) => cards(page).filter({ hasText: words });
  await expect(card("Clocks drift.").locator(".cover img")).toBeVisible();
  await expect(card("Tides keep time.").locator(".cover img")).toBeVisible();
  await expect(card("Bells carry").locator('.cover[data-shape="wide"] img')).toBeVisible();
  // A work without a cover leaves no empty place.
  await expect(card("No picture here.")).toBeVisible();
  await expect(card("No picture here.").locator(".cover")).toHaveCount(0);
  // Two Quotes from one work load its picture once.
  expect(asked.filter((url) => url.includes(book.id))).toHaveLength(1);
  // The whole card still opens the Note, its cover included.
  const spot = (await card("Clocks drift.").locator(".cover").boundingBox())!;
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(page).toHaveURL(new RegExp(`/notes/${quote.id}$`));
  const body = page.getByRole("article", { name: "Quote" });
  await expect(body.locator(".cover img")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(body.getByText("Clocks drift.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(`${server.url}/notes`);
  await page.getByRole("tab", { name: "All quotes" }).click();
  await expect(page.locator(".words-card .cover img")).toHaveCount(2);

  await page.goto(`${server.url}/settings`);
  await setting(page, "Show the cover of the work on Quotes").uncheck();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto(`${server.url}/notes`);
  await expect(card("Bells carry").locator(".cover img")).toBeVisible();
  await expect(card("Clocks drift.").locator(".cover")).toHaveCount(0);
  await page.goto(`${server.url}/notes/${quote.id}`);
  await expect(body.getByText("Clocks drift.")).toBeVisible();
  await expect(body.locator(".cover")).toHaveCount(0);

  await page.goto(`${server.url}/settings`);
  await expect(setting(page, "Show the cover of the work on Quotes")).not.toBeChecked();
  await setting(page, "Show the cover of the work on Quotes").check();
  await setting(page, "Show the cover of the work on other Notes").uncheck();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto(`${server.url}/notes`);
  await expect(card("Clocks drift.").locator(".cover img")).toBeVisible();
  await expect(card("Bells carry").locator(".cover")).toHaveCount(0);

  // On the page of its own work, a card does not repeat the cover. It can name another work, and shows that one's.
  const both = { kind: "quote", bookId: book.id, books: [talk.id] };
  await send("POST", "/notes", { ...both, text: "Two works." });
  await send("POST", "/notes", { ...both, text: "Two works and a page.", page: "17" });
  await send("PATCH", "/settings", { noteCovers: true });
  await page.goto(`${server.url}/library/${book.id}?tab=notes`);
  await expect(card("Clocks drift.")).toBeVisible();
  await expect(card("Clocks drift.").locator(".cover")).toHaveCount(0);
  await expect(card("Two works.")).toContainText("About The Harbor Hour");
  await expect(card("Two works.").locator('.cover[data-shape="wide"] img')).toBeVisible();
  await expect(card("Two works and a page.").locator(".cover")).toHaveCount(0);
});

test("LIB-38 a cover never stands beside a line about something else", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server.url);
  const book = await send("POST", "/books", { title: "The Harbor Clock", author: "R. Moss" });
  await send("PUT", `/books/${book.id}/cover`, png(40, 60));
  const quote = { kind: "quote", books: [book.id] };
  await send("POST", "/notes", { ...quote, text: "Named by hand.", attribution: "A letter" });
  await send("POST", "/notes", { ...quote, text: "Only a page.", page: "17" });
  await send("POST", "/notes", { ...quote, text: "About it." });
  await page.goto(`${server.url}/notes`);
  const card = (words: string) => cards(page).filter({ hasText: words });
  await expect(card("About it.").locator(".cover img")).toBeVisible();
  await expect(card("Named by hand.")).toContainText("A letter");
  await expect(card("Named by hand.").locator(".cover")).toHaveCount(0);
  await expect(card("Only a page.")).toContainText("p. 17");
  await expect(card("Only a page.").locator(".cover")).toHaveCount(0);
});

test("LIB-38 choosing the same source again leaves nothing to save", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server.url);
  const book = await send("POST", "/books", { title: "The Harbor Clock", author: "R. Moss" });
  await send("PUT", `/books/${book.id}/cover`, png(40, 60));
  const quote = await send("POST", "/notes", { kind: "quote", text: "Clocks drift.", bookId: book.id });
  await page.goto(`${server.url}/notes/${quote.id}`);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Not from my library" }).click();
  await expect(page.getByText("Not saved yet")).toBeVisible();
  await page.getByRole("button", { name: "Choose from your library" }).click();
  await page
    .getByRole("dialog", { name: "Where is this Quote from?" })
    .getByRole("button", { name: /The Harbor Clock/ })
    .click();
  await expect(page.getByRole("button", { name: "Change source" })).toBeVisible();
  await expect(page.getByText("Not saved yet")).toHaveCount(0);
});

test("LIB-38 a button on the lists shows and hides covers, and agrees with Settings", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server.url);
  const book = await send("POST", "/books", { title: "The Harbor Clock", author: "R. Moss" });
  await send("PUT", `/books/${book.id}/cover`, png(40, 60));
  await send("POST", "/notes", { kind: "quote", text: "Clocks drift.", bookId: book.id });
  await send("POST", "/notes", { kind: "thought", text: "Bells carry.", books: [book.id] });
  await page.goto(`${server.url}/notes`);
  const covers = page.locator(".words-card .cover");
  const toggle = page.getByRole("button", { name: "Show covers" });
  const failed = page.locator(".message[role=alert]");
  await expect(covers).toHaveCount(2);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  // The list of Quotes changes only what Quotes show.
  await page.getByRole("tab", { name: "All quotes" }).click();
  await expect(covers).toHaveCount(1);
  await toggle.press("Enter");
  await expect(covers).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).toBeFocused();
  await page.getByRole("tab", { name: "All Notes" }).click();
  await expect(covers).toHaveCount(1);
  // With both kinds listed, one press hides what still shows and the next shows everything.
  await toggle.click();
  await expect(covers).toHaveCount(0);
  await page.goto(`${server.url}/settings`);
  await expect(setting(page, "Show the cover of the work on Quotes")).not.toBeChecked();
  await expect(setting(page, "Show the cover of the work on other Notes")).not.toBeChecked();
  await page.goto(`${server.url}/notes`);
  // A save that fails says so, and the button goes back.
  await page.route("**/api/settings", (route) => route.abort(), { times: 1 });
  await toggle.click();
  await expect(failed).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(covers).toHaveCount(2);
  await expect(failed).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 640 });
  // It shares a row with the order and the view.
  const rows = await Promise.all(
    [
      toggle,
      page.getByRole("button", { name: "Grid" }),
      page.getByRole("button", { name: /Reverse the order/ }),
    ].map(async (one) => Math.round((await one.boundingBox())!.y / 10)),
  );
  expect(new Set(rows).size).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("LIB-38 fast presses on the covers button end on the last one", async ({ server, page }) => {
  await openReady(server, page);
  const toggle = page.getByRole("button", { name: "Show covers" });
  const held: (() => void)[] = [];
  await page.route("**/api/settings", async (route) => {
    await new Promise<void>((resolve) => held.push(resolve));
    // The first save fails after a later press has replaced it.
    await (held.length === 1 ? route.abort() : route.continue());
  });
  await page.goto(`${server.url}/notes`);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  for (const isOn of ["false", "true", "false"]) {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", isOn);
  }
  await expect.poll(() => held.length).toBe(1);
  held[0]!();
  await expect.poll(() => held.length).toBe(2);
  const second = page.waitForResponse("**/api/settings");
  held[1]!();
  await second;
  await expect.poll(() => held.length).toBe(3);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".message[role=alert]")).toHaveCount(0);
  held[2]!();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
});
