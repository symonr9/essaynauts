import type { Page } from "@playwright/test";
import type { Book } from "../../src/features/library/shared/library";
import type { PlanetPage } from "../../src/features/worlds/shared/planets";
import { dismissPlanets, expect, openReady, test } from "./support/app";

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
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

// These are about works. The window for a new planet has tests of its own.
test.beforeEach(({ page }) => dismissPlanets(page));

test("UI-04: an empty library invites a first book and essay instead of showing zeros", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome back. What’s on your mind?");
  const header = page.locator(".page-header");
  // One button holds everything that can be begun.
  await header.getByRole("button", { name: /^New/ }).click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "Essay",
    "Library entry",
    /^Note/,
    "New prompt",
    "Import notes",
  ]);
  await expect(header.getByRole("link", { name: /New prompt|Import notes/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Add your first book, movie or show" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start an essay" })).toBeVisible();
  await expect(page.locator("main").getByText(/^0$/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your last 8 weeks" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Continue writing" })).toHaveCount(0);
  const links = page.getByRole("navigation", { name: "Shortcuts" });
  await expect(links.getByRole("link")).toHaveText(["Guided example", "Take the tour again"]);
});

test("UI-04: Home matches the seeded library and keeps names when pictures cannot be drawn", async ({
  server,
  page,
}) => {
  await server.kill();
  server.seed();
  await server.start();
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openReady(server, page);
  const { books } = await call<{ books: Book[] }>(page, "GET", "/books");
  const essay = await call<{ id: string }>(page, "POST", "/essays", {
    title: "Harbor",
    books: [books[0]!.id],
  });
  const untitled = await call<{ id: string }>(page, "POST", "/essays", {});
  await call(page, "POST", `/essays/${untitled.id}/move/trash`);
  await page.reload();

  const latest = section(page, "Continue writing");
  await expect(latest.getByRole("link", { name: /Harbor/ })).toHaveAttribute("href", `/essays/${essay.id}`);
  await expect(latest).toContainText("0 words");
  const counts = page.getByRole("list", { name: "Your library" });
  await expect(counts.getByRole("listitem")).toHaveText([
    /1\s*in your library/,
    /1\s*note/,
    /1\s*essay/,
    /No Fauna yet/,
  ]);
  const { planets } = await call<PlanetPage>(page, "GET", "/planets");
  await expect(
    section(page, "Newest planets").getByRole("link", { name: planets[0]!.name, exact: true }),
  ).toBeVisible();
  await expect(
    section(page, "Newest planets").getByRole("link", { name: "Open your planets" }),
  ).toBeVisible();
  const journal = section(page, "Field Journal");
  await expect(journal).toContainText("1 waiting in your drafts");
  await expect(journal.getByRole("link", { name: "Open the Field Journal" })).toBeVisible();

  // The seeded Quote is older than eight weeks. The new essay belongs to this week.
  const weeks = section(page, "Your last 8 weeks").getByRole("table");
  await expect(weeks.getByRole("row")).toHaveCount(9);
  await expect(weeks.getByRole("row").last().getByRole("cell")).toHaveText(["0", "1"]);
  await expect(weeks.getByRole("row").nth(1).getByRole("cell")).toHaveText(["0", "0"]);
});

test("UI-05: New leads to each form, and the first row is the essay beside four counts", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const pick = async (name: string) => {
    await page.getByRole("button", { name: /^New/ }).click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  };
  await pick("Library entry");
  const dialog = page.getByRole("dialog", { name: "Add to library" });
  await dialog.getByLabel("Title (required)").fill("The Harbor Lamp");
  await dialog.getByRole("button", { name: "Add book", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The Harbor Lamp" })).toBeVisible();
  await page.goto(server.url);
  await pick("Note");
  await expect(page).toHaveURL(/\/notes\/new$/);
  await page.goto(server.url);
  await pick("Essay");
  await expect(page.getByRole("textbox", { name: "Essay text" })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(server.url);
  const [essay, counts, worlds] = await Promise.all(
    [
      section(page, "Continue writing"),
      page.getByRole("list", { name: "Your library" }),
      section(page, "Newest planets"),
    ].map(async (part) => (await part.boundingBox())!),
  );
  expect(essay!.width).toBeCloseTo(counts!.width, 0);
  expect(essay!.y).toBeCloseTo(counts!.y, 0);
  expect(worlds!.y).toBeGreaterThan(essay!.y + essay!.height);
  const cards = await page.getByRole("list", { name: "Your library" }).getByRole("listitem").all();
  const boxes = await Promise.all(cards.map(async (card) => (await card.boundingBox())!));
  expect(new Set(boxes.map(({ x }) => Math.round(x))).size).toBe(2);
  expect(new Set(boxes.map(({ y }) => Math.round(y))).size).toBe(2);
});
