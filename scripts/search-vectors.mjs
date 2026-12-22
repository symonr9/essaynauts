// Record what the search model makes of the evaluation texts, so its ranking can be checked without the model.
// Usage: node scripts/search-vectors.mjs <folder with model.onnx and vocab.txt>
import fs from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";

const folder = process.argv[2];
if (!folder) throw new Error("Name the folder that holds model.onnx and vocab.txt.");
const place = "tests/fixtures/search";
const { passages, queries } = JSON.parse(fs.readFileSync(path.join(place, "cases.json"), "utf8"));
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
for (const text of [...Object.values(passages), ...queries.map((query) => query.text)]) {
  worker.postMessage({ text });
  vectors[text] = Buffer.from((await next()).vector.buffer).toString("base64");
}
await worker.terminate();
fs.writeFileSync(path.join(place, "vectors.json"), `${JSON.stringify(vectors, null, 1)}\n`);
console.log(`Recorded ${Object.keys(vectors).length} texts.`);
