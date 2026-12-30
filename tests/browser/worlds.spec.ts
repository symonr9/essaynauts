import type { Page } from "@playwright/test";
import type { JournalPage } from "../../src/features/worlds/shared/worlds";
import { changeSettings, expect, openReady, sortBy, test } from "./support/app";
import { writeIn } from "./support/essay";
import { addBook, call } from "./support/finds";

/** Colors actually painted on the first picture inside an element, and whether the space around it is clear. */
const painted = (page: Page, selector: string) =>
  page
    .locator(`${selector} canvas`)
    .first()
    .evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const colors = new Set<string>();
      const alphas = new Set<number>();
      for (let at = 0; at < data.length; at += 4) {
        alphas.add(data[at + 3]!);
        if (data[at + 3]) colors.add(`${data[at]},${data[at + 1]},${data[at + 2]}`);
      }
      const { width } = canvas.getBoundingClientRect();
      const { imageRendering } = getComputedStyle(canvas);
      return { colors: colors.size, alphas: [...alphas].sort(), scale: width / canvas.width, imageRendering };
    });

const names = (page: Page) => page.locator("main .specimen-card .journal-name > :first-child");
const picture = (canvas: HTMLCanvasElement) => canvas.toDataURL();

/** Open the planet that the first work brought. */
async function openPlanet(page: Page, url: string, title: string, more: Record<string, unknown> = {}) {
  const { earned } = await addBook(page, title, more);
  await page.goto(`${url}/planets/${earned.planets[0]!}`);
}

