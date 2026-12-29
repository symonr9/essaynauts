import type { Locator, Page } from "@playwright/test";
import { changeSettings, expect, openReady, test } from "./support/app";

/** How light a color is, from 0 for black to 1 for white. */
const lightness = (on: Locator, property: "backgroundColor" | "color") =>
  on.evaluate((element, name) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const paint = canvas.getContext("2d")!;
    // What shows through a clear background is what the element stands on.
    const under: string[] = [];
    for (let at: Element | null = element; at; at = at.parentElement) {
      under.unshift(getComputedStyle(at).backgroundColor);
      if (name === "color") break;
    }
    if (name === "color") under.push(getComputedStyle(element).color);
    for (const color of under) {
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
    }
    const [red, green, blue] = paint.getImageData(0, 0, 1, 1).data;
    return (0.2126 * red! + 0.7152 * green! + 0.0722 * blue!) / 255;
  }, property);

async function call<T>(page: Page, path: string, data: object): Promise<T> {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const { origin } = new URL(page.url());
  const reply = await page.request.post(`${origin}/api${path}`, {
    data,
    headers: { origin, "x-essaynauts-key": key },
  });
  expect(reply.status(), path).toBe(200);
  return (await reply.json()) as T;
}

for (const theme of ["day", "night"] as const) {
  test(`UI-17: every ground for planets, Flora and Fauna follows ${theme}`, async ({ server, page }) => {
    await openReady(server, page);
    const book = await call<{ id: string }>(page, "/books", {
      title: "The Slow Harbor",
      author: "A. Vale",
      status: "finished",
    });
    const essay = await call<{ id: string }>(page, "/essays", { books: [book.id] });
    await changeSettings(server, page, { theme });

    /** Pale by day and dark by night, with words that stand out from it. */
    const follows = async (ground: Locator) => {
      await expect(ground).toBeVisible();
      const shade = await lightness(ground, "backgroundColor");
      if (theme === "day") expect(shade).toBeGreaterThan(0.7);
      else expect(shade).toBeLessThan(0.3);
      expect(Math.abs(shade - (await lightness(ground, "color")))).toBeGreaterThan(0.35);
    };

    await page.goto(`${server.url}/essays/${essay.id}`);
    await follows(page.locator(".essay-pill"));
    await page.getByRole("button", { name: "Focus", exact: true }).click();
    await page.mouse.move(0, 0);
    await follows(page.getByRole("button", { name: "Leave focus" }));

    await page.goto(`${server.url}/library`);
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await follows(page.getByRole("list", { name: "Your library" }));

    await page.goto(`${server.url}/library/${book.id}?tab=world`);
    await follows(page.locator(".scene").first());
  });
}

