import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { AppError } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { readBody } from "@/server/platform/network";
import { CLAUDE_MODELS, type KeyedProvider, type SavedAnswers, type Usage } from "../shared/answers";

/** One thing to ask a model. It gets no tools and nothing but these words. */
export interface Task {
  system: string;
  input: string;
  /** JSON Schema. Limits on length are checked after the reply, because providers support few of them. */
  schema: Record<string, unknown>;
  /** The reply grows with what is sent, so it needs more room and time than an answer does. */
  isLong?: boolean;
  /** Send it once only, for work that counts each request. */
  isOnce?: boolean;
}
export interface Reply {
  text: string;
  by: string;
  usage: Usage | null;
}

const CLAUDE_MS = 120_000;
const CLOUD_MS = 120_000;
/** A model on an ordinary computer can take minutes, and so can a long reply from any of them. */
const OLLAMA_MS = 10 * 60_000;
const LONG_MS = 10 * 60_000;
/** One request, one more try and the wait between them. Claude can name a wait of hours when a limit is reached. */
const SHORT_MS = 150_000;
/** A streamed reply repeats some 150 characters around every word, and a model may think aloud first. */
const REPLY_BYTES = 8 * 1024 * 1024;

const off = () =>
  new AppError("answers_off", 409, "AI summaries are off. Turn them on in Settings, under Search and AI.");
const failed = (code: string, status: number, message: string) => new AppError(code, status, message);
export const unusable = () =>
  failed("answer_unusable", 502, "The answer didn’t match your notes, so we didn’t show it. Try again.");
const tooLong = () =>
  failed("answer_too_long", 502, "That was too much for AI to handle at once. Try smaller parts.");
export const stopped = () => failed("answer_stopped", 499, "Stopped.");

function claude(app: App, apiKey: string, maxRetries = 1): Anthropic {
  if (!app.network.claude) throw failed("claude_offline", 503, "Claude needs an internet connection.");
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
    maxRetries,
    logLevel: "off",
  });
}

/** Say what went wrong without repeating anything that was sent. */
function claudeError(error: unknown, signal?: AbortSignal): AppError {
  if (error instanceof AppError) return error;
  if (signal?.aborted || error instanceof Anthropic.APIUserAbortError) return stopped();
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError)
    return failed("claude_key", 409, "Claude didn’t accept your key. Check it in Settings.");
  if (error instanceof Anthropic.RateLimitError)
    return failed(
      "claude_busy",
      503,
      "You’ve reached a limit on your Claude account. Wait a minute, then try again.",
    );
  if (error instanceof Anthropic.BadRequestError && /credit balance/i.test(error.message))
    return failed(
      "claude_credit",
      409,
      "Your Claude account is out of credit. Add some in the Claude Console.",
    );
  if (error instanceof Anthropic.APIConnectionError)
    return failed("claude_offline", 503, "Couldn’t reach Claude. Check your connection, then try again.");
  return failed("claude_failed", 502, "Claude couldn’t answer. Try again.");
}

/** The model that really answered, which can be another one than the reader chose. */
const writer = (model: string) => {
  const known = CLAUDE_MODELS.find((one) => model.startsWith(one.value));
  return known ? `Claude ${known.label}` : model;
};