test("BW-01: every view of the library shows the same works in the same order, and a series as covers", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await addBook(page, "The Night Ferry (Harbors, #3)", { status: "finished" });
  await addBook(page, "A Winter Orchard", { status: "reading" });
  await addBook(page, "The Slow Harbor (Harbors, #1)");
  await page.reload();
  const titles = page.locator("main li h2.serif");
  const order = ["The Slow Harbor (Harbors, #1)", "A Winter Orchard", "The Night Ferry (Harbors, #3)"];
  await expect(titles).toHaveText(order);
  await expect(page.getByRole("button", { name: "Relaxed cards" })).toHaveAttribute("aria-pressed", "true");
  await sortBy(page, "Title");
  const sorted = ["A Winter Orchard", "The Night Ferry (Harbors, #3)", "The Slow Harbor (Harbors, #1)"];
  for (const view of ["Compact grid", "List", "Relaxed cards"]) {
    await page.getByRole("button", { name: view }).click();
    await expect(page.getByRole("button", { name: view })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("group", { name: "View" }).locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(titles).toHaveText(sorted);
  }
  await page.getByRole("link", { name: "The Night Ferry (Harbors, #3)" }).press("Enter");
  const series = page.getByRole("region", { name: "Harbors" });
  await expect(series.getByRole("listitem")).toHaveText([
    /The Slow Harbor.*1$/,
    /Not in your library.*2$/,
    /The Night Ferry.*3$/,
  ]);
  await series.getByRole("link", { name: /The Slow Harbor/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Slow Harbor (Harbors, #1)");
});

test("BW-09: names and links work when pictures cannot be drawn", async ({ server, page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openReady(server, page, "/library");
  const { earned } = await addBook(page, "The Last Orchard", { flora: 1 });
  const [home] = earned.planets;
  const { specimens } = await call<JournalPage>(page, "GET", "/journal");
  await call(page, "POST", "/planets/place", { moves: [{ id: specimens[0]!.id, to: home }] });
  await page.goto(`${server.url}/planets/${home}`);
  await expect(page.getByText(/an old orchard/i).first()).toBeVisible();
  // A resident opens in a window over its planet.
  await page.getByRole("region", { name: "Lives here" }).getByRole("link").click();
  const entry = page.getByRole("dialog");
  await expect(entry.getByRole("heading", { name: "Natural history" })).toBeVisible();
  await expect(entry.locator("dl").first()).toContainText("Water");
  await expect(entry.locator("dl").last()).toContainText("Height");
});

test("BW-21: a reader adds one thing that stayed with them", async ({ server, page }) => {
  await openReady(server, page, "/library");
  await openPlanet(page, server.url, "The Winter Crossing");
  const view = page.getByRole("region", { name: "This planet" });
  const plain = await page.locator(".planet-about canvas").first().evaluate(picture);
  const before = await painted(page, ".planet-about");
  expect(before).toMatchObject({ scale: 4, imageRendering: "pixelated" });
  await page.getByText("What stayed with you?").click();
  await page.getByRole("button", { name: "Add it", exact: true }).click();
  await expect(page.getByText("Choose something first.")).toBeVisible();
  await page.getByLabel("Something to add to this planet").selectOption({ label: "Gardens and orchards" });
  await page.getByRole("button", { name: "Add it", exact: true }).click();
  await expect.poll(() => page.locator(".planet-about canvas").first().evaluate(picture)).not.toBe(plain);
  await expect(view).toContainText("stands in the distance, because something like it stayed with you");
  await expect(page.getByText("What stayed with you?")).toHaveCount(0);
});

test("BW-05 and BW-18: a journal entry keeps the reader's own words", async ({ server, page }) => {
  await openReady(server, page, "/journal?kind=both");
  await addBook(page, "The Slow Harbor", { flora: 2 });
  await page.reload();
  const entries = page.locator(".specimen-card");
  await expect(entries).toHaveCount(2);
  const { specimens } = await call<JournalPage>(page, "GET", "/journal");
  for (const [at, { tier }] of specimens.entries()) {
    await expect(entries.nth(at)).toContainText(`${tier[0]!.toUpperCase()}${tier.slice(1)} Flora`);
  }
  const species = await entries.first().getByRole("link").textContent();
  await entries.first().getByRole("link").click();
  const shown = page.getByRole("dialog");
  await expect(shown.getByRole("heading", { level: 1 })).toHaveText(species!);
  expect(await painted(page, ".journal-spread")).toMatchObject({ alphas: [0, 255] });
  for (const trait of ["Size", "Light", "Water", "Height", "Spreads by"]) {
    await expect(page.locator("dt", { hasText: new RegExp(`^${trait}$`) })).toBeVisible();
  }

  await server.fault("abort");
  await page.getByLabel("Nickname").fill("Pip");
  await page.getByLabel("What you noticed").fill("It leans toward the window.");
  await page.getByRole("button", { name: "Save observations" }).click();
  await expect(shown.getByRole("alert").filter({ hasText: "Your changes are still here." })).toBeVisible();
  await server.fault("clear");
  await shown.getByRole("link", { name: "The Slow Harbor" }).first().click();
  await expect(shown).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "The Slow Harbor" })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Nickname")).toHaveValue("Pip");
  await page.getByRole("button", { name: "Save observations" }).click();
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  await expect(shown.getByRole("heading", { level: 1 })).toHaveText("Pip");

  const path = new URL(page.url()).pathname;
  await server.stop();
  await server.start();
  // On a page of its own the entry has room for the large picture.
  await openReady(server, page, path);
  expect(await painted(page, ".journal-spread")).toMatchObject({ alphas: [0, 255], scale: 8 });
  await expect(page.getByLabel("What you noticed")).toHaveValue("It leans toward the window.");
  await page.goto(`${server.url}/journal?kind=both`);
  await page.getByLabel("Search by name, title or observation").fill("toward the window");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText(species!);
});

test("BW-06, BW-07 and BW-14: one empty place becomes one creature without interrupting writing", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const { id } = await addBook(page, "The Slow Harbor", { status: "reading" });
  await page.goto(`${server.url}/essays/new?book=${id}`);
  // The creature lives under Properties in the sidebar.
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  const creature = side.getByRole("region", { name: "Fauna" });
  await side.getByRole("tab", { name: "Properties" }).click();
  await expect(creature.getByText("Not found yet")).toBeVisible();
  await expect(creature).not.toContainText(/Common|Rare|Mythical/);
  await expect(creature.locator(".art-unshaped")).toBeVisible();
  await expect(creature.locator("canvas")).toHaveCount(0);

  // Art that never arrives holds back neither the text nor its save.
  let asked = 0;
  await page.route("**/api/worlds/settle", () => void asked++);
  await page.reload();
  await expect.poll(() => asked).toBeGreaterThan(0);
  const text = page.getByRole("textbox", { name: "Essay text" });
  await text.click();
  await page.keyboard.type("The tide keeps its own clock.");
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  await page.unroute("**/api/worlds/settle");
  await page.reload();
  await expect(text).toContainText("The tide keeps its own clock.");
  await side.getByRole("tab", { name: "Properties" }).click();
  await expect(creature.getByText(/^\d+ of 500 words$/)).toBeVisible();

  await writeIn(page, "Markdown");
  await page.getByLabel("Essay text in Markdown").fill("tide ".repeat(500));
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  // Not now leaves it for later, with a few planets that would suit it.
  const picker = page.getByRole("dialog", { name: "You found new Fauna" });
  await expect(picker).toContainText(/(Common|Rare|Mythical) Fauna · Not placed yet/);
  await picker.getByRole("button", { name: "Not now" }).click();
  await expect(creature).toContainText("Not placed yet");
  await creature.getByRole("button", { name: /^Place on .*, 0 of 12$/ }).click();
  await expect(creature.getByRole("link", { name: /^Lives on / })).toBeVisible();
  await side.getByRole("button", { name: "Mark complete" }).click();
  await expect(side.getByText("Complete", { exact: true })).toBeVisible();
  const name = await creature.locator(".essay-fauna-name").textContent();
  await page.goto(`${server.url}/journal?kind=both`);
  await page.getByRole("button", { name: "Fauna only" }).click();
  await expect(page.locator(".specimen-card")).toHaveCount(1);
  await expect(names(page)).toHaveText(name!);
});

test("BW-19: motion is brief, optional and never moves a target", async ({ server, page }) => {
  const moving = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((item) => getComputedStyle(item).animationName);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openReady(server, page);
  await changeSettings(server, page, { motion: "system" });
  await addBook(page, "A Winter Orchard", { flora: 1 });
  await page.goto(`${server.url}/planets`);
  const link = page.locator(".planet-card .card-link");
  await expect(link).toBeVisible();
  expect(await moving(".planet-card .art")).toBe("none");
  const box = await link.boundingBox();
  await link.hover();
  await expect.poll(() => moving(".planet-card .art")).toBe("drift");
  expect(await link.boundingBox()).toEqual(box);
  await page.mouse.move(0, 0);
  await expect.poll(() => moving(".planet-card .art")).toBe("none");

  await page.goto(`${server.url}/journal?kind=both`);
  await names(page).first().click();
  await expect(page.locator(".gesture canvas")).toHaveCount(2);
  expect(await moving(".gesture > :last-child")).toBe("gesture-move");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await moving(".gesture > :last-child")).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await changeSettings(server, page, { motion: "reduced" });
  await page.reload();
  await expect(page.locator(".gesture canvas")).toHaveCount(2);
  expect(await moving(".gesture > :last-child")).toBe("none");
  await expect(page.locator("dl").first()).toContainText("Water");
});

