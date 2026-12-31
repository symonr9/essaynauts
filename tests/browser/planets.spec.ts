import type { Locator, Page } from "@playwright/test";
import type { PlanetPage, Related } from "../../src/features/worlds/shared/planets";
import type { JournalPage } from "../../src/features/worlds/shared/worlds";
import { changeSettings, expect, openMore, openReady, test } from "./support/app";
import { addBook, call, growFlora, unlockFauna } from "./support/finds";

// PLANET-02 to PLANET-12. Finding planets and plants, being told, and choosing where finds live.

const found = (page: Page) => page.getByRole("dialog", { name: "You discovered a planet" });
const picker = (page: Page) => page.getByRole("dialog", { name: /^Place / });
const toast = (page: Page) => page.getByRole("region", { name: "Messages" }).getByRole("group");
const cards = (page: Page) => page.locator(".planet-card");
const strip = (page: Page) => page.getByRole("region", { name: "Not placed yet" });
const planets = async (page: Page) =>
  (await call<PlanetPage>(page, "GET", "/planets?sort=found&dir=asc")).planets;
const finds = async (page: Page) => (await call<JournalPage>(page, "GET", "/journal")).specimens;

/** How much of a small picture is drawn. */
async function pixels(from: Locator) {
  const canvas = from.locator("canvas");
  await expect(canvas).toBeVisible();
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext("2d")!.getImageData(0, 0, element.width, element.height);
    return data.filter((value, at) => at % 4 === 3 && value > 0).length;
  });
}

/** This many planets, one for each work. */
async function addPlanets(page: Page, count: number) {
  await call(page, "PATCH", "/settings", { worksPerPlanet: 1 });
  const works = [];
  for (let at = 0; at < count; at++) works.push(await addBook(page, `Harbor ${at + 1}`));
  return works;
}

