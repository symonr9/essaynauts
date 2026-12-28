import type { Page } from "@playwright/test";
import { expect, openReady, type TestServer, test } from "./support/app";

const sender = async (page: Page, server: TestServer) => {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const headers = { origin: server.url, "x-essaynauts-key": key };
  return async (method: string, path: string, data: unknown) => {
    const reply = await page.request.fetch(`${server.url}/api${path}`, { method, headers, data });
    expect(reply.ok()).toBe(true);
    return reply.json();
  };
};
const itemWindow = (page: Page) => page.locator("dialog.item-window:modal");

test("UI-07 and UI-15 a Note opens over its list, and closing it keeps the reader's place", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  for (let index = 0; index < 30; index++)
    await send("POST", "/notes", { kind: "thought", text: `Lantern ${index}.` });
  await page.goto(`${server.url}/notes`);
  const link = page.getByRole("link", { name: /Lantern 4\./ });
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(100);
  const note = itemWindow(page);
  for (const leave of ["Close", "Escape", "outside", "Back"]) {
    await link.click();
    await expect(note.getByRole("heading", { level: 1, name: "Thought" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Thought" })).toContainText("Lantern 4.");
    await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/);
    if (leave === "Close") await note.getByRole("button", { name: "Close" }).click();
    else if (leave === "Escape") await page.keyboard.press("Escape");
    else if (leave === "outside") await page.mouse.click(5, 400);
    else await page.goBack();
    await expect(note).toHaveCount(0);
    await expect(page).toHaveURL(/\/notes$/);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await expect(link).toBeFocused();
  }
  // Forward opens it again, and a reload shows the Note as a page.
  await page.goForward();
  await expect(note).toContainText("Lantern 4.");
  await page.reload();
  await expect(page.locator("main")).toContainText("Lantern 4.");
  await expect(note).toHaveCount(0);
});

test("UI-15 the list shows what changed in the window, and the window asks before it drops words", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  await send("POST", "/notes", { kind: "quote", text: "Clocks drift." });
  await page.goto(`${server.url}/notes`);
  const note = itemWindow(page);
  await page.getByRole("link", { name: /Clocks drift\./ }).click();
  const foot = note.locator(".window-foot");
  for (const name of [
    "Edit",
    "Move to Trash",
    "Highlight words",
    "Add a tag",
    "Link writing",
    "Write a reflection",
  ])
    await expect(foot.getByRole("button", { name })).toBeVisible();
  await expect(foot.getByRole("link", { name: "Start an essay from this" })).toBeVisible();
  await foot.getByRole("button", { name: "Edit" }).click();
  await note.getByLabel("Exact words (required)").fill("Clocks wander.");
  await page.keyboard.press("Escape");
  const question = page.getByRole("dialog", { name: "Are you sure you want to close this?" });
  await question.getByRole("button", { name: "Keep editing" }).click();
  await expect(note.getByLabel("Exact words (required)")).toHaveValue("Clocks wander.");
  await foot.getByRole("button", { name: "Save" }).click();
  await expect(note.locator(".window-say")).toContainText("Saved.");
  await note.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /Clocks wander\./ })).toBeVisible();
  // Words left out on purpose do not come back.
  await page.getByRole("link", { name: /Clocks wander\./ }).click();
  await foot.getByRole("button", { name: "Edit" }).click();
  await note.getByLabel("Exact words (required)").fill("Something else.");
  await note.getByRole("button", { name: "Close" }).click();
  await question.getByRole("button", { name: "Discard and close" }).click();
  await expect(note).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes$/);
  await page.getByRole("link", { name: /Clocks wander\./ }).click();
  await foot.getByRole("button", { name: "Edit" }).click();
  await expect(note.getByLabel("Exact words (required)")).toHaveValue("Clocks wander.");
  await foot.getByRole("button", { name: "Cancel" }).click();
  // A Note moved to Trash can come back while its window is open, and leaves the list after.
  await foot.getByRole("button", { name: "Move to Trash" }).click();
  await expect(foot.getByRole("button", { name: "Restore" })).toBeFocused();
  await note.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /Clocks wander\./ })).toHaveCount(0);
});

