import type { Page } from "@playwright/test";
import { changeSettings, expect, openReady, serve, test as base, type TestServer } from "./support/app";
import { putModel, standInParts } from "./support/meaning";

const test = base.extend({
  server: async ({}, provide) => serve(provide, { search: standInParts }),
});

const MERCY = "Nobody in the town would forgive him, and he stopped asking them to.";
const GARDEN = "The garden waited for rain all summer, and she learned some patience there.";

async function add(server: TestServer, page: Page, path: string, data: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.post(`${server.url}/api${path}`, {
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status(), await reply.text()).toBe(200);
  return reply.json();
}

/** An essay with its Sources tab open, over a small library. */
async function writing(server: TestServer, page: Page, { model = true } = {}) {
  if (model) putModel(server);
  await openReady(server, page);
  const book = await add(server, page, "/books", { title: "Les Misérables", author: "Victor Hugo" });
  await add(server, page, "/notes", { kind: "quote", text: "Here are your candlesticks.", bookId: book.id });
  await add(server, page, "/notes", { kind: "thought", text: "A garden needs patience." });
  await add(server, page, "/notes", { kind: "anecdote", text: "I once forgave my brother." });
  const essay = await add(server, page, "/essays", { title: "Doors" });
  // A few seconds after a save, the book, the three Notes and the essay are read for meaning.
  if (model) {
    await expect
      .poll(
        async () => {
          const reply = await page.request.get(`${server.url}/api/search/status`, await as(page));
          const { passages, waiting } = await reply.json();
          return [passages, waiting];
        },
        { timeout: 30_000 },
      )
      .toEqual([5, 0]);
  }
  await page.goto(`${server.url}/essays/${essay.id}`);
  const show = page.getByRole("button", { name: "Show sidebar" });
  if (await show.isVisible()) await show.click();
  await page.getByRole("tab", { name: "Sources" }).click();
  return { essay, paper: page.getByRole("textbox", { name: "Essay text" }) };
}
const as = async (page: Page) => ({
  headers: { "x-essaynauts-key": await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "") },
});
const beside = (page: Page) => page.getByRole("region", { name: "For this paragraph" });
/** Every look the page asks for, by its paragraph. */
function looks(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/search/beside")) asked.push(request.postDataJSON().text);
  });
  return asked;
}

test("SIDE-09 shows what fits the paragraph after a pause, and follows the writer to another one", async ({
  page,
  server,
}) => {
  const asked = looks(page);
  const { paper } = await writing(server, page);
  await expect(beside(page)).toContainText("Keep writing.");
  await paper.click();
  await paper.pressSequentially("Too short to look.");
  await page.waitForTimeout(2000);
  expect(asked).toEqual([]);
  await paper.press("ControlOrMeta+a");
  await paper.pressSequentially(MERCY);
  await expect(beside(page)).toContainText("Here are your candlesticks.");
  // An Anecdote on the same idea stays private.
  await expect(beside(page)).not.toContainText("brother");
  expect(asked).toEqual([MERCY]);
  // The start of a new paragraph changes nothing yet.
  await paper.press("Enter");
  await paper.pressSequentially("Then,");
  await page.waitForTimeout(2000);
  await expect(beside(page)).toContainText("candlesticks");
  await paper.pressSequentially(` ${GARDEN}`);
  await expect(beside(page)).toContainText("A garden needs patience.");
  await expect(beside(page)).not.toContainText("candlesticks");
  // Another tab of the sidebar does not search.
  await page.getByRole("tab", { name: "Dictionary" }).click();
  const before = asked.length;
  await paper.pressSequentially(" The garden kept its seeds.");
  await page.waitForTimeout(2000);
  expect(asked).toHaveLength(before);
});

