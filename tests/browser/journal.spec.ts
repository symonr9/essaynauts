import fs from "node:fs";
import type { Locator, Page } from "@playwright/test";
import type { Book } from "../../src/features/library/shared/library";
import { toRgba } from "../../src/features/worlds/shared/raster";
import {
  drawSpecimen,
  specimenColors,
  type SpecimenRecipe,
} from "../../src/features/worlds/shared/specimens";
import type { JournalPage, JournalSpread, Settled } from "../../src/features/worlds/shared/worlds";
import { changeSettings, expect, openReady, sortBy, test } from "./support/app";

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
const addBook = (page: Page, title: string, more: object = {}) =>
  call<Book>(page, "POST", "/books", { title, author: "A. Vale", ...more });

/** An essay. With `unlock` it is long enough and its creature is met. */
async function addEssay(page: Page, title: string, books: string[], unlock = false) {
  const { id } = await call<{ id: string }>(page, "POST", "/essays", { title, books });
  if (unlock) {
    await call(page, "PUT", `/essays/${id}`, {
      operationId: `bw23-operation-${id}`,
      baseRevision: 1,
      tab: "bw23-tab-one",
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
  }
  return id;
}

/** Give every discovery its design before the page opens, so the page shows them all at once. */
async function settle(page: Page) {
  await expect
    .poll(async () => (await call<Settled>(page, "POST", "/worlds/settle")).left, { timeout: 30_000 })
    .toBe(0);
}

/** The order the journal asks for, Fauna before Flora as the facing pages show them. */
async function expected(page: Page, query = "") {
  const { fauna, flora } = await call<JournalSpread>(page, "GET", `/spreads?${query}`);
  return [...fauna, ...flora].map((one) => one.nickname || one.name);
}

const names = (page: Page) => page.locator("main .specimen-card .journal-name > :first-child");
const pressed = (locator: Locator) => expect(locator).toHaveAttribute("aria-pressed", "true");

async function importOne(page: Page, base: string) {
  await page.goto(`${base}/library/import`);
  await page.getByLabel("Exported file (CSV)").setInputFiles({
    name: "goodreads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Book Id,Title,Author,Exclusive Shelf\n81001,The Orchard Gate,A. Vale,to-read"),
  });
  await page.getByLabel("When you exported it").fill("2026-05-01");
  await page.getByRole("button", { name: "Preview import" }).click();
  await page.getByRole("button", { name: "Import 1 book", exact: true }).click();
  await expect(page.getByRole("link", { name: "See what you found" })).toBeVisible();
}

test("BW-23 and LIB-07: every view of the Field Journal shows the same records in the same order", async ({
  server,
  page,
}) => {
  test.setTimeout(180_000);
  await openReady(server, page, "/journal?kind=both");
  const harbor = await addBook(page, "The Slow Harbor", { status: "finished" });
  const orchard = await addBook(page, "A Winter Orchard", { status: "reading" });
  await addEssay(page, "Harbor Lights", [harbor.id], true);
  await addEssay(page, "Loose thoughts", [], true);
  const draft = await addEssay(page, "The Tide Clock", [orchard.id]);
  await importOne(page, server.url);
  await settle(page);
  await page.goto(`${server.url}/journal?kind=both`);

  const fauna = page.getByRole("region", { name: "Fauna", exact: true });
  const flora = page.getByRole("region", { name: "Flora" });
  await pressed(page.getByRole("button", { name: "Journal", exact: true }));
  await expect(fauna.locator(".specimen-card")).toHaveCount(2);
  await expect(flora.locator(".specimen-card")).toHaveCount(3);
  const locked = page.getByRole("region", { name: "Fauna waiting in your drafts" }).getByRole("listitem");
  await expect(locked).toHaveCount(1);
  await expect(locked.getByRole("link", { name: "The Tide Clock" })).toHaveAttribute(
    "href",
    `/essays/${draft}`,
  );
  await expect(fauna.locator(".specimen-card", { hasText: "No source" })).toHaveCount(1);
  await expect(fauna).toContainText("No observations yet");
  await expect(page.getByRole("link", { name: "New discoveries from your import" })).toHaveAttribute(
    "href",
    "/library/discoveries",
  );

  // Sort and view stand beside the search, and every combination keeps one order.
  const sorts = {
    Name: "name",
    "Date found": "found",
    Source: "book",
  } as const;
  for (const [sort, value] of Object.entries(sorts)) {
    await sortBy(page, sort);
    const order = await expected(page, `sort=${value}`);
    for (const view of ["Journal", "Grid", "List"]) {
      await page.getByRole("button", { name: view, exact: true }).click();
      await pressed(page.getByRole("button", { name: view, exact: true }));
      await expect(names(page)).toHaveText(order);
      await expect(page.locator("main .journal-locked")).toHaveCount(1);
    }
  }
  await page.getByRole("button", { name: "Journal", exact: true }).click();

  await page.getByRole("button", { name: "Flora only" }).click();
  await expect(fauna).toHaveCount(0);
  await expect(names(page)).toHaveText(await expected(page, "kind=flora&sort=book"));
  await page.getByRole("button", { name: "Fauna only" }).click();
  await expect(flora).toHaveCount(0);
  await expect(names(page)).toHaveCount(2);
  await expect(page.locator("main .journal-locked")).toHaveCount(1);
  await page.getByRole("button", { name: "Everything" }).click();

  // A world tab sets the Home filter, and Clear filters resets it with the search.
  const worlds = page.getByRole("group", { name: "Jump to a world" });
  await worlds.getByRole("button", { name: "A Winter Orchard" }).click();
  await pressed(worlds.getByRole("button", { name: "A Winter Orchard" }));
  await expect(names(page)).toHaveCount(1);
  await expect(page.locator("main .journal-locked")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Filters/ })).toContainText("1");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.getByLabel("Home")).toHaveValue(orchard.id);
  await page.getByLabel("Search by name, title or observation").fill("nothing like this");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No discoveries found.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Search by name, title or observation")).toHaveValue("");
  await expect(page.getByLabel("Home")).toHaveValue("");
  await pressed(worlds.getByRole("button", { name: "All worlds" }));
  await expect(names(page)).toHaveCount(5);

  // The Filters panel takes the same fields the old form did.
  await page.getByLabel("Found until").fill("2000-01-01");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("No discoveries found.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Filters/ })).toContainText("1");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(names(page)).toHaveCount(5);
});

