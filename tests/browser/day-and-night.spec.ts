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
    // The chosen tab opens onto the page, and the others stand back from it.
    const chosen = page.getByRole("tab", { name: "World" });
    const other = page.getByRole("tab", { name: "Your reading" });
    for (const tab of [chosen, other]) await follows(tab);
    const fill = (on: Locator) => lightness(on, "backgroundColor");
    expect(await fill(chosen)).toBeCloseTo(await fill(page.locator("body")), 2);
    expect(Math.abs((await fill(chosen)) - (await fill(other)))).toBeGreaterThan(0.02);
  });
}
