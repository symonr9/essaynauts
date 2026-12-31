import type { Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, openReady, test } from "../browser/support/app";

const BOOKS = Number(process.env.SCALE_BOOKS ?? 500);
const ESSAYS = Number(process.env.SCALE_ESSAYS ?? 10_000);
const SAMPLES = 40;

const report: string[] = [];
const note = (line: string) => {
  report.push(line);
  console.log(line);
};
function summarize(name: string, times: number[], target?: number) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * share) - 1)]!;
  const aim = target ? ` | ${target} | ${at(0.95) <= target ? "yes" : "NO"}` : " | none | ";
  note(
    `| ${name} | ${times.length} | ${at(0.5).toFixed(0)} | ${at(0.95).toFixed(0)} | ${at(1).toFixed(0)}${aim} |`,
  );
}

const PLACES = [
  "harbor",
  "forest",
  "library",
  "railway",
  "orchard",
  "desert",
  "river",
  "winter",
  "city",
  "sky",
];
const WORDS = "the keeper left a lamp in the window and nobody asked why it burned all winter long".split(
  " ",
);
const paragraph = (seed: number, words: number) =>
  Array.from({ length: words }, (_, at) => WORDS[(seed * 7 + at * (1 + (seed % 5))) % WORDS.length]).join(
    " ",
  );

/** Measure from a click to the moment the awaited thing is on screen. */
async function timed(action: () => Promise<unknown>) {
  const start = performance.now();
  await action();
  return performance.now() - start;
}

