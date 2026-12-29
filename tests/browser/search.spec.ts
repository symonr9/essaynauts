import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { expect, openReady, serve, test as base, type TestServer } from "./support/app";

/** Hugging Face, Claude and Ollama on 127.0.0.1. Nothing it says comes from a model. */
class Providers {
  readonly asked: { path: string; body: string; key: string | undefined }[] = [];
  /** A folder with the real search model, for a check by hand. Without it the download fails. */
  readonly model = process.env.ESSAYNAUTS_TEST_MODEL;
  /** Hold the next answer until this is called. */
  held = false;
  /** The next answers wait for this. */
  hold = Promise.resolve();
  /** Held answers that the app hung up on. */
  dropped = 0;
  reply: unknown = { points: [], missing: "They do not say." };
  private readonly server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
      const file = /\/(vocab\.txt|model_quantized\.onnx)$/.exec(path)?.[1];
      if (file) {
        if (!this.model) return void response.writeHead(503).end();
        const name = file === "vocab.txt" ? file : "model.onnx";
        return void fs.createReadStream(`${this.model}/${name}`).pipe(response.writeHead(200));
      }
      this.asked.push({ path, body, key: request.headers.authorization });
      response.setHeader("content-type", "application/json");
      if (path === "/v1/models") {
        const good = request.headers.authorization === `Bearer ${KEY}`;
        response.writeHead(good ? 200 : 401);
        return void response.end(
          JSON.stringify(
            good
              ? { data: [], has_more: false }
              : { type: "error", error: { type: "authentication_error", message: "no" } },
          ),
        );
      }
      if (path === "/api/balance") {
        response.writeHead(request.headers.authorization === `Bearer ${KEY}` ? 200 : 401);
        return void response.end("{}");
      }
      if (path === "/api/tags")
        return void response.end(JSON.stringify({ models: [{ name: "small:latest" }] }));
      if (this.held) return void response.on("close", () => this.dropped++);
      const text = JSON.stringify(this.reply);
      const say = () =>
        response.end(
          JSON.stringify(
            path === "/api/chat"
              ? { message: { content: text } }
              : {
                  id: "msg_1",
                  type: "message",
                  role: "assistant",
                  model: "claude-opus-5-5",
                  content: [{ type: "text", text }],
                  stop_reason: "end_turn",
                  usage: { input_tokens: 400, output_tokens: 60 },
                },
          ),
        );
      void this.hold.then(say);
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
const KEY = "synthetic-key-for-tests-only-0000";

const test = base.extend<{ providers: Providers }>({
  providers: async ({}, provide) => {
    const providers = new Providers();
    await providers.start();
    await provide(providers);
    await providers.stop();
  },
  server: async ({ providers }, provide) => serve(provide, { lookupUrl: providers.url }),
});

/** Save something through the page's own session. */
async function add(server: TestServer, page: Page, path: string, data: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.post(`${server.url}/api${path}`, {
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status(), await reply.text()).toBe(200);
  return reply.json();
}
async function library(server: TestServer, page: Page) {
  await openReady(server, page);
  const book = await add(server, page, "/books", { title: "Les Misérables", author: "Victor Hugo" });
  const quote = await add(server, page, "/notes", {
    kind: "quote",
    text: "My friend, before you go, here are your candlesticks. Take them.",
    commentary: "The bishop answers a theft with mercy instead of punishment.",
    bookId: book.id,
  });
  await add(server, page, "/notes", { kind: "thought", text: "A garden needs patience and rain." });
  return { book, quote };
}
/** Next.js keeps an empty alert of its own outside the page. */
const problem = (page: Page) => page.getByRole("main").getByRole("alert");
const box = (page: Page) => page.getByRole("textbox", { name: "Search your library" });

test("SEARCH-01 finds a Quote by the reader's thoughts, says why, and Back returns to the results", async ({
  page,
  server,
}) => {
  await library(server, page);
  await page.keyboard.press("Control+K");
  await expect(box(page)).toBeFocused();
  await expect(box(page).locator("..")).toHaveCSS("outline-style", "solid");
  // The box keeps a readable width however wide the window is, and uses the room there is on a phone.
  const widths = async () => {
    const field = await box(page).locator("..").boundingBox();
    const main = await page.getByRole("main").boundingBox();
    return field!.width / main!.width;
  };
  await page.setViewportSize({ width: 1600, height: 900 });
  expect(await widths()).toBeLessThan(0.7);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await widths()).toBeGreaterThan(0.8);
  await page.setViewportSize({ width: 1280, height: 720 });
  await box(page).fill("mercy punishment");
  await box(page).press("Enter");
  const results = page.getByRole("region", { name: "Results" });
  await expect(results.getByRole("article")).toHaveCount(1);
  await expect(results).toContainText("Quote, your thoughts");
  await results.getByRole("button", { name: "Why this match?" }).click();
  await expect(results).toContainText("contains “mercy”, “punishment”");
  await results.getByRole("link", { name: /^Open/ }).click();
  await expect(page.getByRole("heading", { name: "Quote", level: 1 })).toBeVisible();
  const shown = page.getByRole("dialog", { name: "Quote" });
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(shown).toHaveCount(0);
  await expect(results.getByRole("article")).toHaveCount(1);
  await expect(box(page)).toHaveValue("mercy punishment");
  // What was removed since is not shown again.
  await results.getByRole("link", { name: /^Open/ }).click();
  await page.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByText("This Note is in Trash.", { exact: false })).toBeVisible();
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(box(page)).toHaveValue("mercy punishment");
  await expect(page.getByText("Nothing you saved matches that. Try other words.")).toBeVisible();
  await expect(results).toHaveCount(0);
  await box(page).fill("photosynthesis");
  await box(page).press("Enter");
  await expect(page.getByText("Nothing you saved matches that. Try other words.")).toBeVisible();
});

