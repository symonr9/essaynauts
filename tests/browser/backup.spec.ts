import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, openReady, test, TestServer } from "./support/app";

// BACKUP-01, BACKUP-02 and BACKUP-04 in the page. Damage and interruption are covered in backup.test.ts.

async function addBook(page: Page, server: TestServer, title: string) {
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const reply = await page.request.post(`${server.url}/api/books`, {
    data: { id: crypto.randomUUID(), title },
    headers: { origin: server.url, "x-essaynauts-key": key },
  });
  expect(reply.status()).toBe(200);
}

test("BACKUP-01: a downloaded backup is checked, restored and can be undone", async ({ page, server }) => {
  await openReady(server, page, "/settings");
  await addBook(page, server, "The Lighthouse");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download a backup" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/^essaynauts-backup-\d{4}-\d{2}-\d{2}\.essaynauts$/);
  const saved = path.join(server.root, "saved.essaynauts");
  await file.saveAs(saved);
  await expect(page.getByText("Your backup is downloading.")).toBeVisible();
  await addBook(page, server, "Added after the backup");

  // Another page that stays open must not write into the restored library.
  const other = await page.context().newPage();
  await other.goto(`${server.url}/settings`);
  await expect(other.getByLabel("Start new essays with the writing sidebar shown")).toBeVisible();
  await expect(other.getByRole("button", { name: "Turn on daily backups" })).toBeVisible();

  // An essay left open says what happened instead of staying quiet or claiming that Essaynauts is closing.
  const writing = await page.context().newPage();
  await writing.goto(`${server.url}/essays/new`);
  await expect(writing.getByRole("textbox", { name: "Essay text" })).toBeVisible();

  await page.getByLabel("Backup file").setInputFiles(saved);
  await page.getByRole("button", { name: "Check this backup" }).click();
  const dialog = page.getByRole("dialog", { name: "Replace your library?" });
  await expect(dialog.getByRole("row", { name: "Works 2 1" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep my library" })).toBeFocused();
  await dialog.getByRole("button", { name: "Replace my library" }).click();
  await page.waitForURL(`${server.url}/`);

  await page.goto(`${server.url}/library`);
  await expect(page.getByText("The Lighthouse").first()).toBeVisible();
  await expect(page.getByText("Added after the backup")).toHaveCount(0);

  await other.getByLabel("Start new essays with the writing sidebar shown").click();
  await expect(other.getByText("Your library was restored in another tab.")).toBeVisible();
  await other.close();
  await expect(writing.getByText("Your library was restored in another tab.").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(writing.getByText("Essaynauts is closing")).toHaveCount(0);
  await writing.close();

  await page.goto(`${server.url}/settings`);
  await page.getByRole("button", { name: /^Bring back the library replaced on/ }).click();
  await dialog.getByRole("button", { name: "Replace my library" }).click();
  await page.waitForURL(`${server.url}/`);
  await page.goto(`${server.url}/library`);
  await expect(page.getByText("Added after the backup").first()).toBeVisible();
});

test("BACKUP-02: another file is refused and the library stays", async ({ page, server }) => {
  await openReady(server, page, "/settings");
  await page.getByRole("button", { name: "Check this backup" }).click();
  await expect(page.getByText("Choose a backup file first.")).toBeVisible();
  await page.getByLabel("Backup file").setInputFiles({
    name: "notes.essaynauts",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("not a backup ".repeat(100)),
  });
  await page.getByRole("button", { name: "Check this backup" }).click();
  await expect(page.getByText("This is not an Essaynauts backup.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("BACKUP-04: daily backups start at once, and a failure shows on Home", async ({ page, server }) => {
  const folder = path.join(server.root, "my backups");
  await openReady(server, page, "/settings");
  await page.getByLabel("Folder for daily backups").fill(folder);
  await page.getByRole("button", { name: "Turn on daily backups" }).click();
  await expect(page.getByText("That folder does not exist.")).toBeVisible();
  // The test library is the root itself, so use a folder beside it.
  const beside = `${server.root}-backups`;
  fs.mkdirSync(beside);
  try {
    await page.getByLabel("Folder for daily backups").fill(beside);
    await page.getByRole("button", { name: "Turn on daily backups" }).click();
    await expect(page.getByText("On. Last backup:")).toBeVisible();
    expect(fs.readdirSync(beside)).toHaveLength(1);
    const settings = path.join(server.root, "daily-backup.json");
    const status = JSON.parse(fs.readFileSync(settings, "utf8")) as object;
    fs.writeFileSync(settings, JSON.stringify({ ...status, problem: "The drive is not connected." }));
    await page.goto(server.url);
    await page.getByRole("link", { name: "See why in Settings" }).click();
    await expect(page.getByText("The drive is not connected.")).toBeVisible();
    await page.getByRole("button", { name: "Turn off" }).click();
    await expect(page.getByRole("button", { name: "Turn on daily backups" })).toBeVisible();
  } finally {
    fs.rmSync(beside, { recursive: true, force: true });
  }
});

test("BACKUP-02: a stored address that is not a web address is shown and never linked", async ({
  server,
  page,
}) => {
  await openReady(server, page, "/notes/new?kind=link");
  await page.getByRole("textbox", { name: /address/i }).fill("https://example.com/gate");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const link = page
    .getByRole("dialog", { name: "Link" })
    .getByRole("link", { name: "https://example.com/gate" });
  await expect(link).toBeVisible();
  // Forms refuse such an address, so only a changed library can hold one.
  await page.route(/\/api\/notes\/[^/?]+$/, async (route) => {
    const reply = await route.fetch();
    await route.fulfill({ response: reply, json: { ...(await reply.json()), url: "search-ms:query=x" } });
  });
  await page.reload();
  await expect(page.getByText("search-ms:query=x")).toBeVisible();
  await expect(page.getByRole("link", { name: "search-ms:query=x" })).toHaveCount(0);
});
