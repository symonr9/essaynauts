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
