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

/** Call the local server. Every failure becomes an ApiError whose message is safe to show. */
export async function api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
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
  const data = (await response.json().catch(() => null)) as {
    error?: { code: string; message: string; details?: Record<string, unknown> };
  } | null;
  if (!response.ok) {
    const failure = data?.error;
    throw new ApiError(
      failure?.code ?? "unexpected",
      response.status,
      failure?.message ?? "Something went wrong. Retry.",
      failure?.details,
    );
  }
  return data as T;
}

export const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Something went wrong. Retry.";
