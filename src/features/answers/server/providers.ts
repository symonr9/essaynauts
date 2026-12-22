import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { readBody } from "@/server/platform/network";
import { CLAUDE_MODELS, type SavedAnswers, type Usage } from "../shared/answers";

/** One thing to ask a model. It gets no tools and nothing but these words. */
export interface Task {
  system: string;
  input: string;
  /** JSON Schema. Limits on length are checked after the reply, because providers support few of them. */
  schema: Record<string, unknown>;
}
export interface Reply {
  text: string;
  by: string;
  usage: Usage | null;
}

const CLAUDE_MS = 120_000;
/** A model on an ordinary computer can take minutes. */
const OLLAMA_MS = 10 * 60_000;
/** A streamed reply repeats some 150 characters around every word, and a model may think aloud first. */
const REPLY_BYTES = 8 * 1024 * 1024;

const off = () =>
  new AppError("answers_off", 409, "Answers are off. Choose Claude or Ollama in Settings to use them.");
const failed = (code: string, status: number, message: string) => new AppError(code, status, message);
export const unusable = () =>
  failed("answer_unusable", 502, "The reply did not rest on your passages, so it was dropped. Try again.");
const stopped = () => failed("answer_stopped", 499, "Stopped.");

function claude(app: App, apiKey: string): Anthropic {
  if (!app.network.claude) throw failed("claude_offline", 503, "Claude needs a connection.");
  // The SDK would add headers from here to every request.
  delete process.env.ANTHROPIC_CUSTOM_HEADERS;
  return new Anthropic({
    apiKey,
    // Never pick up another account from the environment.
    authToken: null,
    baseURL: app.network.claude,
    fetch: app.network.fetch,
    // Passages go to the fixed address or nowhere.
    fetchOptions: { redirect: "error" },
    timeout: CLAUDE_MS,
    maxRetries: 1,
    logLevel: "off",
  });
}

/** Say what went wrong without repeating anything that was sent. */
function claudeError(error: unknown, signal?: AbortSignal): AppError {
  if (error instanceof AppError) return error;
  if (signal?.aborted || error instanceof Anthropic.APIUserAbortError) return stopped();
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError)
    return failed("claude_key", 409, "Claude did not accept your key. Check it in Settings.");
  if (error instanceof Anthropic.RateLimitError)
    return failed("claude_busy", 503, "Your Claude account reached a limit. Wait a minute, then try again.");
  if (error instanceof Anthropic.BadRequestError && /credit balance/i.test(error.message))
    return failed(
      "claude_credit",
      409,
      "Your Claude account has no credit left. Add some in the Claude Console.",
    );
  if (error instanceof Anthropic.APIConnectionError)
    return failed(
      "claude_offline",
      503,
      "Claude could not be reached. Check your connection, then try again.",
    );
  return failed("claude_failed", 502, "Claude could not answer this time. Try again.");
}

/** The model that really answered, which can be another one than the reader chose. */
const writer = (model: string) => {
  const known = CLAUDE_MODELS.find((one) => model.startsWith(one.value));
  return known ? `Claude ${known.label}` : model;
};

