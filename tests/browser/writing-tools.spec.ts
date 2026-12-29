import type { Page } from "@playwright/test";
import fs from "node:fs";
import zlib from "node:zlib";
import { changeSettings, expect, openReady, test } from "./support/app";
import { essayOption, writeIn } from "./support/essay";

const body = (page: Page) => page.getByRole("textbox", { name: "Essay text", exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
const source = (page: Page) => page.getByLabel("Essay text in Markdown");

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), essayOption(page, "Download Markdown")]);
  return { name: file.suggestedFilename(), bytes: fs.readFileSync(await file.path()) };
}

/** Read the entries of a small ZIP from its central directory. */
function unzip(bytes: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  for (let at = bytes.indexOf("PK\u0001\u0002"); at >= 0; at = bytes.indexOf("PK\u0001\u0002", at + 4)) {
    const name = bytes.toString("utf8", at + 46, at + 46 + bytes.readUInt16LE(at + 28));
    const local = bytes.readUInt32LE(at + 42);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + bytes.readUInt32LE(at + 20));
    entries.set(name, bytes.readUInt16LE(at + 10) === 8 ? zlib.inflateRawSync(data) : data);
  }
  return entries;
}

test("ED-01 and ED-08: a quote stays linked after a restart, and a renamed one can be linked again", async ({
  server,
  page,
}) => {
  await server.kill();
  server.seed();
  await server.start();
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("Gate");
  await body(page).click();
  await page.getByRole("tab", { name: "Sources" }).click();
  await page.getByRole("button", { name: "Insert quote" }).click();
  const linked = page.locator("details", { hasText: "Quotes in this essay" });
  await expect(linked).toContainText("Matches its source");
  await saved(page);
  const path = new URL(page.url()).pathname;
  await server.kill();
  await server.start();
  await openReady(server, page, path);
  await expect(body(page).locator("blockquote")).toContainText("I left the gate open.");
  await page.getByRole("tab", { name: "Sources" }).click();
  await expect(linked).toContainText("Matches its source");

  await writeIn(page, "Markdown");
  const text = await source(page).inputValue();
  expect(text).toContain("[^orchard]");
  await source(page).fill(text.replaceAll("[^orchard]", "[^vale]"));
  await page.getByRole("button", { name: "Link vale to its source" }).click();
  await expect(linked).toContainText("Matches its source");
  await source(page).fill(text.replaceAll("[^orchard]", "[^vale]").replace("gate open", "gate shut"));
  await expect(linked).toContainText("Words changed");
  await expect(page.getByRole("button", { name: "Link vale to its source" })).toHaveCount(0);
});