test("O-03: planets and entries fit a narrow window in both themes", async ({ server, page }) => {
  await openReady(server, page, "/library");
  const { id, earned } = await addBook(page, "The Night Ferry (Harbors, #3)", {
    flora: 2,
    edition: { contents: "The Bell\nA Letter", pages: 900 },
  });
  await page.reload();
  await page.setViewportSize({ width: 320, height: 800 });
  const fits = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  for (const theme of ["day", "night"]) {
    await changeSettings(server, page, { theme });
    const planet = `/planets/${earned.planets[0]!}`;
    for (const path of ["/planets", planet, `/library/${id}`, "/journal", "/journal?kind=both"]) {
      await page.goto(server.url + path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(
        page
          .locator(
            path === "/journal" ? "main .empty" : path.startsWith("/library") ? "main h1" : "main canvas",
          )
          .first(),
      ).toBeVisible();
      expect({ path, theme, fits: await fits() }).toEqual({ path, theme, fits: true });
    }
  }
  await names(page).first().click();
  await expect(page.locator(".gesture")).toBeVisible();
  expect(await fits()).toBe(true);
  const [art, frame] = [page.locator(".gesture"), page.locator(".journal-spread .sky")];
  expect((await art.boundingBox())!.width).toBeLessThanOrEqual((await frame.boundingBox())!.width);
});

test("BW-06: a late creature never moves what the writer reaches for", async ({ server, page }) => {
  await openReady(server, page, "/essays/new");
  await page.waitForURL(/essays\/(?!new)/);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/essays\/[^/]+\/worlds$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "Properties" }).click();
  const target = side.getByRole("button", { name: "Unlock Fauna" });
  const before = await target.boundingBox();
  release();
  await expect(side.getByText("Not found yet")).toBeVisible();
  expect((await target.boundingBox())!.y).toBeCloseTo(before!.y, 0);
});

