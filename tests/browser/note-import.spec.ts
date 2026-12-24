import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { keyOf, NOTES } from "../unit/support/marked-notes";
import { test as base, expect, openReady, serve } from "./support/app";

/** Stands in for a model on this computer. */
class Model {
  reply: unknown = "";
  held = false;
  private waiting: (() => void)[] = [];
  /** Answer what was held back. */
  release() {
    this.held = false;
    for (const answer of this.waiting.splice(0)) answer();
  }
  private readonly server = http.createServer((request, response) => {
    request.resume().on("end", () => {
      response.setHeader("content-type", "application/json");
      if (request.url === "/api/tags") {
        return void response.end(JSON.stringify({ models: [{ name: "small:latest" }] }));
      }
      const answer = () => {
        const content = typeof this.reply === "string" ? this.reply : JSON.stringify(this.reply);
        response.end(JSON.stringify({ message: { content } }));
      };
      if (this.held) this.waiting.push(answer);
      else answer();
    });
  });
  url = "";
  async start() {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  async stop() {
    const closed = new Promise((resolve) => this.server.close(resolve));
    this.server.closeAllConnections();
    await closed;
  }
}
const test = base.extend<{ model: Model }>({
  model: async ({}, provide) => {
    const model = new Model();
    await model.start();
    await provide(model);
    await model.stop();
  },
  server: async ({ model }, provide) => serve(provide, { lookupUrl: model.url }),
});

const box = (page: Page) => page.getByLabel("Your notes");
const sort = (page: Page) => page.getByRole("button", { name: "Sort my notes" }).click();
const cards = (page: Page) => page.getByRole("list", { name: "Your notes" }).locator("> li");
const problem = (page: Page) => page.getByRole("main").getByRole("alert");
const PASTED = "> A lamp is a small promise.\n>\n> It asks for oil.\n\nI like this one.\n\nNot this.";

test("NF-06 paste, change, add and undo without a model", async ({ server, page }) => {
  await openReady(server, page);
  await page.getByRole("main").getByRole("link", { name: "Import notes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Import notes");
  // The question mark explains the page, and that a model is a choice.
  await page.getByRole("button", { name: "About Import notes" }).click();
  const help = page.getByRole("dialog", { name: "Import notes" });
  await expect(help).toContainText("choose Sort my notes");
  await help.getByRole("button", { name: "Next" }).click();
  await expect(help).toContainText("You do not need a model.");
  await help.getByRole("button", { name: "Next" }).click();
  await expect(help).toContainText("A model is optional and usually sorts better.");
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await sort(page);
  await expect(problem(page)).toHaveText("Paste some notes first.");
  // A paste that is too long is refused whole. Nothing may be cut off unseen.
  await box(page).fill("word ".repeat(20_001));
  expect(await box(page).getAttribute("maxlength")).toBeNull();
  await sort(page);
  await expect(problem(page)).toContainText("This is too long to sort at once.");
  await box(page).fill(PASTED);
  await sort(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review your notes");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Divide Note 1 into 2 Quotes" }).click();
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).first().getByRole("button", { name: "Edit" })).toBeFocused();
  await page.getByRole("button", { name: "Leave out Note 4" }).click();
  await page.getByRole("button", { name: "Edit Note 3" }).click();
  await page.getByLabel("Your thought").fill("I still like this one.");
  await page.getByLabel("Tags", { exact: true }).last().fill("light");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  // The review is still there after a look at something else in this tab.
  await page.getByRole("link", { name: "Library" }).first().click();
  await page.getByRole("link", { name: "Notes", exact: true }).first().click();
  await page.getByRole("main").getByRole("link", { name: "Import notes" }).click();
  await expect(cards(page).nth(2)).toContainText("I still like this one.");
  await page.getByRole("button", { name: "Add 3 Notes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 Notes added");
  await page.getByRole("button", { name: "Undo this import" }).click();
  await expect(page.getByText("3 Notes moved to Trash.")).toBeVisible();
  await page.getByRole("button", { name: "Import more" }).click();
  await expect(box(page)).toHaveValue("");
  await box(page).fill(PASTED);
  await sort(page);
  await page.getByRole("button", { name: "Add 3 Notes" }).click();
  await page.getByRole("link", { name: "See your Notes" }).click();
  await expect(page.getByText("I like this one.")).toBeVisible();
});