test("BW-23: the journal turns its pages and keeps long words inside them", async ({ server, page }) => {
  test.setTimeout(180_000);
  await openReady(server, page, "/journal?kind=both");
  for (let at = 0; at < 25; at++) {
    await addBook(page, `A Very Long Title For A Book Of Harbors, Volume ${at + 1}`, { status: "finished" });
  }
  await settle(page);
  const { specimens, total } = await call<JournalPage>(page, "GET", "/journal");
  expect(total).toBe(50);
  await call(page, "PUT", `/journal/${specimens[0]!.id}`, {
    baseRevision: 1,
    nickname: "Pipwillowmarshlanternbearerofthenorthernreaches".repeat(2).slice(0, 80),
    observation: "It leans toward the window and hums when the light is low. ".repeat(40),
  });
  await page.goto(`${server.url}/journal?kind=both`);
  await expect(names(page)).toHaveCount(6);
  await page.getByRole("button", { name: "Flora only" }).click();
  await expect(names(page)).toHaveCount(12);
  const first = page.locator(".specimen-card").first();
  await expect(first.locator(".journal-observation")).toContainText("It leans toward the window");
  const height = (await first.boundingBox())!.height;
  expect(height).toBeLessThan(400);

  // Every way of turning leads to the same pages, and every page holds different finds.
  const book = page.getByRole("group", { name: /^Page \d of 5$/ });
  const numbers = page.getByRole("navigation", { name: "Pages of discoveries" });
  const onPage = async (at: number) => {
    await expect(book).toHaveAccessibleName(`Page ${at} of 5`);
    await expect(numbers.locator("[aria-current=page]")).toHaveText(String(at));
    return names(page).allTextContents();
  };
  const all = [await onPage(1)];
  await expect(numbers.getByRole("button", { name: "Previous page" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await numbers.getByRole("button", { name: "Next page" }).click();
  all.push(await onPage(2));
  await expect(book).toBeFocused();
  await page.keyboard.press("ArrowRight");
  all.push(await onPage(3));
  await numbers.getByRole("button", { name: "Page 5" }).click();
  await onPage(5);
  await expect(names(page)).toHaveCount(2);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  all.push(await onPage(4));
  await page.keyboard.press("ArrowRight");
  all.push(await onPage(5));
  expect(new Set(all.flat()).size).toBe(50);

  // A page that could not be read is asked for again by the same button.
  await page.route("**/api/spreads?*page=4", (route) => route.abort());
  const back = numbers.getByRole("button", { name: "Previous page" });
  await back.click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(names(page)).toHaveCount(2);
  await page.unroute("**/api/spreads?*page=4");
  await back.click();
  await onPage(4);
  await page.keyboard.press("ArrowRight");
  await onPage(5);

  // An arrow key in a field moves in its words, and one in a switch or under a window leaves the page as it is.
  await page.getByLabel("Search by name, title or observation").focus();
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("button", { name: "Flora only" }).focus();
  await page.keyboard.press("ArrowLeft");
  await names(page).first().click();
  await expect(page.getByRole("dialog").getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await onPage(5);
  // A reload and a visit elsewhere keep the place, and another order starts again.
  await page.reload();
  await onPage(5);
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await expect(page).toHaveURL(/\/notes/);
  await page.goBack();
  await onPage(5);
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  await expect(page).toHaveURL(/\/essays/);
  await page.getByRole("link", { name: "Field Journal", exact: true }).click();
  await onPage(5);
  await sortBy(page, "Name");
  await onPage(1);
  await sortBy(page, "Date found");
  await expect(names(page)).toHaveText(all[0]!);

  // A page that is gone shows the last one, and the arrows go on from there.
  await page.goto(`${server.url}/journal?kind=flora&page=9`);
  await onPage(5);
  await expect(page).toHaveURL(/page=5$/);
  await page.keyboard.press("ArrowLeft");
  await onPage(4);
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await onPage(4);
  await page.getByRole("button", { name: "Journal", exact: true }).click();
  // The count names its kind, in one live region that outlasts each list.
  const count = page.locator(".list-count");
  await expect(count).toHaveText("50 Flora");
  await count.evaluate((one) => one.setAttribute("data-same", ""));
  await page.getByRole("button", { name: "Everything" }).click();
  await expect(page.locator(".list-count[data-same]")).toHaveText("50 discoveries");
  await page.getByRole("button", { name: "Flora only" }).click();
  await expect(page.locator(".list-count[data-same]")).toHaveText("50 Flora");

  await page.setViewportSize({ width: 320, height: 800 });
  const clamp = page.locator(".journal-observation.quiet").first();
  await expect(clamp).toHaveCSS("-webkit-line-clamp", "none");
  // Turned from its foot, a long page gives way to the top of the next.
  await numbers.getByRole("button", { name: "Next page" }).click();
  await expect(book).toHaveAccessibleName("Page 2 of 5");
  await expect(page.getByRole("heading", { name: "Flora", exact: true })).toBeInViewport();
  await numbers.getByRole("button", { name: "Page 1" }).click();
  await expect(book).toHaveAccessibleName("Page 1 of 5");
  for (const theme of ["day", "night"]) {
    await changeSettings(server, page, { theme });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(names(page)).toHaveCount(12);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect({ theme, fits }).toEqual({ theme, fits: true });
    // The paper and its words differ in each theme, and the art stands on the paper.
    const colors = await page
      .locator(".journal-leaf")
      .first()
      .evaluate((leaf) => {
        const name = leaf.querySelector(".journal-name")!;
        const sky = leaf.querySelector(".sky")!;
        return {
          paper: getComputedStyle(leaf).backgroundColor,
          ink: getComputedStyle(name).color,
          sky: getComputedStyle(sky).backgroundColor,
        };
      });
    expect(colors.paper).not.toBe(colors.ink);
    // A picture sits on the page itself, so it reads the same as the words beside it.
    expect(colors.sky).toBe("rgba(0, 0, 0, 0)");
  }
});

test("BW-23: an empty journal invites the first discovery, and one with only Flora says where Fauna come from", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/journal");
  await expect(
    page.getByText("Start a book, movie or game to find your first plant.", { exact: false }),
  ).toBeVisible();
  await expect(page.locator("main .specimen-card")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Fauna", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New discoveries from your import" })).toHaveCount(0);

  await addBook(page, "The Slow Harbor", { status: "finished" });
  await settle(page);
  await page.goto(`${server.url}/journal?kind=both`);
  await expect(page.getByRole("region", { name: "Flora" }).locator(".specimen-card")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Fauna", exact: true })).toContainText("No Fauna yet");

  // The journal opens on Fauna alone, and points to what else is there.
  await page.goto(`${server.url}/journal`);
  await pressed(page.getByRole("button", { name: "Fauna only" }));
  await expect(page.getByText("No Fauna yet. Finish an essay to find your first.")).toBeVisible();
  await page.getByRole("button", { name: "Show Flora" }).click();
  await pressed(page.getByRole("button", { name: "Flora only" }));
  await expect(names(page)).toHaveCount(2);
  await addEssay(page, "Harbor Lights", [], true);
  await settle(page);
  await page.goto(`${server.url}/journal`);
  await expect(page.getByRole("region", { name: "Fauna", exact: true })).toBeVisible();
  await expect(names(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Everything" }).click();
  await expect(names(page)).toHaveCount(3);
});

test("BW-23: names stay when art cannot be drawn, and nothing moves with reduced motion", async ({
  server,
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openReady(server, page, "/journal?kind=both");
  await addBook(page, "The Slow Harbor", { status: "finished" });
  await settle(page);
  await page.reload();
  await expect(names(page)).toHaveCount(2);
  for (const name of await names(page).allTextContents()) expect(name.trim()).not.toBe("");
  for (const view of ["Grid", "List", "Journal"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await expect(names(page)).toHaveCount(2);
  }
  await sortBy(page, "Name");
  const moving = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((one) => one instanceof CSSAnimation || one instanceof CSSTransition)
      .map((one) => (one.effect as KeyframeEffect).target?.className)
      .filter((name) => typeof name === "string" && name.includes("journal")),
  );
  expect(moving).toEqual([]);
});

test("DISC-01 and DISC-02: an artifact and a celestial event are announced where they are found and kept in the journal", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const books = [(await addBook(page, "Orchard")).id, (await addBook(page, "Harbor")).id];
  await page.goto(`${server.url}/journal?kind=both`);
  await page.getByRole("button", { name: "Artifacts and events" }).click();
  await expect(page.getByText("an essay about two works")).toBeVisible();
  const words = "Leave the gate open.";
  const note = await call<{ id: string }>(page, "POST", "/notes", {
    kind: "quote",
    text: words,
    bookId: books[0],
  });
  const idea = await call<{ id: string }>(page, "POST", "/notes", { kind: "thought", text: "Trust" });
  const saved = await call<{ artifacts: string[] }>(page, "POST", "/reflections", {
    claim: "Patience is a choice.",
    text: "It holds.",
    from: { kind: "note", id: idea.id },
    evidence: [{ noteId: note.id, start: 0, end: words.length, words }],
  });
  await page.goto(`${server.url}/notes/${idea.id}`);
  await expect(page.getByText(`Artifact found: ${saved.artifacts[0]}.`)).toBeVisible();

  const id = await addEssay(page, "Two gates", books, true);
  await page.goto(`${server.url}/essays/${id}`);
  await settle(page);
  const complete = page.getByRole("button", { name: "Mark complete" });
  await page.getByRole("tab", { name: "Properties" }).click();
  await complete.click();
  await expect(page.getByRole("status").filter({ hasText: "You saw the" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Field Journal", exact: true }).click();
  await pressed(page.getByRole("button", { name: "Artifacts and events" }));

  // They follow the plants and creatures, on a spread of their own.
  await page.goto(`${server.url}/journal?kind=both&page=2`);
  const leaf = page.getByRole("region", { name: "Artifacts and celestial events" });
  await expect(leaf.getByRole("listitem")).toHaveCount(2);
  // They have no entry to open, so being shown is being seen.
  await expect(leaf.getByText("New", { exact: true })).toHaveCount(2);
  await page.reload();
  await expect(leaf.getByRole("listitem")).toHaveCount(2);
  await expect(leaf.getByText("New", { exact: true })).toHaveCount(0);
  await expect(leaf.getByText(/Celestial event · (Orchard and Harbor|Harbor and Orchard) · /)).toBeVisible();
  await page.getByRole("button", { name: "Artifacts and events" }).click();
  await expect(page.getByRole("heading", { name: "Fauna", exact: true })).toHaveCount(0);
  await expect(leaf.getByRole("listitem")).toHaveCount(2);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("BW-41: favorites, new marks and filters narrow the journal and stay out of what is private", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/journal?kind=both");
  await addBook(page, "The Slow Harbor", { status: "finished" });
  await addEssay(page, "Harbor Lights", [], true);
  await settle(page);
  await page.goto(`${server.url}/journal?kind=both`);
  const cards = page.locator("main .specimen-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.getByText("New", { exact: true })).toHaveCount(3);

  const only = page.getByRole("button", { name: "Favorites only" });
  await only.click();
  await expect(page.getByText("No favorites yet. Press a heart to add one.")).toBeVisible();
  await only.click();

  // Opening an entry is what makes it seen.
  const name = (await names(page).first().textContent())!;
  await names(page).first().click();
  const entry = page.getByRole("dialog");
  const heart = { name: `Favorite ${name}` };
  await entry.getByRole("button", heart).click();
  await pressed(entry.getByRole("button", heart));
  await entry.getByRole("button", { name: "Close" }).click();
  await expect(cards.getByText("New", { exact: true })).toHaveCount(2);
  await pressed(page.getByRole("button", heart));
  // Pressed on the card, taken back in the window.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const sent: string[] = [];
  await page.route("**/api/journal/*/favorite", async (route) => {
    sent.push(route.request().postData()!);
    await held;
    await route.continue();
  });
  await page.getByRole("button", heart).click();
  await expect.poll(() => sent).toHaveLength(1);
  await page.getByRole("button", heart).click();
  await pressed(page.getByRole("button", heart));
  release();
  await expect.poll(() => sent).toEqual(['{"favorite":false}', '{"favorite":true}']);
  await page.unroute("**/api/journal/*/favorite");
  await pressed(page.getByRole("button", heart));
  await names(page).first().click();
  await entry.getByRole("button", heart).click();
  await expect(entry.getByRole("button", heart)).toHaveAttribute("aria-pressed", "false");
  // Words being written stay, and can still be saved.
  const noticed = entry.getByLabel("What you noticed");
  await noticed.fill("It hums.");
  await entry.getByRole("button", heart).click();
  await pressed(entry.getByRole("button", heart));
  await entry.getByRole("button", heart).click();
  await expect(entry.getByRole("button", heart)).toHaveAttribute("aria-pressed", "false");
  await expect(noticed).toHaveValue("It hums.");
  await entry.getByRole("button", { name: "Save observations" }).click();
  await expect(entry.locator(".window-foot").getByText("Saved", { exact: true })).toBeVisible();
  await entry.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", heart)).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", heart).click();
  await pressed(page.getByRole("button", heart));

  await only.click();
  await expect(names(page)).toHaveText([name]);
  await expect(page).toHaveURL(/\?favorite=1&kind=both$/);
  await page.reload();
  await expect(names(page)).toHaveText([name]);
  // A change that fails goes back and says so.
  await page.route("**/api/journal/*/favorite", (route) => route.abort());
  await page.getByRole("button", heart).click();
  await expect(cards.getByRole("alert")).toBeVisible();
  await pressed(page.getByRole("button", heart));
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(cards).toHaveCount(3);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Not written about yet").check();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(cards).toHaveCount(2);
  await expect(page).toHaveURL(/\?unwritten=1&kind=both$/);
  // Words that were searched may be private, so the address never has them.
  await page.getByLabel("Search by name, title or observation").fill("harbor nowhere");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(cards).toHaveCount(0);
  expect(page.url()).not.toContain("harbor");
  // Back from another page keeps those words. A link to a new find does not, though its address is the same.
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await expect(page).toHaveURL(/\/notes/);
  await page.goBack();
  const words = page.getByLabel("Search by name, title or observation");
  await expect(words).toHaveValue("harbor nowhere");
});

test("BW-42: stepping through entries crosses spreads, and the journal follows", async ({ server, page }) => {
  await openReady(server, page, "/journal?kind=both");
  for (let at = 0; at < 4; at++) await addBook(page, `Tide ${at}`, { status: "finished" });
  await settle(page);
  await page.goto(`${server.url}/journal?kind=both`);
  await expect(names(page)).toHaveCount(6);
  const last = page.locator("main .specimen-card").last().getByRole("link");
  await last.click();
  const entry = page.getByRole("dialog");
  const title = entry.getByRole("heading", { level: 1 });
  const before = await title.textContent();
  const [previous, next] = ["Previous discovery", "Next discovery"].map((name) =>
    entry.getByRole("button", { name }),
  );
  await next!.press("Enter");
  await expect(title).not.toHaveText(before!);
  await expect(next!).toBeFocused();
  const crossed = await title.textContent();
  await next!.press("Enter");
  await expect(title).not.toHaveText(crossed!);
  await expect(next!).toHaveAttribute("aria-disabled", "true");
  await previous!.click();
  await expect(title).toHaveText(crossed!);
  await previous!.click();
  await expect(title).toHaveText(before!);
  await next!.click();
  await expect(title).toHaveText(crossed!);
  await page.keyboard.press("Escape");
  await expect(entry).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Page 2 of 2" })).toBeVisible();
  await expect(page.getByRole("link", { name: crossed!, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\?kind=both&page=2$/);
  // Every entry was opened before this second walk, so nothing is read again. Focus still finds the last one shown.
  await page.getByRole("link", { name: crossed!, exact: true }).click();
  await previous!.click();
  await expect(title).toHaveText(before!);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: before!, exact: true })).toBeFocused();
  // Across and back again draws the first spread anew, and focus still finds its entry.
  await page.getByRole("link", { name: before!, exact: true }).click();
  await next!.click();
  await expect(title).toHaveText(crossed!);
  await expect(page.locator(".journal-desk [role=group]")).toHaveAttribute("aria-label", "Page 2 of 2");
  await previous!.click();
  await expect(title).toHaveText(before!);
  await page.keyboard.press("Escape");
  await expect(entry).toHaveCount(0);
  await expect(page.getByRole("link", { name: before!, exact: true })).toBeFocused();
});

test("BW-43: a find is saved as a sharp picture that says nothing about its reader", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/journal");
  await addBook(page, "The Slow Harbor", { status: "reading" });
  await settle(page);
  const { id, name } = (await call<JournalPage>(page, "GET", "/journal")).specimens[0]!;
  await call(page, "PUT", `/journal/${id}`, {
    baseRevision: 1,
    nickname: "Secret Pip",
    observation: "It hums.",
  });
  await page.goto(`${server.url}/journal/${id}`);
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save as picture" }).click();
  const file = await waiting;
  // Named after the species and nothing else.
  expect(file.suggestedFilename()).toBe(`${name.toLowerCase().replaceAll(" ", "-")}.png`);
  const bytes = fs.readFileSync(await file.path());
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  // Every square of 32 by 32 has one color, so no edge was smoothed.
  const isSharp = await page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: 1024, height: 1024 });
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const colors = new Uint32Array(context.getImageData(0, 0, 1024, 1024).data.buffer);
      const isDrawn = new Set(colors).size > 2;
      return (
        isDrawn &&
        colors.every((color, at) => {
          const [x, y] = [at % 1024, Math.floor(at / 1024)];
          return color === colors[(y - (y % 32)) * 1024 + (x - (x % 32))];
        })
      );
    },
    `data:image/png;base64,${bytes.toString("base64")}`,
  );
  expect(isSharp).toBe(true);
  // Its own colors in their own places, as the entry shows them.
  const { recipe } = await call<{ recipe: SpecimenRecipe }>(page, "GET", `/journal/${id}`);
  const drawn = toRgba(drawSpecimen(recipe), specimenColors(recipe));
  const seen = await page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: 1024, height: 1024 });
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, 1024, 1024);
      return Array.from({ length: 1024 }, (_, at) => {
        const from = (Math.floor(at / 32) * 1024 + (at % 32)) * 32 * 4;
        return [...data.slice(from, from + 4)];
      }).flat();
    },
    `data:image/png;base64,${bytes.toString("base64")}`,
  );
  expect(seen).toEqual([...drawn]);
  // Its own 32 pixels, each 32 wide.
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1024, 1024]);
  for (const word of ["Pip", "Harbor", "hums"]) expect(bytes.includes(word)).toBe(false);
});

