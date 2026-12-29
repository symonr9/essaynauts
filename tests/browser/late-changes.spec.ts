import type { Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";

// SIDE-06 and CHAL-01. Text, messages and selected words survive a quick change of place.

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
const sidebar = (page: Page) => page.getByRole("complementary", { name: "Writing sidebar" });

test("SIDE-06: typed tags and searches stay while the sidebar is hidden", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/essays\/(?!new)/);
  const side = sidebar(page);
  await side.getByRole("tab", { name: "Sources" }).click();
  await side.getByLabel("Search your library").fill("half a sea");
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.getByLabel("Add a tag").fill("tid");
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(side).toHaveCount(0);
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(side.getByLabel("Add a tag")).toHaveValue("tid");
  await side.getByRole("tab", { name: "Sources" }).click();
  await expect(side.getByLabel("Search your library")).toHaveValue("half a sea");
  // Adding the tag uses the typed name up.
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.getByLabel("Add a tag").fill("tide");
  await side.getByRole("button", { name: "Add tag" }).click();
  await expect(side.getByRole("button", { name: "Remove tag tide" })).toBeVisible();
  await expect(side.getByLabel("Add a tag")).toHaveValue("");
});

test("SIDE-06: a change that fails late is still reported", async ({ server, page }) => {
  await openReady(server, page, "/");
  await call(page, "POST", "/books", { title: "The Slow Harbor", author: "A. Vale" });
  await page.goto(`${server.url}/essays/new`);
  await page.waitForURL(/essays\/(?!new)/);
  const side = sidebar(page);
  let answer = () => {};
  await page.route("**/api/essays/*/books", async (route) => {
    await new Promise<void>((resolve) => (answer = resolve));
    await route.fulfill({
      status: 507,
      json: { error: { code: "disk_full", message: "The books were not saved." } },
    });
  });
  const change = async () => {
    await side.getByRole("tab", { name: "Properties" }).click();
    const sent = page.waitForRequest("**/api/essays/*/books");
    await side.getByRole("button", { name: /^(Add|Change) works$/ }).click();
    const picker = page.getByRole("dialog", { name: "What is this essay about?" });
    await picker.getByRole("checkbox", { name: "The Slow Harbor, A. Vale" }).check();
    await picker.getByRole("button", { name: "Done" }).click();
    await sent;
  };
  await change();
  await side.getByRole("tab", { name: "Dictionary" }).click();
  answer();
  await expect(side.getByRole("alert")).toHaveText("The books were not saved.");

  await change();
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(side).toHaveCount(0);
  answer();
  await expect(page.locator(".essay-main").getByText("The books were not saved.")).toBeVisible();
});

test("LIB-32: an essay in another tab can choose its works again after a merge", async ({ server, page }) => {
  await openReady(server, page, "/");
  const book = (title: string) =>
    call<{ id: string; revision: number }>(page, "POST", "/books", { title, author: "A. Vale" });
  const [copy, kept] = [await book("The Slow Harbor"), await book("Slow Harbor")];
  // This one is only cited.
  const [other, tide] = [await book("The Tide"), await book("Tide")];
  await book("Salt Roads");
  const essay = await call<{ id: string }>(page, "POST", "/essays", { books: [copy.id] });
  const quote = await call<{ id: string }>(page, "POST", "/notes", {
    kind: "quote",
    text: "Tides keep no diary.",
    bookId: other.id,
  });
  await call(page, "POST", `/essays/${essay.id}/citations`, { noteId: quote.id, label: "tides" });
  const { revision } = await call<{ revision: number }>(page, "GET", `/essays/${essay.id}`);
  await call(page, "PUT", `/essays/${essay.id}`, {
    operationId: "merge-operation-1",
    baseRevision: revision,
    tab: "merge-tab-one",
    title: "Tides",
    document: { v: 1, mode: "source", content: "> Tides keep no diary.[^tides]\n\n[^tides]: The Tide." },
  });
  await page.goto(`${server.url}/essays/${essay.id}`);
  const side = sidebar(page);
  await side.getByRole("tab", { name: "Properties" }).click();
  await expect(side.getByRole("link", { name: /^The Slow Harbor/ })).toBeVisible();
  await expect(side.getByRole("link", { name: /^The Tide/ })).toBeVisible();
  await call(page, "POST", `/books/${kept.id}/merge`, { from: copy.id, baseRevision: 1, fromRevision: 1 });
  await call(page, "POST", `/books/${tide.id}/merge`, { from: other.id, baseRevision: 1, fromRevision: 1 });
  const add = async () => {
    await side.getByRole("button", { name: "Change works" }).click();
    const picker = page.getByRole("dialog", { name: "What is this essay about?" });
    await picker.getByRole("checkbox", { name: "Salt Roads, A. Vale" }).check();
    await picker.getByRole("button", { name: "Done" }).click();
  };
  await add();
  await expect(side.getByRole("alert")).toContainText("Choose them again.");
  await expect(side.getByRole("link", { name: /^Slow Harbor/ })).toBeVisible();
  await expect(side.getByRole("link", { name: /^Tide/ })).toBeVisible();
  await add();
  await expect(side.getByRole("link", { name: /^Salt Roads/ })).toBeVisible();
  await expect(side.getByRole("alert")).toHaveCount(0);
});

