import { beginWrite, tellEarned } from "./changes";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The half of the session that browsers keep apart for each port. See src/server/platform/session.ts. */
const sessionKey = () => localStorage.getItem("essaynauts-key") ?? "";

const OFFLINE = new ApiError(
  "unreachable",
  0,
  "Essaynauts isn’t running. Open it again, then try once more.",
);

/** A value that only this tab's server also knows. Use it to check an answer. Never put it in a request. */
const unsentValue = () => localStorage.getItem("essaynauts-unsent") ?? "";

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Which library this page was opened with. A restore changes it, and a reload starts again. */
let library: string | undefined;

/**
 * Ask whoever answers on this port to prove that it opened this tab. After Essaynauts quits, another program could
 * take the port, and nothing written here may reach it. This sends no key and no text.
 */
async function confirmServer(signal?: AbortSignal): Promise<void> {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  let response: Response;
  try {
    response = await fetch(`/api/proof?nonce=${nonce}`, { signal, cache: "no-store", redirect: "error" });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw OFFLINE;
  }
  const encoder = new TextEncoder();
  const imported = await crypto.subtle.importKey(
    "raw",
    encoder.encode(unsentValue()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = hex(await crypto.subtle.sign("HMAC", imported, encoder.encode(`server ${nonce}`)));
  const answer = response.ok
    ? ((await response.json().catch(() => null)) as { proof?: unknown; library?: unknown } | null)
    : null;
  if (answer?.proof === expected) {
    if (typeof answer.library === "string") library ??= answer.library;
    return;
  }
  throw new ApiError(
    "no_session",
    401,
    "This tab lost its connection, so nothing was sent. Open Essaynauts again from the tray icon.",
  );
}

/** Sent as a POST, but they change nothing a page shows. Whoever shows designs hears when one is ready. */
const ONLY_ASKS = /^\/(search(\/(beside|quotes))?|worlds\/settle|designs\/next|answers\/ask)$|\/presence$/;

async function request(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  if (method === "GET" || ONLY_ASKS.test(path)) return send(method, path, body, signal);
  const end = beginWrite();
  let isDone = false;
  try {
    const response = await send(method, path, body, signal);
    isDone = true;
    return response;
  } finally {
    end(isDone);
  }
}

async function send(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  const raw = body instanceof Blob;
  const key = sessionKey();
  await confirmServer(signal);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      cache: "no-store",
      headers: {
        "x-essaynauts-key": key,
        ...(library === undefined ? {} : { "x-essaynauts-library": library }),
        ...(raw || body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: raw ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw OFFLINE;
  }
  if (response.ok) return response;
  const data = (await response.json().catch(() => null)) as {
    error?: { code: string; message: string; details?: Record<string, unknown> };
  } | null;
  throw new ApiError(
    data?.error?.code ?? "unexpected",
    response.status,
    data?.error?.message ?? "Something went wrong. Try again.",
    data?.error?.details,
  );
}

/** A reply can stop after it began. Nobody can tell then whether the server finished, as with no reply at all. */
async function read(response: Response, as: "json" | "blob", signal?: AbortSignal): Promise<unknown> {
  try {
    return await response[as]();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw OFFLINE;
  }
}

/** Call the local server. Every failure becomes an ApiError whose message is safe to show. */
export async function api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const reply = await read(await request(method, path, body, signal), "json", signal);
  if (method !== "GET") tellEarned(reply);
  return reply as T;
}

/** Like `api`, for a reply that says how far it is. The reply comes last, after everything `onStep` hears. */
export async function apiInSteps<T, Step>(
  path: string,
  body: unknown,
  onStep: (step: Step) => void,
  signal?: AbortSignal,
): Promise<T> {
  const response = await request("POST", path, body, signal);
  let rest = "";
  const lines = async function* () {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    try {
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        const parts = (rest + part.value).split("\n");
        rest = parts.pop()!;
        yield* parts;
      }
    } finally {
      // Whoever stops reading early hangs up, so the server does not go on for nobody.
      void reader.cancel().catch(() => {});
    }
  };
  try {
    for await (const line of lines()) {
      const said = JSON.parse(line) as {
        step?: Step;
        reply?: T;
        error?: { code: string; status: number; message: string; details?: Record<string, unknown> };
      };
      if (said.error) {
        throw new ApiError(said.error.code, said.error.status, said.error.message, said.error.details);
      }
      if ("reply" in said) {
        tellEarned(said.reply);
        return said.reply as T;
      }
      if (said.step) onStep(said.step);
    }
  } catch (error) {
    if (signal?.aborted || error instanceof ApiError) throw error;
  }
  // It stopped without its last line, so nobody can tell how it ended.
  throw OFFLINE;
}

export const apiFile = async (method: string, path: string, body?: unknown): Promise<Blob> =>
  (await read(await request(method, path, body), "blob")) as Blob;

/**
 * Send a last message while the page closes. Nothing waits for the answer, and nothing can check who receives it, so
 * never put writing in it. The key alone cannot pass the check above.
 */
export function apiBeacon(path: string, body: unknown): void {
  void fetch(`/api${path}`, {
    method: "POST",
    keepalive: true,
    headers: { "x-essaynauts-key": sessionKey(), "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});
}

export const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Something went wrong. Try again.";
