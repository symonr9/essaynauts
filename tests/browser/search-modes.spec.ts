import type { Page } from "@playwright/test";
import { expect, openReady, serve, test as base, type TestServer } from "./support/app";
import { putModel, standInParts } from "./support/meaning";

const test = base.extend({
  server: async ({}, provide) => serve(provide, { search: standInParts }),
});

/** Choose who writes, as the open tab would. */
async function useOllama(server: TestServer, page: Page) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.patch(`${server.url}/api/answers`, {
    data: { provider: "ollama", ollamaModel: "small:latest" },
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status()).toBe(200);
}
const modes = (page: Page) => page.getByRole("tablist", { name: "Search modes" });
const selected = (page: Page) => modes(page).getByRole("tab", { selected: true });

for (const { model, writer, active } of [
  { model: false, writer: false, active: "Words" },
  { model: true, writer: false, active: "Meaning" },
  { model: false, writer: true, active: "Meaning and answers" },
  { model: true, writer: true, active: "Meaning and answers" },
]) {
  test(`SEARCH-05 opens on ${active} with${model ? "" : "out"} the search model and with${writer ? "" : "out"} a writer`, async ({
    page,
    server,
  }) => {
    if (model) putModel(server);
    await openReady(server, page);
    if (writer) await useOllama(server, page);
    await page.goto(`${server.url}/settings`);
    // The mark is a word, so it does not rest on color.
    await expect(selected(page)).toHaveAccessibleName(`${active} Active`);
    await expect(modes(page).getByText("Active")).toHaveCount(1);
    await expect(page.getByText("Answers use passages found by words.", { exact: false })).toHaveCount(
      writer && !model ? 1 : 0,
    );
  });
}

test("SEARCH-05 opening a mode changes nothing, and links and arrow keys lead to each", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  const sent: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && pathname.startsWith("/api/")) sent.push(pathname);
  });
  await page.goto(`${server.url}/settings`);
  await selected(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(selected(page)).toHaveAccessibleName("Meaning");
  await expect(selected(page)).toBeFocused();
  const choice = page.getByRole("checkbox", { name: "Show sources as I write" });
  await expect(choice).toBeDisabled();
  await expect(choice).toHaveAccessibleDescription("Download the search model to use this.");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /^Off/ })).toBeChecked();
  await expect(modes(page).getByRole("tab", { name: "Words Active" })).toBeVisible();
  await page.getByRole("button", { name: "Open Meaning" }).click();
  await expect(page.getByRole("button", { name: /^Download the search model/ })).toBeVisible();
  expect(sent).toEqual([]);
  await page.goto(`${server.url}/settings?search=answers#answers`);
  await expect(selected(page)).toHaveAccessibleName("Meaning and answers");
  // Every mode fits a narrow window.
  await page.setViewportSize({ width: 320, height: 800 });
  for (const name of [/^Words/, /^Meaning$/, /^Meaning and answers/]) {
    await modes(page).getByRole("tab", { name }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("SEARCH-05 and SIDE-08: the choice is shared with the sidebar, and removing the model steps back in place", async ({
  page,
  server,
}) => {
  putModel(server);
  await openReady(server, page, "/settings");
  const choice = page.getByRole("checkbox", { name: "Show sources as I write" });
  await expect(choice).toBeChecked();
  const kept = page.waitForResponse((reply) => reply.request().method() === "PATCH");
  await choice.uncheck();
  await kept;
  await page.reload();
  await expect(choice).not.toBeChecked();
  await page.getByRole("button", { name: "Remove the model" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(modes(page).getByRole("tab", { name: "Words Active" })).toBeVisible();
  // The reader stays where they were and can download it again.
  await expect(selected(page)).toHaveAccessibleName("Meaning");
  await expect(page.getByRole("button", { name: /^Download the search model/ })).toBeVisible();
  await expect(choice).not.toBeChecked();
});

test("SEARCH-05 follows a download from every tab", async ({ page, server }) => {
  let state = "downloading";
  await page.route("**/api/search/status", async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    await route.fulfill({ response, json: { ...status, model: { ...status.model, state } } });
  });
  await openReady(server, page);
  await page.goto(`${server.url}/settings?search=meaning`);
  await expect(selected(page)).toHaveAccessibleName("Meaning");
  await modes(page)
    .getByRole("tab", { name: /^Words/ })
    .click();
  state = "ready";
  await expect(modes(page).getByRole("tab", { name: "Meaning Active" })).toBeVisible();
});

test("SEARCH-05 says what is in use while another writer is being set up, and import leads to the choice", async ({
  page,
  server,
}) => {
  await openReady(server, page);
  await useOllama(server, page);
  await page.goto(`${server.url}/settings`);
  await page.getByRole("radio", { name: /^Claude/ }).check();
  const state = page.getByText("Claude is not on yet.").locator("..");
  await expect(state).toHaveText("Claude is not on yet. Save a key to use it. Ollama is still in use.");
  await page.getByRole("radio", { name: /^Off/ }).check();
  await expect(state).toHaveCount(0);
  await expect(page.getByText("You use Words now.")).toBeVisible();
  // The link works again after the reader looks at another mode.
  for (let time = 0; time < 2; time++) {
    await modes(page)
      .getByRole("tab", { name: /^Words/ })
      .click();
    await expect(page.getByText("You use this now.")).toBeVisible();
    await page.getByRole("link", { name: "Choose a model" }).click();
    await expect(selected(page)).toHaveAccessibleName("Meaning and answers");
  }
});

for (const [state, hint, answers] of [
  ["downloading", "You can use this when the download is done.", "They can find more when"],
  [
    "unavailable",
    "This needs search by meaning, which does not work in this copy.",
    "Search by meaning does not work",
  ],
] as const) {
  test(`SEARCH-05 gives advice that fits a model that is ${state}`, async ({ page, server }) => {
    await page.route("**/api/search/status", async (route) => {
      const status = await (await route.fetch()).json();
      await route.fulfill({ json: { ...status, model: { ...status.model, state } } });
    });
    await openReady(server, page, "/settings?search=meaning");
    await expect(page.getByRole("checkbox", { name: "Show sources as I write" })).toHaveAccessibleDescription(
      hint,
    );
    await modes(page)
      .getByRole("tab", { name: /answers/ })
      .click();
    await expect(page.getByText(answers, { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open Meaning" })).toHaveCount(
      state === "unavailable" ? 0 : 1,
    );
  });
}
