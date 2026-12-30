import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { expect, openReady, serve, test as base, type TestServer } from "./support/app";
import { writeIn } from "./support/essay";

const read = (name: string) => JSON.parse(fs.readFileSync(`docs/ai/examples/${name}.v1.json`, "utf8"));
const [example, plant, planet] = ["fauna-design", "flora-design", "world-design"].map(read);

/** A stand-in for Ollama. A design waits until the test lets it go. */
class Model {
  asked: { title: string; words: string[] }[] = [];
  release = () => {};
  private readonly server = http.createServer((request, response) => {
    let text = "";
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => {
      const say = (value: object) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(value));
      };
      if (request.url === "/api/tags") return say({ models: [{ name: "small:latest" }] });
      const { messages } = JSON.parse(text);
      this.asked.push(JSON.parse(messages[1].content));
      const design = messages[0].content.includes("imaginary planet")
        ? planet
        : {
            ...(messages[0].content.includes("imaginary plant ") ? plant : example),
            power: "It sees every move.",
          };
      this.release = () => say({ message: { content: JSON.stringify(design) } });
    });
  });
  async start() {
    await new Promise<void>((done) => this.server.listen(0, "127.0.0.1", done));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  stop() {
    this.server.closeAllConnections();
    this.server.close();
  }
}

const test = base.extend<{ model: Model }>({
  model: async ({}, provide) => {
    const model = new Model();
    await provide(model);
    model.stop();
  },
  server: async ({ model }, provide) => serve(provide, { lookupUrl: await model.start() }),
});

async function change(server: TestServer, page: Page, data: object) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.patch(`${server.url}/api/answers`, {
    data,
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status()).toBe(200);
}
const useModel = (server: TestServer, page: Page, designs: object = {}) =>
  change(server, page, { provider: "ollama", ollamaModel: "small:latest", designs });

async function write(server: TestServer, page: Page, title: string) {
  await page.goto(`${server.url}/essays/new`);
  await page.waitForURL(/essays\/(?!new)/);
  await page.getByLabel("Title").fill(title);
  await writeIn(page, "Markdown");
  await page.getByLabel("Essay text in Markdown").fill("The board waits in the kitchen. ".repeat(100));
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "Properties" }).click();
  return side;
}

test("BW-37: a creature forms while the writer goes on, and its entry is all about the essay", async ({
  server,
  page,
  model,
}) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const side = await write(server, page, "Chess with My Father");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect(side.getByText("Creating your Fauna…")).toBeVisible();
  await expect(side.getByRole("button", { name: "Use a preset" })).toBeVisible();
  // Only the creature waits. The essay stays open for writing.
  await page.getByLabel("Essay text in Markdown").fill("The board waits in the garden. ".repeat(100));
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  await expect.poll(() => model.asked.length).toBe(1);
  expect(model.asked[0]).toMatchObject({ title: "Chess with My Father" });
  model.release();
  await expect(side.getByText(/^You found the Old Zugzwang/)).toBeVisible();
  await side.getByRole("link", { name: "Old Zugzwang" }).click();
  await expect(page.getByRole("heading", { name: "Old Zugzwang" })).toBeVisible();
  await expect(page.getByText("Dynamic", { exact: true })).toBeVisible();
  for (const text of [example.about, example.eats, ...Object.values<string>(example.history)])
    await expect(page.getByText(text, { exact: true })).toBeVisible();
});