test("ASK-01 answers with numbered passages after the reader sets up Claude", async ({
  page,
  server,
  providers,
}) => {
  await library(server, page);
  await page.goto(`${server.url}/settings?search=answers`);
  await page.getByRole("radio", { name: /^Claude/ }).check();
  await expect(page.getByText("is sent to Anthropic", { exact: false })).toBeVisible();
  const key = page.getByRole("textbox", { name: "Claude API key" });
  await key.fill("a-key-that-claude-does-not-know");
  await page.getByRole("button", { name: "Save the key" }).click();
  await expect(problem(page)).toContainText("Claude did not accept your key");
  await key.fill(KEY);
  await page.getByRole("button", { name: "Save the key" }).click();
  await expect(page.getByText("Key saved. Claude is on.")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(KEY);

  providers.reply = {
    points: [{ text: "He gives the thief “your candlesticks”.", evidenceRefs: ["source_1"] }],
    missing: null,
  };
  await page.goto(`${server.url}/search`);
  await box(page).fill("What answers a theft with mercy?");
  await page.getByRole("button", { name: "Summarize" }).click();
  const answer = page.getByRole("region", { name: "Summary" });
  await expect(answer).toContainText("He gives the thief “your candlesticks”.");
  await expect(answer).toContainText("Written by Claude Opus 5.5");
  // The passages stay where the search put them. A number leads from the summary to its passage.
  const results = page.getByRole("region", { name: "Results" });
  await expect(answer.getByRole("article")).toHaveCount(0);
  await answer.getByRole("link", { name: "Source 1" }).click();
  await expect(results.locator("#source-1")).toContainText("Victor Hugo, Les Misérables");
  await expect(results.locator("#source-1")).toBeFocused();
  // Where the results show another part of the same Note, the summary shows the part it rests on.
  await box(page).fill("What does the bishop do about the candlesticks?");
  let proceed = () => {};
  providers.hold = new Promise<void>((resolve) => (proceed = resolve));
  await page.getByRole("button", { name: "Summarize" }).click();
  await expect(results).toContainText("Being read");
  proceed();
  await expect(answer.locator("#source-1")).toContainText("mercy instead of punishment");
  await expect(results).toContainText("here are your candlesticks");
  await expect(page.locator("#source-1")).toHaveCount(1);
  const { body } = providers.asked.at(-1)!;
  expect(body).toContain("candlesticks");
  expect(body).not.toContain("garden");
  expect(server.output).not.toContain("candlesticks");
  expect(server.output).not.toContain(KEY);

  providers.reply = { points: [{ text: "Yes.", evidenceRefs: ["source_7"] }], missing: null };
  await page.getByRole("button", { name: "Summarize" }).click();
  await expect(problem(page)).toContainText("did not rest on your passages");
  // The passages need no summary.
  await expect(results.getByRole("article")).toHaveCount(1);
});

test("SEARCH-03 shows every type in one grid or list and filters by type, with no model", async ({
  page,
  server,
  providers,
}) => {
  const { book } = await library(server, page);
  await add(server, page, "/notes", { kind: "thought", text: "Mercy is a habit." });
  await add(server, page, "/notes", { kind: "quote", text: "Mercy, said the bishop.", bookId: book.id });
  await add(server, page, "/essays", { title: "On mercy" });
  await page.goto(`${server.url}/search`);
  await expect(page.getByRole("link", { name: "Set up summaries" })).toHaveAttribute(
    "href",
    "/settings?search=answers#answers",
  );
  await box(page).fill("mercy resentment");
  await box(page).press("Enter");
  const results = page.getByRole("region", { name: "Results" });
  // One collection, with the type on each card.
  const cards = results.getByRole("article");
  await expect(results.getByRole("list")).toHaveCount(1);
  await expect(results.getByRole("heading")).toHaveCount(0);
  await expect(cards).toHaveCount(4);
  const card = (words: string) => cards.filter({ hasText: words });
  await expect(card("said the bishop")).toContainText("Quote");
  await expect(card("Mercy is a habit.")).toContainText("Thought");
  await expect(card("mercy instead of punishment")).toContainText("Quote, your thoughts");
  await expect(card("On mercy")).toContainText("Essay");
  // Only the words of others have the typeface of a Quote.
  await expect(card("said the bishop").locator(".prose")).toHaveClass(/serif/);
  await expect(card("mercy instead of punishment").locator(".prose")).not.toHaveClass(/serif/);
  // Cards stand beside each other, or in rows, and the choice stays.
  await page.setViewportSize({ width: 1280, height: 800 });
  const [first, second] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
  expect(second.y).toBe(first.y);
  await page.getByRole("button", { name: "List", exact: true }).click();
  const [above, below] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
  expect(below.y).toBeGreaterThan(above.y);
  // Every icon in the toolbar and on a card has one size.
  const sizes = await page
    .locator(".search-form .icon, .found .icon")
    .evaluateAll((icons) => icons.map((icon) => Math.round(icon.getBoundingClientRect().width)));
  expect(new Set(sizes).size).toBe(1);
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Essays", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const list = (await page.getByRole("button", { name: "List", exact: true }).boundingBox())!;
    expect(list.x + list.width).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(card("On mercy")).toHaveCount(1);
  await expect(page.getByText("Nothing you saved contains “resentment”.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Summarize" })).toHaveCount(0);
  const type = page.getByRole("combobox", { name: "Type" });
  await type.selectOption("essay");
  await expect(cards).toHaveCount(1);
  await expect(card("On mercy")).toHaveCount(1);
  await type.selectOption({ label: "Thoughts" });
  await expect(card("Mercy is a habit.")).toHaveCount(1);
  await expect(cards).toHaveCount(1);
  await type.selectOption({ label: "Links" });
  await expect(page.getByText("Nothing of this type matches that. Try All types.")).toBeVisible();
  // The results follow the filter even when the box was cleared.
  await box(page).fill("");
  await type.focus();
  await type.selectOption({ label: "All types" });
  await expect(cards).toHaveCount(4);
  await expect(type).toBeFocused();
  expect(providers.asked).toEqual([]);
});