test("SIDE-09 holds still under the pointer, cites a Quote and then leaves it out", async ({
  page,
  server,
}) => {
  const { paper } = await writing(server, page);
  await paper.click();
  await paper.pressSequentially(MERCY);
  const insert = beside(page).getByRole("button", { name: /^Insert Quote/ });
  await expect(insert).toBeVisible();
  // The next look answers while the pointer is on the list.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/search/beside", async (route) => {
    await held;
    await route.continue();
  });
  await paper.press("Enter");
  const sent = page.waitForRequest("**/api/search/beside");
  await paper.pressSequentially(GARDEN);
  await sent;
  await insert.hover();
  const answered = page.waitForResponse("**/api/search/beside");
  release();
  await answered;
  await page.waitForTimeout(300);
  await expect(insert).toBeVisible();
  // A key that opens a link in a new tab, or copies, is no writing.
  await page.keyboard.down("Control");
  await page.keyboard.up("Control");
  await expect(insert).toBeVisible();
  // The keyboard holds it as well.
  await insert.focus();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  await expect(insert).toBeVisible();
  await paper.focus();
  await expect(beside(page)).toContainText("A garden needs patience.");
  await paper.press("Enter");
  await paper.pressSequentially(MERCY);
  await insert.click();
  await expect(paper).toContainText("Here are your candlesticks.");
  // It goes at once, also while the pointer is still there, and stays away from the same words.
  await expect(insert).toHaveCount(0);
  await page.mouse.move(5, 5);
  await paper.getByText(MERCY).last().click();
  await page.waitForTimeout(2500);
  await expect(beside(page)).toContainText("Nothing you saved is close to this paragraph.");
  // Without the citation, it fits again.
  await paper.locator("blockquote").click();
  await paper.press("ControlOrMeta+a");
  await paper.pressSequentially(MERCY);
  await expect(insert).toBeVisible();
});

test("SIDE-08 and SIDE-09: turned off, it looks only when asked, also after a restart", async ({
  page,
  server,
}) => {
  const asked = looks(page);
  const { essay, paper } = await writing(server, page);
  const show = beside(page).getByRole("button", { name: "Sources as you write" });
  await expect(show).toHaveAttribute("aria-pressed", "true");
  // One list at a time: every Quote shows once the paragraph has no list of its own.
  const every = page.getByRole("region", { name: "Find a source" }).getByText("1 Quote", { exact: true });
  await expect(every).toHaveCount(0);
  await show.click();
  await expect(show).toHaveAttribute("aria-pressed", "false");
  await expect(every).toBeVisible();
  await paper.click();
  await paper.pressSequentially(MERCY);
  await page.waitForTimeout(2000);
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Quotes for this paragraph" }).click();
  await expect(page.getByRole("list", { name: "Quotes for this paragraph" })).toContainText("candlesticks");
  // They take the place of every Quote, which comes back when they are closed.
  await expect(every).toHaveCount(0);
  await page.getByRole("button", { name: "Close these Quotes" }).click();
  await expect(every).toBeVisible();
  await server.kill();
  await server.start();
  await server.open(page, `/essays/${essay.id}`);
  await page.getByRole("tab", { name: "Sources" }).click();
  await expect(show).toHaveAttribute("aria-pressed", "false");
});

test("SIDE-09 fails quietly and tries again at the next pause", async ({ page, server }) => {
  const { paper } = await writing(server, page);
  await page.route("**/api/search/beside", (route) => route.fulfill({ status: 500, body: "{}" }), {
    times: 1,
  });
  await paper.click();
  const failed = page.waitForResponse("**/api/search/beside");
  await paper.pressSequentially(MERCY);
  await failed;
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await paper.press("ArrowLeft");
  await expect(beside(page)).toContainText("candlesticks");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("SIDE-09 keeps the list, and the focus in it, when looking fails again and again", async ({
  page,
  server,
}) => {
  const { paper } = await writing(server, page);
  await paper.click();
  await paper.pressSequentially(MERCY);
  const insert = beside(page).getByRole("button", { name: /^Insert Quote/ });
  await expect(insert).toBeVisible();
  let tries = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/search/beside", async (route) => {
    if (++tries === 3) await held;
    await route.fulfill({ status: 500, body: "{}" });
  });
  for (const count of [1, 2, 3]) {
    await paper.pressSequentially(" on");
    await expect.poll(() => tries).toBe(count);
  }
  await insert.focus();
  release();
  await expect(beside(page)).toContainText("Sources could not be checked.");
  await expect(insert).toBeFocused();
});

