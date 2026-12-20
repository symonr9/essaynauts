import "server-only";
import { type Faults, getStartup, retryStartup } from "../platform/app";
import { report } from "../platform/diagnostics";
import { expectedHost, privateHeaders } from "./api";

/** How long Quit waits for saves that already reached the server. */
const DRAIN_MS = 8_000;
/** How long Quit waits for open editors to send their latest text. */
const SETTLE_MS = 8_000;

const refuse = (status: number) => new Response(null, { status, headers: privateHeaders });

function setFault(faults: Faults, kind: string | null): boolean {
  if (kind === "abort") faults.abortWrites = true;
  else if (kind === "hold") {
    faults.hold = new Promise((resolve) => {
      faults.release = resolve;
    });
  } else if (kind === "clear") {
    faults.abortWrites = false;
    faults.release?.();
    faults.hold = faults.release = null;
  } else return false;
  return true;
}

/** Operations for the launcher and development scripts. A browser request always carries headers that fail here. */
export async function control(request: Request, action: string, host = expectedHost()): Promise<Response> {
  if (request.headers.get("host") !== host) return refuse(403);
  if (request.headers.get("origin") || request.headers.get("sec-fetch-site")) return refuse(403);
  const startup = getStartup();
  const proof = startup.sessions.verifyControl(
    request.headers.get("x-essaynauts-control"),
    request.method,
    new URL(request.url).pathname,
  );
  if (!proof) return refuse(403);
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { ...privateHeaders, "x-essaynauts-proof": proof } });
  const current = action === "retry" ? retryStartup() : startup;
  switch (action) {
    case "ready":
    case "retry":
      return reply({
        status: current.status,
        profile: current.profile?.name ?? null,
        code: current.status === "failed" ? current.code : undefined,
      });
    case "ticket":
      return reply({ ticket: current.sessions.issueTicket() });
    case "stop":
      if (current.status === "ready") {
        if (!(await current.app.writers.settle(SETTLE_MS))) {
          return reply({ stopped: false, reason: "unsaved" }, 409);
        }
        if (!(await current.app.drain(DRAIN_MS))) {
          current.app.writers.resume();
          return reply({ stopped: false, reason: "saving" }, 409);
        }
        current.app.close();
      }
      report({ event: "stopped" });
      // Leave time for this reply to reach the launcher before the process ends.
      setTimeout(() => process.exit(0), 100);
      return reply({ stopped: true });
    case "fault": {
      if (current.status !== "ready" || current.profile.name !== "test") return refuse(404);
      const kind = new URL(request.url).searchParams.get("kind");
      return setFault(current.app.faults, kind) ? reply({ kind }) : refuse(400);
    }
    default:
      return refuse(404);
  }
}
