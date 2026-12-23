import fs from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";
import { essayOption, openLinkedWriting, writeIn } from "./support/essay";

const body = (page: Page) => page.getByRole("textbox", { name: "Essay text", exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
const sidebar = (page: Page) => page.getByRole("complementary", { name: "Writing sidebar" });
const toggle = (page: Page) => page.getByRole("button", { name: /^(Hide|Show) sidebar$/ });
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Formatting" });
const toEnd = (page: Page) => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

/** About 3,000 words in short paragraphs. */
const LONG = Array.from({ length: 300 }, (_, at) => `Paragraph ${at} ${"word ".repeat(9).trim()}`).join(
  "\n\n",
);

/** Open a new essay that is long enough to scroll, back in the visual editor. */
async function longEssay(page: Page, title = "A long essay") {
  await page.getByLabel("Essay title").fill(title);
  await writeIn(page, "Markdown");
  await page.getByLabel("Essay text in Markdown").fill(LONG);
  await saved(page);
  await writeIn(page, "Visual");
  await expect(body(page)).toContainText("Paragraph 299");
  await saved(page);
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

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

test("ED-09: the header and toolbar stay in view, and one button in one place hides and shows the sidebar", async ({
  server,
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await openReady(server, page, "/essays/new");
  await longEssay(page);
  await expect(toggle(page)).toHaveCount(1);
  await expect(toggle(page)).toHaveAccessibleName("Hide sidebar");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  // The header button is the only way to close the sidebar.
  await expect(sidebar(page).getByRole("button", { name: /close|hide/i })).toHaveCount(0);

  await toEnd(page);
  const shown = await box(toggle(page));
  for (const control of [
    page.getByLabel("Essay title"),
    page.getByText("Saved", { exact: true }),
    page.getByRole("button", { name: "Challenge my thinking", exact: true }),
    page.getByRole("button", { name: "Focus", exact: true }),
    page.getByRole("button", { name: "Essay options" }),
    toggle(page),
    toolbar(page),
  ]) {
    await expect(control).toBeInViewport();
  }
  expect((await box(page.getByLabel("Essay title"))).y).toBeLessThan(40);
  // The toolbar sits directly under the header.
  const header = await box(page.getByLabel("Essay title"));
  expect((await box(toolbar(page))).y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  // The sidebar's corner is where the toggle is.
  const side = await box(sidebar(page));
  expect(shown.x + shown.width).toBeGreaterThan(side.x);

  await toggle(page).click();
  await expect(sidebar(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveCount(1);
  await expect(toggle(page)).toHaveAccessibleName("Show sidebar");
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(toggle(page)).toBeFocused();
  await expect(toggle(page)).toBeInViewport();
  const hidden = await box(toggle(page));
  expect(Math.abs(hidden.x - shown.x)).toBeLessThan(2);
  expect(Math.abs(hidden.y - shown.y)).toBeLessThan(2);

  // Without the sidebar the text takes the whole width.
  const paper = await box(page.locator(".essay-paper"));
  const layout = await box(page.locator(".essay-layout"));
  const left = paper.x - layout.x;
  const right = layout.x + layout.width - (paper.x + paper.width);
  expect(Math.abs(left - right)).toBeLessThan(4);
  expect(paper.width).toBeCloseTo(layout.width, 0);

  await page.keyboard.press("Enter");
  await expect(sidebar(page)).toBeVisible();
  await expect(toggle(page)).toHaveAccessibleName("Hide sidebar");
  expect(Math.abs((await box(toggle(page))).x - shown.x)).toBeLessThan(2);
});

test("ED-09: the options menu downloads and copies, and a read-only tab says why it cannot edit", async ({
  server,
  page,
  context,
  browserName,
}) => {
  // Only Chromium knows these names. In WebKit, asking once stops every later tab from opening.
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("Options");
  await body(page).click();
  await page.keyboard.type("The gate stays open.");
  await saved(page);

  await page.getByRole("button", { name: "Essay options" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Download Markdown",
    "Download for Word",
    "Download to print",
    "Copy text",
    "Save as outline",
    "Properties",
    "Archive",
    "Delete",
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Essay options" })).toBeFocused();

  const [file] = await Promise.all([page.waitForEvent("download"), essayOption(page, "Download Markdown")]);
  expect(fs.readFileSync(await file.path(), "utf8")).toContain("The gate stays open.");

  await essayOption(page, "Copy text");
  await expect(page.getByText(/^(Copied as Markdown|The browser did not allow copying)/)).toBeVisible();

  await writeIn(page, "Markdown");
  await expect(page.getByLabel("Essay text in Markdown")).toHaveValue(/The gate stays open\./);
  await writeIn(page, "Preview");
  await expect(page.getByRole("textbox", { name: "Preview" })).toContainText("The gate stays open.");
  await expect(page.getByLabel("Essay text in Markdown")).toBeHidden();
  await writeIn(page, "Markdown");
  await saved(page);

  await essayOption(page, "Properties");
  await expect(sidebar(page).getByRole("tab", { name: "Properties" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // Another tab may read and download, but not switch the view of text it cannot save.
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.locator("p", { hasText: "Another tab is writing" })).toBeVisible();
  const unavailable = second.getByRole("group", { name: "View" }).getByRole("button", { name: "Visual" });
  await expect(unavailable).toHaveAttribute("aria-disabled", "true");
  await expect(unavailable).toHaveAccessibleDescription(/Another tab is writing/);
  // It stays in view and still does nothing when chosen.
  await unavailable.click({ force: true });
  await expect(second.getByLabel("Essay text in Markdown")).toBeVisible();
  const [copy] = await Promise.all([
    second.waitForEvent("download"),
    essayOption(second, "Download Markdown"),
  ]);
  expect(fs.readFileSync(await copy.path(), "utf8")).toContain("The gate stays open.");
});

test("ED-09: focus keeps the title, save status and toolbar, and a short window lets both bars scroll away", async ({
  server,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openReady(server, page, "/essays/new");
  await longEssay(page, "A very long title that keeps going well past the width of the header ".repeat(3));
  // A long title stays whole and editable while it is cut short on screen.
  await expect(page.getByLabel("Essay title")).toHaveValue(/keeps going/);
  expect(
    await page.getByLabel("Essay title").evaluate((input) => input.scrollWidth > input.clientWidth),
  ).toBe(true);
  await expect(toggle(page)).toBeInViewport();

  await page.getByRole("button", { name: "Focus", exact: true }).click();
  await expect(page.getByRole("button", { name: "Leave focus" })).toBeVisible();
  for (const gone of [
    page.getByRole("button", { name: "Challenge my thinking", exact: true }),
    page.getByRole("button", { name: "Essay options" }),
  ]) {
    await expect(gone).toHaveCount(0);
  }
  await expect(sidebar(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveAccessibleName("Show sidebar");
  await toEnd(page);
  await expect(page.getByLabel("Essay title")).toBeInViewport();
  await expect(page.getByText("Saved", { exact: true })).toBeInViewport();
  await expect(toolbar(page)).toBeInViewport();
  // The first Escape closes a keyboard tooltip and stays in focus. The next one leaves.
  const leave = page.getByRole("button", { name: "Leave focus" });
  await page.getByLabel("Essay title").focus();
  while (!(await leave.evaluate((element) => element === document.activeElement)))
    await page.keyboard.press("Tab");
  await expect(page.locator(".tooltip")).toHaveText("Leave focus");
  await page.keyboard.press("Escape");
  await expect(page.locator(".tooltip")).toBeHidden();
  await expect(leave).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toggle(page)).toHaveAccessibleName("Hide sidebar");

  await page.setViewportSize({ width: 1280, height: 480 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await toEnd(page);
  await expect(page.getByLabel("Essay title")).not.toBeInViewport();
  await expect(toolbar(page)).not.toBeInViewport();
});

test("ED-09: the header shows the essay's books and Fauna and opens Properties", async ({ server, page }) => {
  await openReady(server, page, "/");
  const book = await call<{ id: string }>(page, "POST", "/books", {
    title: "The Slow Harbor",
    author: "A. Vale",
  });
  await page.goto(`${server.url}/essays/new?book=${book.id}`);
  await page.waitForURL(/essays\/(?!new)/);
  const pill = page.getByRole("button", { name: /^Open Properties\. Books: The Slow Harbor/ });
  await expect(pill).toBeVisible();
  await expect(pill).toHaveAttribute("data-tip", /The Slow Harbor/);
  await expect(pill).toHaveAccessibleName(/Fauna/);
  await toggle(page).click();
  await expect(sidebar(page)).toHaveCount(0);
  await pill.click();
  await expect(sidebar(page).getByRole("tab", { name: "Properties" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(sidebar(page).getByRole("link", { name: "The Slow Harbor, A. Vale" })).toBeVisible();

  // An essay without books has no pill.
  await page.goto(`${server.url}/essays/new`);
  await page.waitForURL(/essays\/(?!new)/);
  await expect(page.getByLabel("Essay title")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Open Properties/ })).toHaveCount(0);
});

test("SIDE-05: the sidebar stays beside the text, scrolls on its own and holds books and linked writing", async ({
  server,
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await openReady(server, page, "/");
  const first = await call<{ id: string }>(page, "POST", "/books", {
    title: "The Slow Harbor",
    author: "A. Vale",
  });
  await call(page, "POST", "/books", { title: "The Orchard Gate", author: "A. Vale" });
  await page.goto(`${server.url}/notes/new?kind=thought`);
  await page.getByLabel("Your thought (required)").fill("Nobody checked the rope.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await page.goto(`${server.url}/essays/new?book=${first.id}`);
  await page.waitForURL(/essays\/(?!new)/);
  await longEssay(page);

  const side = sidebar(page);
  await toEnd(page);
  for (const tab of ["Sources", "Dictionary", "Challenge", "Properties"]) {
    await side.getByRole("tab", { name: tab }).click();
    await expect(side.getByRole("tab", { name: tab })).toBeInViewport();
    const here = await box(side);
    const header = await box(page.locator(".essay-header"));
    expect(here.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
    expect(here.y + here.height).toBeLessThanOrEqual(800 + 1);
  }
  const tops = await side
    .getByRole("tab")
    .evaluateAll((all) => all.map((tab) => tab.getBoundingClientRect().top));
  expect([tops.length, new Set(tops).size]).toEqual([4, 1]);
  expect(
    await side.evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.position, style.overflowY];
    }),
  ).toEqual(["sticky", "auto"]);
  await expect(page.locator(".essay-main").getByText("Linked writing")).toHaveCount(0);
  await expect(page.locator(".essay-main").getByText("Books in this essay")).toHaveCount(0);

  // Books and links change from Properties, and stay changed.
  await expect(side.getByRole("link", { name: "The Slow Harbor, A. Vale" })).toBeVisible();
  await side.getByRole("button", { name: /^(Add|Change) books$/ }).click();
  const picker = page.getByRole("dialog", { name: "Which books is this essay about?" });
  await picker.getByRole("checkbox", { name: "The Slow Harbor, A. Vale" }).check();
  await picker.getByRole("checkbox", { name: "The Orchard Gate, A. Vale" }).check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(side.getByRole("link", { name: "The Orchard Gate, A. Vale" })).toBeVisible();
  await openLinkedWriting(side);
  await side.getByRole("button", { name: "Link writing" }).click();
  const links = page.getByRole("dialog", { name: "Link writing" });
  await links.getByLabel("Look in").selectOption({ label: "Notes" });
  await links.getByRole("button", { name: "Nobody checked the rope." }).click();
  await expect(side.getByText("Linked. It shows on both.")).toBeVisible();
  const pill = page.getByRole("button", { name: /^Open Properties\. Books: / });
  await expect(pill).toHaveAccessibleName(/The Orchard Gate/);
  await expect(pill).toHaveAccessibleName(/The Slow Harbor/);

  await page.reload();
  await side.getByRole("tab", { name: "Properties" }).click();
  await expect(side.getByRole("link", { name: "The Orchard Gate, A. Vale" })).toBeVisible();
  await openLinkedWriting(side);
  await expect(side.getByRole("link", { name: "Nobody checked the rope." })).toBeVisible();
});

test("ED-10: the text fills its panel at every width, and the sidebar stays small", async ({
  server,
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await openReady(server, page, "/essays/new");
  await expect(body(page)).toBeVisible();
  const margins = async () => {
    const [text, panel] = [
      await box(body(page)),
      await box(page.getByRole("region", { name: "Essay", exact: true })),
    ];
    return [text.x - panel.x, panel.x + panel.width - (text.x + text.width), panel.width];
  };
  for (const left of [true, false]) {
    const [start, end, width] = await margins();
    expect(start).toBeLessThanOrEqual(16);
    expect(end).toBeLessThanOrEqual(16);
    expect(width).toBeGreaterThan(left ? 1300 : 1600);
    if (left) {
      expect((await box(sidebar(page))).width).toBeLessThanOrEqual(290);
      await toggle(page).click();
      await expect(sidebar(page)).toHaveCount(0);
    }
  }
});

test("ED-11: an essay can be archived and deleted from its own menu, and each asks first", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("Harbor");
  await body(page).click();
  await page.keyboard.type("Last words.");
  await essayOption(page, "Archive");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText('Archive "Harbor"?');
  await dialog.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("This essay is archived.")).toBeVisible();
  await essayOption(page, "Unarchive");
  await dialog.getByRole("button", { name: "Unarchive" }).click();
  await expect(page.getByText("This essay is back with your essays.")).toBeVisible();

  await page.keyboard.press("Escape");
  await essayOption(page, "Delete");
  await dialog.getByRole("button", { name: "Keep it here" }).click();
  await body(page).click();
  await page.keyboard.press("Control+End");
  // The last save is slow. The move waits for it, and nothing can be typed meanwhile.
  const order: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/essays\/[^/]+$/, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await held;
    await route.continue();
    order.push("saved");
  });
  await page.route("**/move/trash", async (route) => {
    order.push("moved");
    await route.continue();
  });
  await page.keyboard.type(" And more.");
  await essayOption(page, "Delete");
  await dialog.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.locator(".essay-text")).toHaveAttribute("contenteditable", "false");
  expect(order).toEqual([]);
  release();
  await expect(page).toHaveURL(`${server.url}/essays?tab=active`);
  await expect(page.getByText("Harbor is in Trash.")).toBeVisible();
  expect(order).toEqual(["saved", "moved"]);
  await expect(page.locator("main :focus")).toHaveCount(1);
  await page.getByRole("tab", { name: "Trash" }).click();
  await page.getByRole("button", { name: "Actions for Harbor" }).click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await dialog.getByRole("button", { name: "Restore" }).click();
  await page.getByRole("tab", { name: "Essays" }).click();
  await page.getByRole("link", { name: "Harbor" }).click();
  // What was typed just before the move came along.
  await expect(body(page)).toHaveText("Last words. And more.");
});
