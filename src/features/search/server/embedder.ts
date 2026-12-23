import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Worker } from "node:worker_threads";
import { needSpace } from "@/features/backup/server/file";
import { AppError, storageError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import type { SearchStatus } from "../shared/search";

/** One fixed revision of one model. Changing either means reading every passage again, so raise the store's version. */
const REVISION = "ea104dacec62c0de699686887e3f920caeb4f3e3";
const MODEL = `/Xenova/bge-small-en-v1.5/resolve/${REVISION}`;
export interface ModelFile {
  from: string;
  name: string;
  bytes: number;
  sha256: string;
}
const FILES: readonly ModelFile[] = [
  {
    from: `${MODEL}/vocab.txt`,
    name: "vocab.txt",
    bytes: 231_508,
    sha256: "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3",
  },
  {
    from: `${MODEL}/onnx/model_quantized.onnx`,
    name: "model.onnx",
    bytes: 34_014_426,
    sha256: "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4",
  },
];
const MAX_HOPS = 4;
const STALL_MS = 30_000;
const START_MS = 60_000;
const ANSWER_MS = 30_000;
/** The model takes about 250 MB while it is loaded, so it goes when nothing needs it. */
const IDLE_MS = 3 * 60_000;

const offline = () =>
  new AppError("model_offline", 503, "The download needs a connection. Check it, then try again.");
const damaged = () =>
  new AppError("model_damaged", 502, "The download did not arrive whole, so it was removed. Try again.");

/** The runtime and the worker, copied beside the server by the build. A checkout uses its own packages. */
function parts(): { worker: string; runtime: string } {
  const folder = path.resolve(/* turbopackIgnore: true */ process.env.ESSAYNAUTS_SEARCH ?? "search");
  const worker = path.join(folder, "worker.mjs");
  if (fs.existsSync(worker)) return { worker, runtime: path.join(folder, "ort.node.min.mjs") };
  const here = path.resolve(/* turbopackIgnore: true */ ".");
  return {
    worker: path.join(here, "packaging/search/worker.mjs"),
    runtime: path.join(here, "node_modules/onnxruntime-web/dist/ort.node.min.mjs"),
  };
}

interface Job {
  text: string;
  resolve: (vector: Int8Array) => void;
  reject: (reason: Error) => void;
}

/** Turns text into numbers in another thread, one text at a time. Searches go before passages that wait. */
export class Embedder {
  private worker: Worker | null = null;
  private starting: Promise<Worker> | null = null;
  private urgent: Job[] = [];
  private later: Job[] = [];
  private busy = false;
  private idle: NodeJS.Timeout | undefined;
  private download: { control: AbortController; received: number } | null = null;
  private problem: string | null = null;
  private closed = false;

  constructor(
    private readonly app: App,
    private readonly files: readonly ModelFile[] = FILES,
  ) {}

  private get folder(): string {
    return path.join(this.app.profile.search, "model");
  }

  isReady(): boolean {
    return (
      !this.download &&
      this.files.every(({ name, bytes }) => {
        try {
          return fs.statSync(path.join(this.folder, name)).size === bytes;
        } catch {
          return false;
        }
      })
    );
  }

  status(): SearchStatus["model"] {
    const bytes = this.files.reduce((sum, file) => sum + file.bytes, 0);
    if (this.download)
      return { state: "downloading", bytes, received: this.download.received, problem: null };
    if (this.problem) return { state: "failed", bytes, received: 0, problem: this.problem };
    return { state: this.isReady() ? "ready" : "none", bytes, received: 0, problem: null };
  }

  /** Fetch the model once. Only complete files with the expected contents are kept. */
  async fetchModel(): Promise<void> {
    if (this.download || this.isReady()) return;
    const origin = this.app.network.models;
    if (!origin) throw offline();
    const download = { control: new AbortController(), received: 0 };
    this.download = download;
    this.problem = null;
    try {
      fs.mkdirSync(this.folder, { recursive: true });
      await needSpace(this.folder, this.status().bytes);
      for (const file of this.files) await this.fetchFile(origin, file, download);
    } catch (error) {
      const known = error instanceof AppError ? error : storageError(error);
      if (!download.control.signal.aborted) this.problem = known.message;
      throw known;
    } finally {
      if (this.download === download) this.download = null;
    }
  }

  private async fetchFile(
    origin: string,
    file: ModelFile,
    download: { control: AbortController; received: number },
  ): Promise<void> {
    let url = new URL(file.from, origin);
    let stalled: NodeJS.Timeout | undefined;
    const stop = new AbortController();
    const wake = () => {
      clearTimeout(stalled);
      stalled = setTimeout(() => stop.abort(), STALL_MS);
    };
    const signal = AbortSignal.any([download.control.signal, stop.signal]);
    const partial = path.join(this.folder, `${file.name}.partial`);
    let handle: fs.promises.FileHandle | undefined;
    try {
      wake();
      let reply: Response | undefined;
      for (let hop = 0; hop <= MAX_HOPS && !reply; hop++) {
        if (!allowed(url, origin)) throw damaged();
        const answer = await this.app.network.fetch(url.href, {
          redirect: "manual",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          headers: { "user-agent": "Essaynauts" },
          signal,
        });
        const location = answer.headers.get("location");
        if (answer.status >= 300 && answer.status < 400 && location) {
          void answer.body?.cancel().catch(() => {});
          url = new URL(location, url);
        } else reply = answer;
      }
      if (!reply?.ok || !reply.body) throw offline();
      handle = await fs.promises.open(partial, "w");
      const sum = createHash("sha256");
      let size = 0;
      for await (const chunk of reply.body as unknown as AsyncIterable<Uint8Array>) {
        wake();
        size += chunk.byteLength;
        if (size > file.bytes) throw damaged();
        sum.update(chunk);
        await handle.write(chunk);
        download.received += chunk.byteLength;
      }
      if (size !== file.bytes || sum.digest("hex") !== file.sha256) throw damaged();
      await handle.sync();
      await handle.close();
      handle = undefined;
      fs.renameSync(partial, path.join(this.folder, file.name));
    } catch (error) {
      if (error instanceof AppError) throw error;
      const { code } = error as NodeJS.ErrnoException;
      throw typeof code === "string" && /^E(NOSPC|ACCES|PERM|BUSY|IO)$/.test(code)
        ? storageError(error)
        : offline();
    } finally {
      clearTimeout(stalled);
      await handle?.close().catch(() => {});
      fs.rmSync(partial, { force: true, maxRetries: 5 });
    }
  }

  /** Stop a download, or remove the model. */
  async remove(): Promise<void> {
    this.download?.control.abort();
    this.download = null;
    this.problem = null;
    await this.stop();
    fs.rmSync(this.folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }

  embed(text: string, isUrgent = false): Promise<Int8Array> {
    return new Promise((resolve, reject) => {
      (isUrgent ? this.urgent : this.later).push({ text, resolve, reject });
      void this.next();
    });
  }

  private async next(): Promise<void> {
    if (this.busy) return;
    const job = this.urgent.shift() ?? this.later.shift();
    if (!job) return;
    this.busy = true;
    clearTimeout(this.idle);
    try {
      const worker = await this.start();
      job.resolve(
        await answerOf<{ vector?: Int8Array }>(worker, ANSWER_MS, () =>
          worker.postMessage({ text: job.text }),
        ).then(({ vector }) => {
          if (!vector) throw new Error("No numbers came back.");
          return vector;
        }),
      );
    } catch (error) {
      await this.stop();
      job.reject(error as Error);
    }
    this.busy = false;
    this.idle = setTimeout(() => void this.stop(), IDLE_MS).unref();
    void this.next();
  }

  private start(): Promise<Worker> {
    if (this.closed) return Promise.reject(new Error("Closed"));
    return (this.starting ??= (async () => {
      const { worker: file, runtime } = parts();
      // Asked for by name while running, because the build would otherwise try to bundle whatever file this opens.
      const threads = process.getBuiltinModule("node:worker_threads");
      const worker = new threads.Worker(file, {
        workerData: { folder: this.folder, runtime, threads: 2 },
        // Nothing the model prints may reach the log.
        stdout: true,
        stderr: true,
      });
      worker.unref();
      this.worker = worker;
      await answerOf(worker, START_MS);
      return worker;
    })());
  }

  async stop(): Promise<void> {
    clearTimeout(this.idle);
    const { worker } = this;
    this.worker = null;
    this.starting = null;
    await worker?.terminate();
  }

  close(): void {
    this.closed = true;
    this.download?.control.abort();
    for (const job of [...this.urgent.splice(0), ...this.later.splice(0)]) job.reject(new Error("Closed"));
    void this.stop();
  }
}

/** Only the site the model comes from, and the servers it hands large files to. */
function allowed(url: URL, origin: string): boolean {
  if (origin.startsWith("http://127.0.0.1:")) return url.origin === origin;
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    !url.username &&
    !url.password &&
    /(^|\.)(huggingface\.co|hf\.co)$/.test(url.hostname.toLowerCase())
  );
}

/** The worker's next message, or a failure if it stops or takes too long. */
function answerOf<T>(worker: Worker, limit: number, ask?: () => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const done = (work: () => void) => {
      clearTimeout(timer);
      worker.off("message", heard);
      worker.off("error", failed);
      worker.off("exit", failed);
      work();
    };
    const heard = (message: T) => done(() => resolve(message));
    const failed = () => done(() => reject(new Error("The search model stopped.")));
    const timer = setTimeout(failed, limit);
    worker.on("message", heard);
    worker.on("error", failed);
    worker.on("exit", failed);
    ask?.();
  });
}