async function addWork(page: Page, title: string) {
  await page.getByRole("button", { name: "Add to library" }).click();
  const form = page.getByRole("dialog", { name: "Add to library" });
  await openMore(form);
  await form.getByLabel("Title (required)").fill(title);
  await form.getByRole("button", { name: "Add book", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}
async function writeNote(page: Page, url: string, bookId: string, text: string) {
  await page.goto(`${url}/notes/new?kind=thought&book=${bookId}`);
  await page.getByLabel("Your thought (required)").fill(text);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
}

test("PLANET-02 and PLANET-09: the first work brings a planet in a window, and the next says how many are left", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/library");
  await addWork(page, "The Slow Harbor");
  await expect(found(page)).toContainText("Inspired by The Slow Harbor");
  // It came by itself, so the keyboard starts at what closes it.
  await expect(found(page).getByRole("button", { name: "Close" })).toBeFocused();
  // Its name can be changed right there.
  await found(page).getByRole("button", { name: "Rename" }).click();
  await found(page).getByLabel("Planet name").fill("Low Lantern");
  await found(page).getByRole("button", { name: "Save name" }).click();
  await expect(found(page).getByRole("heading", { name: "Low Lantern" })).toBeVisible();
  await found(page).getByRole("button", { name: "Visit" }).click();
  await expect(page).toHaveURL(/\/planets\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Low Lantern");
  await expect(page.getByRole("region", { name: "Lives here" })).toContainText("0 of 12");

  await page.goto(`${server.url}/library`);
  await addWork(page, "A Winter Orchard");
  await expect(toast(page)).toContainText("4 more works until your next planet");
  await expect(found(page)).toBeHidden();
  await page.goto(`${server.url}/planets`);
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByText("4 more works until your next planet")).toBeVisible();
});

test("PLANET-09: the sidebar counts new planets and finds until they are seen", async ({ server, page }) => {
  await openReady(server, page);
  const nav = page.getByRole("navigation", { name: "Main" });
  const { id } = await addBook(page, "The Slow Harbor", { flora: 1 });
  await page.reload();
  await expect(nav.getByRole("link", { name: /^Planets/ })).toContainText("1");
  await expect(nav.getByRole("link", { name: /^Field Journal/ })).toContainText("1");
  await nav.getByRole("link", { name: /^Planets/ }).click();
  await expect(cards(page).getByText("New", { exact: true })).toBeVisible();
  await page.goto(`${server.url}/library/${id}`);
  await expect(nav.getByRole("link", { name: "Planets", exact: true })).not.toContainText("1");
});

test("PLANET-03, PLANET-06 and PLANET-09: notes grow a seed into a plant, which is placed from its message", async ({
  server,
  page,
}) => {
  test.setTimeout(120_000);
  await openReady(server, page);
  const { id } = await addBook(page, "The Slow Harbor");
  await writeNote(page, server.url, id, "A light in the fog.");
  await expect(toast(page)).toContainText("You planted a seed");
  await expect(toast(page)).toContainText("4 more notes on The Slow Harbor until it’s grown");
  const settled = page.waitForResponse((reply) => reply.url().endsWith("/worlds/settle"));
  await writeNote(page, server.url, id, "A rope left loose.");
  // Growing on is quiet, also once its design has been asked for.
  await settled;
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  await page.goto(`${server.url}/library/${id}`);
  const related = page.getByRole("button", { name: "Related planets and Flora, 2 of 5 notes" });
  const pictures = [await pixels(related)];
  await related.click();
  const panel = page.getByRole("dialog", { name: "Related planets and Flora" });
  await expect(panel.getByRole("region", { name: "Still growing" })).toContainText("3 more notes until");
  await page.keyboard.press("Escape");
  await page.goto(`${server.url}/journal?kind=both`);
  await expect(page.getByText("3 more notes until it’s grown")).toBeVisible();

  // It is a little bigger each time.
  for (const [at, text] of ["A bell at noon.", "A cold hand."].entries()) {
    await call(page, "POST", "/notes", { kind: "thought", text, books: [id] });
    await call(page, "POST", "/worlds/settle");
    await page.goto(`${server.url}/library/${id}`);
    const button = page.getByRole("button", { name: `Related planets and Flora, ${at + 3} of 5 notes` });
    pictures.push(await pixels(button));
  }
  expect(new Set(pictures).size).toBe(3);
  expect([...pictures].sort((a, b) => a - b)).toEqual(pictures);
  await writeNote(page, server.url, id, "A door that stays open.");
  await expect(toast(page)).toContainText("grown from your notes on The Slow Harbor");
  // A message never takes the keyboard.
  expect(await page.evaluate(() => document.activeElement?.closest(".toast"))).toBeNull();
  await toast(page).getByRole("button", { name: "Place" }).click();
  await picker(page).getByRole("radio").first().check();
  await picker(page)
    .getByRole("button", { name: /^Place on / })
    .click();
  await expect(picker(page)).toBeHidden();
  await expect(toast(page)).toContainText(" now.");
  // The message that opened it is gone, so the keyboard goes on from the note.
  await expect(page.locator(".window-body")).toBeFocused();
  const [plant] = await finds(page);
  const [planet] = await planets(page);
  expect(plant!.planet?.id).toBe(planet!.id);

  // From the work to the planet and back again.
  await page.goto(`${server.url}/library/${id}`);
  await page.getByRole("button", { name: "Related planets and Flora", exact: true }).click();
  await panel.getByRole("region", { name: "Planets" }).getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/planets/${planet!.id}$`));
  await page
    .getByRole("region", { name: "Inspired by" })
    .getByRole("link", { name: "The Slow Harbor" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/library/${id}$`));
});

test("PLANET-06 and PLANET-11: an essay's new Fauna asks for a home, and the essay shows it", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const { id: book } = await addBook(page, "The Slow Harbor");
  const { id } = await call<{ id: string }>(page, "POST", "/essays", { title: "Tides", books: [book] });
  await unlockFauna(page, id, "Tides");
  await page.goto(`${server.url}/essays/${id}`);
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "Properties" }).click();
  const creature = side.getByRole("region", { name: "Fauna" });
  await expect(creature).toContainText("Not placed yet");
  // Opening an essay whose Fauna was found before asks nothing.
  await expect(page.locator("dialog:modal")).toHaveCount(0);
  await creature.getByRole("button", { name: "Choose another planet" }).click();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();
  await creature.getByRole("button", { name: /^Place on / }).click();
  await expect(creature.getByRole("link", { name: /^Lives on / })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Open Properties\. Fauna: .+ on .+/ })).toBeVisible();
  await expect(page.locator(".essay-pill canvas")).toHaveCount(2);
  await creature.getByRole("link", { name: /^Lives on / }).click();
  await expect(page.getByRole("region", { name: "Lives here" }).getByRole("listitem")).toHaveCount(1);
});