test("UI-15 a new Note, a subject and one item after another share the window", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const subject = await send("POST", "/subjects", { name: "Harbors" });
  await page.goto(`${server.url}/notes`);
  await page.getByRole("tab", { name: "All subjects" }).click();
  const shown = itemWindow(page);
  // A window keeps the tab under it.
  await page.getByRole("link", { name: "Harbors" }).click();
  await expect(shown.getByRole("heading", { level: 1, name: "Harbors" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/subjects/${subject.id}$`));
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("tab", { name: "All subjects" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/notes\?tab=subjects$/);
  // The import is no Note, so it stays a page.
  await page.getByRole("link", { name: "Import notes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Import notes" })).toBeVisible();
  await expect(shown).toHaveCount(0);
  await page.goBack();
  // The new Note takes the place of its form, so one press leads back to the list.
  await page.getByRole("tab", { name: "All Notes" }).click();
  await page.getByRole("link", { name: "New Note" }).click();
  await shown.getByLabel("Your thought (required)").fill("Bells carry over water.");
  await shown.getByRole("button", { name: "Save", exact: true }).click();
  await expect(shown.getByRole("heading", { level: 1, name: "Thought" })).toBeVisible();
  await page.keyboard.press("Alt+n");
  await expect(shown.getByRole("heading", { level: 1, name: "New Note" })).toBeVisible();
  await shown.getByRole("link", { name: "Back to the Note" }).click();
  await expect(shown).toContainText("Bells carry over water.");
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(shown).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes(\?tab=all)?$/);
  await expect(page.getByRole("link", { name: /Bells carry/ })).toBeVisible();
  // Deleting the subject closes its window, and the list is read again.
  await page.getByRole("tab", { name: "All subjects" }).click();
  await page.getByRole("link", { name: "Harbors" }).click();
  const remove = async () => {
    await shown.getByRole("button", { name: "Delete" }).click();
    await page
      .getByRole("dialog", { name: /^Delete/ })
      .getByRole("button", { name: "Delete subject" })
      .click();
  };
  // A delete that fails says so, and the subject stays open.
  let refuse = true;
  await page.route("**/api/subjects/*", (route) => {
    if (route.request().method() !== "DELETE" || !refuse) return route.fallback();
    refuse = false;
    return route.fulfill({
      status: 500,
      json: { error: { code: "storage_failed", message: "Still here." } },
    });
  });
  await remove();
  await expect(shown.locator(".window-say").getByRole("alert")).toContainText("Still here.");
  await expect(shown.getByRole("heading", { level: 1, name: "Harbors" })).toBeVisible();
  await remove();
  await expect(shown).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Harbors" })).toHaveCount(0);
});

test("UI-15 a long Note scrolls between a fixed title and fixed actions, and at high zoom all of it scrolls", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  await send("POST", "/notes", { kind: "quote", text: "Tides keep their own hours. ".repeat(400) });
  await page.goto(`${server.url}/notes`);
  await page.getByRole("link", { name: /Tides keep/ }).click();
  const note = itemWindow(page);
  for (const [width, height] of [
    [1280, 720],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(note.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
    await expect(note.locator(".window-foot")).toBeInViewport({ ratio: 1 });
    const body = note.locator(".window-body");
    expect(await body.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true);
    await body.evaluate((box) => box.scrollTo(0, box.scrollHeight));
    await expect(note.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    expect(await note.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
    // Every action is one press away.
    for (const button of await note.locator(".window-foot :is(button, a)").all())
      await expect(button).toBeInViewport({ ratio: 1 });
  }
  // At high zoom there is no room for fixed parts, so the whole window scrolls and nothing is cut off.
  await page.setViewportSize({ width: 320, height: 200 });
  const last = note.getByRole("link", { name: "Start an essay from this" });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
});

test("UI-16 the Field Journal can be read entry by entry in the window", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server);
  for (const title of ["Harbor Clock", "Salt Road", "Winter Maps"])
    await send("POST", "/books", { title, author: "A. Vale", status: "reading" });
  await expect.poll(async () => (await send("POST", "/worlds/settle", {})).left, { timeout: 30_000 }).toBe(0);
  await page.goto(`${server.url}/journal`);
  const names = page.locator("main .specimen-card .journal-name");
  await expect(names).toHaveCount(3);
  const [first, second, third] = await names.allTextContents();
  await names.first().getByRole("link").click();
  const shown = itemWindow(page);
  const title = shown.getByRole("heading", { level: 1 });
  await expect(title).toHaveText(first!);
  const [previous, next] = ["Previous discovery", "Next discovery"].map((name) =>
    shown.getByRole("button", { name }),
  );
  await expect(previous!).toHaveAttribute("aria-disabled", "true");
  // The button keeps focus, so a keyboard can press it again.
  await next!.press("Enter");
  await expect(title).toHaveText(second!);
  await expect(next!).toBeFocused();
  await next!.click();
  await expect(title).toHaveText(third!);
  await expect(next!).toHaveAttribute("aria-disabled", "true");
  // Words that were not saved wait with their entry.
  const noticed = shown.getByLabel("What you noticed");
  await noticed.fill("It hums.");
  await previous!.click();
  await expect(title).toHaveText(second!);
  await expect(noticed).toHaveValue("");
  await next!.click();
  await expect(title).toHaveText(third!);
  await expect(noticed).toHaveValue("It hums.");
  await shown.getByRole("button", { name: "Save" }).click();
  await expect(shown.locator(".window-foot").getByText("Saved", { exact: true })).toBeVisible();
  await previous!.click();
  await expect(title).toHaveText(second!);
  // The steps are no history, so one Back closes the window.
  await page.goBack();
  await expect(shown).toHaveCount(0);
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByText("It hums.")).toBeVisible();
  // Looking changes nothing, so the journal is not read again.
  await names.first().getByRole("link").click();
  await expect(title).toHaveText(first!);
  await expect(noticed).toBeVisible();
  const reads: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/journal\?/.test(request.url())) reads.push(request.url());
  });
  await page.keyboard.press("Escape");
  await expect(shown).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(reads).toEqual([]);
});

test("UI-16 discoveries open over the page and an essay keeps its words under a Note", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const note = await send("POST", "/notes", { kind: "thought", text: "Lanterns wait." });
  await page.goto(`${server.url}/notes/${note.id}`);
  await page.getByRole("link", { name: "Start an essay from this" }).click();
  await expect(page).toHaveURL(/\/essays\/[0-9a-f-]{36}$/);
  const text = page.getByRole("textbox", { name: "Essay text", exact: true });
  await text.click();
  await page.keyboard.type("A first line");
  await page
    .getByRole("link", { name: /Lanterns wait/ })
    .first()
    .click();
  const shown = itemWindow(page);
  await expect(shown).toContainText("Lanterns wait.");
  await shown.getByRole("button", { name: "Edit" }).click();
  await shown.getByLabel("Your thought (required)").fill("Lanterns wait longer.");
  await shown.getByRole("button", { name: "Save" }).click();
  await expect(shown.locator(".window-say")).toContainText("Saved.");
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(shown).toHaveCount(0);
  await expect(text).toHaveText("A first line");
  await text.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and more.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(text).toHaveText("A first line and more.");
});

test("UI-15 going to a page from a window and Back keeps the list, its tab and one way out", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const subject = await send("POST", "/subjects", { name: "Harbors" });
  const essay = await send("POST", "/essays", { title: "Low tide" });
  const note = await send("POST", "/notes", { kind: "thought", text: "Ropes remember knots." });
  await send("PATCH", `/subjects/${subject.id}`, { mainEssayId: essay.id });
  await send("POST", `/linked/subject/${subject.id}`, { kind: "note", id: note.id });
  await page.goto(`${server.url}/notes`);
  await page.getByRole("tab", { name: "All subjects" }).click();
  await page.getByRole("link", { name: "Harbors" }).click();
  const shown = itemWindow(page);
  await shown.getByRole("link", { name: "Low tide" }).first().click();
  await expect(page.getByLabel("Essay title")).toHaveValue("Low tide");
  await expect(shown).toHaveCount(0);
  await page.goBack();
  await expect(shown.getByRole("heading", { level: 1, name: "Harbors" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "All subjects" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(new RegExp(`/subjects/${subject.id}$`));
  // One item leads to another and back, and Close goes all the way out.
  await shown.getByRole("link", { name: /Ropes remember/ }).click();
  await expect(shown.getByRole("heading", { level: 1, name: "Thought" })).toBeVisible();
  // The link is gone with its item, so focus goes to the new one.
  await expect(shown.locator(".window-body")).toBeFocused();
  await page.goBack();
  await expect(shown.getByRole("heading", { level: 1, name: "Harbors" })).toBeVisible();
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(shown).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes\?tab=subjects$/);
  await expect(page.getByRole("link", { name: "Harbors" })).toBeVisible();
});

test("UI-15 a change that lands after its window closed still reaches the list", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server);
  await send("POST", "/notes", { kind: "thought", text: "Gulls argue." });
  await page.goto(`${server.url}/notes`);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/notes**", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.fallback();
  });
  await page.route("**/api/notes/*/trash", async (route) => {
    await held;
    await route.fallback();
  });
  const shown = itemWindow(page);
  await page.getByRole("link", { name: /Gulls argue/ }).click();
  await shown.getByRole("button", { name: "Move to Trash" }).click();
  await page.keyboard.press("Escape");
  await expect(shown).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Gulls argue/ })).toBeVisible();
  // Back leaves a new Note while it is being saved. The reply must not open a window over the list.
  await page.getByRole("link", { name: "New Note" }).click();
  await shown.getByLabel("Your thought (required)").fill("Rain first.");
  await shown.getByRole("button", { name: "Save", exact: true }).click();
  await page.goBack();
  await expect(shown).toHaveCount(0);
  release();
  await expect(page.getByRole("link", { name: /Gulls argue/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Rain first/ })).toBeVisible();
  await expect(shown).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes$/);
  // A page for a new Note was left too, so its reply must not take the reader away.
  let answer = () => {};
  const late = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/notes", async (route) => {
    if (route.request().method() === "POST") await late;
    await route.fallback();
  });
  await page.goto(`${server.url}/notes/new`);
  await page.getByLabel("Your thought (required)").fill("Then sun.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(`${server.url}/`);
  const made = page.waitForResponse(
    (one) => one.request().method() === "POST" && one.url().endsWith("/api/notes"),
  );
  answer();
  await made;
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(`${server.url}/`);
});

test("UI-15 every action in the foot works again on a Note that already has what it adds", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const note = await send("POST", "/notes", { kind: "quote", text: "Sails fill twice.", tags: ["sea"] });
  const subject = await send("POST", "/subjects", { name: "Wind" });
  await send("POST", `/linked/note/${note.id}`, { kind: "subject", id: subject.id });
  await page.goto(`${server.url}/notes`);
  await page.getByRole("link", { name: /Sails fill/ }).click();
  const shown = itemWindow(page);
  const foot = shown.locator(".window-foot");
  const picker = page.getByRole("dialog", { name: "Link writing" });
  for (let press = 0; press < 2; press++) {
    await foot.getByRole("button", { name: "Link writing" }).click();
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(foot.getByRole("button", { name: "Link writing" })).toBeFocused();
  }
  const claim = shown.getByLabel("The claim (required)");
  await foot.getByRole("button", { name: "Write a reflection" }).click();
  await expect(claim).toBeFocused();
  await foot.getByRole("button", { name: /Reflect/ }).click();
  await expect(claim).toBeFocused();
  await foot.getByRole("button", { name: "Add a tag" }).click();
  await expect(shown.getByRole("combobox", { name: "Add a tag" })).toBeFocused();
  // A save that fails says so where the reader is looking.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route("**/api/notes/*", (route) =>
    route.request().method() === "PUT" || route.request().method() === "PATCH"
      ? route.abort()
      : route.fallback(),
  );
  await foot.getByRole("button", { name: "Edit" }).click();
  await shown.getByLabel("Exact words (required)").fill("Sails fill once.");
  await foot.getByRole("button", { name: "Save" }).click();
  await expect(shown.locator(".message[role=alert]")).toBeInViewport({ ratio: 1 });
});

test("UI-15 a window from a page with a tab in its address opens once and then rests", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const book = await send("POST", "/books", { title: "Harbor Clock", author: "A. Vale" });
  await page.goto(`${server.url}/library/${book.id}`);
  await page.getByRole("tab", { name: "Your reading" }).click();
  await expect(page).toHaveURL(/\?tab=reading$/);
  let loads = 0;
  let requests = 0;
  page.on("load", () => loads++);
  let opened = 0;
  page.on("request", (request) => {
    const isPrefetch = "next-router-prefetch" in request.headers();
    if (/\/notes\/new\?.*_rsc=/.test(request.url()) && !isPrefetch) opened++;
  });
  await page.getByRole("link", { name: "Save a Quote" }).first().click();
  const shown = itemWindow(page);
  await expect(shown.getByRole("heading", { level: 1, name: "New Note" })).toBeVisible();
  await page.waitForTimeout(500);
  page.on("request", (request) => request.url().includes("_rsc=") && requests++);
  await page.waitForTimeout(1500);
  expect({ loads, opened, isQuiet: requests < 5 }).toEqual({ loads: 0, opened: 1, isQuiet: true });
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("tab", { name: "Your reading" })).toHaveAttribute("aria-selected", "true");
});

test("UI-15 Close leaves a second new Note that Alt+N opened", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const book = await send("POST", "/books", { title: "Harbor Clock", author: "A. Vale" });
  await page.goto(`${server.url}/library/${book.id}`);
  const shown = itemWindow(page);
  // The same address with another query is one more step.
  await page.getByRole("link", { name: "Save a Quote" }).first().click();
  await shown.getByRole("radio", { name: "Quote" }).focus();
  await page.keyboard.press("Alt+n");
  await expect(page).toHaveURL(/\/notes\/new$/);
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(shown).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/library/${book.id}`));
  await page.getByRole("link", { name: "Add a Note" }).first().click();
  await expect(shown.getByRole("heading", { level: 1, name: "New Note" })).toBeVisible();
});