async function askClaude(app: App, settings: SavedAnswers, task: Task, signal: AbortSignal): Promise<Reply> {
  if (!settings.key) throw failed("claude_key", 409, "Add your Claude key in Settings first.");
  const model = settings.claudeModel;
  const { messages } = claude(app, settings.key, task.isOnce ? 0 : 1).beta;
  const limit = AbortSignal.timeout(task.isLong ? LONG_MS : SHORT_MS);
  const ends = { signal: AbortSignal.any([signal, limit]) };
  try {
    const body = {
      model,
      max_tokens: task.isLong ? 64_000 : 16_000,
      system: task.system,
      messages: [{ role: "user" as const, content: task.input }],
      output_config: {
        effort: "low" as const,
        format: { type: "json_schema" as const, schema: task.schema },
      },
      // A harmless passage can trip a safety check. Another Claude model then answers in the same request.
      ...(model === "claude-haiku-5-5"
        ? {}
        : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    };
    // A long reply comes in pieces, because a connection that says nothing for minutes is cut off.
    const reply = task.isLong
      ? await messages.stream(body, ends).finalMessage()
      : await messages.create(body, ends);
    if (reply.stop_reason === "refusal")
      throw failed("answer_refused", 409, "Claude declined to answer. Try asking another way.");
    if (reply.stop_reason === "max_tokens") throw task.isLong ? tooLong() : unusable();
    return {
      text: reply.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join(""),
      by: writer(reply.model),
      usage: { input: reply.usage.input_tokens, output: reply.usage.output_tokens },
    };
  } catch (error) {
    if (limit.aborted && !signal.aborted) {
      throw task.isLong
        ? tooLong()
        : failed("claude_slow", 504, "Claude took too long to answer. Wait a minute, then try again.");
    }
    throw claudeError(error, signal);
  }
}

/** Ask the provider about the key itself. This costs nothing. */
export async function checkKey(app: App, provider: KeyedProvider, key: string): Promise<void> {
  if (provider === "ollama-cloud") {
    // The list of models may be open to everyone. The balance is not.
    await ollama(cloud(app, key), "/api/balance", null, AbortSignal.timeout(LIST_MS));
    return;
  }
  try {
    await claude(app, key).models.list({ limit: 1 });
  } catch (error) {
    throw claudeError(error);
  }
}

/** One place that speaks Ollama's language: this computer, or Ollama's own servers with the reader's key. */
interface OllamaHost {
  app: App;
  url: string | null;
  key: string | null;
}
const local = (app: App): OllamaHost => ({ app, url: app.network.ollama, key: null });
const cloud = (app: App, key: string): OllamaHost => ({ app, url: app.network.ollamaCloud, key });

const LIST_MS = 10_000;

const unreachable = ({ key }: OllamaHost) =>
  key === null
    ? failed(
        "ollama_offline",
        503,
        "Couldn’t reach Ollama. Make sure it’s running on this computer, then try again.",
      )
    : failed("ollama_offline", 503, "Couldn’t reach Ollama Cloud. Check your connection, then try again.");

/** An answer ends early because the reader stopped it or because it took too long. */
const ended = (signal: AbortSignal) =>
  (signal.reason as Error | undefined)?.name === "TimeoutError"
    ? failed("ollama_slow", 504, "Ollama took too long to answer. Try a smaller model or a shorter question.")
    : stopped();

/** Say what a status means without repeating the reply. */
function ollamaError(status: number, isCloud: boolean): AppError {
  if (isCloud && (status === 401 || status === 403))
    return failed("ollama_key", 409, "Ollama didn’t accept your key. Check it in Settings.");
  if (isCloud && (status === 402 || status === 429))
    return failed("ollama_limit", 503, "You’ve reached a limit on your Ollama account. Try again later.");
  if (status === 404)
    return failed("ollama_model", 409, "Ollama doesn’t have that model. Choose another in Settings.");
  return failed("ollama_failed", 502, "Ollama couldn’t answer. Try again.");
}

async function ollama(
  host: OllamaHost,
  path: string,
  body: object | null,
  signal: AbortSignal,
): Promise<string> {
  if (!host.url) throw unreachable(host);
  let reply: Response;
  try {
    reply = await host.app.network.fetch(new URL(path, host.url).href, {
      method: body ? "POST" : "GET",
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(host.key === null ? {} : { authorization: `Bearer ${host.key}` }),
      },
      body: body && JSON.stringify(body),
      redirect: "error",
      credentials: "omit",
      signal,
    });
  } catch {
    if (signal.aborted) throw ended(signal);
    throw unreachable(host);
  }
  if (!reply.ok) throw ollamaError(reply.status, host.key !== null);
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
async function modelsOf(host: OllamaHost, signal?: AbortSignal) {
  const limit = AbortSignal.timeout(LIST_MS);
  const ends = signal ? AbortSignal.any([signal, limit]) : limit;
  const found = tags.safeParse(read(await ollama(host, "/api/tags", null, ends)));
  return found.success ? found.data.models : [];
}
/** The models that run on this computer. Ollama can also pass a request on to its own servers. Those are left out. */
export async function ollamaModels(app: App, signal?: AbortSignal): Promise<string[]> {
  return (await modelsOf(local(app), signal))
    .filter((model) => !model.remote_host && !model.remote_model && !/[:-]cloud$/.test(model.name))
    .map(({ name }) => name)
    .sort();
}
export async function ollamaCloudModels(app: App, { ollamaKey }: SavedAnswers): Promise<string[]> {
  if (!ollamaKey) throw noOllamaKey();
  return (await modelsOf(cloud(app, ollamaKey))).map(({ name }) => name).sort();
}
const noOllamaKey = () => failed("ollama_key", 409, "Add your Ollama key in Settings first.");
const noOllamaModel = () => failed("ollama_model", 409, "Choose an Ollama model in Settings first.");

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
  const model = settings.ollamaModel;
  if (!model) throw noOllamaModel();
  // The name may lead somewhere else than when the reader chose it.
  if (!(await ollamaModels(app, signal)).includes(model)) throw ollamaError(404, false);
  const more = { format: task.schema, options: { temperature: 0, num_ctx: task.isLong ? 16_384 : 8192 } };
  return chatWith(local(app), { model, ...more }, task, `Ollama, ${model}`, signal);
}