test("SCALE-03: 500 books and 10,000 essays stay responsive", async ({ server, page }) => {
  await openReady(server, page);
  const key = await page.evaluate(() => localStorage.getItem("essaynauts-key") ?? "");
  const cookie = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).join("; ");
  const call = async <T>(method: string, path: string, body?: object): Promise<T> => {
    const reply = await fetch(`${server.url}/api${path}`, {
      method,
      body: body && JSON.stringify(body),
      headers: { cookie, origin: server.url, "x-essaynauts-key": key, "content-type": "application/json" },
    });
    if (!reply.ok)
      throw new Error(`${method} ${path}: ${reply.status} ${(await reply.text()).slice(0, 200)}`);
    return (await reply.json()) as T;
  };

  await call("PATCH", "/settings", { worksPerPlanet: Number(process.env.SCALE_WORKS_PER_PLANET ?? 1) });
  const status = ["unread", "reading", "finished"];
  const books: string[] = [];
  const started = performance.now();
  for (let at = 0; at < BOOKS; at++) {
    const { id } = await call<{ id: string }>("POST", "/books", {
      title: `The ${PLACES[at % PLACES.length]} ledger ${at}`,
      author: `A. Vale ${at % 60}`,
      status: status[at % 3],
      description: `A story about a ${PLACES[(at * 3) % PLACES.length]}.`,
    });
    books.push(id);
    for (let one = 0; one < 4; one++) {
      await call("POST", "/notes", {
        kind: "quote",
        text: `${paragraph(at * 4 + one, 40)} marker${at}x${one}`,
        bookId: id,
        page: String(one + 1),
      });
    }
  }
  let last = { id: "", revision: 0 };
  let open = "";
  const saves: number[] = [];
  for (let at = 0; at < ESSAYS; at++) {
    const { id } = await call<{ id: string }>("POST", "/essays", {
      title: `Essay ${at} on a ${PLACES[at % PLACES.length]}`,
      // A quarter of everything lands on one book, so one world is very crowded.
      books: [books[at % 4 ? at % BOOKS : 0]],
    });
    const text = paragraph(at, 520);
    const save = await timed(() =>
      call("PUT", `/essays/${id}`, {
        operationId: `scale-operation-${at}`,
        baseRevision: 1,
        tab: "scale-tab-1",
        title: `Essay ${at} on a ${PLACES[at % PLACES.length]}`,
        document: {
          v: 1,
          mode: "visual",
          content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
        },
        action: "unlock",
      }),
    );
    if (at >= ESSAYS - 400) saves.push(save);
    open = last.id;
    last = { id, revision: 2 };
  }
  const { cpus, totalmem } = os;
  note(
    `${BOOKS} books, ${BOOKS * 4} Quotes, ${ESSAYS} essays. Filled in ${((performance.now() - started) / 60000).toFixed(1)} min.`,
  );
  note(
    `${cpus()[0]!.model.trim()}, ${Math.round(totalmem() / 2 ** 30)} GB, Chromium, build ${process.version}`,
  );
  note("| Operation | Samples | Median ms | p95 ms | Slowest ms | Target p95 | Met |");
  note("| --- | ---: | ---: | ---: | ---: | ---: | --- |");
  summarize("Save and unlock one essay", saves, 250);

  // Designs are made in the background while someone saves an essay in another tab.
  const batches: number[] = [];
  const during: number[] = [];
  await page.goto(`${server.url}/essays/${open}`);
  await page.locator(".ProseMirror").waitFor();
  let isSettling = true;
  const settling = (async () => {
    for (;;) {
      let left = 0;
      batches.push(
        await timed(async () => ({ left } = await call<{ left: number }>("POST", "/worlds/settle"))),
      );
      if (!left) break;
    }
    isSettling = false;
  })();
  const typing = typeLetters(page);
  for (let one = 0; isSettling && one < 200; one++) {
    const text = paragraph(one, 520);
    during.push(
      await timed(() =>
        call("PUT", `/essays/${last.id}`, {
          operationId: `scale-during-${one}`,
          baseRevision: last.revision++,
          tab: "scale-tab-1",
          title: "Written while worlds are made",
          document: {
            v: 1,
            mode: "visual",
            content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
          },
        }),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await settling;
  summarize("Design one batch of 40", batches);
  summarize("Save while designs are made", during, 250);
  summarize("Type one letter while designs are made", await typing, 50);

  const repeat = async (name: string, target: number | undefined, run: (at: number) => Promise<unknown>) => {
    const times: number[] = [];
    for (let at = 0; at < SAMPLES; at++) times.push(await timed(() => run(at)));
    summarize(name, times, target);
  };
  await repeat("Find essays by title", 300, (at) => call("GET", `/essays?q=Essay+${at * 211}`));
  await repeat("List essays with their art", 300, () => call("GET", "/essays?art=1"));
  await repeat("Find Quotes by words", 300, (at) => call("GET", `/quotes?q=marker${at * 11}x2`));
  await repeat("Find Quotes with no match", 300, () => call("GET", "/quotes?q=nothing-like-this"));
  await repeat("Search the library by words", 300, (at) =>
    call("POST", "/search", { text: `${PLACES[at % PLACES.length]} marker${at * 11}x2` }),
  );
  await repeat("List books", 300, () => call("GET", "/books"));
  await repeat("List books in another order", 300, (at) =>
    call("GET", `/books?sort=${at % 2 ? "title" : "added"}`),
  );
  await measurePlanets(call, repeat);
  await measureLogs(call, repeat, path.join(server.root, "library.sqlite"));
  const { pages } = await call<{ pages: number }>("GET", "/spreads");
  note(`The Field Journal has ${pages} spreads.`);
  await repeat("Open the first spread", 300, () => call("GET", "/spreads"));
  await repeat("Open the last spread", 300, () => call("GET", `/spreads?page=${pages}`));
  await repeat("Read the order an entry steps through", 300, () => call("GET", "/spreads/order"));
  await repeat("Open the last spread by name", 300, () => call("GET", `/spreads?sort=name&page=${pages}`));
  await repeat("Search the Field Journal", 300, () => call("GET", "/spreads?q=marker&sort=book"));
  await repeat("Offer a prompt", 300, () => call("POST", "/prompts/next", { selection: {} }));

  await measurePages(page, last.id, server.url);

  // An export of the same size, through the same steps as the import page.
  const csv = [
    "Book Id,Title,Author,Exclusive Shelf",
    ...Array.from({ length: BOOKS }, (_, at) => `${at},Imported volume ${at},R. Moss,read`),
  ].join("\n");
  let batch = { id: "", generation: 0 };
  const preview = await timed(async () => {
    const reply = await fetch(`${server.url}/api/imports`, {
      method: "POST",
      body: csv,
      headers: { cookie, origin: server.url, "x-essaynauts-key": key },
    });
    if (!reply.ok) throw new Error(`Import: ${reply.status}`);
    batch = (await reply.json()) as typeof batch;
  });
  summarize(`Preview a Goodreads file of ${BOOKS} rows`, [preview]);
  const applies: number[] = [];
  for (let done = false; !done;) {
    applies.push(
      await timed(async () => {
        const { state } = await call<{ state: string }>("POST", `/imports/${batch.id}/apply`, {
          generation: batch.generation,
        });
        done = state !== "applying";
      }),
    );
  }
  summarize("Import one batch of rows", applies);
  const all = Array.from({ length: 20 }, (_, at) => timed(() => call("GET", `/essays?q=Essay+${at}`)));
  summarize("Find essays, 20 requests at once", await Promise.all(all), 300);

  const size = (name: string) =>
    fs
      .readdirSync(server.root, { recursive: true, withFileTypes: true })
      .filter((file) => file.name.endsWith(name));
  for (const file of [...size(".db"), ...size(".sqlite")])
    note(`Library file: ${(fs.statSync(`${file.parentPath}/${file.name}`).size / 2 ** 20).toFixed(0)} MB`);

  const starts: number[] = [];
  for (let at = 0; at < 5; at++) {
    await server.kill();
    starts.push(await timed(() => server.start()));
  }
  summarize("Start the server after a forced stop", starts, 3000);
  if (process.env.SCALE_REPORT) fs.writeFileSync(process.env.SCALE_REPORT, report.join("\n") + "\n");
});

type Call = <T>(method: string, path: string, body?: object) => Promise<T>;
type Repeat = (
  name: string,
  target: number | undefined,
  run: (at: number) => Promise<unknown>,
) => Promise<void>;

/** Finding planets, choosing one and moving finds, with everyone who fits living somewhere. */
async function measurePlanets(call: Call, repeat: Repeat) {
  interface Suggested {
    moves: { find: { id: string }; planetId: string }[];
  }
  const { total, planets } = await call<{ total: number; planets: { id: string }[] }>("GET", "/planets");
  const finds = (await call<{ specimens: { id: string }[] }>("GET", "/journal")).specimens;
  note(`${total} planets.`);
  await repeat("Suggest a planet for 100 finds", 300, () => call("GET", "/planets/suggest"));
  await repeat("Place up to 100 finds", 250, async () => {
    const { moves } = await call<Suggested>("GET", "/planets/suggest");
    if (moves.length) {
      await call("POST", "/planets/place", {
        moves: moves.map(({ find, planetId }) => ({ id: find.id, to: planetId })),
      });
    }
  });
  await repeat("List planets", 300, () => call("GET", "/planets"));
  await repeat("Find planets by name or work", 300, (at) => call("GET", `/planets?q=ledger+${at * 7}`));
  await repeat("Show the best planets for one find", 300, (at) =>
    call("GET", `/planets?sort=match&room=1&for=${finds[at % finds.length]!.id}`),
  );
  await repeat("Open a planet", 300, (at) => call("GET", `/planets/${planets[at % planets.length]!.id}`));
  await repeat("Count what is new", 100, () => call("GET", "/news"));
}

/** Filling in a week on 100 planets, as after a holiday, until every log is long. Then reading them. */
async function measureLogs(call: Call, repeat: Repeat, file: string) {
  await call("PATCH", "/settings", { planetLife: "lively" });
  const database = new Database(file);
  database.pragma("busy_timeout = 5000");
  const ids = database.prepare("select id from planet order by id").pluck().all() as string[];
  const pages = Array.from({ length: Math.ceil(ids.length / 100) }, (_, at) =>
    ids.slice(at * 100, at * 100 + 100),
  );
  for (const some of pages) await call("POST", "/planets/live", { ids: some });
  const weekAgo = () => {
    const back = (table: string, column: string) =>
      database
        .prepare(`update ${table} set ${column} = strftime('%Y-%m-%dT%H:%M:%fZ', ${column}, '-7 days')`)
        .run();
    back("planet", "lived_to");
    back("specimen", "placed_at");
    back("bond", "last_at");
    back("planet_event", "at");
    // A day would hold the same entries again, so the old ones step aside.
    database.prepare("update planet_event set id = id || 'w'").run();
    database.prepare("update planet set seed = seed || 'w'").run();
  };
  const times: number[] = [];
  for (let week = 0; week < 5; week++) {
    weekAgo();
    for (const some of pages) times.push(await timed(() => call("POST", "/planets/live", { ids: some })));
  }
  summarize("Fill in a week on 100 planets", times, 1000);
  const { total } = database.prepare("select count(*) total from planet_event").get() as { total: number };
  database.close();
  note(`${total} log entries.`);
  await repeat("Look at 100 planets again", 300, (at) =>
    call("POST", "/planets/live", { ids: pages[at % pages.length] }),
  );
  await repeat("Read a planet’s log", 300, (at) => call("GET", `/planets/${ids[at % ids.length]}/log`));
  await repeat("Find the latest big moment", 300, () => call("POST", "/planets/news"));
}

async function measurePages(page: Page, essayId: string, url: string) {
  const visit = async (name: string, path: string, ready: string, target: number) => {
    const times: number[] = [];
    for (let at = 0; at < 10; at++) {
      await page.goto(`${url}/settings`);
      times.push(
        await timed(async () => {
          await page.goto(url + path);
          await page.locator(ready).first().waitFor();
        }),
      );
    }
    summarize(name, times, target);
  };
  await visit("Show the library", "/library", "main li .card-link", 1000);
  await visit("Show the planets", "/planets", ".planet-card canvas", 1000);
  await visit("Show the Field Journal", "/journal", "main li", 1000);
  const opening: number[] = [];
  for (let at = 0; at < 20; at++) {
    await page.goto(`${url}/essays`);
    const draft = page.locator("main li a[href^='/essays/']").nth(at % 10);
    await draft.waitFor();
    opening.push(
      await timed(async () => {
        await draft.click();
        await page.locator(".ProseMirror").waitFor();
      }),
    );
  }
  summarize("Open a draft from the list", opening, 300);
  await page.goto(`${url}/essays/${essayId}`);

  summarize("Type one letter", await typeLetters(page), 50);
  await expect(page.getByText(/^Saved\.?$/).first()).toBeVisible();
}

/** The time from each key to the next frame that shows it, in the essay that is open. */
async function typeLetters(page: Page): Promise<number[]> {
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.press("Control+End");
  // From each key to the next frame that shows it.
  await page.evaluate(() => {
    const times: number[] = ((window as unknown as { keys: number[] }).keys = []);
    addEventListener(
      "keydown",
      () => {
        const start = performance.now();
        requestAnimationFrame(() => setTimeout(() => times.push(performance.now() - start)));
      },
      true,
    );
  });
  await page.keyboard.type("A lamp that nobody asked about says more than the letter did. ".repeat(4), {
    delay: 40,
  });
  return page.evaluate(() => (window as unknown as { keys: number[] }).keys);
}
