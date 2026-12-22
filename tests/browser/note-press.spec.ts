import { expect, openReady, test } from "./support/app";

test("CHAL-01: links that arrive during a press on a Note do not swallow the click", async ({
  server,
  page,
}) => {
  await openReady(server, page);
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const headers = { origin: server.url, "x-essaynauts-key": key };
  const add = async (text: string) => {
    const reply = await page.request.post(`${server.url}/api/notes`, {
      data: { kind: "thought", text },
      headers,
    });
    expect(reply.ok()).toBe(true);
    return (await reply.json()).id as string;
  };
  const note = await add("Leaving the gate open proves trust.");
  // Enough links to push everything below them down the page.
  for (const text of ["The rope was old.", "Nobody lit the lamp.", "The ferry left early."]) {
    const reply = await page.request.post(`${server.url}/api/linked/note/${note}`, {
      data: { kind: "note", id: await add(text) },
      headers,
    });
    expect(reply.ok()).toBe(true);
  }
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/linked/note/**", async (route) => {
    await held;
    await route.continue();
  });
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto(`${server.url}/notes/${note}`);
  const button = page.getByRole("button", { name: "Challenge my thinking" });
  await button.hover();
  const before = await button.boundingBox();
  const reply = page.waitForResponse("**/api/linked/note/**");
  await page.mouse.down();
  arrive();
  await (await reply).finished();
  // Long enough for the page to draw the links, had it not waited.
  await page.waitForTimeout(300);
  expect(await button.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(page.getByRole("region", { name: "A question for you" })).toBeVisible();
  await expect(page.getByRole("link", { name: "The rope was old." })).toBeVisible();
});
