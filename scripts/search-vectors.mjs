// Record what the search model makes of the evaluation texts, so its ranking can be checked without the model.
// Run it again after a change to the texts or to how they are cut.
// Usage: node scripts/search-vectors.mjs <folder with model.onnx and vocab.txt>
import fs from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { passagesOf } from "../src/features/search/shared/ranking.ts";

const folder = process.argv[2];
if (!folder) throw new Error("Name the folder that holds model.onnx and vocab.txt.");
const place = "tests/fixtures/search";
const { passages, queries } = JSON.parse(fs.readFileSync(path.join(place, "cases.json"), "utf8"));
const library = JSON.parse(fs.readFileSync(path.join(place, "library.json"), "utf8"));
const texts = new Set([
  ...Object.values(passages),
  ...queries.map((query) => query.text),
  ...library.queries.map((query) => query.text),
  ...[
    ...Object.values(library.books).map((book) => book.description),
    // The app keeps one line break between the paragraphs of an essay.
    ...library.records.map(({ kind, text }) => (kind === "essay" ? text.replaceAll("\n\n", "\n") : text)),
    ...library.records.map(({ thoughts }) => thoughts ?? ""),
    ...library.records.map(({ text, mark }) => (mark ? text.slice(...mark) : "")),
  ].flatMap(passagesOf),
]);
const worker = new Worker(path.resolve("packaging/search/worker.mjs"), {
  workerData: {
    folder,
    runtime: path.resolve("node_modules/onnxruntime-web/dist/ort.node.min.mjs"),
    threads: 2,
  },
});
worker.on("error", (error) => {
  throw error;
});
const next = () => new Promise((resolve) => worker.once("message", resolve));
await next();
const vectors = {};
for (const text of texts) {
  worker.postMessage({ text });
  vectors[text] = Buffer.from((await next()).vector.buffer).toString("base64");
}
await worker.terminate();
fs.writeFileSync(path.join(place, "vectors.json"), `${JSON.stringify(vectors, null, 2)}\n`);
console.log(`Recorded ${Object.keys(vectors).length} texts.`);