test("BW-42: writing about finds while stepping through those without words skips none", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/journal");
  for (let at = 0; at < 4; at++) await addBook(page, `Tide ${at}`, { status: "finished" });
  await settle(page);
  // Slow enough for the entry to open before the journal under it has turned.
  await page.route("**/api/spreads?*page=2", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue();
  });
  await page.goto(`${server.url}/journal?kind=both&unwritten=1`);
  await expect(names(page)).toHaveCount(6);
  // A step that cannot read the order says so, and the next press tries again.
  let isDown = true;
  await page.route("**/api/spreads/order?*", (route) => (isDown ? route.abort() : route.continue()));
  await names(page).first().click();
  const entry = page.getByRole("dialog");
  const title = entry.getByRole("heading", { level: 1 });
  const next = entry.getByRole("button", { name: "Next discovery" });
  const met: string[] = [];
  const first = (await title.textContent())!;
  await next.click();
  await expect(entry.getByRole("alert")).toBeVisible();
  await expect(title).toHaveText(first);
  isDown = false;
  await next.click();
  await expect(title).not.toHaveText(first);
  await entry.getByRole("button", { name: "Previous discovery" }).click();
  await expect(title).toHaveText(first);
  for (let at = 0; at < 8; at++) {
    if (at) {
      await expect(next).not.toHaveAttribute("aria-disabled", "true");
      await next.click();
      await expect(title).not.toHaveText(met.at(-1)!);
    }
    met.push((await title.textContent())!);
    if (at < 3) {
      await entry.getByLabel("What you noticed").fill("It hums.");
      await entry.getByRole("button", { name: "Save observations" }).click();
      await expect(entry.locator(".window-foot").getByText("Saved", { exact: true })).toBeVisible();
    }
  }
  expect(new Set(met).size).toBe(8);
  await expect(next).toHaveAttribute("aria-disabled", "true");
});

