import fs from "node:fs";
import { expect, openReady, test } from "./support/app";
import { essayOption } from "./support/essay";

test("OUTL-01 and OUTL-02: begin from an outline, save your own and begin from that", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/essays");
  await page.getByRole("button", { name: "Type or outline" }).click();
  const dialog = page.getByRole("dialog", { name: "New essay" });
  await dialog.getByLabel("Begin with").selectOption("Comparison");
  await expect(dialog.getByRole("list", { name: "Headings in Comparison" })).toContainText(
    "Where the comparison breaks",
  );
  await dialog.getByRole("button", { name: "Start writing" }).click();
  const paper = page.getByRole("region", { name: "Essay", exact: true });
  await expect(paper.getByRole("heading", { name: "The question they share" })).toBeVisible();
  await expect(paper).not.toContainText("Find one question both works answer");
  const hints = page.getByRole("complementary", { name: "Your outline" });
  await hints.getByText("Comparison", { exact: true }).click();
  await expect(hints).toContainText("Find one question both works answer");

  await page.getByLabel("Essay title").fill("Two lighthouses");
  await essayOption(page, "Save as outline");
  const saving = page.getByRole("dialog", { name: "Save as an outline" });
  await expect(saving.getByLabel("Name")).toHaveValue("Two lighthouses");
  await saving.getByLabel("Name").fill("Pairs");
  await saving.getByLabel("What comparing them shows").uncheck();
  await saving.getByRole("button", { name: "Save outline" }).click();
  await expect(page.getByText("Saved the outline “Pairs”.")).toBeVisible();

  await page.getByRole("link", { name: "All essays" }).click();
  await page.getByRole("button", { name: "Type or outline" }).click();
  await dialog.getByLabel("Begin with").selectOption("Pairs");
  await expect(dialog.getByRole("listitem")).toHaveCount(4);
  await dialog.getByRole("button", { name: "Start writing" }).click();
  await expect(paper.getByRole("heading")).toHaveCount(4);
  await expect(hints).toHaveCount(0);

  await page.getByRole("link", { name: "All essays" }).click();
  await page.getByRole("button", { name: "Type or outline" }).click();
  await dialog.getByLabel("Begin with").selectOption("Pairs");
  await dialog.getByRole("button", { name: "Delete this outline" }).click();
  await page.getByRole("button", { name: "Delete outline", exact: true }).click();
  await expect(dialog.getByLabel("Begin with")).toHaveValue("");
  await expect(dialog.getByRole("option", { name: "Pairs" })).toHaveCount(0);
});

test("ED-03: Word and print downloads hold the open text, and the page to print is readable", async ({
  server,
  page,
  context,
}) => {
  await openReady(server, page, "/essays/new");
  await page.getByLabel("Essay title").fill("Two lighthouses");
  await page.getByRole("textbox", { name: "Essay text" }).click();
  await page.keyboard.type("The gate stays open.");
  const [word] = await Promise.all([page.waitForEvent("download"), essayOption(page, "Download for Word")]);
  expect(word.suggestedFilename()).toBe("Two lighthouses.docx");
  const [web] = await Promise.all([page.waitForEvent("download"), essayOption(page, "Download to print")]);
  expect(web.suggestedFilename()).toBe("Two lighthouses.html");
  const file = test.info().outputPath("essay.html");
  await web.saveAs(file);
  const copy = await context.newPage();
  await copy.setContent(fs.readFileSync(file, "utf8"));
  await expect(copy.getByRole("heading", { level: 1 })).toHaveText("Two lighthouses");
  await expect(copy.getByText("The gate stays open.")).toBeVisible();
});