test("UI-18: tabs stand beside a wide panel, keep their place and become a row in a narrow window", async ({
  server,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openReady(server, page, "/notes");
  const tabs = page.getByRole("tablist", { name: "Notes" });
  await expect(tabs).toHaveAttribute("aria-orientation", "vertical");
  const panel = page.getByRole("tabpanel");
  const box = async (on: Locator) => (await on.boundingBox())!;
  expect((await box(tabs)).x + (await box(tabs)).width).toBeLessThan((await box(panel)).x);
  const before = await box(tabs);

  // Subjects have another toolbar than notes, and the tabs stay under the pointer.
  await page.getByRole("tab", { name: "All notes" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("tab", { name: "All quotes" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("tab", { name: "All subjects" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("New subject")).toBeVisible();
  expect((await box(tabs)).y).toBe(before.y);

  // What the reader typed survives the change of layout.
  await page.getByLabel("New subject").fill("The sea");
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(tabs).not.toHaveAttribute("aria-orientation");
  await expect(page.getByLabel("New subject")).toHaveValue("The sea");
  expect((await box(tabs)).y + (await box(tabs)).height).toBeLessThanOrEqual((await box(panel)).y);
  await page.getByRole("tab", { name: "All subjects" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "All reflections" })).toBeFocused();

  const title = "The Extraordinarily Long and Winding Account of the Harbor at Low Water";
  const book = await call<{ id: string }>(page, "/books", { title, author: "A. Vale", status: "finished" });
  await call(page, "/notes", { kind: "quote", text: "The tide had taken the lower steps.", bookId: book.id });
  await call(page, "/essays", { title, books: [book.id] });
  for (const path of ["/notes", "/essays", `/library/${book.id}`]) {
    await page.goto(server.url + path);
    await expect(
      page
        .getByRole("tabpanel")
        .getByText(/lower steps|Extraordinarily/)
        .first(),
    ).toBeVisible();
    for (const width of [1440, 1120, 720, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test("PRM-06: a small prompt sits with the essays and opens on the prompt page", async ({ server, page }) => {
  await openReady(server, page);
  await call(page, "/books", { title: "The Slow Harbor", author: "A. Vale", status: "finished" });
  await page.goto(`${server.url}/essays`);
  const card = page.getByRole("region", { name: "Writing prompt" });
  const words = card.locator("p.serif");
  await expect(words).not.toBeEmpty();
  const first = await words.textContent();
  const another = card.getByRole("button", { name: "Another prompt" });
  await another.press("Enter");
  await expect(words).not.toHaveText(first!);
  await expect(another).toBeFocused();
  const second = await words.textContent();

  // It is there again after another tab, with the same question.
  await page.getByRole("tab", { name: "Archive" }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("tab", { name: "Essays" }).click();
  await expect(words).toHaveText(second!);

  // A failure is said aloud, and the prompt on screen stays.
  await page.route("**/api/prompts/next", (route) => route.abort());
  await another.click();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(words).toHaveText(second!);
  await page.unroute("**/api/prompts/next");

  await card.getByRole("link", { name: "Open the prompt page" }).click();
  await expect(page.getByRole("tab", { name: "New prompt" })).toHaveAttribute("aria-selected", "true");
  const offer = page.getByRole("region", { name: "Your prompt", exact: true });
  await expect(offer.locator(".quote-text")).toHaveText(second!);
  await expect(offer.getByRole("article", { name: "The Slow Harbor" })).toBeVisible();

  await page.getByRole("tab", { name: "Essays" }).click();
  await card.getByRole("button", { name: "Start a draft" }).click();
  await expect(page.getByRole("complementary", { name: "Your prompt" })).toContainText(second!);
});

test("PRM-06: the small prompt keeps its quote behind another tab", async ({ server, page }) => {
  await openReady(server, page);
  const book = await call<{ id: string }>(page, "/books", {
    title: "The Slow Harbor",
    author: "A. Vale",
    status: "finished",
  });
  for (let at = 1; at <= 8; at++)
    await call(page, "/notes", {
      kind: "quote",
      text: `The harbor light went out ${at} times.`,
      bookId: book.id,
    });
  await page.goto(`${server.url}/essays`);
  const card = page.getByRole("region", { name: "Writing prompt" });
  const [words, quote] = [card.locator("p.serif"), card.locator("blockquote")];
  await expect(words).not.toBeEmpty();
  for (let turn = 0; turn < 40 && !(await quote.count()); turn++) {
    const before = await words.textContent();
    await card.getByRole("button", { name: "Another prompt" }).click();
    await expect(words).not.toHaveText(before!);
  }
  const kept = await quote.textContent();
  let draws = 0;
  page.on("request", (request) => void (draws += Number(request.url().endsWith("/prompts/next"))));
  for (let visit = 0; visit < 3; visit++) {
    await page.getByRole("tab", { name: "Archive" }).click();
    await expect(card).toHaveCount(0);
    await page.getByRole("tab", { name: "Essays" }).click();
    await expect(quote).toHaveText(kept!);
  }
  expect(draws).toBe(0);
});
