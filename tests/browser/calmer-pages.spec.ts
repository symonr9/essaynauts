import type { Page } from "@playwright/test";
import type { Book } from "../../src/features/library/shared/library";
import type { Note } from "../../src/features/notes/shared/notes";
import { expect, openReady, test } from "./support/app";

/** Call the local API as the open tab would. */
async function call<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const { origin } = new URL(page.url());
  const reply = await page.request.fetch(`${origin}/api${path}`, {
    method,
    data,
    headers: { origin, "x-essaynauts-key": key },
  });
  expect(reply.status(), `${method} ${path}`).toBe(200);
  return (await reply.json()) as T;
}
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("UI-12 a phone has its places along the foot, and nothing hides under them", async ({
  page,
  server,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openReady(server, page);
  for (let index = 1; index <= 8; index += 1)
    await call(page, "POST", "/notes", { kind: "thought", text: `Thought ${index}` });
  await page.goto(`${server.url}/notes`);
  const nav = page.getByRole("navigation", { name: "Main" });
  const bar = (await nav.boundingBox())!;
  expect(Math.round(bar.y + bar.height)).toBe(640);
  expect(bar.height).toBeLessThan(640 * 0.12);
  await expect(nav.getByRole("link", { name: "Notes" })).toHaveAttribute("aria-current", "page");
  // Its short label leaves the full name to a screen reader.
  await expect(nav.getByRole("link", { name: "Field Journal" })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Focus that moves down the page stays above the bar.
  const last = page.getByRole("list", { name: "Notes" }).getByRole("link").last();
  await last.focus();
  const card = page.locator(".words-card").last();
  await expect
    .poll(async () => {
      const box = (await card.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(bar.y + 1);

  // A low window, such as one at a high zoom, gives the page all of its height.
  await page.setViewportSize({ width: 320, height: 400 });
  await expect(nav).toHaveCSS("position", "static");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("UI-13 the whole card opens a Note, and its menu and links stay their own", async ({ page, server }) => {
  await openReady(server, page);
  const { id } = await call<Book>(page, "POST", "/books", { title: "Harbor Lights", author: "A. Vale" });
  const text = "Fog is a kind of patience.";
  await call(page, "POST", "/notes", { kind: "thought", text, books: [id], tags: ["weather"] });
  const [note] = (await call<{ notes: Note[] }>(page, "GET", "/notes")).notes;
  await page.goto(`${server.url}/notes`);
  const card = page.locator(".words-card");
  await expect(card).toContainText("About Harbor Lights");
  await expect(card.getByRole("listitem")).toHaveText(["weather"]);
  await expect(card.getByRole("link")).toHaveCount(1);
  // The words of its kind stay on one line at any width.
  await page.setViewportSize({ width: 320, height: 640 });
  expect((await card.locator(".words-kind").boundingBox())!.height).toBeLessThan(40);

  await card.getByRole("button").click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/notes$/);
  const box = (await card.boundingBox())!;
  await page.mouse.click(box.x + box.width - 8, box.y + box.height - 8);
  await expect(page).toHaveURL(new RegExp(`/notes/${note!.id}$`));
});

test("LIB-34 a Quote picks its book, suggests a tag and saves from the keyboard", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  await call(page, "POST", "/books", { title: "Harbor Lights", author: "A. Vale", status: "reading" });
  await call(page, "POST", "/books", { title: "Not begun", status: "unread" });
  await call(page, "POST", "/notes", { kind: "thought", text: "Before", tags: ["Attention"] });
  await page.goto(`${server.url}/library`);

  // A letter typed with Alt stays a letter in a text field.
  await page.getByLabel("Search by title, creator, series or ISBN").press("Alt+n");
  await expect(page).toHaveURL(/\/library$/);
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("Alt+n");
  await expect(page).toHaveURL(/\/notes\/new$/);

  await page.getByRole("radio", { name: "Quote" }).check();
  await page.getByLabel("Exact words (required)").fill("The lamp does not argue with the fog.");
  const now = page.getByRole("group", { name: "In progress now" });
  await expect(now.getByRole("button")).toHaveText(["Harbor Lights"]);
  await now.getByRole("button", { name: "Harbor Lights" }).click();
  await expect(now).toBeHidden();
  await expect(page.getByRole("button", { name: "Change source" })).toBeFocused();

  // The tag that is already in use is offered, and one still in the box is saved too.
  const tag = page.getByRole("combobox", { name: /tag/i });
  await tag.fill("atten");
  await expect(page.locator("datalist option")).toHaveCount(1);
  await tag.fill("attention, fog");
  await tag.press("Control+Enter");
  await expect(page).toHaveURL(/\/notes\/(?!new)[^/]+$/);
  await expect(page.locator("main")).toContainText("Harbor Lights");
  const { notes } = await call<{ notes: Note[] }>(page, "GET", "/notes");
  const saved = notes.filter(({ kind }) => kind === "quote");
  expect(saved).toHaveLength(1);
  expect(saved[0]!.tags.map(({ name }) => name).sort()).toEqual(["Attention", "fog"]);
});

test("LIB-35 adding a work shows every detail, and a correction opens the section that holds it", async ({
  page,
  server,
}) => {
  await openReady(server, page, "/library");
  await page.getByRole("button", { name: "Add to library" }).click();
  const form = page.getByRole("dialog", { name: "Add to library" });
  await expect(form.getByLabel("Title (required)")).toBeVisible();
  await expect(form.getByRole("radio", { name: "Finished" })).toBeAttached();
  const year = form.getByRole("group", { name: "Finished on", exact: true }).getByLabel("Year");
  await expect(year).toBeVisible();
  await form.getByLabel("Title (required)").fill("Harbor Lights");
  await year.fill("20");
  await form.getByText("More details").click();
  await expect(year).toBeHidden();
  await form.getByRole("button", { name: "Add book", exact: true }).click();
  await expect(year).toBeVisible();
  await expect(form).toBeVisible();
});

test("LIB-36 a Note offers what it lacks in one row, and shows only what it has", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  await call(page, "POST", "/notes", { kind: "quote", text: "The lamp does not argue with the fog." });
  const [note] = (await call<{ notes: Note[] }>(page, "GET", "/notes")).notes;
  await page.goto(`${server.url}/notes/${note!.id}`);
  const row = page.getByRole("group", { name: "Add to this Note" });
  await expect(row.getByRole("button")).toHaveText([
    "Highlight words",
    "Add a tag",
    "Link writing",
    "Write a reflection",
    "Challenge my thinking",
  ]);
  for (const name of ["Highlights", "Tags", "Linked writing", "Reflections"])
    await expect(page.getByRole("heading", { name })).toHaveCount(0);

  await row.getByRole("button", { name: "Add a tag" }).click();
  await expect(page.getByLabel("Add a tag")).toBeFocused();
  await page.getByLabel("Add a tag").fill("weather, sea");
  await page.getByLabel("Add a tag").press("Enter");
  await expect(page.getByRole("button", { name: /^Remove tag/ })).toHaveCount(2);
  // Removing the last one keeps the box and the reader's place in it.
  await page.getByRole("button", { name: "Remove tag weather" }).click();
  await page.getByRole("button", { name: "Remove tag sea" }).click();
  await expect(page.getByRole("button", { name: /^Remove tag/ })).toHaveCount(0);
  await expect(page.getByLabel("Add a tag")).toBeFocused();
  await page.getByLabel("Add a tag").fill("weather");
  await page.getByLabel("Add a tag").press("Enter");
  await expect(page.getByRole("button", { name: "Remove tag weather" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Add a tag" })).toHaveCount(0);

  await row.getByRole("button", { name: "Link writing" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Linked writing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Link writing" })).toBeFocused();

  await row.getByRole("button", { name: "Challenge my thinking" }).click();
  await expect(page.locator("[data-question]")).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tags" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Linked writing" })).toHaveCount(0);
});

test("UI-14 Home sets what is being read beside the newest Notes", async ({ page, server }) => {
  await openReady(server, page);
  await call(page, "POST", "/books", { title: "Harbor Lights", status: "reading" });
  await call(page, "POST", "/notes", { kind: "thought", text: "Oldest" });
  for (const text of ["Second", "Third", "Fourth"])
    await call(page, "POST", "/notes", { kind: "thought", text });
  await call(page, "POST", "/notes", { kind: "quote", text: "The lamp does not argue with the fog." });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  const reading = page.getByRole("region", { name: "Reading now" });
  const notes = page.getByRole("region", { name: "Recent Notes" });
  await expect(notes.getByRole("listitem")).toHaveText([
    "Quote: The lamp does not argue with the fog.",
    "Thought: Fourth",
    "Thought: Third",
    "Thought: Second",
  ]);
  const [left, right] = [(await reading.boundingBox())!, (await notes.boundingBox())!];
  expect(left.width).toBeCloseTo(right.width, 0);
  expect(left.y).toBeCloseTo(right.y, 0);
  expect(right.x).toBeGreaterThan(left.x + left.width);
  await notes.getByRole("link", { name: /The lamp/ }).click();
  await expect(page).toHaveURL(/\/notes\/[0-9a-f-]+$/);
});

test("LIB-07 and UI-13 a Library card keeps its menu in its corner and opens from its picture, its words and its foot in every view", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  const { id } = await call<Book>(page, "POST", "/books", { title: "Harbor Lights", author: "A. Vale" });
  await page.goto(`${server.url}/library`);
  const card = page.locator(".work");
  const outer = (await card.boundingBox())!;
  const menu = (await card.locator(".card-menu").boundingBox())!;
  expect(menu.y - outer.y).toBeLessThan(12);
  expect(outer.x + outer.width - menu.x - menu.width).toBeLessThan(12);
  for (const view of ["Compact grid", "Relaxed cards", "List"]) {
    await page.getByRole("button", { name: view }).click();
    await expect(card.locator("canvas").first()).toBeVisible();
    // What a press would reach at the middle of every picture and line of words, the menu aside.
    const missed = await card.evaluate((root) =>
      [...root.querySelectorAll(".cover, canvas, h2, p, .work-status > *")]
        .map((part) => ({ part, box: part.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 1)
        .filter(({ box }) => {
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return !hit?.closest(".card-link");
        })
        .map(({ part }) => part.className || part.tagName),
    );
    expect(missed, view).toEqual([]);
  }
  await card.locator("canvas").first().click({ force: true });
  await expect(page).toHaveURL(new RegExp(`/library/${id}$`));
});

test("LIB-36 a folded section opens for a question about a highlight", async ({ page, server }) => {
  await openReady(server, page);
  await call(page, "POST", "/notes", { kind: "quote", text: "The lamp does not argue with the fog." });
  const [note] = (await call<{ notes: Note[] }>(page, "GET", "/notes")).notes;
  await call(page, "POST", `/notes/${note!.id}/highlights`, { start: 4, end: 8, revision: 1 });
  await call(page, "POST", "/reflections", {
    id: "11111111-1111-4111-8111-111111111111",
    claim: "A claim",
    question: "",
    text: "An answer",
    decision: null,
    from: { kind: "note", id: note!.id },
    evidence: [],
  });
  await page.goto(`${server.url}/notes/${note!.id}`);
  await page.getByRole("heading", { name: "Reflections" }).click();
  await expect(page.getByText("An answer")).toBeHidden();
  await page.getByRole("button", { name: "Challenge my thinking about: lamp" }).click();
  await expect(page.locator("[data-question]")).toBeFocused();
});

test("LIB-34 Alt+N leaves nothing of the Note before it", async ({ page, server }) => {
  await openReady(server, page);
  const { id } = await call<Book>(page, "POST", "/books", { title: "Harbor Lights" });
  await page.goto(`${server.url}/notes/new?kind=quote&book=${id}`);
  await page.getByLabel("Exact words (required)").fill("The lamp does not argue with the fog.");
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  // A choice types nothing, so the key works there.
  await page.getByRole("radio", { name: "Quote" }).focus();
  await page.keyboard.press("Alt+n");
  await expect(page).toHaveURL(/\/notes\/new$/);
  await expect(page.getByRole("radio", { name: "Thought" })).toBeChecked();
  await expect(page.getByText("Saved.")).toHaveCount(0);
});

test("UI-12 a failed save shows above the bar at the foot of a narrow window", async ({ page, server }) => {
  await openReady(server, page);
  await page.setViewportSize({ width: 375, height: 700 });
  const { id } = await call<{ id: string }>(page, "POST", "/essays", { title: "Tide" });
  await page.goto(`${server.url}/essays/${id}`);
  const text = page.getByRole("textbox", { name: "Essay text" });
  await text.fill(Array.from({ length: 40 }, (_, line) => `Line ${line}`).join("\n"));
  await page.route("**/api/essays/*", (route) =>
    route.request().method() === "GET" ? route.fallback() : route.abort(),
  );
  await text.press("End");
  await text.pressSequentially(" more");
  const problem = page.locator(".save-problem");
  await expect(problem).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, 300));
  const bar = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!;
  const box = (await problem.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
});

test("LIB-36 a slow reply about tags keeps a later change, and focus waits while a section loads", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  await call(page, "POST", "/notes", { kind: "thought", text: "Fog keeps its own hours.", tags: ["sea"] });
  const [note] = (await call<{ notes: Note[] }>(page, "GET", "/notes")).notes;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  for (const path of ["**/api/tagged/**", "**/api/reflections?**"])
    await page.route(path, async (route) => {
      await held;
      await route.continue();
    });
  await page.goto(`${server.url}/notes/${note!.id}`);
  const row = page.getByRole("group", { name: "Add to this Note" });
  await row.getByRole("button", { name: "Write a reflection" }).click();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
  await page.getByLabel("Add a tag").fill("fog");
  await page.getByLabel("Add a tag").press("Enter");
  await page.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();
  const answered = page.waitForResponse("**/api/tagged/**");
  release();
  await answered;
  await expect(page.getByRole("listitem").filter({ hasText: "fog" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
});

test("UI-13 a world without residents leaves no gap beside one that has some", async ({ page, server }) => {
  await openReady(server, page);
  await call(page, "POST", "/books", { title: "Low Tide", author: "A. Vale" });
  await call(page, "POST", "/books", { title: "Harbor Lights", author: "A. Vale", status: "finished" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${server.url}/library`);
  await page.getByRole("button", { name: "Relaxed cards" }).click();
  await expect(page.locator(".resident-pictures canvas").first()).toBeVisible();
  const cards = await page.locator(".work").evaluateAll((all) =>
    all.map((card) => {
      const [box, row] = [
        card.getBoundingClientRect(),
        card.querySelector(".resident-row")!.getBoundingClientRect(),
      ];
      const words = card.querySelector(".work-surface p")!.getBoundingClientRect();
      return { top: box.top, below: box.bottom - row.bottom, between: row.top - words.bottom };
    }),
  );
  expect(cards).toHaveLength(2);
  expect(cards[0]!.top).toBe(cards[1]!.top);
  for (const { below, between } of cards) {
    expect(below).toBeLessThanOrEqual(16);
    // At most one more line of words beside it.
    expect(between).toBeLessThanOrEqual(28);
  }
});
