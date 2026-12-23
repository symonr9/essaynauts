import type { Locator, Page } from "@playwright/test";
import type { Book } from "../../src/features/library/shared/library";
import type { JournalPage, Settled } from "../../src/features/worlds/shared/worlds";
import { changeSettings, expect, openReady, test } from "./support/app";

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
  const { specimens } = await call<JournalPage>(page, "GET", `/journal?${query}`);
  const names = (kind: string) =>
    specimens.filter((one) => one.kind === kind).map((one) => one.nickname || one.name);
  return [...names("fauna"), ...names("flora")];
}

const names = (page: Page) => page.locator("main .specimen-card .journal-name");
const pressed = (locator: Locator) => expect(locator).toHaveAttribute("aria-pressed", "true");

async function importOne(page: Page, base: string) {
  await page.goto(`${base}/library/import`);
  await page.getByLabel("Exported file (CSV)").setInputFiles({
    name: "goodreads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Book Id,Title,Author,Exclusive Shelf\n81001,The Orchard Gate,A. Vale,to-read"),
  });
  await page.getByLabel("When you exported it").fill("2026-05-01");
  await page.getByRole("button", { name: "Preview the import" }).click();
  await page.getByRole("button", { name: "Import 1 book", exact: true }).click();
  await expect(page.getByRole("link", { name: "See what you found" })).toBeVisible();
}

