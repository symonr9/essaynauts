import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Page } from "@playwright/test";
import Database from "better-sqlite3";
import type { Book } from "../../../src/features/library/shared/library";
import type { Earned } from "../../../src/features/worlds/shared/planets";
import { expect, type TestServer } from "./app";

/** Call the local API as the open tab would. */
export async function call<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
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

/** Full-grown plants from Notes on a work, or on none. Each Note is a plant of its own, so it takes few of them. */
export async function growFlora(page: Page, bookId: string | null, plants = 1) {
  const { notesPerPlant } = await call<{ notesPerPlant: number }>(page, "GET", "/settings");
  if (notesPerPlant !== 1) await call(page, "PATCH", "/settings", { notesPerPlant: 1 });
  for (let at = 1; at <= plants; at++)
    await call(page, "POST", "/notes", {
      kind: "thought",
      text: `Something to think about, ${at}.`,
      books: bookId ? [bookId] : [],
    });
  if (notesPerPlant !== 1) await call(page, "PATCH", "/settings", { notesPerPlant });
  // Each gets its design, so they can be read and moved at once.
  await expect.poll(async () => (await call<{ left: number }>(page, "POST", "/worlds/settle")).left).toBe(0);
}

type NewBook = Book & { earned: Earned };
/** A work, and as many plants from its Notes as asked for. */
export async function addBook(
  page: Page,
  title: string,
  { flora = 0, ...more }: { flora?: number } & Record<string, unknown> = {},
) {
  const book = await call<NewBook>(page, "POST", "/books", { title, author: "A. Vale", ...more });
  if (flora) await growFlora(page, book.id, flora);
  return book;
}

/** Write enough for an essay's Fauna and meet it. */
export const unlockFauna = (page: Page, essayId: string, title: string) =>
  call(page, "PUT", `/essays/${essayId}`, {
    operationId: `unlock-operation-${essayId}`,
    baseRevision: 1,
    tab: "unlock-tab-one",
    title,
    document: {
      v: 1,
      mode: "visual",
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "tide ".repeat(500).trim() }] }],
      },
    },
    action: "unlock",
  });

/** A plant that an import brought before the update, and that the reader has not opened yet. */
export async function oldImport(server: TestServer, bookId: string) {
  await server.kill();
  const database = new Database(path.join(server.root, "library.sqlite"));
  const at = new Date().toISOString();
  database
    .prepare(
      `insert into milestone (id, owner_id, book_id, kind, seed, source, created_at)
       select ?, owner_id, id, 'finished', ?, 'import', ? from book where id = ?`,
    )
    .run(randomUUID(), randomUUID(), at, bookId);
  database.close();
  await server.start();
}