test("LIB-32: closing a window shows a merge of a work that is both chosen and cited", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const book = (title: string) => call<{ id: string }>(page, "POST", "/books", { title, author: "A. Vale" });
  const [copy, kept] = [await book("The Slow Harbor"), await book("Slow Harbor")];
  const quote = await call<{ id: string }>(page, "POST", "/notes", {
    kind: "quote",
    text: "Tides keep no diary.",
    bookId: copy.id,
  });
  const essay = await call<{ id: string }>(page, "POST", "/essays", { books: [copy.id], noteId: quote.id });
  await call(page, "POST", `/essays/${essay.id}/citations`, { noteId: quote.id, label: "tides" });
  await call(page, "PUT", `/essays/${essay.id}`, {
    operationId: "merge-operation-2",
    baseRevision: 1,
    tab: "merge-tab-one",
    title: "Tides",
    document: { v: 1, mode: "source", content: "> Tides keep no diary.[^tides]\n\n[^tides]: The Tide." },
  });
  await page.goto(`${server.url}/essays/${essay.id}`);
  const side = sidebar(page);
  await side.getByRole("tab", { name: "Properties" }).click();
  const works = side.locator(".essay-books .badge");
  await expect(works).toHaveText([/^The Slow Harbor.*cited$/]);
  await call(page, "POST", `/books/${kept.id}/merge`, { from: copy.id, baseRevision: 1, fromRevision: 1 });
  // Something is saved in a window over the essay, and then it closes.
  await side.getByRole("link", { name: /^Tides keep/ }).click();
  const shown = page.getByRole("dialog");
  await shown.getByRole("button", { name: "Move to Trash" }).click();
  await shown.getByRole("button", { name: "Restore" }).click();
  await expect(shown.getByRole("button", { name: "Move to Trash" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(works).toHaveText([/^Slow Harbor.*cited$/]);
});

test("CHAL-01: words selected a moment before the press still become the claim", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/essays\/(?!new)/);
  const text = page.getByRole("textbox", { name: "Essay text" });
  await text.click();
  await page.keyboard.type("Leaving the gate open proves trust.");
  // The browser reports a new selection later, so both happen before the editor hears of it.
  await page.evaluate(() => {
    const words = document.querySelector(".essay-text p")!.firstChild!;
    getSelection()!.setBaseAndExtent(words, 0, words, words.textContent!.length);
    document.querySelector<HTMLElement>('.essay-header [aria-label="Challenge my thinking"]')!.click();
  });
  await page.getByRole("button", { name: "Write your answer" }).click();
  await expect(page.getByLabel("The idea (required)")).toHaveValue("Leaving the gate open proves trust.");
});

test("CHAL-01: a newer selection replaces one the editor already knew", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/essays\/(?!new)/);
  await page.getByRole("textbox", { name: "Essay text" }).click();
  await page.keyboard.type("Leaving the gate open proves trust.");
  await page.keyboard.press("Home");
  for (let index = 0; index < "Leaving".length; index++) await page.keyboard.press("Shift+ArrowRight");
  await page.evaluate(() => {
    const words = document.querySelector(".essay-text p")!.firstChild!;
    getSelection()!.setBaseAndExtent(words, 8, words, 21);
    document.querySelector<HTMLElement>('.essay-header [aria-label="Challenge my thinking"]')!.click();
  });
  await page.getByRole("button", { name: "Write your answer" }).click();
  await expect(page.getByLabel("The idea (required)")).toHaveValue("the gate open");
});