test("UI-15 a subject that is deleted after its window closed leaves the page alone", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  await send("POST", "/subjects", { name: "Bells" });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/subjects/*", async (route) => {
    if (route.request().method() === "DELETE") await held;
    await route.fallback();
  });
  await page.goto(`${server.url}/library`);
  await page.goto(`${server.url}/notes?tab=subjects`);
  await page.getByRole("link", { name: "Bells" }).first().click();
  const shown = itemWindow(page);
  await shown.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog", { name: /Delete/ })
    .getByRole("button", { name: /Delete/ })
    .click();
  await page.goBack();
  await expect(shown).toHaveCount(0);
  const deleted = page.waitForResponse((reply) => reply.request().method() === "DELETE");
  release();
  await deleted;
  await expect(page.getByRole("link", { name: "Bells" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes\?tab=subjects$/);
});

test("UI-15 Forward opens the window over the tab the page has now", async ({
  server,
  page,
  browserName,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  await send("POST", "/subjects", { name: "Bells" });
  await page.goto(`${server.url}/notes?tab=subjects`);
  await page.getByRole("link", { name: "Bells" }).first().click();
  const shown = itemWindow(page);
  await expect(shown).toHaveCount(1);
  await page.goBack();
  await expect(shown).toHaveCount(0);
  // On a slow computer Forward comes before the router has said that the tab changed.
  const session = browserName === "chromium" ? await page.context().newCDPSession(page) : null;
  await session?.send("Emulation.setCPUThrottlingRate", { rate: 20 });
  await page.getByRole("tab", { name: "All quotes" }).click();
  await page.goForward();
  await session?.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await expect(shown).toHaveCount(1);
  await expect(page.locator("main").getByRole("tab", { name: "All quotes" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("UI-15 the form for a subject is ready again after its window, and a late reply opens nothing", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/notes?tab=subjects");
  const shown = itemWindow(page);
  const add = async (name: string) => {
    await page.getByLabel("New subject").fill(name);
    await page.getByRole("button", { name: "Add subject" }).click();
  };
  for (const name of ["Bells", "Tides"]) {
    await add(name);
    await expect(shown.getByRole("heading", { level: 1, name })).toBeVisible();
    await shown.getByRole("button", { name: "Close" }).click();
    await expect(page.locator("main").getByRole("link", { name })).toBeVisible();
  }
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/subjects", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.fallback();
  });
  await add("Fog");
  await page.locator("main").getByRole("link", { name: "Bells" }).click();
  await expect(shown.getByRole("heading", { level: 1, name: "Bells" })).toBeVisible();
  const made = page.waitForResponse((reply) => reply.request().method() === "POST");
  release();
  await made;
  await page.waitForTimeout(300);
  await expect(shown.getByRole("heading", { level: 1, name: "Bells" })).toBeVisible();
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("main").getByRole("link", { name: "Fog" })).toBeVisible();
});

test("UI-15 each form in a window keeps its words and says so once", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const note = await send("POST", "/notes", { kind: "quote", text: "Clocks drift slowly." });
  await send("POST", `/notes/${note.id}/highlights`, {
    revision: note.revision,
    start: 0,
    end: 6,
    comment: "",
  });
  await page.goto(`${server.url}/notes`);
  const shown = itemWindow(page);
  const foot = shown.locator(".window-foot");
  await page.getByRole("link", { name: /Clocks drift/ }).click();
  // Nothing is linked yet, so the section comes with the question. Focus still returns to the button.
  await foot.getByRole("button", { name: "Link writing" }).press("Enter");
  await expect(page.getByRole("dialog", { name: "Link writing" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(foot.getByRole("button", { name: "Link writing" })).toBeFocused();
  // Two quick presses save once.
  let saves = 0;
  page.on("request", (request) => {
    if (request.method() === "PATCH") saves++;
  });
  const thoughts = shown.getByLabel("Your thoughts about it");
  await thoughts.fill("Mine.");
  // These words have no form of their own, and the window still asks before it closes over them.
  await page.keyboard.press("Escape");
  await page
    .getByRole("dialog", { name: /Are you sure/ })
    .getByRole("button", { name: "Keep editing" })
    .click();
  await expect(thoughts).toHaveValue("Mine.");
  await shown.getByRole("button", { name: "Save thoughts" }).dblclick();
  await expect(shown.getByRole("button", { name: "Save thoughts" })).toHaveCount(0);
  await expect(shown.locator(".window-say [role=alert]")).toHaveCount(0);
  expect(saves).toBe(1);
  // Words typed while a save runs are not part of it, so they stay and can be saved.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/highlights/*", async (route) => {
    if (route.request().method() === "PATCH") await held;
    await route.fallback();
  });
  await thoughts.fill("Mine, and");
  await shown.getByRole("button", { name: "Save thoughts" }).click();
  await thoughts.press("End");
  await thoughts.pressSequentially(" more.");
  const reply = page.waitForResponse((one) => one.request().method() === "PATCH");
  release();
  await reply;
  await expect(shown.getByRole("button", { name: "Save thoughts" })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(thoughts).toHaveValue("Mine, and more.");
  // Words of a highlight that was removed are gone, so the tab does not warn about them.
  await shown.getByRole("button", { name: /Remove highlight/ }).click();
  await expect(thoughts).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(shown).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes$/);
  const warnings: string[] = [];
  page.on("dialog", (dialog) => {
    warnings.push(dialog.type());
    void dialog.accept();
  });
  await page.reload();
  expect(warnings).toEqual([]);
});

test("UI-15 keys and closing do not answer for a form that is asking or saving", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server);
  await send("POST", "/subjects", { name: "Bells" });
  await page.goto(`${server.url}/notes?tab=subjects`);
  const shown = itemWindow(page);
  let made = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/notes")) made++;
  });
  await page.getByRole("link", { name: "New Note" }).click();
  await shown.getByLabel("Your thought (required)").fill("Half an idea");
  await shown.getByRole("button", { name: "Cancel" }).click();
  const discard = page.getByRole("dialog", { name: "Discard what you typed?" });
  await expect(discard).toBeVisible();
  // Only the event, because Firefox also presses the focused button with these keys.
  await discard
    .getByRole("button", { name: "Discard" })
    .dispatchEvent("keydown", { key: "Enter", ctrlKey: true });
  await discard.getByRole("button", { name: "Discard" }).click();
  await expect(shown).toHaveCount(0);
  expect(made).toBe(0);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/subjects/*", async (route) => {
    if (route.request().method() === "PATCH") await held;
    await route.fallback();
  });
  await page.getByRole("link", { name: "Bells" }).first().click();
  await shown.getByRole("button", { name: "Rename" }).click();
  await shown.getByRole("textbox", { name: "Name" }).fill("Tides");
  await page.keyboard.press("Enter");
  // The new name is on its way. The form takes no more, because it would drop what came after.
  await page.keyboard.type(" x");
  await expect(shown.getByRole("textbox", { name: "Name" })).toHaveValue("Tides");
  // Nothing says that it will be lost either.
  await page.keyboard.press("Escape");
  await expect(shown).toHaveCount(1);
  await expect(page.getByRole("dialog", { name: /Are you sure/ })).toHaveCount(0);
  release();
  await expect(shown.getByRole("heading", { level: 1, name: "Tides" })).toBeVisible();
  // Reflect pressed again during a save leaves a form that still takes words.
  let accept = () => {};
  const waiting = new Promise<void>((resolve) => (accept = resolve));
  await page.route("**/api/reflections", async (route) => {
    if (route.request().method() === "POST") await waiting;
    await route.fallback();
  });
  const reflect = shown.locator(".window-foot").getByRole("button", { name: /^Reflect/ });
  await reflect.click();
  await shown.getByLabel("The claim (required)").fill("Tides wait.");
  await shown.getByLabel("What you think (required)").fill("They do not.");
  await shown.getByRole("button", { name: "Save reflection" }).click();
  await reflect.click();
  accept();
  await expect(shown.getByText("Reflection saved with today’s date.")).toBeVisible();
  await expect(shown.getByRole("button", { name: "Save reflection" })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  const claim = shown.getByLabel("The claim (required)");
  await claim.fill("Another.");
  await expect(claim).toHaveValue("Another.");
});

