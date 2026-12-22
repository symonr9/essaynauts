import fs from "node:fs";
import path from "node:path";
import { Embedder } from "@/features/search/server/embedder";
import type { App } from "@/server/platform/app";

const recorded = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "tests/fixtures/search/vectors.json"), "utf8"),
) as Record<string, string>;

/** Answers with numbers the real model gave earlier, or with ones a test chose. It never loads the model. */
export class RecordedEmbedder extends Embedder {
  ready = true;
  readonly asked: string[] = [];
  constructor(
    app: App,
    private readonly chosen: Record<string, number[]> = {},
  ) {
    super(app);
  }
  override isReady() {
    return this.ready;
  }
  override async embed(text: string): Promise<Int8Array> {
    this.asked.push(text);
    const numbers = this.chosen[text];
    if (numbers) return Int8Array.from(numbers);
    const saved = recorded[text];
    if (!saved) throw new Error("No numbers were recorded for this text.");
    return new Int8Array(Buffer.from(saved, "base64"));
  }
}
