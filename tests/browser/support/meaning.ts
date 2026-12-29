import fs from "node:fs";
import path from "node:path";
import type { TestServer } from "./app";

/** Ideas the stand-in knows. Words of one idea point the same way, whatever the words are. */
const IDEAS = [
  ["mercy", "forgive", "forgave", "forgiving", "pardon", "candlesticks"],
  ["garden", "rain", "seeds", "patience"],
  ["ship", "sail", "harbor", "storm"],
];

/**
 * Search files whose thread gives numbers by idea instead of running the real model, which a test cannot download. The
 * SQLite extension is the real one from the build.
 */
export function standInParts(folder: string): string {
  const app = path.resolve(process.env.ESSAYNAUTS_TEST_APP ?? "dist/app", "search");
  fs.mkdirSync(folder, { recursive: true });
  for (const name of fs.readdirSync(app)) {
    if (name.startsWith("vec0.")) fs.copyFileSync(path.join(app, name), path.join(folder, name));
  }
  fs.writeFileSync(
    path.join(folder, "worker.mjs"),
    `import { parentPort } from "node:worker_threads";
const ideas = ${JSON.stringify(IDEAS)};
parentPort.on("message", ({ text }) => {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const vector = new Int8Array(384);
  ideas.forEach((idea, at) => (vector[at] = Math.min(127, 100 * words.filter((word) => idea.includes(word)).length)));
  if (!vector.some(Boolean)) vector[100 + (words.join("").length % 200)] = 100;
  parentPort.postMessage({ vector });
});
parentPort.postMessage({ ready: true });
`,
  );
  return folder;
}

/** Files of the right size, which is all the app checks before it starts the thread. They take no room. */
export function putModel(server: TestServer) {
  const folder = path.join(server.root, "search", "model");
  fs.mkdirSync(folder, { recursive: true });
  for (const [name, bytes] of [
    ["vocab.txt", 231_508],
    ["model.onnx", 34_014_426],
  ] as const) {
    fs.writeFileSync(path.join(folder, name), "");
    fs.truncateSync(path.join(folder, name), bytes);
  }
}