test("BW-37: a creature has an entry while it forms, and the design takes its place there", async ({
  server,
  page,
  model,
}) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const side = await write(server, page, "Chess with My Father");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect.poll(() => model.asked.length).toBe(1);
  await page.goto(`${server.url}/journal`);
  await expect(page.locator("main canvas").first()).toBeVisible();
  await page.getByRole("link", { name: "Forming Fauna" }).click();
  await expect(page.getByRole("img", { name: "Its silhouette" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Natural history" })).toBeHidden();
  await page.getByLabel("Nickname").fill("Rook");
  await page.getByRole("button", { name: "Save observations" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByLabel("What you noticed").fill("It waits.");
  model.release();
  await expect(page.getByText(example.about, { exact: true })).toBeVisible();
  // What was being typed when the design came is still there, and can be saved.
  await expect(page.getByLabel("What you noticed")).toHaveValue("It waits.");
  await page.getByRole("button", { name: "Save observations" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("Old Zugzwang", { exact: true }).first()).toBeVisible();
});

test("BW-37: a creature that forms shows up after a reload and in a second tab", async ({
  server,
  page,
  context,
  model,
}) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const side = await write(server, page, "Chess with My Father");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect.poll(() => model.asked.length).toBe(1);
  await page.reload();
  await expect(side.getByText("Creating your Fauna…")).toBeVisible();
  const other = await context.newPage();
  await other.goto(page.url());
  const its = other.getByRole("complementary", { name: "Writing sidebar" });
  await expect(its.getByText("Creating your Fauna…")).toBeVisible();
  model.release();
  for (const one of [side, its])
    await expect(one.getByText(/^You found the Old Zugzwang/)).toBeVisible({ timeout: 15_000 });
  expect(model.asked.length).toBe(1);
});

test("BW-37: a tab that was away learns that another one resumed the line", async ({
  server,
  page,
  context,
  model,
}) => {
  await openReady(server, page, "/");
  await useModel(server, page, { paused: true });
  const side = await write(server, page, "Chess with My Father");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect(side.getByText("New designs are paused.", { exact: false })).toBeVisible();
  const other = await context.newPage();
  await other.goto(page.url());
  const its = other.getByRole("complementary", { name: "Writing sidebar" });
  await its.getByRole("button", { name: "Resume" }).click();
  await expect.poll(() => model.asked.length).toBe(1);
  model.release();
  await expect(its.getByText(/^You found the Old Zugzwang/)).toBeVisible();
  // Playwright shows every page at once, so say that the reader came back.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(side.getByText(/^You found the Old Zugzwang/)).toBeVisible();
});

test("BW-37: the preset choice stays as saved when other designs fail", async ({ server, page }) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const side = await write(server, page, "Private");
  const box = side.getByRole("checkbox", { name: /Use a preset/ });
  await expect(box).toBeVisible();
  await page.route(/\/api\/worlds\/settle$/, (route) => route.fulfill({ status: 500, json: {} }));
  await box.check();
  await page.waitForResponse(/\/api\/essays\/[^/]+\/worlds$/);
  await expect(box).toBeChecked();
});

test("BW-37: Settings stays quiet while a design is being made", async ({ server, page, model }) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const side = await write(server, page, "Chess with My Father");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect.poll(() => model.asked.length).toBe(1);
  let looks = 0;
  page.on("request", (request) => {
    if (/\/api\/(designs|answers|worlds\/settle)/.test(request.url())) looks++;
  });
  await page.goto(`${server.url}/settings#worlds`);
  await expect(page.getByText(/1 waiting/)).toBeVisible();
  // Long enough for a loop to show, and shorter than the wait before the next look.
  await page.waitForTimeout(2500);
  expect(looks).toBeLessThan(12);
  model.release();
  await expect(page.getByText(/1 waiting/)).toBeHidden({ timeout: 15_000 });
});

test("BW-37: a work's page swaps a silhouette for the design", async ({ server, page, model }) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const headers = {
    origin: server.url,
    "x-essaynauts-key": await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? ""),
  };
  const post = async (path: string, data: object) => {
    const reply = await page.request.post(`${server.url}/api${path}`, { data, headers });
    expect(reply.status(), await reply.text()).toBe(200);
    return reply.json();
  };
  const { id } = await post("/books", { title: "The Slow Harbor", author: "A. Vale" });
  const essay = await post("/essays", { books: [id] });
  await page.goto(`${server.url}/essays/${essay.id}`);
  await writeIn(page, "Markdown");
  await page.getByLabel("Essay text in Markdown").fill("The board waits in the kitchen. ".repeat(100));
  await expect(page.getByText(/^Saved\.?$/)).toBeVisible();
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  await side.getByRole("tab", { name: "Properties" }).click();
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  // The work's own planet waits too, and was there first.
  await expect.poll(() => model.asked.length).toBe(1);
  expect(model.asked[0]).toHaveProperty("remarkable");
  model.release();
  await expect.poll(() => model.asked.length).toBe(2);
  await page.goto(`${server.url}/library/${id}`);
  await expect(page.getByRole("link", { name: "Forming Fauna" }).first()).toBeVisible();
  model.release();
  await expect(page.getByRole("link", { name: "Old Zugzwang" }).first()).toBeVisible({ timeout: 15_000 });
});

