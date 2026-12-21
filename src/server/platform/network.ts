import "server-only";
import type { ProfileName } from "./profile";
import { report } from "./diagnostics";

/** Where outside lookups go. A null address turns that lookup off without any request. */
export interface Network {
  fetch: typeof fetch;
  /** The Open Library site, for searches. */
  search: string | null;
  /** The Open Library cover service. */
  covers: string | null;
  /** The shortest time between two searches, in milliseconds. */
  spacing: number;
  /** How long one request may take, redirects included, in milliseconds. */
  deadline?: number;
}

export const OPEN_LIBRARY: Omit<Network, "fetch"> = {
  search: "https://openlibrary.org",
  covers: "https://covers.openlibrary.org",
  spacing: 1000,
};

/**
 * Real lookups for every profile but the test one. A test profile reaches only the local stand-in named by
 * ESSAYNAUTS_TEST_LOOKUP_URL, and nothing at all without it. Other profiles ignore that variable.
 */
export function networkFor(profile: ProfileName, env: Record<string, string | undefined>): Network {
  const fetcher: typeof fetch = (...args) => fetch(...args);
  const local = env.ESSAYNAUTS_TEST_LOOKUP_URL;
  if (profile !== "test") {
    if (local) report({ event: "lookup_override_ignored" });
    return { fetch: fetcher, ...OPEN_LIBRARY };
  }
  const origin = local && /^http:\/\/127\.0\.0\.1:\d+$/.test(local) ? local : null;
  return { fetch: fetcher, search: origin, covers: origin, spacing: 0 };
}