test("PLANET-06 and PLANET-12: a find is moved by keyboard, and Undo puts it back", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const [first] = await addPlanets(page, 3);
  await growFlora(page, first!.id);
  const [start, , target] = await planets(page);
  const [plant] = await finds(page);
  await call(page, "POST", "/planets/place", { moves: [{ id: plant!.id, to: start!.id }] });
  await page.goto(`${server.url}/planets/${start!.id}`);
  const lives = page.getByRole("region", { name: "Lives here" });
  await lives.getByRole("button", { name: /^Actions for / }).press("Enter");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toBeVisible();
  const box = picker(page).getByRole("searchbox");
  await box.fill("Harbor 3");
  await box.press("Enter");
  await expect(picker(page).getByRole("radio")).toHaveCount(1);
  await picker(page).getByRole("radio").focus();
  await page.keyboard.press("Space");
  await picker(page)
    .getByRole("button", { name: `Place on ${target!.name}` })
    .press("Enter");
  await expect(lives).toContainText("0 of 12");
  expect((await finds(page))[0]!.planet?.id).toBe(target!.id);
  await toast(page).getByRole("button", { name: "Undo" }).press("Enter");
  await expect(lives).toContainText("1 of 12");

  // Someone else moved it in the meantime, so Undo changes nothing and says why.
  await lives.getByRole("button", { name: /^Actions for / }).press("Enter");
  await page.getByRole("menuitem", { name: "Take off this planet" }).press("Enter");
  await expect(lives).toContainText("Nobody lives here yet.");
  await call(page, "POST", "/planets/place", { moves: [{ id: plant!.id, to: target!.id }] });
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("region", { name: "Messages" }).getByRole("alert")).not.toBeEmpty();
  expect((await finds(page))[0]!.planet?.id).toBe(target!.id);
});

test("PLANET-06 and PLANET-11: Fauna that arrives while the writer types waits in a message", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  await addBook(page, "The Slow Harbor");
  await call(page, "PATCH", "/settings", { completionMinimum: 100 });
  const { id } = await call<{ id: string }>(page, "POST", "/essays", { title: "Tides" });
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/worlds/settle", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${server.url}/essays/${id}`);
  const editor = page.locator(".ProseMirror");
  await editor.fill("tide ".repeat(100).trim());
  await page.getByRole("button", { name: "Unlock Fauna" }).first().click();
  await expect(page.getByRole("button", { name: "Unlock Fauna" })).toHaveCount(0);
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" and then");
  arrive();
  await expect(toast(page)).toContainText("unlocked from this essay");
  await expect(page.locator("dialog:modal")).toHaveCount(0);
  await page.keyboard.type(" more");
  await expect(editor).toContainText("and then more");
  await toast(page).getByRole("button", { name: "Place" }).click();
  await expect(page.getByRole("dialog", { name: "You found new Fauna" })).toBeVisible();
});

test("PLANET-12: finds are dragged from the strip and from planet to planet", async ({ server, page }) => {
  await openReady(server, page);
  const [first] = await addPlanets(page, 2);
  await growFlora(page, first!.id, 3);
  const [near, far] = await planets(page);
  await page.goto(`${server.url}/planets`);
  const card = (name: string) => cards(page).filter({ has: page.getByRole("link", { name, exact: true }) });
  await strip(page)
    .getByRole("button", { name: /^Place / })
    .first()
    .dragTo(card(near!.name));
  await expect(card(near!.name)).toContainText("1 of 12");
  // Those selected travel together.
  await strip(page).getByRole("button", { name: "Select several" }).click();
  for (const at of [0, 1])
    await strip(page)
      .getByRole("button", { name: /^Select (?!several)/ })
      .nth(at)
      .click();
  await strip(page)
    .getByRole("button", { name: /^Select (?!several)/ })
    .first()
    .dragTo(card(near!.name));
  await expect(card(near!.name)).toContainText("3 of 12");
  await expect(strip(page)).toHaveCount(0);
  await card(near!.name).locator(".planet-residents a").first().dragTo(card(far!.name));
  await expect(card(far!.name)).toContainText("1 of 12");
  await expect(card(near!.name)).toContainText("2 of 12");
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(card(near!.name)).toContainText("3 of 12");
});

test("PLANET-06: a full planet swaps one resident, and takes no group", async ({ server, page }) => {
  await openReady(server, page);
  const [first] = await addPlanets(page, 1);
  await changeSettings(server, page, { planetCapacity: 1 });
  await growFlora(page, first!.id, 3);
  const [home] = await planets(page);
  const [stays, comes] = await finds(page);
  await call(page, "POST", "/planets/place", { moves: [{ id: stays!.id, to: home!.id }] });
  await page.goto(`${server.url}/journal/${comes!.id}`);
  await page.getByRole("button", { name: /^Place / }).click();
  await expect(picker(page)).toContainText("No planet has room right now.");
  await picker(page).getByRole("button", { name: "Show full planets too" }).click();
  await picker(page).getByRole("radio").check();
  await picker(page)
    .getByRole("button", { name: /^Swap onto / })
    .click();
  await expect(picker(page).getByRole("alert")).toHaveText("Choose who makes room first.");
  await picker(page).getByRole("combobox").selectOption({ index: 1 });
  await picker(page)
    .getByRole("button", { name: /^Swap onto / })
    .click();
  await expect(picker(page)).toBeHidden();
  const now = await finds(page);
  expect(now.find(({ id }) => id === comes!.id)!.planet?.id).toBe(home!.id);
  expect(now.find(({ id }) => id === stays!.id)!.planet).toBeNull();

  await page.goto(`${server.url}/planets`);
  await strip(page).getByRole("button", { name: "Select several" }).click();
  for (const one of await strip(page)
    .getByRole("button", { name: /^Select (?!several)/ })
    .all())
    await one.click();
  await strip(page).getByRole("button", { name: "Place 2 selected" }).click();
  await picker(page).getByRole("button", { name: "Has room" }).click();
  await expect(picker(page).getByRole("radio")).toBeDisabled();
  await expect(picker(page)).toContainText("Not enough room");
});