test("BW-37: a design reads only what shows it again", async ({ server, page, model }) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const side = await write(server, page, "Chess with My Father");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect.poll(() => model.asked.length).toBe(1);
  await page.goto(`${server.url}/journal`);
  const entry = page.getByRole("link", { name: "Forming Fauna" });
  await expect(entry).toBeVisible();
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "GET" && request.url().includes("/api/"))
      reads.push(new URL(request.url()).pathname);
  });
  // An entry that was opened and closed unchanged reads nothing again, even while a design is being made.
  await entry.click();
  await expect(page.getByRole("img", { name: "Its silhouette" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.waitForTimeout(500);
  expect(reads.filter((path) => path === "/api/journal")).toEqual([]);
  await page.goto(`${server.url}/settings#worlds`);
  await expect(page.getByText(/1 waiting/)).toBeVisible();
  await page.waitForLoadState("networkidle");
  reads.length = 0;
  model.release();
  await expect(page.getByText(/1 waiting/)).toBeHidden({ timeout: 15_000 });
  await page.waitForTimeout(500);
  expect(reads.filter((path) => /answers|backup|search|tags/.test(path))).toEqual([]);
});

test("BW-37: restoring an essay lets its creature form again", async ({ server, page, model }) => {
  await openReady(server, page, "/");
  await useModel(server, page, { paused: true });
  const side = await write(server, page, "Chess with My Father");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect(side.getByText("New designs are paused.", { exact: false })).toBeVisible();
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Essay options" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByText("Chess with My Father was moved to Trash.")).toBeVisible();
  await useModel(server, page, { paused: false });
  await page.reload();
  await page.getByRole("tab", { name: "Trash" }).click();
  await page.getByRole("button", { name: "Actions for Chess with My Father" }).click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  expect(model.asked).toHaveLength(0);
  await dialog.getByRole("button", { name: "Restore" }).click();
  await expect.poll(() => model.asked.length).toBe(1);
  model.release();
});

test("BW-37: a preset skips the wait, and one chosen first sends nothing", async ({
  server,
  page,
  model,
}) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  let side = await write(server, page, "Private");
  await side.getByRole("checkbox", { name: /Use a preset/ }).check();
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect(side.getByText(/^You found the/)).toBeVisible();
  expect(model.asked).toEqual([]);
  side = await write(server, page, "Open");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect.poll(() => model.asked.length).toBe(1);
  await side.getByRole("button", { name: "Use a preset" }).press("Enter");
  await expect(side.getByText(/^You found the/)).toBeVisible();
  // The button is gone, and the keyboard goes on from the creature.
  await expect(side.locator(".essay-creature")).toBeFocused();
  // The reply comes too late and changes nothing.
  const name = await side.locator(".essay-creature a").textContent();
  model.release();
  await page.reload();
  await expect(side.locator(".essay-creature a")).toHaveText(name!);
});

