import type { Page } from "@playwright/test";
import { expect, openReady, test, type TestServer } from "./support/app";

/** Save something through the page's own session. */
async function add(server: TestServer, page: Page, path: string, data: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.post(`${server.url}/api${path}`, {
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status(), await reply.text()).toBe(200);
  return (await reply.json()) as { id: string };
}
const back = (page: Page, to: string) => page.getByRole("link", { name: `Back to ${to}`, exact: true });

test("UI-07 Back names and opens the page the reader came from, step by step", async ({ page, server }) => {
  await openReady(server, page);
  const book = await add(server, page, "/books", { title: "The Orchard Gate", author: "A. Vale" });
  const note = await add(server, page, "/notes", {
    kind: "quote",
    text: "I left the gate open.",
    bookId: book.id,
  });
  const idea = await add(server, page, "/notes", { kind: "thought", text: "Gates" });
  await add(server, page, `/linked/note/${note.id}`, { kind: "note", id: idea.id });
  await page.goto(`${server.url}/library`);
  await page.getByRole("link", { name: "The Orchard Gate" }).click();
  await page.getByRole("link", { name: /^Open quote/ }).click();
  await expect(page.getByRole("heading", { name: "Quote", level: 1 })).toBeVisible();
  // A Quote opens in a window over the book, and a linked Thought in the same window. Closing it leads back to the book.
  await page.getByRole("dialog", { name: "Quote" }).getByRole("link", { name: "Gates", exact: true }).click();
  await page.getByRole("dialog", { name: "Thought" }).getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(`${server.url}/library/${book.id}`);
  await expect(page.getByRole("heading", { name: "The Orchard Gate", level: 1 })).toBeVisible();
  await back(page, "Library").click();
  await expect(page).toHaveURL(`${server.url}/library`);
  // Opened directly, a page leads to the list it belongs to.
  const other = await page.context().newPage();
  await other.goto(`${server.url}/library/${book.id}`);
  await expect(back(other, "Library")).toBeVisible();
});

test("UI-08 a note can be moved to Trash and back from any list, and a book hidden from its menu", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  const book = await add(server, page, "/books", { title: "The Orchard Gate", author: "A. Vale" });
  await add(server, page, "/notes", { kind: "quote", text: "I left the gate open.", bookId: book.id });
  await page.goto(`${server.url}/library/${book.id}`);
  await page.getByRole("button", { name: "Actions for quote: I left the gate open." }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(page.getByText("Note moved to Trash.")).toBeVisible();
  const quote = page.getByRole("link", { name: /^Open quote/ });
  await expect(quote).toHaveCount(0);
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(quote).toBeVisible();
  await expect(undo).toHaveCount(0);
  await page.getByRole("button", { name: "Actions for The Orchard Gate" }).click();
  await page.getByRole("menuitem", { name: "Hide from my library" }).click();
  await expect(page.getByText("This book is hidden from your library.")).toBeVisible();
});