test("SIDE-09 drops a late reply about a paragraph the writer has left", async ({ page, server }) => {
  const { paper } = await writing(server, page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/search/beside", async (route) => {
    if (route.request().postDataJSON().text === MERCY) await held;
    await route.continue().catch(() => {});
  });
  await paper.click();
  const sent = page.waitForRequest("**/api/search/beside");
  await paper.pressSequentially(MERCY);
  await sent;
  await paper.press("Enter");
  await paper.pressSequentially(GARDEN);
  await expect(beside(page)).toContainText("A garden needs patience.");
  release();
  await page.waitForTimeout(500);
  await expect(beside(page)).toContainText("A garden needs patience.");
  await expect(beside(page)).not.toContainText("candlesticks");
});

test("SIDE-09 without the search model says what it needs, never searches, and can be hidden", async ({
  page,
  server,
}) => {
  const asked = looks(page);
  const { paper } = await writing(server, page, { model: false });
  await expect(beside(page)).toContainText("a free 34 MB download");
  await expect(beside(page).getByRole("link", { name: "Set it up" })).toHaveAttribute(
    "href",
    "/settings?search=meaning#answers",
  );
  await paper.click();
  await paper.pressSequentially(MERCY);
  await page.waitForTimeout(2000);
  expect(asked).toEqual([]);
  const about = beside(page).getByRole("button", { name: "About sources as you write" });
  await about.click();
  await expect(beside(page)).not.toContainText("download");
  await page.reload();
  await page.getByRole("tab", { name: "Sources" }).click();
  await expect(about).toHaveAttribute("aria-expanded", "false");
  await about.click();
  await expect(beside(page)).toContainText("a free 34 MB download");
  await changeSettings(server, page, { autoSources: false });
});

test("SIDE-09 says when looking keeps failing, and recovers", async ({ page, server }) => {
  const { paper } = await writing(server, page);
  let isBroken = true;
  await page.route("**/api/search/beside", (route) =>
    isBroken ? route.fulfill({ status: 500, body: "{}" }) : route.continue(),
  );
  await paper.click();
  for (const words of [MERCY, " They", " never"]) {
    const failed = page.waitForResponse("**/api/search/beside");
    await paper.pressSequentially(words);
    await failed;
  }
  await expect(beside(page)).toContainText("Sources could not be checked.");
  isBroken = false;
  await paper.pressSequentially(" would.");
  await expect(beside(page)).toContainText("candlesticks");
});

test("SIDE-09 a download that failed says so beside the essay", async ({ page, server }) => {
  await page.route("**/api/search/status", async (route) => {
    const reply = await route.fetch();
    const status = await reply.json();
    await route.fulfill({
      json: { ...status, model: { ...status.model, state: "failed", problem: "Check your connection." } },
    });
  });
  await writing(server, page, { model: false });
  await expect(beside(page)).toContainText("The last download did not finish. Check your connection.");
  await expect(beside(page).getByRole("link", { name: "Try again in Settings" })).toBeVisible();
});

test("SIDE-09 finds a Quote whose words were just changed, and works in Markdown", async ({
  page,
  server,
}) => {
  await writing(server, page);
  await page.getByRole("button", { name: "Markdown" }).click();
  const source = page.getByRole("textbox", { name: /Markdown/ });
  await source.click();
  await source.pressSequentially(MERCY);
  await expect(beside(page)).toContainText("candlesticks");
  await beside(page)
    .getByRole("link", { name: /^Open: / })
    .click();
  const note = page.getByRole("dialog");
  await note.getByRole("button", { name: "Edit" }).click();
  await note.getByLabel("Exact words (required)").fill("Take these candlesticks too, and go in peace.");
  await note.getByRole("button", { name: "Save" }).click();
  await expect(note.locator(".window-say")).toContainText("Saved.");
  await note.getByRole("button", { name: "Close" }).click();
  await expect(beside(page)).toContainText("go in peace", { timeout: 20_000 });
});