test("BW-23 and LIB-07: every view of the Field Journal shows the same records in the same order", async ({
  server,
  page,
}) => {
  test.setTimeout(180_000);
  await openReady(server, page, "/journal");
  const harbor = await addBook(page, "The Slow Harbor", { status: "finished" });
  const orchard = await addBook(page, "A Winter Orchard", { status: "reading" });
  await addEssay(page, "Harbor Lights", [harbor.id], true);
  await addEssay(page, "Loose Thoughts", [], true);
  const draft = await addEssay(page, "The Tide Clock", [orchard.id]);
  await importOne(page, server.url);
  await settle(page);
  await page.goto(`${server.url}/journal`);

  const fauna = page.getByRole("region", { name: "Fauna" });
  const flora = page.getByRole("region", { name: "Flora" });
  await pressed(page.getByRole("button", { name: "Journal", exact: true }));
  await expect(fauna.locator(".specimen-card")).toHaveCount(2);
  await expect(flora.locator(".specimen-card")).toHaveCount(3);
  const locked = fauna.locator(".journal-locked");
  await expect(locked).toHaveCount(1);
  await expect(locked).toContainText("Keep writing The Tide Clock to meet it");
  await expect(locked.getByRole("link", { name: "The Tide Clock" })).toHaveAttribute(
    "href",
    `/essays/${draft}`,
  );
  await expect(fauna.locator(".specimen-card", { hasText: "No source" })).toHaveCount(1);
  await expect(fauna).toContainText("No observation yet");
  await expect(page.getByRole("link", { name: "New discoveries from your import" })).toHaveAttribute(
    "href",
    "/library/discoveries",
  );

  // Sort and view are switches beside the search, and every combination keeps one order.
  const sorts = {
    "Name, ascending": "name",
    "Date found, descending": "found",
    "Source, ascending": "book",
  } as const;
  for (const [sort, value] of Object.entries(sorts)) {
    await page.getByRole("button", { name: sort, exact: true }).click();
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
  await expect(page.getByText("No plants or creatures match.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Search by name, title or observation")).toHaveValue("");
  await expect(page.getByLabel("Home")).toHaveValue("");
  await pressed(worlds.getByRole("button", { name: "All worlds" }));
  await expect(names(page)).toHaveCount(5);

  // The Filters panel takes the same fields the old form did.
  await page.getByLabel("Found until").fill("2000-01-01");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("No plants or creatures match.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Filters/ })).toContainText("1");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(names(page)).toHaveCount(5);
});

test("BW-23: the journal turns its pages and keeps long words inside them", async ({ server, page }) => {
  test.setTimeout(180_000);
  await openReady(server, page, "/journal");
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
  await page.goto(`${server.url}/journal`);
  await page.getByRole("button", { name: "Flora only" }).click();
  await expect(names(page)).toHaveCount(48);
  const first = page.locator(".specimen-card").first();
  await expect(first.locator(".journal-observation")).toContainText("It leans toward the window");
  const height = (await first.boundingBox())!.height;
  expect(height).toBeLessThan(400);

  const shown = await names(page).allTextContents();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(names(page)).toHaveCount(2);
  expect(shown).not.toContain(await names(page).first().textContent());
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(names(page)).toHaveText(shown);

  await page.setViewportSize({ width: 320, height: 800 });
  for (const theme of ["day", "night"]) {
    await changeSettings(server, page, { theme });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(names(page)).toHaveCount(48);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect({ theme, fits }).toEqual({ theme, fits: true });
    // The paper and its words differ in each theme, and the art keeps its night sky.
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
    page.getByText("Start something in your library to find your first plant.", { exact: false }),
  ).toBeVisible();
  await expect(page.locator("main .specimen-card")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Fauna" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New discoveries from your import" })).toHaveCount(0);

  await addBook(page, "The Slow Harbor", { status: "finished" });
  await settle(page);
  await page.reload();
  await expect(page.getByRole("region", { name: "Flora" }).locator(".specimen-card")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Fauna" })).toContainText("No Fauna yet");
});

test("BW-23: names stay when art cannot be drawn, and nothing moves with reduced motion", async ({
  server,
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openReady(server, page, "/journal");
  await addBook(page, "The Slow Harbor", { status: "finished" });
  await settle(page);
  await page.reload();
  await expect(names(page)).toHaveCount(2);
  for (const name of await names(page).allTextContents()) expect(name.trim()).not.toBe("");
  for (const view of ["Grid", "List", "Journal"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await expect(names(page)).toHaveCount(2);
  }
  await page.getByRole("button", { name: "Name, ascending", exact: true }).click();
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
  await page.goto(`${server.url}/journal`);
  await expect(page.getByText("Complete an essay about two works")).toBeVisible();
  const words = "Leave the gate open.";
  const note = await call<{ id: string }>(page, "POST", "/notes", {
    kind: "quote",
    text: words,
    bookId: books[0],
  });
  const subject = await call<{ id: string }>(page, "POST", "/subjects", { name: "Trust" });
  const saved = await call<{ artifacts: string[] }>(page, "POST", "/reflections", {
    claim: "Patience is a choice.",
    text: "It holds.",
    from: { kind: "subject", id: subject.id },
    evidence: [{ noteId: note.id, start: 0, end: words.length, words }],
  });
  await page.goto(`${server.url}/subjects/${subject.id}`);
  await expect(page.getByText(`Artifact found: ${saved.artifacts[0]}.`)).toBeVisible();

  const id = await addEssay(page, "Two gates", books, true);
  await page.goto(`${server.url}/essays/${id}`);
  await settle(page);
  const complete = page.getByRole("button", { name: "Mark complete" });
  await page.getByRole("tab", { name: "Properties" }).click();
  await complete.click();
  await expect(page.getByRole("status").filter({ hasText: "You saw the" })).toBeVisible();

  await page.goto(`${server.url}/journal`);
  const leaf = page.getByRole("region", { name: "Artifacts and celestial events" });
  await expect(leaf.getByRole("listitem")).toHaveCount(2);
  await expect(
    leaf.getByText(/Celestial event · (Orchard and Harbor|Harbor and Orchard) · found/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Artifacts and skies" }).click();
  await expect(page.getByRole("heading", { name: "Fauna", exact: true })).toHaveCount(0);
  await expect(leaf.getByRole("listitem")).toHaveCount(2);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