test("BW-42: a step finds what moved to an earlier spread after more than a page left the list", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/journal");
  for (let at = 0; at < 7; at++) await addBook(page, `Tide ${at}`, { status: "finished" });
  await settle(page);
  const all: { id: string; name: string }[] = [];
  for (const at of [1, 2, 3])
    all.push(...(await call<JournalSpread>(page, "GET", `/spreads?unwritten=1&page=${at}`)).flora);
  expect(all).toHaveLength(14);
  await page.goto(`${server.url}/journal?kind=both&unwritten=1`);
  await names(page).last().click();
  const entry = page.getByRole("dialog");
  const next = entry.getByRole("button", { name: "Next discovery" });
  const step = async (to: number) => {
    await next.click();
    await expect(page).toHaveURL(new RegExp(`${all[to]!.id}$`));
    await expect(entry.getByRole("heading", { level: 1 })).toHaveText(all[to]!.name);
  };
  await step(6);
  for (const { id } of all.slice(0, 7))
    await call(page, "PUT", `/journal/${id}`, { baseRevision: 1, nickname: "", observation: "It hums." });
  for (let to = 7; to < 14; to++) await step(to);
  await expect(next).toHaveAttribute("aria-disabled", "true");
  // Back over the ones that left the list, and on again to the end.
  const previous = entry.getByRole("button", { name: "Previous discovery" });
  for (let to = 12; to >= 0; to--) {
    await previous.click();
    await expect(page).toHaveURL(new RegExp(`${all[to]!.id}$`));
  }
  await expect(previous).toHaveAttribute("aria-disabled", "true");
  for (let to = 1; to < 14; to++) await step(to);
  await expect(next).toHaveAttribute("aria-disabled", "true");
});