test("ASK-02 sets up Ollama Cloud with a key and a model", async ({ page, server, providers }) => {
  await library(server, page);
  await page.goto(`${server.url}/settings?search=answers`);
  await page.getByRole("radio", { name: /^Ollama Cloud/ }).check();
  await page.getByRole("textbox", { name: "Ollama API key" }).fill(KEY);
  await page.getByRole("button", { name: "Save the key" }).click();
  await expect(page.getByText("Key saved. Now choose a model.")).toBeVisible();
  await page.getByRole("combobox", { name: "Ollama Cloud model" }).selectOption("small:latest");
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(KEY);
  providers.reply = { points: [{ text: "He gives.", evidenceRefs: ["source_1"] }], missing: null };
  await page.goto(`${server.url}/search`);
  await box(page).fill("candlesticks");
  await page.getByRole("button", { name: "Summarize" }).click();
  await expect(page.getByRole("region", { name: "Summary" })).toContainText("Ollama Cloud, small:latest");
  expect(providers.asked.at(-1)!.key).toBe(`Bearer ${KEY}`);
  expect(server.output).not.toContain(KEY);
});

test("ASK-05 shows which passages a point rests on, and which points rest on a passage", async ({
  page,
  server,
  providers,
}) => {
  await library(server, page);
  await add(server, page, "/notes", { kind: "thought", text: "Candlesticks in a garden are a waste." });
  await page.goto(`${server.url}/settings?search=answers`);
  await page.getByRole("radio", { name: /^Ollama Uses/ }).check();
  await page.getByRole("combobox", { name: "Ollama model" }).selectOption("small:latest");
  await expect(page.getByText("Saved.")).toBeVisible();
  providers.reply = {
    points: [
      { text: "Both speak of them.", evidenceRefs: ["source_1", "source_2"] },
      { text: "Only one is kind.", evidenceRefs: ["source_1"] },
    ],
    missing: null,
  };
  await page.goto(`${server.url}/search`);
  await box(page).fill("candlesticks");
  await page.getByRole("button", { name: "Summarize" }).click();
  const point = (text: string) => page.locator(".answer-points > li").filter({ hasText: text });
  const source = (number: number) => page.locator(`#source-${number}`);
  const lit = page.locator("[data-lit]");
  await expect(source(2)).toBeVisible();
  await expect(lit).toHaveCount(0);

  await point("Only one").hover();
  await expect(lit).toHaveCount(2);
  await expect(source(1)).toHaveAttribute("data-lit", "true");
  await expect(source(1).getByRole("article")).toHaveCSS("outline-style", "solid");
  await source(2).hover();
  await expect(point("Both speak")).toHaveAttribute("data-lit", "true");
  await expect(point("Only one")).not.toHaveAttribute("data-lit");
  await box(page).hover();
  await expect(lit).toHaveCount(0);

  // The number of a source does the same from the keyboard, and still leads to it.
  await point("Both speak").getByRole("link", { name: "Source 2" }).focus();
  await expect(lit).toHaveCount(3);
  await page.keyboard.press("Enter");
  await expect(source(2)).toBeFocused();
  await expect(source(1)).not.toHaveAttribute("data-lit");
  await box(page).focus();
  await expect(lit).toHaveCount(0);

  // The same holds with one passage to a row.
  await page.getByRole("button", { name: "List", exact: true }).click();
  await point("Only one").hover();
  await expect(source(1).getByRole("article")).toHaveCSS("outline-style", "solid");
  await box(page).hover();
  await expect(lit).toHaveCount(0);

  // A finger has no hover. A tap shows it, and a tap elsewhere ends it.
  const touch = (selector: string, end: "pointerup" | "pointercancel") =>
    page
      .locator(selector)
      .first()
      .evaluate((element, end) => {
        const how = { bubbles: true, pointerType: "touch" };
        element.dispatchEvent(new PointerEvent("pointerdown", how));
        element.dispatchEvent(new PointerEvent(end, how));
        if (end === "pointerup") element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }, end);
  const tap = (selector: string) => touch(selector, "pointerup");
  await tap(".answer-points > li:nth-child(2) > span");
  await expect(lit).toHaveCount(2);
  // Scrolling down to the passages keeps it. The browser takes the finger over and cancels its pointer.
  await touch("h1", "pointercancel");
  await expect(lit).toHaveCount(2);
  await tap("#source-2 article");
  await expect(point("Both speak")).toHaveAttribute("data-lit", "true");
  await expect(point("Only one")).not.toHaveAttribute("data-lit");
  await tap("h1");
  await expect(lit).toHaveCount(0);

  // Focus still shows its passages after a pointer passed over another point.
  await point("Only one").getByRole("link").focus();
  await point("Both speak").hover();
  await expect(lit).toHaveCount(3);
  await box(page).hover();
  await expect(lit).toHaveCount(2);
});

