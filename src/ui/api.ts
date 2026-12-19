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
const sessionKey = (): Record<string, string> => {
  const key = localStorage.getItem("essaynauts-key");
  return key ? { "x-essaynauts-key": key } : {};
};

const OFFLINE = new ApiError(
  "unreachable",
  0,
  "Essaynauts is not running. Open it again from its shortcut, then retry.",
);

async function request(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  const raw = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      cache: "no-store",
      headers: {
        ...sessionKey(),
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
    data?.error?.message ?? "Something went wrong. Retry.",
    data?.error?.details,
  );
}

/** Call the local server. Every failure becomes an ApiError whose message is safe to show. */
export async function api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return (await (await request(method, path, body, signal)).json()) as T;
}

export const apiFile = async (method: string, path: string, body?: unknown): Promise<Blob> =>
  (await request(method, path, body)).blob();

/** Send a last message while the page closes. Nothing waits for the answer. */
export function apiBeacon(path: string, body: unknown): void {
  void fetch(`/api${path}`, {
    method: "POST",
    keepalive: true,
    headers: { ...sessionKey(), "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});
}

export const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Something went wrong. Retry.";
