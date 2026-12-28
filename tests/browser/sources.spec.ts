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
const beside = (page: Page) => page.getByRole("region", { name: "Sources as you write" });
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
  await page.mouse.move(5, 5);
  await expect(beside(page)).toContainText("A garden needs patience.");
  await paper.press("Enter");
  await paper.pressSequentially(MERCY);
  await insert.click();
  await expect(paper).toContainText("Here are your candlesticks.");
  await page.mouse.move(5, 5);
  await paper.press("ControlOrMeta+End");
  await paper.getByText(MERCY).last().click();
  await paper.press("End");
  await paper.pressSequentially(" Not one of them would forgive.");
  await expect(beside(page)).toContainText("Nothing you saved is close to this paragraph.");
});

test("SIDE-08 and SIDE-09: turned off, it looks only when asked, also after a restart", async ({
  page,
  server,
}) => {
  const asked = looks(page);
  const { essay, paper } = await writing(server, page);
  const show = beside(page).getByRole("group", { name: "Show" });
  await expect(show.getByRole("button", { name: "Automatically" })).toHaveAttribute("aria-pressed", "true");
  await show.getByRole("button", { name: "When I ask" }).click();
  await expect(beside(page)).toContainText("Shows sources when you ask.");
  await paper.click();
  await paper.pressSequentially(MERCY);
  await page.waitForTimeout(2000);
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Quotes for this paragraph" }).click();
  await expect(page.getByRole("region", { name: "Quotes for this paragraph" })).toContainText("candlesticks");
  await server.kill();
  await server.start();
  await server.open(page, `/essays/${essay.id}`);
  await page.getByRole("tab", { name: "Sources" }).click();
  await expect(show.getByRole("button", { name: "When I ask" })).toHaveAttribute("aria-pressed", "true");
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
  await beside(page).getByRole("button", { name: "Hide this" }).click();
  await expect(beside(page)).not.toContainText("download");
  await page.reload();
  await page.getByRole("tab", { name: "Sources" }).click();
  await beside(page).getByRole("button", { name: "What this needs" }).click();
  await expect(beside(page)).toContainText("a free 34 MB download");
  await changeSettings(server, page, { autoSources: false });
});