test("UI-15 a Note changed elsewhere is not replaced in silence from its window", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const note = await send("POST", "/notes", { kind: "thought", text: "Clocks drift." });
  await page.goto(`${server.url}/notes`);
  await page.getByRole("link", { name: /Clocks drift/ }).click();
  const shown = itemWindow(page);
  await shown.getByRole("button", { name: "Edit", exact: true }).click();
  const thought = shown.getByLabel("Your thought (required)");
  await thought.fill("Mine");
  await send("PATCH", `/notes/${note.id}`, { baseRevision: note.revision, text: "From another tab." });
  await shown.getByRole("button", { name: "Save", exact: true }).click();
  await shown.getByRole("button", { name: "Load the newer version" }).click();
  // The words stay, and the warning outlasts the next key.
  const warning = shown.getByText("was also changed elsewhere", { exact: false });
  await expect(warning).toBeVisible();
  await thought.press("End");
  await thought.pressSequentially("!");
  await expect(thought).toHaveValue("Mine!");
  await expect(warning).toBeVisible();
  await shown.getByRole("button", { name: "Save", exact: true }).click();
  await expect(shown.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await expect(shown).toContainText("Mine!");
});

test("UI-15 an item reached again through another offers no second way out", async ({ server, page }) => {
  await openReady(server, page);
  const send = await sender(page, server);
  const note = await send("POST", "/notes", { kind: "thought", text: "Clocks drift." });
  const subject = await send("POST", "/subjects", { name: "Bells" });
  await send("POST", `/linked/note/${note.id}`, { kind: "subject", id: subject.id });
  await page.goto(`${server.url}/notes`);
  const shown = itemWindow(page);
  await page.getByRole("link", { name: /Clocks drift/ }).click();
  await shown.getByRole("link", { name: "Bells" }).click();
  await expect(shown.getByRole("link", { name: "Back to the Note" })).toBeVisible();
  await shown.getByRole("link", { name: /Clocks drift/ }).click();
  await expect(shown.getByRole("heading", { level: 1, name: "Thought" })).toBeVisible();
  await expect(shown.getByRole("link", { name: "Back to Notes" })).toHaveCount(0);
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(shown).toHaveCount(0);
  await expect(page).toHaveURL(/\/notes$/);
});

test("UI-16 what Reveal all found is in the Field Journal under it", async ({ server, page }) => {
  await openReady(server, page, "/library/import");
  await page.getByLabel("Exported file (CSV)").setInputFiles({
    name: "goodreads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Book Id,Title,Author,My Rating,Date Read,Exclusive Shelf,Read Count\n" +
        "101,The Harbor Clock,R. Moss,4,2025/02/03,read,1",
    ),
  });
  await page.getByLabel("When you exported it").fill("2026-05-01");
  await page.getByRole("button", { name: "Preview the import" }).click();
  await page.getByRole("button", { name: "Import 1 book", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your books are in the library" })).toBeVisible();
  await page.goto(`${server.url}/journal`);
  await page.getByRole("link", { name: "New discoveries from your import" }).click();
  const shown = itemWindow(page);
  // The reader closes the window before the answer comes.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/discoveries/reveal", async (route) => {
    await held;
    await route.fallback();
  });
  await shown.getByRole("button", { name: "Reveal all" }).click();
  await page.keyboard.press("Escape");
  await expect(shown).toHaveCount(0);
  release();
  await expect(page.locator("main .specimen-card .journal-name").first()).toBeVisible();
});
