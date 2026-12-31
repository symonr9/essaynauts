import path from "node:path";
import type { Page } from "@playwright/test";
import Database from "better-sqlite3";
import type { Related } from "../../src/features/worlds/shared/planets";
import type { JournalPage } from "../../src/features/worlds/shared/worlds";
import { changeSettings, expect, openReady, test, type TestServer } from "./support/app";
import { addBook, call, unlockFauna } from "./support/finds";

// LIFE-01 to LIFE-04. The log of a planet, friendships and evolution, as the reader meets them.

const log = (page: Page) => page.getByRole("region", { name: "Log" });
const entries = (page: Page) => log(page).getByRole("listitem");
const DAY = 24 * 60 * 60_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

/** Change the library while the app is closed, as if time had passed. */
async function change(server: TestServer, page: Page, edit: (database: Database.Database) => void) {
  await server.kill();
  const database = new Database(path.join(server.root, "library.sqlite"));
  edit(database);
  database.close();
  await server.start();
  await server.open(page);
  await page.waitForURL((url) => url.pathname !== "/open");
}

/** A planet with a plant and a creature that have been friends for weeks, last looked at a week ago. */
async function settled(server: TestServer, page: Page) {
  await openReady(server, page, "/library");
  await changeSettings(server, page, { planetLife: "lively" });
  const { id: bookId } = await addBook(page, "The Slow Harbor", { flora: 1 });
  const { id: essayId } = await call<{ id: string }>(page, "POST", "/essays", { books: [bookId] });
  await unlockFauna(page, essayId, "What the tide keeps");
  await expect.poll(async () => (await call<{ left: number }>(page, "POST", "/worlds/settle")).left).toBe(0);
  const { planets } = await call<Related>(page, "GET", `/books/${bookId}/related`);
  const planetId = planets[0]!.id;
  const { specimens } = await call<JournalPage>(page, "GET", "/journal");
  const moves = specimens.map(({ id }) => ({ id, to: planetId }));
  await call(page, "POST", "/planets/place", { moves });
  await call(page, "POST", "/planets/live", { ids: [planetId] });
  const fauna = specimens.find(({ kind }) => kind === "fauna")!;
  const flora = specimens.find(({ kind }) => kind === "flora")!;
  await change(server, page, (database) => {
    database.prepare("delete from planet_event").run();
    database.prepare("update specimen set placed_at = ?, found_at = ?").run(ago(40), ago(40));
    database
      .prepare("update planet set lived_to = ?, created_at = ?, revealed_at = ?")
      .run(ago(7), ago(40), ago(40));
    const [one, other] = [fauna.id, flora.id].sort();
    database
      .prepare(
        "insert or replace into bond (one_id, other_id, owner_id, meetings, last_at, friends_at) select ?, ?, owner_id, 6, ?, ? from planet limit 1",
      )
      .run(one, other, ago(20), ago(20));
  });
  return { planetId, fauna, flora };
}

test("LIFE-01: a planet has a log that stays the same, and a name in it leads to its entry", async ({
  server,
  page,
}) => {
  const { planetId, fauna } = await settled(server, page);
  await page.goto(`${server.url}/planets/${planetId}`);
  await expect(entries(page).nth(8)).toBeVisible();
  const heading = log(page).getByRole("heading", { level: 3 }).first();
  await expect(heading).toHaveText(/Today|Yesterday/);
  const before = await entries(page).allInnerTexts();
  await page.reload();
  await expect(entries(page).nth(8)).toBeVisible();
  expect(await entries(page).allInnerTexts()).toEqual(before);
  // The keyboard can scroll it.
  await log(page).getByRole("group", { name: "Entries" }).focus();
  await page.keyboard.press("End");
  await expect
    .poll(() =>
      log(page)
        .getByRole("group", { name: "Entries" })
        .evaluate((box) => box.scrollTop),
    )
    .toBeGreaterThan(0);
  await log(page).locator(`a[href="/journal/${fauna.id}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/journal/${fauna.id}$`));
  await expect(page.getByRole("region", { name: "Friends" })).toBeVisible();

  await call(page, "POST", "/planets/place", { moves: [{ id: fauna.id, to: null }] });
  await changeSettings(server, page, { planetLife: "off" });
  await page.goto(`${server.url}/planets/${planetId}`);
  await expect(log(page).getByText("Nothing new happens while Pace is off.")).toBeVisible();
  await log(page).getByRole("link", { name: "Pace" }).click();
  await expect(page.getByLabel("Pace")).toBeFocused();
});