test("PLANET-06: a planet that filled up in another tab can be chosen again, now with a swap", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const [first] = await addPlanets(page, 1);
  await changeSettings(server, page, { planetCapacity: 1 });
  await growFlora(page, first!.id, 2);
  const [home] = await planets(page);
  const [other, comes] = await finds(page);
  await page.goto(`${server.url}/journal/${comes!.id}`);
  await page.getByRole("button", { name: /^Place / }).click();
  await picker(page).getByRole("radio").check();
  await call(page, "POST", "/planets/place", { moves: [{ id: other!.id, to: home!.id }] });
  await picker(page)
    .getByRole("button", { name: /^Place on / })
    .click();
  await expect(picker(page).getByRole("alert")).toBeVisible();
  await expect(picker(page)).toContainText("No planet has room right now.");
  await picker(page).getByRole("button", { name: "Show full planets too" }).click();
  await picker(page).getByRole("radio").check();
  await expect(picker(page).getByRole("button", { name: /^Swap onto / })).toBeVisible();
});

test("PLANET-06: Place them suggests a planet for each find, and one Undo takes all of it back", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const [first, second] = await addPlanets(page, 2);
  await growFlora(page, first!.id, 2);
  await growFlora(page, second!.id);
  await page.goto(`${server.url}/planets`);
  await strip(page).getByRole("button", { name: "Place them" }).click();
  const review = page.getByRole("dialog", { name: "Suggested planets" });
  await expect(review.getByRole("listitem")).toHaveCount(3);
  await review.getByRole("checkbox").first().uncheck();
  await review.getByRole("button", { name: "Place 2" }).click();
  await expect(review).toBeHidden();
  await expect(toast(page)).toContainText("2 finds have a planet now.");
  await expect(strip(page).getByRole("listitem")).toHaveCount(1);
  await expect(strip(page).getByRole("button", { name: "Find it a place" })).toBeFocused();
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(strip(page).getByRole("listitem")).toHaveCount(3);
});

test("PLANET-06: a planet's own window adds finds, and never more than fit", async ({ server, page }) => {
  await openReady(server, page);
  const [first] = await addPlanets(page, 1);
  await changeSettings(server, page, { planetCapacity: 2 });
  await growFlora(page, first!.id, 3);
  const [home] = await planets(page);
  await page.goto(`${server.url}/planets/${home!.id}`);
  await page.getByRole("button", { name: "Add Flora or Fauna" }).click();
  const add = page.getByRole("dialog", { name: `Add to ${home!.name}` });
  for (const at of [0, 1]) await add.getByRole("checkbox").nth(at).check();
  await expect(add.getByRole("checkbox").nth(2)).toBeDisabled();
  await add.getByRole("button", { name: "Add 2" }).click();
  await expect(add).toBeHidden();
  const lives = page.getByRole("region", { name: "Lives here" });
  await expect(lives.getByRole("listitem")).toHaveCount(2);
  await expect(lives).toContainText("2 of 2");
  // Both stand on the planet, so it looks different.
  await page.getByRole("button", { name: "Add Flora or Fauna" }).click();
  await expect(add).toContainText("is full");
});

test("PLANET-07: planets are searched, sorted, favored and seen as a map in one order", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  await addPlanets(page, 3);
  await page.goto(`${server.url}/planets`);
  await expect(cards(page)).toHaveCount(3);
  const names = await cards(page).locator("h2 a").allTextContents();
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await expect(page.locator(".world-map .world-link > span:not([class*=badge])").last()).toBeVisible();
  const drawn = await page.locator(".world-map .world-link").allTextContents();
  expect(drawn.map((name) => name.replace(/New$/, ""))).toEqual(names);
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await cards(page)
    .nth(1)
    .getByRole("button", { name: /^Favorite / })
    .click();
  await page.getByRole("button", { name: "Favorites only" }).click();
  await expect(cards(page).locator("h2 a")).toHaveText([names[1]!]);
  await page.getByRole("button", { name: "Favorites only" }).click();
  await page.getByLabel("Search by name or work").fill("Harbor 2");
  await page.getByLabel("Search by name or work").press("Enter");
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText("Harbor 2");
});