test("BW-06: art that arrives in the essay header leaves the toolbar where it was", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const { id } = await addBook(page, "The Slow Harbor");
  await page.goto(`${server.url}/essays/new?book=${id}`);
  await page.waitForURL(/essays\/(?!new)/);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/essays\/[^/]+\/worlds$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  const markdown = page.getByRole("button", { name: "Markdown", exact: true });
  await expect(page.locator(".essay-pill .art-missing").first()).toBeVisible();
  const before = await markdown.boundingBox();
  // A press that begins before the art and ends after it still counts.
  await markdown.hover();
  await page.mouse.down();
  release();
  await expect(page.locator(".essay-pill .art-unshaped")).toBeVisible();
  expect(await markdown.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(markdown).toHaveAttribute("aria-pressed", "true");
});

test("BW-26: older addresses of worlds lead to planets", async ({ server, page }) => {
  await openReady(server, page, "/worlds");
  await expect(page).toHaveURL(`${server.url}/planets`);
  const { id, earned } = await addBook(page, "The Slow Harbor");
  const other = await addBook(page, "A Winter Orchard");
  for (const path of [`/worlds/${id}`, `/library/${id}?tab=world`]) {
    await page.goto(server.url + path);
    await expect(page).toHaveURL(`${server.url}/planets/${earned.planets[0]!}`);
    await expect(page.getByRole("region", { name: "This planet" })).toBeVisible();
  }
  // One that led to no planet leads to itself.
  await page.goto(`${server.url}/worlds/${other.id}`);
  await expect(page).toHaveURL(`${server.url}/library/${other.id}`);
});