test("ASK-04 leaving the page stops the model", async ({ page, server, providers }) => {
  await library(server, page);
  await page.goto(`${server.url}/settings?search=answers`);
  await page.getByRole("radio", { name: /^Ollama Uses/ }).check();
  await page.getByRole("combobox", { name: "Ollama model" }).selectOption("small:latest");
  await expect(page.getByText("Saved.")).toBeVisible();
  providers.held = true;
  await page.goto(`${server.url}/search`);
  await box(page).fill("candlesticks");
  await page.getByRole("button", { name: "Summarize" }).click();
  await expect.poll(() => providers.asked.some(({ path }) => path === "/api/chat")).toBe(true);
  expect(providers.dropped).toBe(0);
  await page.getByRole("link", { name: "Essays", exact: true }).click();
  await expect.poll(() => providers.dropped).toBe(1);
});

test("ASK-01 can stop Ollama and still search", async ({ page, server, providers }) => {
  await library(server, page);
  await page.goto(`${server.url}/settings?search=answers`);
  await page.getByRole("radio", { name: /^Ollama Uses/ }).check();
  await page.getByRole("combobox", { name: "Ollama model" }).selectOption("small:latest");
  await expect(page.getByText("Saved.")).toBeVisible();
  providers.held = true;
  await page.goto(`${server.url}/search`);
  await box(page).fill("candlesticks");
  await page.getByRole("button", { name: "Summarize" }).click();
  await expect(page.getByRole("region", { name: "Results" }).getByRole("article")).toHaveCount(1);
  // Each step shows while the model is still working, and the passage it reads is marked.
  const steps = page.getByRole("list").filter({ hasText: "Found 1 passage" });
  await expect(steps.getByRole("listitem").nth(1)).toHaveText("Ollama is reading them");
  await expect(steps.getByRole("listitem").nth(1)).toHaveAttribute("aria-current", "step");
  await expect(steps.getByRole("listitem").nth(2)).toHaveText("Check quotations against your passages");
  await expect(page.getByRole("region", { name: "Results" })).toContainText("Being read");
  await expect.poll(() => providers.asked.some(({ path }) => path === "/api/chat")).toBe(true);
  expect(providers.dropped).toBe(0);
  await page.getByRole("button", { name: "Stop" }).click();
  // Stopping reaches the model, so it does not go on working for nobody.
  await expect.poll(() => providers.dropped).toBe(1);
  await expect(page.getByText("Being read")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Results" }).getByRole("article")).toHaveCount(1);
});

test("GROUND-01 sets a claim beside saved passages and asks a question that rests on them", async ({
  page,
  server,
  providers,
}) => {
  await library(server, page);
  const claim = await add(server, page, "/notes", {
    kind: "thought",
    text: "A theft always deserves punishment and never mercy.",
  });
  await page.goto(`${server.url}/settings?search=answers`);
  await page.getByRole("radio", { name: /^Ollama Uses/ }).check();
  await page.getByRole("combobox", { name: "Ollama model" }).selectOption("small:latest");
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto(`${server.url}/notes/${claim.id}`);
  await page.getByRole("button", { name: "Challenge my thinking" }).click();
  await page.getByRole("button", { name: "What I saved about this" }).click();
  const saved = page.getByRole("list", { name: "What you saved about this" });
  await expect(saved).toContainText("mercy instead of punishment");
  await expect(saved).not.toContainText("always deserves");
  providers.reply = {
    question: "What did mercy do here that punishment could not?",
    connection: "The passage sets mercy against punishment.",
    evidenceRefs: ["source_1"],
  };
  await page.getByRole("button", { name: "Question from my Notes" }).click();
  await expect(page.getByText("What did mercy do here that punishment could not?")).toBeVisible();
  await expect(page.getByRole("list", { name: "Passages behind this question" })).toContainText("mercy");
});

test("SIDE-03 finds Quotes for the paragraph being written and cites one", async ({ page, server }) => {
  await library(server, page);
  const essay = await add(server, page, "/essays", { title: "On gifts" });
  await page.goto(`${server.url}/essays/${essay.id}`);
  const paper = page.getByRole("textbox", { name: "Essay text" });
  await paper.click();
  await paper.pressSequentially("The bishop gives away his candlesticks.");
  const show = page.getByRole("button", { name: "Show sidebar" });
  if (await show.isVisible()) await show.click();
  await page.getByRole("tab", { name: "Sources" }).click();
  await page.getByRole("button", { name: "Quotes for this paragraph" }).click();
  const found = page.getByRole("list", { name: "Quotes for this paragraph" });
  await expect(found).toContainText("here are your candlesticks");
  await found.getByRole("button", { name: /^Insert Quote/ }).click();
  await expect(paper).toContainText("My friend, before you go");
});

test("SIDE-07 searches the whole library beside the essay and inserts a Quote from it", async ({
  page,
  server,
  providers,
}) => {
  await library(server, page);
  await add(server, page, "/notes", { kind: "thought", text: "Mercy is a habit." });
  await add(server, page, "/essays", { title: "An older essay on mercy" });
  const essay = await add(server, page, "/essays", { title: "Mercy again" });
  await page.goto(`${server.url}/essays/${essay.id}`);
  const show = page.getByRole("button", { name: "Show sidebar" });
  if (await show.isVisible()) await show.click();
  await page.getByRole("tab", { name: "Sources" }).click();
  const find = page.getByRole("searchbox", { name: "Search your library" });
  await find.fill("mercy resentment");
  await find.press("Enter");
  const results = page.getByRole("region", { name: "Results" });
  const thoughts = results.getByRole("list", { name: "What you thought" });
  await expect(thoughts).toContainText("Mercy is a habit.");
  // A Quote found by the thoughts on it can go into the essay. A Thought opens.
  await expect(thoughts).toContainText("mercy instead of punishment");
  await expect(thoughts.getByRole("button", { name: /^Insert Quote/ })).toHaveCount(1);
  // The essay being written is not a result of its own search.
  const essays = results.getByRole("list", { name: "From your essays" });
  await expect(essays.getByRole("article")).toHaveCount(1);
  await expect(essays).toContainText("An older essay on mercy");
  await expect(page.getByText("Nothing you saved contains “resentment”.")).toBeVisible();
  await thoughts.getByRole("button", { name: /^Insert Quote/ }).click();
  await expect(page.getByRole("textbox", { name: "Essay text" })).toContainText("here are your candlesticks");
  // Leaving the tab keeps the search.
  await page.getByRole("tab", { name: "Dictionary" }).click();
  await page.getByRole("tab", { name: "Sources" }).click();
  await expect(find).toHaveValue("mercy resentment");
  await expect(essays).toContainText("An older essay on mercy");
  await find.fill("");
  await find.press("Enter");
  await expect(results).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Find a source" })).toContainText("candlesticks");
  expect(providers.asked).toEqual([]);
});

test("NET-SEARCH the download says what went wrong, or finds by meaning when it works", async ({
  page,
  server,
  providers,
}) => {
  test.setTimeout(120_000);
  await library(server, page);
  await page.goto(`${server.url}/settings?search=meaning`);
  await page.getByRole("button", { name: /^Download the search model/ }).click();
  if (!providers.model) {
    await expect(problem(page)).toContainText("The download needs a connection");
    await expect(page.getByRole("button", { name: "Try the download again" })).toBeVisible();
    return;
  }
  await expect(page.getByText(/^Ready\. Search can find \d+ passages by meaning\.$/)).toBeVisible({
    timeout: 90_000,
  });
  await page.goto(`${server.url}/search`);
  await box(page).fill("forgiving a thief");
  await box(page).press("Enter");
  await expect(page.getByRole("region", { name: "Results" })).toContainText("candlesticks");
});