test("PLANET-04 and PLANET-09: an import brings one summary, never a window", async ({ server, page }) => {
  await openReady(server, page, "/library/import");
  const rows = Array.from({ length: 6 }, (_, at) => `${900 + at},Harbor ${at},A. Vale,to-read`);
  await page.getByLabel("Exported file (CSV)").setInputFiles({
    name: "goodreads.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(["Book Id,Title,Author,Exclusive Shelf", ...rows].join("\n")),
  });
  await page.getByLabel("When you exported it").fill("2026-05-01");
  await page.getByRole("button", { name: "Preview import" }).click();
  await page
    .getByRole("checkbox", { name: /to read|want to read/i })
    .first()
    .check();
  await page.getByRole("button", { name: "Import 6 books", exact: true }).click();
  await expect(page.getByText("You found 2 planets.")).toBeVisible();
  await expect(found(page)).toHaveCount(0);
  await page.getByRole("link", { name: "See them" }).click();
  await expect(cards(page)).toHaveCount(2);
});

test("PLANET-10: a hidden work is counted on its planet and never named", async ({ server, page }) => {
  await openReady(server, page);
  const { id, earned } = await addBook(page, "The Slow Harbor", { flora: 1 });
  const [home] = await planets(page);
  await call(page, "PATCH", `/planets/${home!.id}`, { nickname: "Low Lantern" });
  await call(page, "POST", `/books/${id}/hide`);
  await page.goto(`${server.url}/planets/${earned.planets[0]!}`);
  await expect(page.getByRole("region", { name: "Inspired by" })).toContainText("1 hidden work");
  for (const path of ["/planets", `/planets/${home!.id}`]) {
    await page.goto(server.url + path);
    await expect(page.getByText("Low Lantern").first()).toBeVisible();
    await expect(page.locator("main")).not.toContainText("The Slow Harbor");
  }
  expect((await call<Related>(page, "GET", `/books/${id}/related`)).left).toBeNull();
});

for (const theme of ["day", "night"] as const)
  test(`PLANET-12: Planets and the picker fit every width by ${theme}, without motion or color`, async ({
    server,
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
    await openReady(server, page);
    await changeSettings(server, page, { theme });
    const [first] = await addPlanets(page, 4);
    await growFlora(page, first!.id, 5);
    const [home] = await planets(page);
    const moves = (await finds(page)).slice(0, 3).map(({ id }) => ({ id, to: home!.id }));
    await call(page, "POST", "/planets/place", { moves });
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    for (const width of [1440, 720, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/planets", `/planets/${home!.id}`]) {
        await page.goto(server.url + path);
        await expect(page.locator("main canvas").first()).toBeVisible();
        expect({ path, width, fits: await fits() }).toEqual({ path, width, fits: true });
      }
      await page
        .getByRole("button", { name: /^Actions for / })
        .first()
        .click();
      await page.getByRole("menuitem", { name: "Move to another planet" }).click();
      const save = picker(page).getByRole("button", { name: "Place", exact: true });
      // The planets push the buttons down unless the list scrolls by itself.
      await expect(picker(page).getByRole("radio").first()).toBeVisible();
      for (const height of [640, 800]) {
        await page.setViewportSize({ width, height });
        await expect(save).toBeInViewport({ ratio: 1 });
        // Nothing of the list may lie over the row they are in.
        const covering = await picker(page)
          .locator(".place-actions")
          .evaluate((row) => {
            const { x, y, width, height } = row.getBoundingClientRect();
            return [0.05, 0.2, 0.35, 0.5].filter((at) =>
              document.elementFromPoint(x + width * at, y + height / 2)?.closest(".place-planet"),
            );
          });
        expect(covering).toEqual([]);
      }
      const shown = (await picker(page).boundingBox())!;
      expect(shown.x).toBeGreaterThanOrEqual(0);
      expect(shown.x + shown.width).toBeLessThanOrEqual(width);
      expect(
        await picker(page).evaluate((dialog) =>
          [...dialog.querySelectorAll("*")].every(
            (part) => part.scrollWidth - part.clientWidth < 2 || getComputedStyle(part).overflowX !== "auto",
          ),
        ),
      ).toBe(true);
    }
  });