test("FILE-01 and FILE-03: an attached image keeps its description and opens from the ZIP", async ({
  server,
  page,
  browserName,
}) => {
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("Picture");
  await body(page).click();
  await page.getByRole("button", { name: "Image", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Image" });
  const upload = dialog.locator('input[type="file"]');
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toContainText("Choose an image first.");
  await upload.setInputFiles({
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from("not an image"),
  });
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toContainText("Couldn’t add that image");
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 12;
    canvas.height = 8;
    canvas.getContext("2d")!.fillRect(0, 0, 6, 8);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await upload.setInputFiles({ name: "gate.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  // The window shows the picture that Apply will use.
  const shown = dialog.getByRole("img", { name: "The image you chose" });
  await expect.poll(() => shown.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(12);
  await dialog.getByLabel("Description").fill("A half-open gate");
  await dialog.getByRole("button", { name: "Apply" }).click();
  const image = body(page).getByRole("img", { name: "A half-open gate" });
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(12);
  // Opened again, it shows the image that is in the essay.
  await image.click();
  await page.getByRole("button", { name: "Image", exact: true }).click();
  await expect
    .poll(() =>
      dialog
        .getByRole("img", { name: "The image in your essay" })
        .evaluate((node: HTMLImageElement) => node.naturalWidth),
    )
    .toBe(12);
  await expect(dialog.getByLabel("Description")).toHaveValue("A half-open gate");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await saved(page);
  await page.reload();
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(12);
  // Moving an image inside the essay uses the same paste path as a web page.
  await writeIn(page, "Markdown");
  await source(page).press("Control+End");
  await page.keyboard.type("\n\n<aside>kept</aside>");
  await saved(page);
  await writeIn(page, "Visual");
  await expect(body(page).locator("[data-raw]")).toHaveText("<aside>kept</aside>");
  // The Windows build of this test browser returns an empty clipboard, even for plain text.
  if (browserName !== "webkit") {
    await body(page).press("Control+a");
    await page.keyboard.press("Control+x");
    await expect(body(page)).toHaveText("");
    await page.keyboard.press("Control+v");
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(12);
    await expect(body(page).locator("[data-raw]")).toHaveText("<aside>kept</aside>");
  }
  await saved(page);
  const file = await download(page);
  expect(file.name).toBe("Picture.zip");
  const entries = unzip(file.bytes);
  const markdown = [...entries].find(([name]) => name.endsWith(".md"))![1].toString("utf8");
  const target = /!\[A half-open gate\]\(([^)]+)\)/.exec(markdown)![1]!;
  expect(entries.get(target)!.subarray(1, 4).toString()).toBe("PNG");
});

test("ED-08: focus mode hides the surroundings, keeps save errors and gives the layout back", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("Focus");
  await saved(page);
  const side = page.getByRole("complementary", { name: "Writing sidebar" });
  const width = () =>
    page.locator(".essay-layout").evaluate((layout) => layout.getBoundingClientRect().width);
  const before = await width();
  await page.getByRole("button", { name: "Focus", exact: true }).click();
  await expect(page.getByRole("navigation").first()).toBeHidden();
  await expect(side).toHaveCount(0);
  // The essay takes the whole window, and the sidebar can still be opened there.
  expect(await width()).toBeGreaterThan(before);
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(side).toBeVisible();
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(side).toHaveCount(0);
  await page.getByRole("button", { name: "Leave focus" }).click();
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.getByRole("button", { name: "Focus", exact: true }).click();
  await server.fault("abort");
  await body(page).click();
  await page.keyboard.type("text");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(side).toBeVisible();
  await server.fault("clear");
  await page.getByRole("button", { name: "Try again" }).click();
  await saved(page);
});

test("ED-03 and AUTO-06: formatting works from the toolbar, a selection and the keyboard", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await body(page).click();
  await page.keyboard.type("gate");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  await toolbar.getByRole("button", { name: /^Text style/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(toolbar.getByRole("button", { name: "Bold" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(toolbar.getByRole("button", { name: "Markdown" })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(toolbar.getByRole("button", { name: /^Text style/ })).toBeFocused();

  await body(page).locator("p").first().dblclick();
  const selection = page.getByRole("toolbar", { name: "Selected text" });
  await selection.getByRole("button", { name: "Bold" }).click();
  await expect(body(page).locator("strong")).toHaveText("gate");
  await expect(selection.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
  await selection.getByRole("button", { name: "Link" }).click();
  await page.getByLabel("Address").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("dialog", { name: "Link" })).toContainText("Enter an address that starts with");
  await page.getByLabel("Address").fill("https://example.test/");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(body(page).locator("a")).toHaveAttribute("href", "https://example.test/");

  await body(page).press("Control+End");
  await toolbar.getByRole("button", { name: "Table" }).click();
  await toolbar.getByRole("button", { name: "Add row" }).click();
  await expect(body(page).locator("tr")).toHaveCount(4);
  // A fast writer types before the next frame, so the text must have focus as soon as the button acts.
  const focused = await toolbar.getByRole("button", { name: "Footnote" }).evaluate((button: HTMLElement) => {
    button.focus();
    button.click();
    return document.activeElement?.getAttribute("aria-label");
  });
  expect(focused).toBe("Essay text");
  await page.keyboard.type("Who waits?");
  await saved(page);
  const text = (await download(page)).bytes.toString("utf8");
  expect(text).toContain("[**gate**](https://example.test/)");
  expect(text).toContain("[^1]: Who waits?");
});

test("ED-03 and ED-08: every tool works on Markdown, and the preview shows in place", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("Markdown");
  await writeIn(page, "Markdown");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  const area = source(page);
  const tool = (name: string) => toolbar.getByRole("button", { name, exact: true });
  await area.fill("gate");
  await area.press("Control+a");
  await tool("Bold").click();
  await expect(area).toHaveValue("**gate**");
  await expect(tool("Bold")).toHaveAttribute("aria-pressed", "true");
  await expect(area).toBeFocused();
  await area.press("Control+i");
  await expect(area).toHaveValue("***gate***");
  await area.press("Control+z");
  await expect(area).toHaveValue("**gate**");
  await toolbar.getByRole("button", { name: /^Text style/ }).click();
  await page.getByRole("menuitemradio", { name: "Heading 2" }).click();
  await expect(area).toHaveValue("## **gate**");
  await expect(toolbar.getByRole("button", { name: /^Text style/ })).toHaveAccessibleName(
    "Text style: Heading 2",
  );
  await area.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await tool("Bulleted list").click();
  await page.keyboard.type("one");
  await expect(area).toHaveValue("## **gate**\n\n- one");

  await writeIn(page, "Preview");
  const preview = page.getByRole("textbox", { name: "Preview" });
  await expect(preview.getByRole("heading", { level: 2 })).toHaveText("gate");
  await expect(preview.getByRole("listitem")).toHaveText("one");
  await expect(area).toBeHidden();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await writeIn(page, "Markdown");
  await expect(area).toBeFocused();
  await expect(area).toHaveValue("## **gate**\n\n- one");
  await saved(page);
});

test("ED-08: links, images, notes and tables go into Markdown, and a switch says what it left out", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays/new");
  await writeIn(page, "Markdown");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  const area = source(page);
  await area.fill("gate");
  await area.press("Control+a");
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByLabel("Address").fill("https://example.test/");
  await page.keyboard.press("Enter");
  await expect(area).toHaveValue("[gate](https://example.test/)");
  await expect(area).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(area).toHaveValue("gate");
  await area.press("Control+a");
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByLabel("Address").fill("https://example.test/");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(area).toHaveValue("[gate](https://example.test/)");
  await page.keyboard.press("Control+z");
  await expect(area).toHaveValue("gate");

  await area.press("Control+End");
  await toolbar.getByRole("button", { name: "Image", exact: true }).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await page
    .getByRole("dialog", { name: "Image" })
    .locator('input[type="file"]')
    .setInputFiles({ name: "gate.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByLabel("Description").fill("A gate");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(area).toHaveValue(/^gate!\[A gate\]\(\S+\)$/);
  // With the caret inside it, the window opens on that image and replaces it.
  await area.press("Control+End");
  await area.press("ArrowLeft");
  await toolbar.getByRole("button", { name: "Image", exact: true }).click();
  const image = page.getByRole("dialog", { name: "Image" });
  await expect(image.getByRole("img", { name: "The image in your essay" })).toBeVisible();
  await image.getByLabel("Description").fill("An open gate");
  await image.getByRole("button", { name: "Apply" }).click();
  await expect(area).toHaveValue(/^gate!\[An open gate\]\(\S+\)$/);

  await area.fill("Waiting");
  await area.press("Control+End");
  await toolbar.getByRole("button", { name: "Footnote" }).click();
  await page.keyboard.type("Who?");
  await expect(area).toHaveValue("Waiting[^1]\n\n[^1]: Who?");
  await area.fill("");
  await toolbar.getByRole("button", { name: "Table", exact: true }).click();
  await toolbar.getByRole("button", { name: "Add row" }).click();
  await expect(area).toHaveValue(/^(\|.*\|\n?){5}\n?$/);

  const lossy = "Text.\n\n[later]: https://example.test";
  await area.fill(lossy);
  await saved(page);
  await writeIn(page, "Visual");
  await expect(page.getByText("Choose Markdown before you type to have it back.")).toBeVisible();
  // A new title is not a change to the text.
  await page.getByLabel("Essay title").fill("Renamed");
  await saved(page);
  await writeIn(page, "Markdown");
  await expect(area).toHaveValue(lossy);

  // Escape closes an open menu and stays in focus mode.
  await page.getByRole("button", { name: "Focus", exact: true }).click();
  await toolbar.getByRole("button", { name: /^Text style/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "Text style" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Leave focus" })).toBeVisible();
});

test("O-04: the editor and essay list fit a narrow window in both themes", async ({ server, page }, info) => {
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("What we owe the people who wait");
  await writeIn(page, "Markdown");
  await source(page).fill(
    "Waiting.[^1]\n\n| Action | Question |\n| --- | --- |\n| Waiting | For whom? |\n\n[^1]: Who?",
  );
  await saved(page);
  await writeIn(page, "Visual");
  await saved(page);
  const editor = page.url();
  for (const theme of ["night", "day"]) {
    await changeSettings(server, page, { theme });
    for (const path of [editor, `${server.url}/essays`]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await (path === editor ? body(page) : page.getByRole("link", { name: "What we owe" })).waitFor();
      for (const width of [1440, 720, 320]) {
        await page.setViewportSize({ width, height: 800 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow, `${path} at ${width}`).toBeLessThanOrEqual(0);
        const name = `${theme}-${path === editor ? "editor" : "list"}-${width}.png`;
        await page.screenshot({ path: info.outputPath(name), fullPage: true });
      }
    }
  }
});

test("FILE-01: the Image window never asks the web for a picture, and takes a pasted one", async ({
  server,
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => request.url().includes("example.test") && asked.push(request.url()));
  await openReady(server, page, "/essays/new");
  await writeIn(page, "Markdown");
  await source(page).fill("![A far gate](https://example.test/gate.png)");
  await saved(page);
  await writeIn(page, "Visual");
  await body(page).locator(".essay-image").click();
  await page.getByRole("button", { name: "Image", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Image" });
  await expect(dialog).toContainText("This image is on a website, so it isn’t shown.");
  const description = dialog.getByLabel("Description");
  await expect(description).toHaveValue("A far gate");
  await expect(description).toBeFocused();
  /** Whether the page took the paste over. */
  const paste = (type: string, words = "") =>
    description.evaluate(
      async (node, [wanted, text]) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 9;
        canvas.getContext("2d")!.fillRect(0, 0, 9, 9);
        const blob = await new Promise<Blob>((done) => canvas.toBlob((made) => done(made!), "image/png"));
        const data = new DataTransfer();
        data.items.add(new File([blob], "copied", { type: wanted }));
        if (text) data.setData("text/plain", text);
        const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
        // Firefox ignores clipboard data given to the constructor.
        Object.defineProperty(event, "clipboardData", { value: data });
        return !node.dispatchEvent(event);
      },
      [type, words] as const,
    );
  expect(await paste("image/gif")).toBe(true);
  await expect(dialog.getByRole("alert")).toHaveText("Choose a PNG, JPEG or WebP picture.");
  // Words that come with a picture of them stay words.
  expect(await paste("image/png", "A gate")).toBe(false);
  await expect(dialog.getByRole("img")).toHaveCount(0);
  await paste("image/png");
  const shown = dialog.getByRole("img", { name: "The image you chose" });
  await expect.poll(() => shown.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(9);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  // A pasted picture is something to lose.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await dialog.getByRole("button", { name: "Apply" }).click();
  const image = body(page).getByRole("img", { name: "A far gate" });
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(9);
  expect(asked).toEqual([]);
});
