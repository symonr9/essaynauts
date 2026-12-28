import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openReady, test } from "./support/app";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function addNote(page: Page, base: string, text: string, kind = "thought") {
  await page.goto(`${base}/notes/new?kind=${kind}`);
  await page.getByLabel(kind === "quote" ? "Exact words (required)" : "Your thought (required)").fill(text);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
}

async function addEssay(page: Page, base: string, title: string) {
  await page.goto(`${base}/essays/new`);
  await page.getByLabel("Essay title").fill(title);
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  return new URL(page.url()).pathname;
}

async function addSubject(page: Page, base: string, name: string) {
  await page.goto(`${base}/subjects`);
  await page.getByLabel("New subject").fill(name);
  await page.getByRole("button", { name: "Add subject" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Choose one record in the open picker. */
async function pick(page: Page, dialog: string, title: string, kind?: string) {
  const box = page.getByRole("dialog", { name: dialog });
  if (kind) await box.getByLabel("Look in").selectOption({ label: kind });
  await box.getByRole("button", { name: title }).click();
  await expect(box).toBeHidden();
}

test("WIKI-02: a main essay keeps its links through a rename, and unlinking deletes nothing", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  await addNote(page, server.url, "Nobody checked the rope.");
  const note = new URL(page.url()).pathname;
  await addEssay(page, server.url, "Who waits");
  const study = await addEssay(page, server.url, "The gatekeeper");
  const subject = await addSubject(page, server.url, "Trust");
  await page.getByRole("button", { name: "Choose main essay" }).click();
  await pick(page, "Choose the main essay", "The gatekeeper");
  await expect(region(page, "Main essay").getByRole("link", { name: "The gatekeeper" })).toBeVisible();
  await expect(region(page, "Linked writing").getByRole("link", { name: "The gatekeeper" })).toBeVisible();

  await page.goto(server.url + study);
  await page.getByRole("tab", { name: "Properties" }).click();
  await page.locator("summary", { hasText: "Linked writing" }).click();
  await page.getByRole("button", { name: "Link writing" }).click();
  await pick(page, "Link writing", "Nobody checked the rope.", "Notes");
  await expect(page.getByText("Linked. It shows on both.")).toBeVisible();
  await page.getByRole("button", { name: "Link writing" }).click();
  await pick(page, "Link writing", "Who waits", "Essays");
  await expect(page.getByRole("link", { name: "Who waits" })).toBeVisible();
  await page.getByLabel("Essay title").fill("The keeper of the gate");

  // Following the link saves the new title first.
  await page.getByRole("link", { name: "Nobody checked the rope." }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(server.url + note);
  await expect(page.getByRole("link", { name: "The keeper of the gate" })).toBeVisible();

  await server.stop();
  await server.start();
  await openReady(server, page, subject);
  await expect(
    region(page, "Main essay").getByRole("link", { name: "The keeper of the gate" }),
  ).toBeVisible();
  await page.goto(server.url + study);
  await page.getByRole("tab", { name: "Properties" }).click();
  await page.locator("summary", { hasText: "Linked writing" }).click();
  await page.getByRole("button", { name: "Unlink Who waits" }).click();
  await expect(page.getByText("Unlinked. Nothing was deleted.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Who waits" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Nobody checked the rope." })).toBeVisible();
  await page.goto(`${server.url}/essays`);
  await expect(page.getByRole("link", { name: "Who waits" })).toBeVisible();
});

test("ED-06: a link from unsaved text waits for the save, and a failed save keeps the writer here", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  await addNote(page, server.url, "The lantern went out.");
  const note = new URL(page.url()).pathname;
  const essay = await addEssay(page, server.url, "Lantern");
  await page.getByRole("tab", { name: "Properties" }).click();
  await page.locator("summary", { hasText: "Linked writing" }).click();
  await page.getByRole("button", { name: "Link writing" }).click();
  await pick(page, "Link writing", "The lantern went out.", "Notes");
  const link = page.getByRole("link", { name: "The lantern went out." });
  await expect(link).toBeVisible();

  const refuse = (route: import("@playwright/test").Route) =>
    route.request().method() === "PUT" ? route.abort() : route.continue();
  await page.route("**/api/essays/*", refuse);
  const text = page.getByRole("textbox", { name: "Essay text" });
  await text.click();
  await page.keyboard.type("Nobody lit it again.");
  await link.click();
  await expect(page.getByText("This tab still has your text.")).toBeVisible();
  await expect(page).toHaveURL(server.url + essay);
  await expect(text).toContainText("Nobody lit it again.");
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download this text" }).click();
  expect(readFileSync((await (await file).path())!, "utf8")).toContain("Nobody lit it again.");

  await page.unroute("**/api/essays/*", refuse);
  await link.click();
  await expect(page).toHaveURL(server.url + note);
  await page.getByRole("dialog", { name: "Thought" }).getByRole("link", { name: "Lantern" }).click();
  await expect(text).toContainText("Nobody lit it again.");
});

test("WIKI-03 and WIKI-04: reflections keep their evidence, and a removed one leaves the export", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/");
  await addNote(page, server.url, "She broke her word to keep him safe.", "quote");
  const subject = await addSubject(page, server.url, "Loyalty");
  const write = async (text: string, decision: string) => {
    await page.getByRole("button", { name: "Write a reflection" }).click();
    const form = page.getByRole("form", { name: "New reflection" });
    await form.getByLabel("The claim (required)").fill("Breaking a promise always shows disloyalty.");
    await form.getByLabel("What you think (required)").fill(text);
    await form.getByLabel(decision).check();
    await form.getByRole("button", { name: "Add a Quote" }).click();
    await pick(page, "Add a Quote", "She broke her word", "All quotes");
    await form.getByRole("button", { name: "Save reflection" }).click();
    await expect(page.getByText("Reflection saved with today’s date.")).toBeVisible();
  };
  await write("It does.", "I keep the claim");
  await write("Not when it protectd him.", "It needs a qualification");
  const cards = region(page, "Reflections").locator("li.card");
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("It needs a qualification");
  await cards.first().getByRole("button", { name: "Correct wording" }).click();
  await page.getByLabel("What you think (required)").fill("Not when it protected him.");
  await page.getByRole("button", { name: "Save correction" }).click();
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("Not when it protected him.");
  await cards.first().locator("summary").click();
  await expect(cards.first().locator("blockquote")).toHaveText("She broke her word to keep him safe.");

  // A correction begun before another tab saved one shows the newer words, and replaces them only on purpose.
  const other = await page.context().newPage();
  await other.goto(server.url + subject);
  const theirs = region(other, "Reflections").locator("li.card").first();
  await theirs.getByRole("button", { name: "Correct wording" }).click();
  await other.getByLabel("What you think (required)").fill("From the other tab.");
  await cards.first().getByRole("button", { name: "Correct wording" }).click();
  await page.getByLabel("What you think (required)").fill("Not when it saved him.");
  await other.getByRole("button", { name: "Save correction" }).click();
  // The form holds the same words, so wait for it to close before trusting that they were saved.
  await expect(other.getByRole("button", { name: "Save correction" })).toHaveCount(0);
  await expect(theirs).toContainText("From the other tab.");
  await other.close();
  await page.getByRole("button", { name: "Save correction" }).click();
  await page.getByRole("button", { name: "Load the newer version" }).click();
  await expect(page.getByText("From the other tab.").first()).toBeVisible();
  await expect(page.getByLabel("What you think (required)")).toHaveValue("Not when it saved him.");
  await page.getByRole("button", { name: "Save correction" }).click();
  // As above, the open form already holds these words.
  await expect(page.getByRole("button", { name: "Save correction" })).toHaveCount(0);
  await expect(cards.first()).toContainText("Not when it saved him.");

  const unpack = async () => {
    await page.goto(`${server.url}/settings`);
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download your writing" }).click();
    return readFileSync((await (await file).path())!, "utf8");
  };
  expect(await unpack()).toContain("Not when it saved him.");
  await page.goto(server.url + subject);
  await cards.first().getByRole("button", { name: "Remove reflection" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(cards).toHaveCount(1);
  const after = await unpack();
  expect(after).not.toContain("Not when it saved him.");
  expect(after).toContain("It does.");

  await page.goto(server.url + subject);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete subject" }).click();
  await expect(page).toHaveURL(`${server.url}/notes?tab=subjects`);
  await page.getByRole("tab", { name: "All reflections" }).click();
  await expect(page.getByText("It does.")).toBeVisible();
});