test("NF-10 a formatted copy keeps its bullets and headings", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  const paste = (html: string, plain: string) =>
    box(page).evaluate(
      (element, [rich, text]) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/html", rich!);
        clipboardData.setData("text/plain", text!);
        const event = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
        element.focus();
        // A made-up event pastes nothing by itself. It only shows whether the page took over.
        return element.dispatchEvent(event) ? "left" : "taken";
      },
      [html, plain],
    );
  // The shape that Google Docs copies: a <b> that is not bold, lists in lists, and <br> for an empty line.
  const span = (text: string, weight = 400) => `<span style="font-weight:${weight}">${text}</span>`;
  const docs = `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">
    <p>${span("Tides", 700)}</p>
    <ul><li aria-level="1"><p>${span("The moon &lt;pulls&gt;.")}</p></li>
      <ul><li aria-level="2"><p>${span("The sun")} ${span("helps", 700)}.</p></li></ul>
      <li aria-level="1"><p>${span("Salt keeps.")}</p></li></ul>
    <br><p>${span("One line.")}</p><p>${span("The next line.")}</p>
    <ol start="3"><li>Low</li><li>High</li></ol></b><script>window.broken = true</script>`;
  const plain =
    "Tides\nThe moon <pulls>.\nThe sun helps.\nSalt keeps.\n\nOne line.\nThe next line.\nLow\nHigh";
  const marked =
    "# Tides\n- The moon <pulls>.\n  - The sun helps.\n- Salt keeps.\n\nOne line.\nThe next line.\n3. Low\n4. High";
  expect(await paste(docs, plain)).toBe("taken");
  await expect(box(page)).toHaveValue(marked);
  await box(page).press("ControlOrMeta+z");
  await expect(box(page)).toHaveValue("");
  // A list inside a list item, real headings, a quotation and paragraphs with space around them.
  const web =
    "<h2>Boats</h2><p>One.</p><p>Two.</p><blockquote><p>Wait.</p></blockquote><ul><li>a<ul><li>b</li></ul></li></ul>";
  expect(await paste(web, "Boats\n\nOne.\n\nTwo.\n\nWait.\n\na\nb")).toBe("taken");
  await expect(box(page)).toHaveValue("## Boats\n\nOne.\n\nTwo.\n\n> Wait.\n\n- a\n  - b");
  for (const [html, text, expected] of [
    ["<pre>- a\n  - b\n\nc</pre>", "- a\n  - b\n\nc", "- a\n  - b\n\nc"],
    ["<ul><li><ul><li>b</li><li>c</li></ul></li><li>a</li></ul>", "b\nc\na", "  - b\n  - c\n- a"],
    ["<p>Kinds:</p><ul><li>Low</li></ul><p>End.</p>", "Kinds:\nLow\nEnd.", "Kinds:\n- Low\n\nEnd."],
    ["<blockquote><ul><li>Oil burns</li></ul></blockquote>", "Oil burns", "> - Oil burns"],
    ["<ul><li>Mine<blockquote>Oil burns</blockquote></li></ul>", "Mine\nOil burns", "- Mine\n  Oil burns"],
    ['<ol start="0"><li>a</li><li value="5">b</li><li>c</li></ol>', "a\nb\nc", "0. a\n5. b\n6. c"],
  ] as const) {
    await box(page).fill("");
    expect(await paste(html, text)).toBe("taken");
    await expect(box(page)).toHaveValue(expected);
  }
  // Where everything is bold, nothing is a heading.
  const bold = "<p><b>Remember the lamp</b></p><p><b>Salt keeps</b></p>";
  expect(await paste(bold, "Remember the lamp\n\nSalt keeps")).toBe("left");
  // Nothing to keep, or other words than the plain copy: the browser pastes the plain one.
  expect(await paste("<p>One.</p><p>Two.</p>", "One.\n\nTwo.")).toBe("left");
  expect(await paste("<ul><li>Something else</li></ul>", "One.")).toBe("left");
  expect(await page.evaluate(() => "broken" in window)).toBe(false);

  await box(page).fill("");
  await paste(docs, plain);
  await sort(page);
  await expect(cards(page).filter({ hasText: "The moon <pulls>." })).toContainText("- The sun helps.");
  await expect(cards(page).filter({ hasText: "Salt keeps." })).toHaveCount(1);
});