test("BW-28 and BW-29: the reader tries other looks, keeps one and takes it back", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  const description = "A lighthouse in the snow, a stopped clock and a desert road.";
  await openPlanet(page, server.url, "The Keeper", { description });
  const globe = page.locator(".planet-about canvas");
  await expect(globe).toBeVisible();
  const first = await globe.evaluate(picture);
  await page.getByRole("button", { name: "Change this planet" }).click();
  const dialog = page.getByRole("dialog", { name: /^Change / });
  await expect(dialog.getByRole("button", { name: "Keep this look" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await dialog.getByRole("button", { name: "Surprise me" }).click();
  await expect(dialog.getByText("Imagined by chance, apart from its details.")).toBeVisible();
  await dialog.getByLabel("Shape").selectOption({ label: "Broken" });
  await expect(dialog.getByText("Shaped by you.", { exact: false })).toBeVisible();
  // A look that only a button changed is asked about too.
  await page.mouse.click(4, 4);
  await page.getByRole("button", { name: "Keep editing" }).click();
  // Nothing outside the dialog changes until the reader keeps it.
  expect(await globe.evaluate(picture)).toBe(first);
  const tried = await dialog.locator("canvas").evaluate(picture);
  await dialog.getByRole("button", { name: "Keep this look" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => globe.evaluate(picture)).toBe(tried);
  await page.getByRole("button", { name: "Undo the last change" }).click();
  await expect(page.getByText("Back to the previous look.")).toBeVisible();
  await expect.poll(() => globe.evaluate(picture)).toBe(first);
});

test("BW-28: sliders and styles show a sample and are kept", async ({ server, page }) => {
  await openReady(server, page, "/settings#worlds");
  const sample = page
    .getByRole("img", { name: /^An example planet/ })
    .locator("canvas")
    .first();
  const before = await sample.evaluate(picture);
  await page.getByRole("radio", { name: /^Dreamlike/ }).check();
  await expect.poll(() => sample.evaluate(picture)).not.toBe(before);
  await page.getByText("Advanced", { exact: true }).filter({ visible: true }).click();
  const luck = page.getByRole("slider", { name: "Chance of rare Fauna" });
  // Passing through a style's own values keeps the controls open and the slider in hand.
  const fantasy = page.getByRole("slider", { name: "Fantasy" });
  await fantasy.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await expect(fantasy).toBeFocused();
  await luck.focus();
  await page.keyboard.press("End");
  await expect(luck).toHaveAttribute("aria-valuetext", /^Rare 67%, Mythical 7%$/);
  await expect(page.getByRole("radio", { name: /^Your own/ })).toBeChecked();
  await expect
    .poll(async () => (await call<{ worlds: object }>(page, "GET", "/settings")).worlds)
    .toMatchObject({ fantasy: 90, faunaLuck: 10 });
  await page.reload();
  await page.getByText("Advanced", { exact: true }).filter({ visible: true }).click();
  await expect(luck).toHaveValue("10");
});

test("BW-34: an essay's words shape its Fauna, and its entry shows which ones", async ({ server, page }) => {
  await openReady(server, page, "/");
  // Real animals only, so an essay about wolves finds a wolf.
  await changeSettings(server, page, {
    worlds: { ...(await call<{ worlds: object }>(page, "GET", "/settings")).worlds, fantasy: 0 },
  });
  await page.goto(`${server.url}/essays/new`);
  await writeIn(page, "Markdown");
  await page
    .getByLabel("Essay text in Markdown")
    .fill("The wolf crosses a frozen river with a letter and mourns. ".repeat(60));
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  const link = side.locator(".essay-creature a");
  await expect(link).toHaveText(/Wolf$/);
  await page.goto(`${server.url}${await link.getAttribute("href")}`);

  const words = page.getByRole("region", { name: "From your words" });
  await expect(words.getByText("wolf", { exact: false }).first()).toBeVisible();
  await expect(words.locator("dt")).toContainText(["Creature", "Carries"]);
  await words.getByText(/^All \d+ keywords$/).click();
  await expect(words.locator("details p")).toContainText("river");
  const home = page.getByRole("img", { name: /^A wolf .*in a forest\.$/ });
  await expect(home).toBeVisible();
  expect(await painted(page, ".journal-spread")).toMatchObject({ scale: 3, imageRendering: "pixelated" });

  await page.setViewportSize({ width: 360, height: 740 });
  expect(await painted(page, ".journal-spread")).toMatchObject({ scale: 2 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${server.url}/settings#worlds`);
  await page.getByText("Advanced", { exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("slider", { name: "Keywords that shape Fauna" })).toHaveAttribute(
    "aria-valuetext",
    "40 from a 500-word essay",
  );
});