test("LIFE-02: someone who is placed here arrives in the log at once, and big moments can be shown alone", async ({
  server,
  page,
}) => {
  const { planetId, flora } = await settled(server, page);
  await call(page, "POST", "/planets/place", { moves: [{ id: flora.id, to: null }] });
  await page.goto(`${server.url}/planets/${planetId}`);
  await expect(entries(page).first()).toBeVisible();
  const all = await entries(page).count();
  await page.getByRole("button", { name: "Add Flora or Fauna" }).click();
  const adding = page.getByRole("dialog");
  await adding.getByRole("checkbox", { name: flora.name }).check();
  await adding.getByRole("button", { name: /^Add/ }).last().click();
  // Without a reload.
  await expect(entries(page).first()).toContainText(flora.name);
  await expect(entries(page).first()).toContainText("Big moment");
  const big = log(page).getByRole("button", { name: "Big moments only" });
  await big.click();
  await expect(big).toHaveAttribute("aria-pressed", "true");
  await expect(entries(page).first()).toContainText(flora.name);
  await expect.poll(() => entries(page).count()).toBeLessThan(all);
});

test("LIFE-03: Fauna evolves, goes back to an earlier form and stays held until the reader lets it go", async ({
  server,
  page,
}) => {
  const { planetId, fauna } = await settled(server, page);
  const entry = `${server.url}/journal/${fauna.id}`;
  const formOf = async () => (await call<{ form: number }>(page, "GET", `/journal/${fauna.id}`)).form;
  // A week is filled in at a time, so a few weeks go by.
  for (let week = 0; week < 8 && (await formOf()) === 1; week++) {
    await call(page, "POST", "/planets/live", { ids: [planetId] });
    if ((await formOf()) > 1) break;
    await change(server, page, (database) => {
      database
        .prepare("update planet_event set id = id || 'w', at = strftime('%Y-%m-%dT%H:%M:%fZ', at, '-7 days')")
        .run();
      database.prepare("update planet set lived_to = ?, seed = seed || 'w'").run(ago(7));
    });
    await page.goto(entry);
  }
  await page.goto(entry);
  const forms = page.getByRole("region", { name: "Forms" });
  await expect(forms.getByRole("button")).toHaveCount(2);
  const [first, second] = [forms.getByRole("button").first(), forms.getByRole("button").last()];
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(fauna.name);
  // Only the form it was found in can get another design.
  await expect(page.getByRole("button", { name: "Shuffle" })).toHaveCount(0);
  const hold = page.getByRole("button", { name: "Hold evolution" });
  await expect(hold).toHaveAttribute("aria-pressed", "false");

  await first.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fauna.name);
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(first).toBeFocused();
  await expect(hold).toHaveCount(0);
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await expect(forms.getByText(/Turn off Hold evolution/)).toBeVisible();
  await hold.click();
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  await expect(forms.getByText(/Turn off Hold evolution/)).toHaveCount(0);
  await hold.click();
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  expect(await call(page, "GET", `/journal/${fauna.id}`)).toMatchObject({ isHeld: true });

  await page.goto(server.url);
  await expect(page.getByRole("region", { name: "Newest planets" }).locator(".home-news")).toBeVisible();
});

