// Turns text into numbers that say what it is about. Runs in its own thread, so typing and saving never wait for it.
// The app starts it with the folder of the downloaded model and the address of the runtime.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parentPort, workerData } from "node:worker_threads";

/** The model reads this many pieces of words. The app cuts text well below it. */
const MAX_PIECES = 256;
const { folder, runtime } = workerData;

const vocabulary = new Map(
  fs
    .readFileSync(path.join(folder, "vocab.txt"), "utf8")
    .split(/\r?\n/)
    .map((piece, id) => [piece, id]),
);
const [START, END, UNKNOWN] = ["[CLS]", "[SEP]", "[UNK]"].map((piece) => vocabulary.get(piece));

/** Split text as the model's makers did: lowercase, no accents, punctuation apart, then the longest known pieces. */
export function piecesOf(text) {
  const plain = text
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase();
  const words =
    plain.match(
      /[\p{P}\p{S}]|[\u3400-\u9fff\uf900-\ufaff]|[^\s\p{P}\p{S}\p{C}\u3400-\u9fff\uf900-\ufaff]+/gu,
    ) ?? [];
  const ids = [START];
  for (const word of words) {
    const found = [];
    let at = 0;
    while (at < word.length && word.length <= 100) {
      let end = word.length;
      let id;
      for (; end > at; end--) {
        id = vocabulary.get((at ? "##" : "") + word.slice(at, end));
        if (id !== undefined) break;
      }
      if (id === undefined) break;
      found.push(id);
      at = end;
    }
    ids.push(...(at >= word.length ? found : [UNKNOWN]));
    if (ids.length >= MAX_PIECES - 1) break;
  }
  return [...ids.slice(0, MAX_PIECES - 1), END];
}

const ort = await import(runtime.startsWith("file:") ? runtime : pathToFileURL(runtime).href);
ort.env.logLevel = "error";
ort.env.wasm.numThreads = workerData.threads ?? 1;
const session = await ort.InferenceSession.create(fs.readFileSync(path.join(folder, "model.onnx")), {
  executionProviders: ["wasm"],
});

async function embed(text) {
  const ids = piecesOf(text);
  const tensor = (values) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, ids.length]);
  const output = await session.run({
    input_ids: tensor(ids),
    attention_mask: tensor(ids.map(() => 1)),
    token_type_ids: tensor(ids.map(() => 0)),
  });
  // The average of every position stands for the whole text. Only its direction matters, so whole numbers up to 127 are
  // enough.
  const { data, dims } = output.last_hidden_state;
  const values = new Float32Array(dims[2]);
  for (let at = 0; at < data.length; at++) values[at % dims[2]] += data[at];
  const largest = values.reduce((most, value) => Math.max(most, Math.abs(value)), 0) || 1;
  return Int8Array.from(values, (value) => Math.round((value / largest) * 127));
}

// The app waits for each answer before it sends the next text.
parentPort.on("message", async ({ text }) => {
  try {
    parentPort.postMessage({ vector: await embed(text) });
  } catch {
    parentPort.postMessage({ failed: true });
  }
});
parentPort.postMessage({ ready: true });
