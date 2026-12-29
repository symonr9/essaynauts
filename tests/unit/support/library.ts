import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openLibrary } from "@/server/db/library";
import { dispatch } from "@/server/http/api";
import { routes } from "@/server/http/routes";
import { App, type Startup } from "@/server/platform/app";
import { openProfile } from "@/server/platform/profile";
import { Sessions } from "@/server/platform/session";

export const LAUNCHER_KEY = "synthetic-launcher-value-for-tests-only";
export const HOST = "127.0.0.1:4100";

const created: string[] = [];

export function temporaryRoot(): string {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "essaynauts-test-"));
  created.push(root);
  return root;
}

export function removeTemporaryRoots(): void {
  for (const root of created.splice(0)) fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}

/** A clock that moves only when a test moves it. */
export class FakeClock {
  constructor(private time = Date.parse("2026-01-05T09:00:00.000Z")) {}
  now = () => new Date(this.time);
  advance(ms: number) {
    this.time += ms;
  }
}

export function openTestApp(root = temporaryRoot(), clock = new FakeClock()) {
  const profile = openProfile("test", { ESSAYNAUTS_TEST_ROOT: root });
  const library = openLibrary(profile);
  const sessions = new Sessions(LAUNCHER_KEY, profile.id);
  return Object.assign(new App(profile, library, sessions, clock), { root, testClock: clock });
}
export type TestApp = ReturnType<typeof openTestApp>;

/** Send a request through the real access checks and route table, as the browser does. */
export function browserFor(app: App) {
  const { session, key } = app.sessions.redeem(app.sessions.issueTicket())!;
  const startup: Startup = { status: "ready", app, sessions: app.sessions, profile: app.profile };
  return async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    (globalThis as { __essaynauts?: Startup }).__essaynauts = startup;
    const payload = body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body);
    const response = await dispatch(
      routes,
      new Request(`http://${HOST}/api${url}`, {
        method,
        headers: {
          host: HOST,
          origin: `http://${HOST}`,
          cookie: `${app.sessions.cookie}=${session}`,
          "x-essaynauts-key": key,
          ...headers,
        },
        body: payload as BodyInit | undefined,
      }),
      HOST,
    );
    const text = await response.clone().text();
    if (response.headers.get("content-type") === "application/x-ndjson") {
      // The page reads the steps as they come. Here only how it ended matters, as with any other reply.
      const { reply, error } = JSON.parse(text.trim().split("\n").at(-1)!);
      return { status: error?.status ?? 200, text, response, body: error ? { error } : reply };
    }
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Some replies are files.
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, text, response, body: json as any };
  };
}
