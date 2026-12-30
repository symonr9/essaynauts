import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Page, Route } from "@playwright/test";
import { keyOf, NOTES } from "../unit/support/marked-notes";
import { test as base, expect, openReady, serve } from "./support/app";

interface Sent {
  heads?: { number: number; lines: string[] }[];
  lines?: [number, string][];
}
/** Stands in for a model on this computer. */
class Model {
  reply: unknown = "";
  /** Replies to what was sent, when one reply for all does not do. */
  answer: ((sent: Sent) => unknown) | null = null;
  held = false;
  private waiting: (() => void)[] = [];
  /** A request waits for its answer. */
  get isWaiting() {
    return this.waiting.length > 0;
  }
  /** Answer what was held back. */
  release() {
    this.held = false;
    for (const answer of this.waiting.splice(0)) answer();
  }
  private readonly server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (part: Buffer) => (body += part.toString()));
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      if (request.url === "/api/tags") {
        return void response.end(JSON.stringify({ models: [{ name: "small:latest" }] }));
      }
      const answer = () => {
        const said = this.answer ? this.answer(JSON.parse(JSON.parse(body).messages[1].content)) : this.reply;
        const content = typeof said === "string" ? said : JSON.stringify(said);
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
/** Sort a paste of several sources, and agree with what the app makes of them. */
const sortSources = async (page: Page) => {
  await sort(page);
  await page.getByRole("button", { name: "Use best guesses" }).click();
  await page.getByRole("button", { name: "Check your sources" }).click();
};
const cards = (page: Page) => page.getByRole("list", { name: "Your notes" }).locator("> li");
const problem = (page: Page) => page.getByRole("main").getByRole("alert");
const PASTED = "> A lamp is a small promise.\n>\n> It asks for oil.\n\nI like this one.\n\nNot this.";

test("NF-06 labels name the book, the quote and its context", async ({ server, page }) => {
  await openReady(server, page, "/notes/import");
  await page
    .getByLabel("Your notes")
    .fill(
      "Book: The Quiet Harbor\nAuthor: Ada Example\n\n## Patience\nContext: Mara waits\nQuote: The lamp is lit for the ship that is late.",
    );
  await page.getByRole("button", { name: "Sort my notes" }).click();
  await expect(page.getByText("Context: Mara waits")).toBeVisible();
  await page
    .getByRole("button", { name: /^Add (all|1)/ })
    .first()
    .click();
  await page.getByRole("link", { name: "See your notes" }).click();
  await expect(page.getByText("The lamp is lit for the ship that is late.")).toBeVisible();
  await expect(page.getByText("The Quiet Harbor").first()).toBeVisible();
  await expect(
    page
      .getByText(/^patience$/i)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test("NF-06 paste, change, add and undo without a model", async ({ server, page }) => {
  await openReady(server, page);
  await page.getByRole("main").getByRole("button", { name: /^New/ }).click();
  await page.getByRole("menuitem", { name: "Import notes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Import notes");
  // The question mark explains the page, and that a model is a choice.
  await page.getByRole("button", { name: "About Import notes" }).click();
  const help = page.getByRole("dialog", { name: "Import notes" });
  await expect(help).toContainText("choose Sort my notes");
  await help.getByRole("button", { name: "Next" }).click();
  await expect(help).toContainText("Have notes from several books");
  await help.getByRole("button", { name: "Next" }).click();
  await expect(help).toContainText("Leave a blank line between notes");
  await help.getByRole("button", { name: "Next" }).click();
  await expect(help).toContainText("With AI on, you can paste your notes as they are.");
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await sort(page);
  await expect(problem(page)).toHaveText("Paste some notes first.");
  // A paste that is too long is refused whole. Nothing may be cut off unseen.
  await box(page).fill("word ".repeat(20_001));
  expect(await box(page).getAttribute("maxlength")).toBeNull();
  await sort(page);
  await expect(problem(page)).toContainText("That’s too long to sort at once.");
  await box(page).fill(PASTED);
  await sort(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review your notes");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Split note 1 into 2 quotes" }).click();
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).first().getByRole("button", { name: "Edit" })).toBeFocused();
  await page.getByRole("button", { name: "Leave out note 4" }).click();
  await page.getByRole("button", { name: "Edit note 3" }).click();
  await page.getByLabel("Your thought").fill("I still like this one.");
  await page.getByLabel("Tags", { exact: true }).last().fill("light, tide");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  // The review is still there after a look at something else in this tab.
  await page.getByRole("link", { name: "Library" }).first().click();
  await page.getByRole("link", { name: "Notes", exact: true }).first().click();
  await page.getByRole("main").getByRole("link", { name: "Import notes" }).click();
  await page.getByRole("button", { name: "Continue A lamp is a small promise." }).click();
  await expect(cards(page).nth(2)).toContainText("I still like this one.");
  // Names with commas between them are tags of their own.
  for (const name of ["light", "tide"])
    await expect(cards(page).nth(2).getByText(name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add 3 notes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 notes added");
  await page.getByRole("button", { name: "Undo this import" }).click();
  await expect(page.getByText("3 notes moved to Trash.")).toBeVisible();
  await page.getByRole("button", { name: "Import more" }).click();
  await expect(box(page)).toHaveValue("");
  await box(page).fill(PASTED);
  await sort(page);
  await page.getByRole("button", { name: "Add 3 notes" }).click();
  await page.getByRole("link", { name: "See your notes" }).click();
  await expect(page.getByText("I like this one.")).toBeVisible();
});

test("NF-10 a formatted copy keeps its bullets and headings", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  const paste = (html: string, plain: string) =>
    box(page).evaluate(
      (element, [rich, text]) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/html", rich!);
        clipboardData.setData("text/plain", text!);
        const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
        // Firefox leaves the data of a made-up event empty, even when it is passed to the constructor.
        Object.defineProperty(event, "clipboardData", { value: clipboardData });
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
  // Slanted words are what the reader copied from a work.
  await box(page).fill("");
  expect(
    await paste(
      "<p>Mine.</p><p><i>Salt keeps what it</i> <em>touches.</em></p>",
      "Mine.\n\nSalt keeps what it touches.",
    ),
  ).toBe("taken");
  await expect(box(page)).toHaveValue("Mine.\n\n*Salt keeps what it touches.*");
  await box(page).fill("");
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
  await openReady(server, page, "/import/notes");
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
  await page.getByRole("button", { name: "Add 3 notes" }).click();
  await expect(page.getByText("We’re not sure these were added.")).toBeVisible();
  await expect(page.locator("[inert]").getByText("I like this one.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 notes added");
  await page.getByRole("link", { name: "See your notes" }).click();
  await expect(page.getByText("3 notes", { exact: true })).toBeVisible();
});

test("NF-07 a model sorts, and the reader decides in bulk", async ({ server, page, model }) => {
  await openReady(server, page, "/settings#note-import");
  await expect(page.getByLabel("Long quotes")).toBeVisible();
  await page.getByRole("link", { name: "Turn on AI" }).click();
  await page.getByLabel("AI provider").selectOption("ollama");
  await page.getByRole("combobox", { name: "Ollama model" }).selectOption("small:latest");
  // The rules for imported notes follow the choice at once.
  await page.goBack();
  await page.getByLabel("Suggest tags").selectOption("Up to 3 per note");
  await expect(
    page.getByRole("region", { name: "Sorting imported notes" }).getByText("Saved.", { exact: true }),
  ).toBeVisible();
  await page.goto(`${server.url}/import/notes`);
  await expect(page.getByText(/Ollama.* will read your notes/)).toBeVisible();

  const scan = keyOf(NOTES.find(({ id }) => id === "scan-mistakes")!);
  await box(page).fill(scan.input.lines.join("\n"));
  model.held = true;
  await sort(page);
  // The wait can be long, so the page keeps moving and says who reads what.
  const waiting = page.locator(".import-waiting");
  await expect(waiting).toContainText(/Ollama.* is reading \d+ lines…/);
  await expect(waiting.locator(".import-clock")).toHaveText(/^0:0[1-9]$/);
  await expect(page.getByRole("status").getByText("Reading your notes.")).toBeAttached();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(waiting).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sort my notes" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Sort my notes" })).toBeVisible();
  await expect(problem(page)).toHaveCount(0);
  model.held = false;
  model.reply = "No idea.";
  await sort(page);
  await expect(problem(page)).toContainText("AI couldn’t sort these notes.");
  // A failure takes the Stop button away. Its keyboard focus moves on.
  model.held = true;
  await sort(page);
  await page.getByRole("button", { name: "Stop" }).focus();
  model.release();
  await expect(problem(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sort my notes" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Split at blank lines instead" })).toBeVisible();

  model.reply = scan.best;
  await sort(page);
  await expect(page.getByText("Will be added to your library")).toBeVisible();
  await expect(cards(page).locator("ins").first()).toBeVisible();
  await page.getByRole("button", { name: "Change all" }).click();
  await page.getByRole("menuitem", { name: "Use the suggested fixes" }).click();
  await expect(cards(page).locator("ins")).toHaveCount(0);
  await page.getByRole("checkbox", { name: /Select note 1:/ }).check();
  await page.getByRole("button", { name: "Change 1 selected" }).click();
  await page.getByRole("menuitem", { name: "Make thoughts" }).click();
  await expect(cards(page).first()).toContainText("Thought");
  await expect(cards(page).nth(1)).toContainText("Quote");
  const title = scan.best.works[0]!.title.text;
  await page.getByRole("button", { name: `Edit ${title}` }).click();
  await page.getByLabel("Title").fill("A Better Title");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: /^Add \d+ notes?$/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("added");
  await page.goto(`${server.url}/library`);
  await expect(page.getByText("A Better Title").first()).toBeVisible();
});

test("NF-08 the review fits a narrow window", async ({ server, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openReady(server, page, "/import/notes");
  await box(page).fill(`# ${"Averylongwordwithoutspaces".repeat(3)}\n\n${PASTED}`);
  await sort(page);
  await expect(cards(page)).toHaveCount(3);
  const spare = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await spare()).toBeLessThanOrEqual(0);
  // Nothing hides behind the bar when the keyboard moves through the list.
  for (let presses = 0; presses < 40; presses++) {
    await page.keyboard.press("Tab");
    const isHidden = () =>
      page.evaluate(() => {
        const [held, bar] = [document.activeElement!, document.querySelector(".import-bar")!];
        if (!held.closest(".import-notes")) return false;
        return held.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1;
      });
    // A browser may scroll to the control just after the key press, so this waits for where it comes to rest.
    await expect.poll(isHidden, { timeout: 2000 }).toBe(false);
  }
});

/** Three sources of made-up notes. The second is an episode of a podcast. */
const MANY = [
  "The Slow Tide - A. Vale\nThe sea keeps its own hours.\nHarbors are a kind of patience.",
  `Why do lamps go out?\nThe Harbor Hour, R. Moss\nMoss: Oil runs out first.\n${"A lamp needs a keeper. ".repeat(300)}`,
  `Where oil comes from\nThe Harbor Hour\nFrom olives.\n${"Presses turn slowly. ".repeat(300)}`,
].join("\n\n");
const blank = { person: null, show: null, medium: null, kind: null };
const answerMany = ({ heads, lines = [] }: Sent) =>
  heads
    ? {
        version: 1,
        sources: heads.map(({ number, lines: [title, second] }) =>
          number === 1
            ? { ...blank, number, title: "The Slow Tide", person: "A. Vale", medium: "book" }
            : {
                number,
                title,
                show: "The Harbor Hour",
                person: second!.includes("Moss") ? "R. Moss" : null,
                medium: "talk",
                kind: "podcast",
              },
        ),
      }
    : {
        version: 2,
        works: [],
        headings: [],
        notes: lines.map(([line]) => ({
          kind: "thought",
          start: line,
          end: line,
          work: null,
          chapters: [],
          headingTags: [],
          topics: [],
          comment: [],
          speaker: null,
          under: null,
          flags: [],
        })),
        leftOut: [],
        joins: [],
        repairs: [],
      };
const chooseModel = async (page: Page, url: string) => {
  await page.goto(`${url}/settings#answers`);
  await page.getByLabel("AI provider").selectOption("ollama");
  // The rest of the page only waits for the provider. Leaving before the model is saved would sort without one.
  const saved = page.waitForResponse(
    (reply) => reply.request().method() === "PATCH" && !!reply.request().postData()?.includes("small:latest"),
  );
  await page.getByRole("combobox", { name: "Ollama model" }).selectOption("small:latest");
  expect((await saved).ok()).toBe(true);
  await page.goto(`${url}/import/notes`);
};
const sources = (page: Page) => page.getByRole("list", { name: "Your sources" }).locator("> li");

test("SRC-05 a long paste is named, sorted in parts, stopped, gone on with and added", async ({
  server,
  model,
  page,
}) => {
  await openReady(server, page);
  await chooseModel(page, server.url);
  model.answer = answerMany;
  await box(page).fill(MANY);
  await sortSources(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check your sources");
  await expect(sources(page)).toHaveCount(3);
  await expect(sources(page).nth(0)).toContainText("The Slow Tide · A. Vale · Book · 3 lines");
  await expect(sources(page).nth(1)).toContainText(
    "Why do lamps go out? · The Harbor Hour · R. Moss · Podcast",
  );
  model.held = true;
  await page.getByRole("button", { name: "Sort 3 sources" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your sources");
  const status = page.getByRole("status").filter({ hasText: "sources sorted" });
  await expect(status).toHaveText("0 of 3 sources sorted");
  model.release();
  await expect(status).toHaveText("3 of 3 sources sorted");

  await page.getByRole("button", { name: "Review Why do lamps go out?" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Why do lamps go out?");
  await expect(page.getByText("Source 2 of 3.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Works" }).locator("..")).toContainText(
    "The Harbor Hour · Podcast",
  );
  await expect(cards(page).first()).toContainText("Why do lamps go out?");
  await expect(cards(page).first()).toContainText("Moss: Oil runs out first.");
  await page.getByRole("checkbox", { name: "Finished: The Harbor Hour" }).check();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole("button", { name: "Add 2 notes and continue" }).click();
  // The next one down the list opens at its top, and what was added can still be undone.
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Where oil comes from");
  await expect(heading).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByText("Why do lamps go out?: 2 notes added.")).toBeVisible();
  await expect(page.getByText("In your library")).toBeVisible();
  await page.getByRole("button", { name: "Undo adding Why do lamps go out?" }).click();
  await expect(page.getByText("2 notes moved to Trash.")).toBeVisible();
  await expect(heading).toBeFocused();
  await page.getByRole("button", { name: "Back to your sources" }).click();
  await expect(status).toHaveText("3 of 3 sources sorted, 1 added");

  // The list outlives the tab.
  await page.reload();
  await expect(sources(page).nth(1)).toContainText("2 notes added");
  await page.getByRole("button", { name: "Review Where oil comes from" }).click();
  // After the last one comes the first that was passed over.
  await page.getByRole("button", { name: "Add 2 notes and continue" }).click();
  await expect(heading).toHaveText("The Slow Tide");
  await page.getByRole("button", { name: "Add 2 notes", exact: true }).click();
  await expect(heading).toHaveText("Your sources");
  await expect(page.getByText("The Slow Tide: 2 notes added.")).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(box(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  await page.goto(`${server.url}/library`);
  await expect(page.getByRole("heading", { name: "The Harbor Hour" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "The Slow Tide" })).toHaveCount(1);
});

test("SRC-06 Stop keeps what is sorted, and one that failed can be split", async ({
  server,
  model,
  page,
}) => {
  await openReady(server, page);
  await chooseModel(page, server.url);
  let asked = 0;
  model.answer = (sent) => {
    if (sent.heads) return answerMany(sent);
    // The first part is sorted. The next one waits until the reader stops it.
    if (++asked === 1) model.held = true;
    return answerMany(sent);
  };
  await box(page).fill(MANY);
  await sortSources(page);
  await page.getByRole("button", { name: "Sort 3 sources" }).click();
  const status = page.getByRole("status").filter({ hasText: "sources sorted" });
  await expect(status).toHaveText("2 of 3 sources sorted");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Sort the other 1" })).toBeFocused();
  model.release();
  model.answer = () => "no";
  await page.getByRole("button", { name: "Sort the other 1" }).click();
  await expect(sources(page).nth(2)).toContainText("Not sorted");
  await page.getByRole("button", { name: "Split the one that failed without AI" }).click();
  await expect(status).toHaveText("3 of 3 sources sorted");
  await page.getByRole("button", { name: "End this import" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End it" }).click();
  await expect(box(page)).toBeVisible();
});

test("SRC-07 sources are corrected by hand without a model, at the width of a phone", async ({
  server,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openReady(server, page, "/import/notes");
  await box(page).fill(MANY);
  await sortSources(page);
  await expect(sources(page)).toHaveCount(3);
  const act = async (name: string, item: string) => {
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  await act("Where oil comes from", "Merge with the one above");
  await expect(sources(page)).toHaveCount(2);
  await act("Why do lamps go out?", "Split");
  await page.getByRole("dialog").getByRole("button", { name: "Where oil comes from" }).click();
  await expect(sources(page)).toHaveCount(3);
  await page.getByRole("checkbox", { name: /lamps/ }).check();
  await page.getByRole("checkbox", { name: /Where oil/ }).check();
  await page.getByRole("button", { name: "Change 2 selected" }).click();
  await page.getByRole("menuitem", { name: "Podcast", exact: true }).click();
  await page.getByRole("button", { name: "Change 2 selected" }).click();
  await page.getByRole("menuitem", { name: "Set the podcast or series" }).click();
  await page.getByRole("textbox", { name: "Podcast or series" }).fill("The Harbor Hour");
  await page.keyboard.press("Enter");
  await expect(sources(page).nth(2)).toContainText("Where oil comes from · The Harbor Hour · Podcast");
  await page.getByRole("button", { name: "Edit The Slow Tide" }).click();
  await page.getByLabel("Title").fill("");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Sort 3 sources" }).click();
  await expect(problem(page)).toContainText("Add a title for each source");
  await expect(page.getByRole("button", { name: "Edit Untitled" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Title" }).fill("The Slow Tide");
  await page.keyboard.press("Enter");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Back to the text" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(sources(page)).toHaveCount(3);
  await act("The Slow Tide", "Leave out");
  await page.getByRole("button", { name: "Sort 2 sources" }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 of 2 sources sorted" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});

test("SRC-01 notes from one work can stay whole", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(MANY);
  await sortSources(page);
  await page.getByRole("button", { name: "They’re all from one source" }).click();
  await sort(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review your notes");
  await page.getByRole("button", { name: "Use best guesses" }).click();
  await page.getByRole("button", { name: "Review your notes" }).click();
  await expect(cards(page)).toHaveCount(3);
});

test("SRC-08 a range is picked with Shift, and what was left out can all come back", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/import/notes");
  const names = ["The Slow Tide", "Salt", "Lamps", "Oil"];
  await box(page).fill(names.map((name) => `${name} - A. Vale\n\n- The sea.\n- The sand.`).join("\n\n"));
  await sort(page);
  await expect(sources(page)).toHaveCount(4);
  const pick = (index: number) => sources(page).nth(index).getByRole("checkbox");
  await pick(1).click();
  await pick(3).click({ modifiers: ["Shift"] });
  await expect(page.getByRole("button", { name: "Change 3 selected" })).toBeVisible();
  await expect(pick(0)).not.toBeChecked();
  await expect(pick(2)).toBeChecked();
  await page.getByRole("button", { name: "Clear selection" }).click();
  // The whole menu stays in a low window, where it fits neither above nor below its button.
  await page.setViewportSize({ width: 900, height: 420 });
  const all = async (item: string) => {
    await page.getByRole("button", { name: "Change all" }).click();
    const menu = (await page.getByRole("menu").boundingBox())!;
    expect(menu.y).toBeGreaterThanOrEqual(0);
    expect(menu.y + menu.height).toBeLessThanOrEqual(420);
    await page.getByRole("menuitem", { name: item }).click();
  };
  await all("Leave out");
  await expect(page.getByRole("button", { name: "Sort 0 sources" })).toBeVisible();
  await all("Put back");
  await page.getByRole("button", { name: "Sort 4 sources" }).click();
  await page.getByRole("button", { name: "Review The Slow Tide" }).click();
  await expect(cards(page)).toHaveCount(2);
  await all("Leave out");
  await all("Put back");
  // A talk gets its kind in the review too.
  await page.getByRole("button", { name: "Edit The Slow Tide" }).click();
  await page.getByLabel("Type").selectOption("Sermon");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Sermon · Will be added to your library")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add 2 notes and continue" })).toBeVisible();
});

test("SRC-05 leaving while a source is added leaves nothing behind, and an old error makes way", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(MANY);
  await sortSources(page);
  await page.getByRole("button", { name: "Sort 3 sources" }).click();
  await page.getByRole("button", { name: "Review The Slow Tide" }).click();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/api\/note-import$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("button", { name: /and continue$/ }).click();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Library");
  const done = page.waitForResponse(/api\/note-import$/);
  release();
  await done;
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await page.getByRole("link", { name: "Import notes" }).click();
  await page.getByRole("button", { name: "Continue with your sources" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your sources");
  await expect(sources(page).nth(0)).toContainText("2 notes added");

  await page.route(/note-import\/sources\/[-\da-f]{36}\/open$/, (route) => route.abort());
  await page.getByRole("button", { name: "Review Where oil comes from" }).click();
  await expect(problem(page)).toBeVisible();
  await page.unroute(/note-import\/sources\/[-\da-f]{36}\/open$/);
  await page
    .getByRole("button", { name: "Finish" })
    .or(page.getByRole("button", { name: "End this import" }))
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "End it" }).click();
  await expect(box(page)).toBeVisible();
  await box(page).fill(MANY);
  await sortSources(page);
  await page.getByRole("button", { name: "Sort 3 sources" }).click();
  await expect(page.getByText("3 of 3 sources sorted")).toBeVisible();
  await expect(problem(page)).toHaveCount(0);
});

test("NF-11 finishing one new work says nothing about another", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill("One.\n\nTwo.");
  const works = ["The Slow Tide", "Salt"].map((title) => ({ title, author: "", medium: "book", book: null }));
  await page.route("**/api/note-import/sources/*/open", async (route) => {
    const answer = await route.fetch();
    const made = (await answer.json()) as { proposal: { notes: object[] } };
    const notes = made.proposal.notes.map((note, index) => ({ ...note, work: index }));
    await route.fulfill({ json: { ...made, proposal: { ...made.proposal, works, notes } } });
  });
  await sort(page);
  const isDone = (title: string) => page.getByRole("checkbox", { name: `Finished: ${title}` });
  await isDone("The Slow Tide").check();
  await expect(isDone("Salt")).not.toBeChecked();
  const sent = page.waitForRequest(
    (request) => request.method() === "POST" && /note-import$/.test(request.url()),
  );
  await page.getByRole("button", { name: "Add 2 notes" }).click();
  const { works: saved } = (await sent).postDataJSON() as { works: { status: string }[] };
  expect(saved.map(({ status }) => status)).toEqual(["finished", "unread"]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 notes added");
});

test("SRC-06 a run that waits at a limit says so, and then asks the reader", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(MANY);
  await sortSources(page);
  const now = { isRunning: true, isLimited: true, isPaused: false, error: null as string | null };
  // The server does the waiting. Here only the page is checked.
  const show = async (route: Route) => {
    const answer = await route.fetch({
      method: "GET",
      url: `${server.url}/api/note-import/sources`,
      postData: "",
    });
    await route.fulfill({ json: { ...((await answer.json()) as object), run: now } });
  };
  await page.route("**/api/note-import/run", show);
  await page.getByRole("button", { name: "Sort 3 sources" }).click();
  await expect(page.getByText("Sorting will continue in about a minute.")).toBeVisible();
  Object.assign(now, { isRunning: false, isLimited: false, error: "You’ve reached a limit." });
  await page.route("**/api/note-import/sources", show);
  await expect(problem(page)).toContainText("You’ve reached a limit.");
  await expect(page.getByRole("button", { name: "Sort 3", exact: true })).toBeVisible();
});

test("NF-15 sorting goes on when the page is left or closed", async ({ server, model, page, context }) => {
  await openReady(server, page);
  await chooseModel(page, server.url);
  model.answer = answerMany;
  model.held = true;
  await box(page).fill("The tide is slow.\n\nBread before talk.");
  await sort(page);
  await expect(page.getByText("is reading 2 lines")).toBeVisible();
  await expect.poll(() => model.isWaiting).toBe(true);
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(heading(page)).toHaveText("Library");
  await page.goBack();
  await expect(progress(page)).toContainText(["The tide is slow. · Sorting…"]);
  // The box is free for the next paste.
  await expect(box(page)).toHaveValue("");
  await page.getByRole("button", { name: "Continue The tide is slow." }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.close();
  model.release();
  const next = await context.newPage();
  await next.goto(`${server.url}/import/notes`);
  await expect(progress(next)).toContainText(["The tide is slow. · 2 notes"]);

  // One that fails while nobody looks waits with the reason.
  model.held = true;
  model.answer = () => "no";
  await box(next).fill("Oil runs out first.");
  await sort(next);
  await expect.poll(() => model.isWaiting).toBe(true);
  await next.reload();
  await next.getByRole("button", { name: "Continue Oil runs out first." }).click();
  model.release();
  await expect(problem(next)).toContainText("AI couldn’t sort these notes.");
  await next.getByRole("button", { name: "Back to the text" }).click();
  await expect(box(next)).toHaveValue("Oil runs out first.");
  await expect(progress(next)).toHaveCount(1);
  // Stopping in the box leaves the text there and nothing else.
  model.held = true;
  await sort(next);
  await next.getByRole("button", { name: "Stop" }).click();
  await expect(next.getByRole("button", { name: "Sort my notes" })).toBeVisible();
  await expect(problem(next)).toHaveCount(0);
  await expect(box(next)).toHaveValue("Oil runs out first.");
  await next.reload();
  await expect(box(next)).toHaveValue("Oil runs out first.");
  await expect(progress(next)).toHaveCount(1);
});

test("NF-15 a long import goes on when the page is left", async ({ server, model, page }) => {
  await openReady(server, page);
  await chooseModel(page, server.url);
  model.answer = answerMany;
  await box(page).fill(MANY);
  await sortSources(page);
  await expect(sources(page)).toHaveCount(3);
  model.held = true;
  await page.getByRole("button", { name: "Sort 3 sources" }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.goto("about:blank");
  model.release();
  await page.goto(`${server.url}/import/notes`);
  await expect(progress(page)).toContainText(["3 sources · 3 to review"]);
});

test("NF-16 the box and its sources are saved, and two tabs do not write over each other", async ({
  server,
  page,
  context,
}) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(MANY);
  await expect(page.getByText("Your draft is saved.")).toBeVisible();
  await page.reload();
  await expect(box(page)).toHaveValue(MANY);
  await sortSources(page);
  await page.getByRole("button", { name: "Actions for Where oil comes from" }).click();
  await page.getByRole("menuitem", { name: "Leave out" }).click();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(heading(page)).toHaveText("Library");
  await page.goto(`${server.url}/import/notes`);
  await expect(heading(page)).toHaveText("Check your sources");
  await expect(page.getByRole("button", { name: "Sort 2 sources" })).toBeVisible();
  await page.getByRole("button", { name: "Back to the text" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Go back" }).click();
  await expect(page.getByText("Your draft is saved.")).toBeVisible();

  const other = await context.newPage();
  await other.goto(`${server.url}/import/notes`);
  await box(other).fill("From the other tab.");
  await expect(other.getByText("Your draft is saved.")).toBeVisible();
  await box(page).fill("From this tab.");
  await expect(problem(page)).toContainText("You changed this import in another tab.");
  await page.getByRole("button", { name: "Use the other one" }).click();
  await expect(box(page)).toHaveValue("From the other tab.");
  await box(other).fill("Newer.");
  await expect(other.getByText("Your draft is saved.")).toBeVisible();
  await box(page).fill("Mine.");
  await page.getByRole("button", { name: "Keep this one" }).click();
  await expect(page.getByText("Your draft is saved.")).toBeVisible();
  await page.reload();
  await expect(box(page)).toHaveValue("Mine.");

  // Leaving and coming back makes older words no newer.
  await page.route("**/api/note-import/draft", (route) =>
    route.request().method() === "PUT" ? route.abort() : route.fallback(),
  );
  await box(page).fill("Not saved.");
  await expect(problem(page)).toContainText("This text isn’t saved yet.");
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(heading(page)).toHaveText("Library");
  await other.reload();
  await box(other).fill("Newest.");
  await expect(other.getByText("Your draft is saved.")).toBeVisible();
  await page.unroute("**/api/note-import/draft");
  await page.goBack();
  await expect(problem(page)).toContainText("You changed this import in another tab.");
  await other.reload();
  await expect(box(other)).toHaveValue("Newest.");
});

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const progress = (page: Page) => page.getByRole("list", { name: "Continue your import" }).locator("> li");

test("NF-12 a review waits under Continue your import, and some of its notes are added before the others", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/import/notes");
  await expect(page.getByRole("heading", { name: "Continue your import" })).toHaveCount(0);
  await box(page).fill(PASTED);
  await sort(page);
  await page.getByRole("button", { name: "Keep note 1" }).click();
  await expect(page.getByRole("button", { name: "Keep note 1" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Leave out note 3" }).click();
  // Leaving at once loses nothing, although the save waits a moment.
  await page.getByRole("button", { name: "Finish later" }).click();
  await expect(heading(page)).toHaveText("Import notes");
  await expect(box(page)).toHaveValue("");
  await expect(progress(page)).toContainText(["A lamp is a small promise. · 2 notes"]);
  await page.reload();
  await page.getByRole("button", { name: "Continue A lamp is a small promise." }).click();
  await expect(cards(page).nth(2)).toContainText("Left out.");

  // What is put in goes to the library now. The rest stays.
  await page.getByRole("button", { name: "Add 1 note" }).click();
  await expect(page.getByText("1 note added.", { exact: true })).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByText("1 note added before.")).toBeVisible();
  // The address leads back here, also after a reload.
  await page.reload();
  await expect(heading(page)).toHaveText("Review your notes");
  await expect(cards(page)).toHaveCount(2);
  await page.goBack();
  await expect(progress(page)).toContainText(["1 added, 1 left"]);
  await page.goForward();
  await page.getByRole("button", { name: "Add 1 note" }).click();
  await expect(heading(page)).toHaveText("1 note added");
  await page.getByRole("link", { name: "See your notes" }).click();
  await expect(page.getByText("2 notes", { exact: true })).toBeVisible();
  await page.goto(`${server.url}/import/notes`);
  await expect(box(page)).toBeVisible();
  await expect(progress(page)).toHaveCount(0);
});

test("NF-12 a save that fails says so and is made again, and another tab takes over cleanly", async ({
  server,
  page,
  context,
}) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(PASTED);
  await sort(page);
  const path = /note-import\/sources\/[-\da-f]{36}$/;
  await page.route(path, (route) => route.abort());
  await page.getByRole("button", { name: "Keep note 1" }).click();
  await expect(problem(page)).toContainText("Essaynauts isn’t running.");
  await page.unroute(path);
  await page.getByRole("button", { name: "Save again" }).click();
  await expect(page.getByText("Your progress is saved.")).toBeVisible();

  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByRole("button", { name: "Keep note 1" })).toHaveAttribute("aria-pressed", "true");
  await other.getByRole("button", { name: "Leave out note 2" }).click();
  await expect(other.getByText("Your progress is saved.")).toBeVisible();
  await page.getByRole("button", { name: "Leave out note 3" }).click();
  await expect(problem(page)).toContainText("This review is open in another tab");
  await page.getByRole("button", { name: "Open it here" }).click();
  await expect(page.getByRole("button", { name: "Put back note 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Leave out note 3" })).toBeVisible();
});

test("NF-12 the text comes back when a review is dropped for it, and a review can be deleted", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(PASTED);
  await sort(page);
  await page.getByRole("button", { name: "Back to the text" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Go back" }).click();
  await expect(heading(page)).toHaveText("Import notes");
  await expect(box(page)).toHaveValue(PASTED);
  await expect(progress(page)).toHaveCount(0);
  await sort(page);
  await page.getByRole("button", { name: "Finish later" }).click();
  await page.getByRole("button", { name: "Delete A lamp is a small promise." }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(progress(page)).toHaveCount(0);
});

test("NF-13 filters show one kind of note, and tags go on many at once", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill("# Tides\n## sea\n\nOne.\n\nTwo.\n\nThree.\n\nFour.");
  await sort(page);
  await expect(cards(page)).toHaveCount(4);
  const show = (name: string) => page.getByRole("group", { name: "Show" }).getByRole("radio", { name });
  await show("Not reviewed (4)").check();
  await page.getByRole("button", { name: "Keep note 1" }).click();
  // The Note leaves the list, and the keyboard goes on with the next one.
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator(".import-note").first().locator(":focus")).toHaveCount(1);
  await page.getByRole("button", { name: "Leave out note 2" }).click();
  await show("Left out (1)").check();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText("Two.");
  await show("Not reviewed (2)").check();
  await expect(cards(page)).toHaveCount(2);

  // Without a choice, tags go on what is shown and on nothing else.
  await page.getByRole("button", { name: "Tag all 2" }).click();
  const dialog = page.getByRole("dialog", { name: "Tags for 2 notes" });
  await dialog.getByRole("combobox", { name: "Tags" }).fill("salt");
  await page.keyboard.press("Enter");
  await dialog.getByRole("combobox", { name: "Tags" }).fill("tide");
  await dialog.getByRole("checkbox", { name: /^sea/ }).check();
  await dialog.getByRole("button", { name: "Save tags" }).click();
  await expect(page.getByText("Tags changed on 2 notes.")).toBeVisible();
  const tags = (number: number) =>
    page.getByRole("list", { name: `Tags of note ${number}` }).getByRole("listitem");
  await expect(tags(3)).toHaveText(["salt", "tide"]);
  await expect(tags(4)).toHaveText(["salt", "tide"]);
  await show("All (4)").check();
  await expect(tags(1)).toHaveText(["sea"]);

  // A choice wins, and what is selected can be put in at once.
  await page.getByRole("button", { name: "Select all" }).click();
  await page.getByRole("checkbox", { name: /Select note 1:/ }).uncheck();
  await page.getByRole("button", { name: "Tag 3 selected" }).click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Tags" }).fill("late");
  await page.getByRole("dialog").getByRole("button", { name: "Save tags" }).click();
  await expect(tags(2)).toHaveText(["sea", "late"]);
  await expect(tags(1)).toHaveText(["sea"]);
  await page.getByRole("button", { name: "Change 3 selected" }).click();
  await page.getByRole("menuitem", { name: "Keep", exact: true }).click();
  await expect(show("Kept (4)")).toBeVisible();
  await page.getByRole("button", { name: "Add 4 notes" }).click();
  await expect(heading(page)).toHaveText("4 notes added");
});

test("NF-14 the page names the model, can read it again and leads to its settings", async ({
  server,
  page,
}) => {
  await page.route("**/api/answers", (route) => route.fulfill({ status: 500, json: {} }), { times: 1 });
  await openReady(server, page, "/import/notes");
  await expect(problem(page)).toContainText("Something went wrong.");
  await page.getByRole("button", { name: "Try again" }).click();
  const how = page.getByRole("group", { name: "How to sort" });
  await expect(how).toContainText("AI: Off");
  await chooseModel(page, server.url);
  await expect(how).toContainText("AI: small:latest (Ollama)");
  await box(page).fill("One.");
  await how.getByRole("link", { name: "Review import settings" }).click();
  await expect(page.getByLabel("Suggest tags")).toBeVisible();
  await page.goBack();
  await expect(box(page)).toHaveValue("One.");
});

const SAVE = /note-import\/sources\/[-\da-f]{36}$/;

test("NF-12 nothing changes while an add waits for its save", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(PASTED);
  await sort(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(SAVE, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Keep note 1" }).click();
  await page.getByRole("button", { name: "Add 1 note" }).click();
  await expect(page.locator("[inert]").getByText("I like this one.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Tag / })).toHaveCount(0);
  release();
  await expect(cards(page)).toHaveCount(2);
  // The page starts again at its top, where the way to undo is.
  await expect(heading(page)).toBeFocused();
  await expect(page.getByText("1 note added.", { exact: true })).toBeInViewport();
});

test("NF-12 after a lost answer, Back and Forward show what is really left", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(PASTED);
  await sort(page);
  await page.getByRole("button", { name: "Keep note 1" }).click();
  await page.route(
    "**/api/note-import",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Add 1 note" }).click();
  await expect(page.getByText("We’re not sure these were added.")).toBeVisible();
  await page.goBack();
  await expect(box(page)).toBeVisible();
  await page.goForward();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByText("1 note added before.")).toBeVisible();
});

test("NF-12 an old change that could not be saved does not replace newer ones", async ({
  server,
  page,
  context,
}) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(PASTED);
  await sort(page);
  await page.route(SAVE, (route) => route.abort());
  await page.getByRole("button", { name: "Leave out note 1" }).click();
  await expect(problem(page)).toBeVisible();
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Keep note 2" }).click();
  await expect(other.getByText("Your progress is saved.")).toBeVisible();
  await page.goBack();
  await page.unroute(SAVE);
  await page.getByRole("button", { name: "Continue A lamp is a small promise." }).click();
  await expect(page.getByRole("button", { name: "Keep note 2" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Leave out note 1" })).toBeVisible();
  await expect(problem(page)).toContainText("You continued this review in another tab");
});

test("NF-13 the keyboard keeps its place, and the bar says what a change did", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill("One.\n\nTwo.\n\nThree.");
  await sort(page);
  const show = (name: string) => page.getByRole("group", { name: "Show" }).getByRole("radio", { name });
  await show("Kept (0)").check();
  await expect(page.getByRole("button", { name: /^(Tag|Change) / })).toHaveCount(0);
  await show("Not reviewed (3)").check();
  await page.getByRole("button", { name: "Keep note 1" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Keep note 2" })).toBeFocused();
  await page.getByRole("button", { name: "Select all" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Tag 2 selected" })).toBeFocused();
  await page.getByRole("button", { name: "Change 2 selected" }).click();
  await page.getByRole("menuitem", { name: "Leave out", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 notes left out." })).toBeVisible();
});

const ASKED = [
  "The Quiet Harbor, Ada Example",
  "",
  "*Salt keeps*",
  "",
  "*Low tide*",
  "",
  "The litera-ture of lamps is short.",
].join("\n");
const question = (page: Page) => page.getByRole("status").filter({ hasText: /^Question/ });
const nextSlide = (page: Page) => page.getByRole("button", { name: /^(Next|Done)$/ }).click();

test("NF-22 questions come one at a time, are kept when the reader leaves, and change the notes", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(ASKED);
  await sort(page);
  await expect(question(page)).toHaveText("Question 1 of 3");
  const slide = page.getByRole("region").filter({ has: page.getByRole("radio") });
  await expect(slide.getByRole("heading")).toHaveText("Are these 3 notes from here?");
  await expect(slide).toContainText("The Quiet Harbor");
  await expect(slide.getByRole("radio", { name: "Yes" })).toBeChecked();
  await nextSlide(page);
  await expect(question(page)).toHaveText("Question 2 of 3");
  await expect(page.getByRole("heading", { name: "Are these 2 lines quotes" })).toBeFocused();
  // One of them does not belong.
  await page.getByRole("checkbox", { name: "Low tide" }).uncheck();
  await page.getByRole("radio", { name: "Quotes" }).check();
  await expect(page.getByText("Your progress is saved.")).toBeVisible();

  // Home brings the reader back to the same question, also in a new tab.
  await page.goto(`${server.url}/`);
  const waiting = page.getByRole("region", { name: "Continue your import" });
  await waiting.getByRole("link", { name: "The Quiet Harbor" }).click();
  await expect(question(page)).toHaveText("Question 2 of 3");
  await expect(page.getByRole("checkbox", { name: "Low tide" })).not.toBeChecked();
  await page.getByRole("button", { name: "Previous question" }).click();
  await expect(question(page)).toHaveText("Question 1 of 3");
  await page.getByRole("radio", { name: "No source" }).check();
  await nextSlide(page);
  await nextSlide(page);
  await page.getByRole("radio", { name: "Join them" }).check();
  await nextSlide(page);
  await expect(page.getByRole("heading", { name: "All set" })).toBeFocused();
  await page.getByRole("button", { name: "Change split words: Joined" }).click();
  await page.getByRole("radio", { name: "Leave them" }).check();
  await nextSlide(page);
  await page.getByRole("button", { name: "Review your notes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  // The title that no note is from any more is still in the list, left out.
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).filter({ hasText: "Salt keeps" })).toContainText("Quote");
  await expect(cards(page).filter({ hasText: "Low tide" })).toContainText("Thought");
  await expect(cards(page).filter({ hasText: "The Quiet Harbor" })).toHaveCount(1);
  await expect(cards(page).filter({ hasText: "litera-ture" })).toHaveCount(1);
  await expect(page.getByText("Your progress is saved.")).toBeVisible();
  // The questions do not come back.
  await page.reload();
  await expect(cards(page)).toHaveCount(4);
});

test("NF-22 best guesses skip the rest, and another work can be chosen", async ({ server, page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openReady(server, page, "/import/notes");
  await box(page).fill(ASKED);
  await sort(page);
  // Going on with an answer that needs a choice asks for it first.
  await page.getByRole("radio", { name: "Choose from your library" }).check();
  await nextSlide(page);
  await expect(page.getByRole("dialog", { name: "Where are these from?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question(page)).toHaveText("Question 1 of 3");
  await page.getByRole("radio", { name: "Yes" }).check();
  await page.getByRole("button", { name: "Use best guesses" }).click();
  await expect(page.getByRole("heading", { name: "All set" })).toBeFocused();
  await expect(page.getByText("Best guess")).toHaveCount(3);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Review your notes" }).click();
  await expect(cards(page)).toHaveCount(3);
});

test("NF-20 sources are asked about before they are checked", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(
    ["Salt - The Long Shore", "Oil - The Long Shore", "Lamps - The Long Shroe", "Tides - The Long Shore"]
      .map((name) => `${name}\n\n- The sea.\n- The sand.`)
      .join("\n\n"),
  );
  await sort(page);
  await expect(question(page)).toHaveText(/^Question 1 of/);
  await expect(page.getByRole("heading", { name: "Are these all from “The Long Shore”?" })).toBeVisible();
  await page.getByRole("button", { name: "Use best guesses" }).click();
  await expect(page.getByText("Your draft is saved.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Check your sources" }).click();
  await expect(sources(page)).toHaveCount(4);
  await expect(sources(page).nth(2)).toContainText("Lamps · The Long Shore · Podcast");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("NF-12 a review is not dropped while the box for its text cannot be read", async ({ server, page }) => {
  await openReady(server, page, "/import/notes");
  await box(page).fill(PASTED);
  await sort(page);
  const back = page.getByRole("button", { name: "Back to the text" });
  await expect(back).toBeVisible();
  await page.route("**/api/note-import/draft", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
  );
  await page.reload();
  await expect(cards(page).first()).toBeVisible();
  await expect(back).toBeHidden();
  await page.unroute("**/api/note-import/draft");
  await page.reload();
  await expect(back).toBeVisible();
});