test("LIFE-04: Planets says what happened while the reader was away, once", async ({ server, page }) => {
  await settled(server, page);
  await page.evaluate((at) => localStorage.setItem("essaynauts:planets", at), ago(6));
  await page.goto(`${server.url}/planets`);
  await expect(page.getByText(/^While you were away, \d+ things happened/)).toBeVisible();
  const told = page.waitForResponse((reply) => reply.url().endsWith("/planets/live"));
  await page.reload();
  expect(await (await told).json()).toMatchObject({ away: null });
  await expect(page.locator(".planet-card")).toHaveCount(1);
  await expect(page.getByText(/^While you were away/)).toHaveCount(0);
  await page.evaluate((at) => localStorage.setItem("essaynauts:planets", at), ago(6));
  // When it cannot be told, it is told the next time.
  await page.route("**/planets/live", (route) => route.abort());
  const failed = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/planets/live"));
  await page.reload();
  await failed;
  expect(
    await page.evaluate(() => Date.now() - Date.parse(localStorage.getItem("essaynauts:planets")!)),
  ).toBeGreaterThan(5 * DAY);
  await page.unroute("**/planets/live");
  // Someone who leaves before the answer has not read it either.
  await page.route("**/planets/live", async (route) => {
    const answer = await route.fetch();
    await page.locator('a[href="/library"]').first().click();
    await page.waitForURL("**/library");
    await route.fulfill({ response: answer }).catch(() => {});
  });
  const left = page.waitForResponse((reply) => reply.url().endsWith("/planets/live"));
  await page.reload();
  await left;
  await page.unroute("**/planets/live");
  await page.goto(`${server.url}/planets`);
  await expect(page.getByText(/^While you were away, \d+ things happened/)).toBeVisible();
});

test("LIFE-04: pace and evolving are settings", async ({ server, page }) => {
  await openReady(server, page, "/settings");
  await page
    .getByRole("tab", { name: "Planets" })
    .or(page.getByRole("link", { name: "Planets" }).last())
    .first()
    .click();
  const pace = page.getByLabel("Pace");
  await expect(pace).toHaveValue("normal");
  await pace.selectOption("quiet");
  await page.getByRole("switch", { name: "Let Fauna evolve" }).click();
  await expect
    .poll(async () => call<object>(page, "GET", "/settings"))
    .toMatchObject({ planetLife: "quiet", evolves: false });
});

/** Three forms, copied from the first, so their cards stand side by side. */
const withForms = (server: TestServer, page: Page, id: string) =>
  change(server, page, (database) => {
    for (const [number, name] of ["", " the Second", " the Third and Grandest of All"].entries())
      database
        .prepare(
          `insert into specimen_form (specimen_id, number, owner_id, name, signature, recipe, reason, at)
           select id, ?, owner_id, name || ?, signature || ?, recipe, ?, ? from specimen where id = ?`,
        )
        .run(number + 1, name, name, number ? "after so many afternoons with {b}" : "", ago(30 - number), id);
    database
      .prepare("update specimen set form = 3, name = name || ?, signature = signature || ? where id = ?")
      .run(" the Third and Grandest of All", " the Third and Grandest of All", id);
  });

for (const [width, theme, forcedColors] of [
  [1440, "night", null],
  [1440, "day", null],
  [720, "day", "active"],
  [320, "night", null],
  [320, "day", null],
] as const)
  test(`LIFE-08: the log and forms fit at ${width} pixels by ${theme}${forcedColors ? " in forced colors" : ""}`, async ({
    server,
    page,
  }) => {
    const { planetId, fauna } = await settled(server, page);
    await withForms(server, page, fauna.id);
    await changeSettings(server, page, { theme });
    await page.emulateMedia({ reducedMotion: "reduce", forcedColors });
    await page.setViewportSize({ width, height: 800 });
    for (const address of [`/planets/${planetId}`, "/planets", `/journal/${fauna.id}`, "/"]) {
      await page.goto(`${server.url}${address}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (address.startsWith("/planets/")) await expect(entries(page).first()).toBeVisible();
      if (address.startsWith("/journal/"))
        await expect(page.getByRole("region", { name: "Forms" }).getByRole("button")).toHaveCount(3);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
    }
  });
