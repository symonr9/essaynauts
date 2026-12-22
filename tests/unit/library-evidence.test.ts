import { openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";
import { RecordedEmbedder } from "./support/embedder";
import { queries, savedLibrary } from "./support/search-library";

/** Measures search and Ask on an invented library, with numbers the real model gave earlier. */
let app: TestApp;
let sent: { text: string; aboutQuote?: string }[];
beforeEach(() => {
  app = openTestApp();
  sent = [];
  app.network = {
    ...app.network,
    ollama: "http://127.0.0.1:11434",
    fetch: async (input, init = {}) => {
      if (String(input).endsWith("/api/tags")) return Response.json({ models: [{ name: "small:latest" }] });
      const { messages } = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      sent = JSON.parse(messages.at(-1)!.content).passages;
      return Response.json({ message: { content: JSON.stringify({ points: [], missing: "Not asked." }) } });
    },
  };
});
afterEach(() => app.close());
afterAll(removeTemporaryRoots);

const tally = async <T extends object>(
  kind: string,
  start: T,
  add: (sum: T, at: number) => Promise<void>,
) => {
  const sums: Record<string, T & { of: number }> = {};
  for (const [at, { set, kind: own }] of queries.entries()) {
    if (own !== kind) continue;
    const sum = (sums[set] ??= { of: 0, ...start });
    sum.of++;
    await add(sum, at);
  }
  return sums;
};

it("SEARCH-02: puts a right record first for most ideas in an ordinary library", async () => {
  const { search } = await savedLibrary(app, new RecordedEmbedder(app));
  const place = async (at: number) =>
    (await search(queries[at]!.text)).findIndex((name) => queries[at]!.want.includes(name)) + 1;
  const count = (kind: string) =>
    tally(kind, { first: 0, five: 0 }, async (sum, at) => {
      const found = await place(at);
      sum.first += Number(found === 1);
      sum.five += Number(found > 0 && found <= 5);
    });
  // Recorded figures, not goals. A change that lowers one needs a reason.
  expect(await count("words")).toMatchInlineSnapshot(`
    {
      "held": {
        "first": 4,
        "five": 4,
        "of": 4,
      },
      "tune": {
        "first": 4,
        "five": 4,
        "of": 4,
      },
    }
  `);
  expect(await count("idea")).toMatchInlineSnapshot(`
    {
      "held": {
        "first": 7,
        "five": 9,
        "of": 10,
      },
      "tune": {
        "first": 8,
        "five": 10,
        "of": 10,
      },
    }
  `);
});

it("ASK-03: sends the evidence that an answer needs", async () => {
  const { ok } = await savedLibrary(app, new RecordedEmbedder(app));
  await ok("PATCH", "/answers", { provider: "ollama", ollamaModel: "small:latest" });
  const missed: string[] = [];
  const sums = await tally("question", { needed: 0, sent: 0, complete: 0 }, async (sum, at) => {
    const { text, needs = [] } = queries[at]!;
    await ok("POST", "/answers/ask", { question: text });
    expect(sent.length).toBeLessThanOrEqual(10);
    const all = sent.flatMap((one) => [one.text, one.aboutQuote ?? ""]).join("\n");
    const found = needs.filter((words) => all.includes(words));
    missed.push(...needs.filter((words) => !found.includes(words)));
    sum.needed += needs.length;
    sum.sent += found.length;
    sum.complete += Number(found.length === needs.length);
  });
  // Recorded figures, not goals.
  expect(sums).toMatchInlineSnapshot(`
    {
      "held": {
        "complete": 6,
        "needed": 16,
        "of": 7,
        "sent": 14,
      },
      "tune": {
        "complete": 4,
        "needed": 16,
        "of": 7,
        "sent": 12,
      },
    }
  `);
  expect(missed).toMatchInlineSnapshot(`
    [
      "no one stayed to talk",
      "brown on one side",
      "good plates for a guest",
      "best picture of aging",
      "no one stayed to talk",
      "stopped counting the patients",
    ]
  `);
});