test("BW-37: Settings holds the mode, the hourly limit and a pause", async ({ server, page, model }) => {
  await openReady(server, page, "/settings#worlds");
  await expect(
    page.getByText("New planets, Flora and Fauna come from the presets.", { exact: false }),
  ).toBeVisible();
  await useModel(server, page);
  await page.reload();
  await expect(page.getByRole("radio", { name: /Dynamic/ })).toBeChecked();
  await expect(page.getByText(/Sends .* to small:latest \(Ollama\)\.$/)).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  const side = await write(server, page, "Paused");
  await side.getByRole("button", { name: "Unlock Fauna" }).click();
  await expect(side.getByText("New designs are paused.", { exact: false })).toBeVisible();
  expect(model.asked).toEqual([]);
  await page.goto(`${server.url}/settings#worlds`);
  await expect(page.getByText(/1 waiting/)).toBeVisible();
  const limit = page.getByRole("switch", { name: "Limit designs per hour" });
  await limit.uncheck();
  await expect(page.getByRole("slider", { name: "Hourly limit" })).toBeHidden();
  await page.reload();
  await expect(limit).not.toBeChecked();
  await limit.check();
  await expect(page.getByRole("slider", { name: "Hourly limit" })).toBeVisible();
  await page.getByRole("radio", { name: /Preset/ }).check();
  await expect(page.getByRole("slider", { name: "Hourly limit" })).toBeHidden();
  await page.goto(`${server.url}/journal`);
  await expect(page.getByText("Old Zugzwang")).toBeHidden();
  await expect(page.locator("main canvas").first()).toBeVisible();
});

test("BW-39: a new planet and its Flora form on the work’s page, and a new design can be asked for", async ({
  server,
  page,
  model,
}) => {
  await openReady(server, page, "/");
  await useModel(server, page);
  const reply = await page.request.post(`${server.url}/api/books`, {
    data: { title: "The Slow Harbor", author: "A. Vale", status: "reading" },
    headers: {
      origin: server.url,
      "x-essaynauts-key": await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? ""),
    },
  });
  const { id } = await reply.json();
  await page.goto(`${server.url}/library/${id}?tab=world`);
  await expect(
    page.getByRole("img", { name: "The silhouette of the world of The Slow Harbor" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Forming Flora" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Change this world" })).toBeHidden();
  await expect.poll(() => model.asked.length).toBe(1);
  model.release();
  await expect.poll(() => model.asked.length).toBe(2);
  model.release();
  await expect(page.getByRole("heading", { name: planet.name })).toBeVisible({ timeout: 15_000 });
  for (const text of [planet.about, planet.weather, planet.stages.started, planet.feature])
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: plant.name }).first().click();
  for (const text of [plant.about, plant.light, plant.water, ...Object.values<string>(plant.history)])
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  // Asking again keeps the old one until the new one is ready.
  await page.goto(`${server.url}/library/${id}?tab=world`);
  await page.getByRole("button", { name: "Change this world" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await expect(page.getByRole("button", { name: "Keep the old design" })).toBeVisible();
  // The button that opened the dialog is gone, and the keyboard goes on from the planet.
  await expect(page.getByRole("region", { name: "This world" })).toBeFocused();
  await expect.poll(() => model.asked.length).toBe(3);
  await page.getByRole("button", { name: "Keep the old design" }).click();
  await expect(page.getByRole("heading", { name: planet.name })).toBeVisible();
  model.release();
  // Undo still reaches the look before the last change, not the request that came to nothing.
  await page.getByRole("button", { name: "Change this world" }).click();
  await page.getByRole("button", { name: "Surprise me" }).click();
  await page.getByRole("button", { name: "Keep this look" }).click();
  await expect(page.getByRole("heading", { name: planet.name })).toBeHidden();
  await page.getByRole("button", { name: "Change this world" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await page.getByRole("button", { name: "Use a preset" }).click();
  await page.getByRole("button", { name: "Undo the last change" }).click();
  await expect(page.getByRole("heading", { name: planet.name })).toBeVisible();
});