async function askClaude(app: App, settings: SavedAnswers, task: Task, signal: AbortSignal): Promise<Reply> {
  if (!settings.key) throw failed("claude_key", 409, "Add your Claude key in Settings first.");
  const model = settings.claudeModel;
  try {
    const reply = await claude(app, settings.key).beta.messages.create(
      {
        model,
        max_tokens: 16_000,
        system: task.system,
        messages: [{ role: "user", content: task.input }],
        output_config: { effort: "low", format: { type: "json_schema", schema: task.schema } },
        // A harmless passage can trip a safety check. Another Claude model then answers in the same request.
        ...(model === "claude-haiku-5-5"
          ? {}
          : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
      },
      { signal },
    );
    if (reply.stop_reason === "refusal")
      throw failed("answer_refused", 409, "Claude declined to answer this one. Try asking it another way.");
    if (reply.stop_reason === "max_tokens") throw unusable();
    return {
      text: reply.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join(""),
      by: writer(reply.model),
      usage: { input: reply.usage.input_tokens, output: reply.usage.output_tokens },
    };
  } catch (error) {
    throw claudeError(error, signal);
  }
}

/** Ask Claude about the key itself. This costs nothing. */
export async function checkKey(app: App, key: string): Promise<void> {
  try {
    await claude(app, key).models.list({ limit: 1 });
  } catch (error) {
    throw claudeError(error);
  }
}

const noOllama = () =>
  failed("ollama_offline", 503, "Ollama is not answering. Start it on this computer, then try again.");

/** An answer ends early because the reader stopped it or because it took too long. */
const ended = (signal: AbortSignal) =>
  (signal.reason as Error | undefined)?.name === "TimeoutError"
    ? failed("ollama_slow", 504, "Ollama took too long. Try a smaller model or a shorter question.")
    : stopped();

async function ollama(app: App, path: string, body: object | null, signal: AbortSignal): Promise<string> {
  if (!app.network.ollama) throw noOllama();
  let reply: Response;
  try {
    reply = await app.network.fetch(new URL(path, app.network.ollama).href, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : {},
      body: body && JSON.stringify(body),
      redirect: "error",
      credentials: "omit",
      signal,
    });
  } catch {
    if (signal.aborted) throw ended(signal);
    throw noOllama();
  }
  if (reply.status === 404)
    throw failed("ollama_model", 409, "Ollama does not have that model. Choose another in Settings.");
  if (!reply.ok) throw failed("ollama_failed", 502, "Ollama could not answer this time. Try again.");
  try {
    return (await readBody(reply, REPLY_BYTES, unusable)).toString("utf8");
  } catch (error) {
    if (signal.aborted) throw ended(signal);
    throw error instanceof AppError ? error : unusable();
  }
}

const tags = z.object({
  models: z
    .array(
      z.object({
        name: z.string().max(200),
        remote_host: z.string().nullish(),
        remote_model: z.string().nullish(),
      }),
    )
    .max(500),
});
/** The models that run on this computer. Ollama can also pass a request on to its own servers. Those are left out. */
export async function ollamaModels(app: App): Promise<string[]> {
  const found = tags.safeParse(read(await ollama(app, "/api/tags", null, AbortSignal.timeout(5_000))));
  return found.success
    ? found.data.models
        .filter((model) => !model.remote_host && !model.remote_model && !/[:-]cloud$/.test(model.name))
        .map(({ name }) => name)
        .sort()
    : [];
}

const read = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const chat = z.object({
  message: z.object({ content: z.string() }),
  prompt_eval_count: z.number().optional(),
  eval_count: z.number().optional(),
});

async function askOllama(app: App, settings: SavedAnswers, task: Task, signal: AbortSignal): Promise<Reply> {
  if (!settings.ollamaModel) throw failed("ollama_model", 409, "Choose an Ollama model in Settings first.");
  // The name may lead somewhere else than when the reader chose it.
  if (!(await ollamaModels(app)).includes(settings.ollamaModel)) {
    throw failed("ollama_model", 409, "Ollama does not have that model. Choose another in Settings.");
  }
  // It comes in pieces, because a slow model that says nothing for minutes would look like one that is gone.
  const reply = await ollama(
    app,
    "/api/chat",
    {
      model: settings.ollamaModel,
      stream: true,
      format: task.schema,
      options: { temperature: 0, num_ctx: 8192 },
      messages: [
        { role: "system", content: task.system },
        { role: "user", content: task.input },
      ],
    },
    AbortSignal.any([signal, AbortSignal.timeout(OLLAMA_MS)]),
  );
  const lines = reply.trim().split("\n").map(read);
  if (lines.some((line) => typeof line === "object" && line !== null && "error" in line)) {
    throw failed("ollama_failed", 502, "Ollama could not answer this time. Try again.");
  }
  const pieces = z.array(chat).min(1).safeParse(lines);
  if (!pieces.success) throw unusable();
  const { prompt_eval_count: input, eval_count: output } = pieces.data.at(-1)!;
  return {
    text: pieces.data.map(({ message }) => message.content).join(""),
    by: `Ollama, ${settings.ollamaModel}`,
    usage: input !== undefined && output !== undefined ? { input, output } : null,
  };
}

export function askModel(app: App, settings: SavedAnswers, task: Task, signal: AbortSignal): Promise<Reply> {
  if (settings.provider === "claude") return askClaude(app, settings, task, signal);
  if (settings.provider === "ollama") return askOllama(app, settings, task, signal);
  return Promise.reject(off());
}
export { off as answersOff };
