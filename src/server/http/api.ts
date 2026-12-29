import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { AppError } from "../errors";
import { type App, getStartup, type Startup } from "../platform/app";
import { report } from "../platform/diagnostics";

export interface RouteContext<Input> {
  app: App;
  params: Record<string, string>;
  query: URLSearchParams;
  input: Input;
  request: Request;
}

export interface Route {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  pattern: string;
  input?: z.ZodType;
  maxBytes: number;
  /** Receives the untouched request body, for example an image. */
  raw: boolean;
  handle(context: RouteContext<never>): unknown;
}

/**
 * A reply that says how far it is, in lines of JSON. Each line holds a step, and the last one the reply or its error.
 * Return it from a handler. A step names what has happened and never holds text that was not checked.
 */
export class InSteps {
  constructor(readonly work: (tell: (step: object) => void) => Promise<unknown>) {}
}

const DEFAULT_MAX_BYTES = 256 * 1024;

/** Declare a route. Validation and access run before the handler for every route. */
export function route<Schema extends z.ZodType = z.ZodUndefined>(
  signature: `${Route["method"]} /${string}`,
  options: { input?: Schema; maxBytes?: number; raw?: boolean },
  handle: (context: RouteContext<z.output<Schema>>) => unknown,
): Route {
  const [method, pattern] = signature.split(" ") as [Route["method"], string];
  return {
    method,
    pattern,
    input: options.input,
    maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
    raw: options.raw ?? false,
    handle: handle as Route["handle"],
  };
}

function matchPattern(pattern: string, path: string): Record<string, string> | null {
  const expected = pattern.split("/");
  const actual = path.split("/");
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (const [index, part] of expected.entries()) {
    const value = actual[index]!;
    if (part.startsWith(":")) params[part.slice(1)] = decodeURIComponent(value);
    else if (part !== value) return null;
  }
  return params;
}

/** The exact origin this server answers to. Anything else may be a rebound or forwarded name. */
export function expectedHost(env: Record<string, string | undefined> = process.env): string {
  return `127.0.0.1:${env.PORT ?? "3000"}`;
}

export function readCookie(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, value] = part.trim().split("=");
    if (key === name) return value;
  }
  return undefined;
}

export async function readLimited(request: Request, limit: number): Promise<Uint8Array> {
  const tooLarge = new AppError("too_large", 413, "That is larger than Essaynauts accepts.", { limit });
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw tooLarge;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (request.body ?? []) as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > limit) throw tooLarge;
    chunks.push(chunk);
  }
  // A body that ends early must never pass for the whole file.
  const promised = request.headers.get("content-length");
  if (promised !== null && Number(promised) !== size) {
    throw new AppError(
      "incomplete",
      400,
      "The file didn’t load completely. Your library hasn’t changed. Try again.",
    );
  }
  return Buffer.concat(chunks);
}

const noSession = () =>
  new AppError("no_session", 401, "This tab is no longer connected. Open Essaynauts from the tray.");

/** Reject requests from other sites and unknown hosts. */
function checkOrigin(request: Request, host: string): void {
  const denied = (code: string) => new AppError(code, 403, "Open Essaynauts from its shortcut or tray icon.");
  if (request.headers.get("host") !== host) throw denied("wrong_host");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw denied("wrong_origin");
  const origin = request.headers.get("origin");
  const safe = request.method === "GET" || request.method === "HEAD";
  if (origin ? origin !== `http://${host}` : !safe) throw denied("wrong_origin");
}

/** Reject requests from other sites, other instances and unknown hosts before reading the body. */
export function authorize(request: Request, host: string, sessions: App["sessions"]): void {
  checkOrigin(request, host);
  const session = readCookie(request.headers.get("cookie"), sessions.cookie);
  if (!sessions.allowsData(session, request.headers.get("x-essaynauts-key"))) {
    throw noSession();
  }
}

/** Answer a tab that asks who is listening. It has not sent its key yet, so only the cookie names the session. */
function prove(request: Request, host: string, startup: Startup): Response {
  const { sessions } = startup;
  checkOrigin(request, host);
  const session = readCookie(request.headers.get("cookie"), sessions.cookie);
  const proof = sessions.proveTo(session, new URL(request.url).searchParams.get("nonce") ?? "");
  if (!proof) throw noSession();
  const library = startup.status === "ready" ? startup.app.library.generation : undefined;
  return Response.json({ proof, library }, { headers: privateHeaders });
}