test("NF-06 a lost reply is asked again, and nothing changes or doubles meanwhile", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/notes/import");
  await box(page).fill(PASTED);
  await sort(page);
  // The server saves the Notes, but its answer never arrives.
  await page.route(
    "**/api/note-import",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Add 3 Notes" }).click();
  await expect(page.getByText("It is not clear whether these were added.")).toBeVisible();
  await expect(page.locator("[inert]").getByText("I like this one.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 Notes added");
  await page.getByRole("link", { name: "See your Notes" }).click();
  await expect(page.getByText("3 Notes", { exact: true })).toBeVisible();
});

test("NF-07 a model sorts, and the reader decides in bulk", async ({ server, page, model }) => {
  await openReady(server, page, "/settings");
  await expect(page.getByLabel("A Quote with several paragraphs")).toBeVisible();
  await page.getByRole("radio", { name: /^Ollama Uses/ }).check();
  await page.getByRole("combobox", { name: "Ollama model" }).selectOption("small:latest");
  await expect(page.getByLabel("Suggested tags")).toBeVisible();
  await page.getByLabel("Suggested tags").selectOption("Up to 3 for each Note");
  // The section with the model says so too.
  await expect(
    page.getByRole("region", { name: "Importing notes" }).getByText("Saved.", { exact: true }),
  ).toBeVisible();
  await page.goto(`${server.url}/notes/import`);
  await expect(page.getByText(/Ollama.* reads your notes/)).toBeVisible();

  const scan = keyOf(NOTES.find(({ id }) => id === "scan-mistakes")!);
  await box(page).fill(scan.input.lines.join("\n"));
  model.held = true;
  await sort(page);
  // The wait can be long, so the page keeps moving and says who reads what.
  const waiting = page.locator(".import-waiting");
  await expect(waiting).toContainText(/Ollama.* is reading \d+ lines…/);
  await expect(waiting.locator(".import-clock")).toHaveText(/^0:0[1-9]$/);
  await expect(page.getByRole("status").getByText("The model is reading your notes.")).toBeAttached();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(waiting).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sort my notes" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Sort my notes" })).toBeVisible();
  await expect(problem(page)).toHaveCount(0);
  model.held = false;
  model.reply = "No idea.";
  await sort(page);
  await expect(problem(page)).toContainText("The model did not sort these notes in a usable way.");
  // A failure takes the Stop button away. Its keyboard focus moves on.
  model.held = true;
  await sort(page);
  await page.getByRole("button", { name: "Stop" }).focus();
  model.release();
  await expect(problem(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sort my notes" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Split at empty lines instead" })).toBeVisible();

  model.reply = scan.best;
  await sort(page);
  await expect(page.getByText("Will be added to your library")).toBeVisible();
  await expect(cards(page).locator("ins").first()).toBeVisible();
  await page.getByRole("button", { name: "Change all" }).click();
  await page.getByRole("menuitem", { name: "Use the suggested repairs" }).click();
  await expect(cards(page).locator("ins")).toHaveCount(0);
  await page.getByRole("checkbox", { name: /Select Note 1:/ }).check();
  await page.getByRole("button", { name: "Change 1 selected" }).click();
  await page.getByRole("menuitem", { name: "Make Thoughts" }).click();
  await expect(cards(page).first()).toContainText("Thought");
  await expect(cards(page).nth(1)).toContainText("Quote");
  const title = scan.best.works[0]!.title.text;
  await page.getByRole("button", { name: `Edit ${title}` }).click();
  await page.getByLabel("Title").fill("A Better Title");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: /^Add \d+ Notes?$/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("added");
  await page.goto(`${server.url}/library`);
  await expect(page.getByText("A Better Title").first()).toBeVisible();
});

test("NF-08 the review fits a narrow window", async ({ server, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openReady(server, page, "/notes/import");
  await box(page).fill(`# ${"Averylongwordwithoutspaces".repeat(3)}\n\n${PASTED}`);
  await sort(page);
  await expect(cards(page)).toHaveCount(3);
  const spare = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await spare()).toBeLessThanOrEqual(0);
  // Nothing hides behind the bar when the keyboard moves through the list.
  for (let presses = 0; presses < 40; presses++) {
    await page.keyboard.press("Tab");
    const isHidden = await page.evaluate(() => {
      const [held, bar] = [document.activeElement!, document.querySelector(".import-bar")!];
      if (!held.closest(".import-notes")) return false;
      return held.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1;
    });
    expect(isHidden).toBe(false);
  }
});