test("BW-41: a link to a new find opens without the words of an earlier search", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const books = [(await addBook(page, "Orchard")).id, (await addBook(page, "Harbor")).id];
  const id = await addEssay(page, "Two gates", books, true);
  await settle(page);
  await page.goto(`${server.url}/journal?kind=wonders`);
  const words = page.getByLabel("Search by name, title or observation");
  await words.fill("nowhere");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();
  // Within the app, so the tab still remembers the search.
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  await page.getByRole("link", { name: "Two gates" }).first().click();
  await expect(page).toHaveURL(new RegExp(id));
  await page.getByRole("tab", { name: "Properties" }).click();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await page.getByRole("main").getByRole("link", { name: "Field Journal", exact: true }).click();
  await expect(page.getByRole("region", { name: "Artifacts and celestial events" })).toBeVisible();
  await expect(words).toHaveValue("");
  await expect(page).toHaveURL(/\/journal\?kind=wonders$/);
});

test("BW-42: closing after steps finds the last entry on the same spread, and a reload keeps the journal's place", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/journal");
  for (let at = 0; at < 4; at++) await addBook(page, `Tide ${at}`, { status: "finished" });
  await settle(page);
  await page.goto(`${server.url}/journal?kind=flora&view=grid`);
  await expect(names(page)).toHaveCount(8);
  await names(page).first().press("Enter");
  const entry = page.getByRole("dialog");
  const title = entry.getByRole("heading", { level: 1 });
  for (const at of [1, 2]) {
    await entry.getByRole("button", { name: "Next discovery" }).click();
    await expect(title).toHaveText((await names(page).nth(at).textContent())!);
  }
  await page.keyboard.press("Escape");
  await expect(names(page).nth(2)).toBeFocused();
  // Without steps, focus goes back to the entry that was opened, as after any window.
  await names(page).nth(3).press("Enter");
  await expect(title).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(names(page).nth(3)).toBeFocused();

  // The tab forgets on a reload elsewhere, and Back still has the address to go by.
  await names(page).first().click();
  await expect(title).toBeVisible();
  await page.goto(`${server.url}/notes`);
  await page.reload();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\?kind=flora&view=grid$/);
  await expect(names(page)).toHaveCount(8);
});