async function askOllamaCloud(
  app: App,
  { ollamaKey, ollamaCloudModel: model }: SavedAnswers,
  task: Task,
  signal: AbortSignal,
): Promise<Reply> {
  if (!ollamaKey) throw noOllamaKey();
  if (!model) throw noOllamaModel();
  // Its models take no schema, so the shape goes along in words. The reply is checked the same way after.
  const system = `${task.system}

Reply with one JSON object and nothing else, not even a code fence. It must fit this JSON Schema:
${JSON.stringify(task.schema)}`;
  const body = { model, options: { temperature: 0 } };
  return chatWith(cloud(app, ollamaKey), body, { ...task, system }, `Ollama Cloud, ${model}`, signal);
}

async function chatWith(
  host: OllamaHost,
  body: object,
  { system, input, isLong }: Task,
  by: string,
  signal: AbortSignal,
): Promise<Reply> {
  const messages = [
    { role: "system", content: system },
    { role: "user", content: input },
  ];
  // It comes in pieces, because a slow model that says nothing for minutes would look like one that is gone.
  const reply = await ollama(
    host,
    "/api/chat",
    { ...body, stream: true, messages },
    AbortSignal.any([
      signal,
      AbortSignal.timeout(host.key === null ? OLLAMA_MS : isLong ? LONG_MS : CLOUD_MS),
    ]),
  );
  const lines = reply.trim().split("\n").map(read);
  if (lines.some((line) => typeof line === "object" && line !== null && "error" in line)) {
    throw ollamaError(500, false);
  }
  const pieces = z.array(chat).min(1).safeParse(lines);
  if (!pieces.success) throw unusable();
  const { prompt_eval_count: seen, eval_count: written } = pieces.data.at(-1)!;
  return {
    text: pieces.data.map(({ message }) => message.content).join(""),
    by,
    usage: seen !== undefined && written !== undefined ? { input: seen, output: written } : null,
  };
}

/** Each provider asks in its own way. Off is not one of them. */
const ASK = { claude: askClaude, "ollama-cloud": askOllamaCloud, ollama: askOllama };

export async function askModel(
  app: App,
  settings: SavedAnswers,
  task: Task,
  signal: AbortSignal,
): Promise<Reply> {
  if (settings.provider === "off") throw off();
  return ASK[settings.provider](app, settings, task, signal);
}
export { off as answersOff };