/** Pages get theirs in src/proxy.ts, which API requests skip so that a large upload is never buffered or cut. */
export const privateHeaders = {
  "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "cross-origin-resource-policy": "same-origin",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

/** The kind of failure and the lines that led to it, without its message. */
export function placeOf(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown failure";
  const lines = (error.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line));
  return [error.name, ...lines].join("\n");
}

export function errorResponse(error: AppError): Response {
  return Response.json(
    { error: { code: error.code, message: error.message, details: error.details } },
    { status: error.status, headers: privateHeaders },
  );
}

const failureOf = (error: unknown): AppError => {
  if (error instanceof AppError) return error;
  // Say where it failed. The message itself can repeat writing, so it stays out.
  if (process.env.NODE_ENV === "development") console.error(placeOf(error));
  return new AppError("unexpected", 500, "Something went wrong. Your saved work is unchanged.");
};

/** `ended` hears how it went, because the status was sent before that was known. */
function stepsResponse({ work }: InSteps, ended: (status: number, code?: string) => void): Response {
  const encoder = new TextEncoder();
  let isOpen = true;
  const body = new ReadableStream<Uint8Array>({
    start(stream) {
      const send = (line: object) => {
        if (isOpen) stream.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      };
      // Not awaited, so that the first step leaves at once.
      void (async () => {
        try {
          send({ reply: await work((step) => send({ step })) });
          // An answer that nobody received is not one that was given.
          if (isOpen) ended(200);
          else ended(499, "answer_stopped");
        } catch (reason) {
          const { code, message, status, details } = failureOf(reason);
          send({ error: { code, message, status, details } });
          ended(status, code);
        }
        if (isOpen) stream.close();
        isOpen = false;
      })();
    },
    // The reader stopped it. The signal of the request ends the work itself.
    cancel() {
      isOpen = false;
    },
  });
  return new Response(body, { headers: { ...privateHeaders, "content-type": "application/x-ndjson" } });
}

export async function dispatch(routes: Route[], request: Request, host = expectedHost()): Promise<Response> {
  const requestId = randomUUID();
  const began = performance.now();
  let pattern: string | undefined;
  const record = (status: number, code?: string) =>
    report({
      event: "request",
      requestId,
      route: pattern && `${request.method} ${pattern}`,
      status,
      code,
      ms: Math.round(performance.now() - began),
    });
  const finish = (response: Response, code?: string) => {
    record(response.status, code);
    response.headers.set("x-request-id", requestId);
    return response;
  };
  try {
    const startup = getStartup();
    if (request.method === "GET" && new URL(request.url).pathname === "/api/proof") {
      // Every request asks this first, so only a refusal is worth a line in the log.
      pattern = "/proof";
      return prove(request, host, startup);
    }
    authorize(request, host, startup.sessions);
    if (startup.status === "failed") throw new AppError(startup.code, 503, startup.message);
    // Text typed over an earlier library must never be saved into the one that replaced it.
    const expected = request.headers.get("x-essaynauts-library");
    if (expected !== null && expected !== startup.app.library.generation) {
      throw new AppError(
        "library_replaced",
        409,
        "Your library was restored in another tab. Copy anything unsaved here, then reload this page.",
      );
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, "");
    for (const candidate of routes) {
      if (candidate.method !== request.method) continue;
      const params = matchPattern(candidate.pattern, path);
      if (!params) continue;
      pattern = candidate.pattern;
      let input: unknown;
      if (candidate.input) {
        const bytes = await readLimited(request, candidate.maxBytes);
        let json: unknown;
        try {
          json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        } catch {
          throw new AppError("invalid_input", 400, "The request could not be read.");
        }
        const parsed = candidate.input.safeParse(json);
        if (!parsed.success) {
          // Report which field failed and never echo its value.
          const fields = parsed.error.issues.map((issue) => issue.path.join("."));
          throw new AppError("invalid_input", 400, parsed.error.issues[0]?.message ?? "Check the form.", {
            fields,
          });
        }
        input = parsed.data;
      }
      const result = await candidate.handle({
        app: startup.app,
        params,
        query: url.searchParams,
        input: input as never,
        request,
      });
      if (result instanceof InSteps) {
        const response = stepsResponse(result, record);
        response.headers.set("x-request-id", requestId);
        return response;
      }
      if (result instanceof Response) {
        for (const [name, value] of Object.entries(privateHeaders)) {
          if (!result.headers.has(name)) result.headers.set(name, value);
        }
        return finish(result);
      }
      return finish(Response.json(result ?? { ok: true }, { headers: privateHeaders }));
    }
    throw new AppError("not_found", 404, "We couldn’t find that page.");
  } catch (error) {
    const failure = failureOf(error);
    return finish(errorResponse(failure), failure.code);
  }
}
