import { expectedHost } from "@/server/http/api";
import { getStartup } from "@/server/platform/app";

export const dynamic = "force-dynamic";

/** Only paths inside this application. Anything else falls back to the first page. */
const LOCAL_PATH = /^\/(?:[a-z0-9-]+\/?)*$/;

/** Trade the launcher's one-time ticket for a session cookie, then drop the ticket from the address bar. */
export function GET(request: Request) {
  const host = expectedHost();
  if (request.headers.get("host") !== host) return new Response(null, { status: 403 });
  const query = new URL(request.url).searchParams;
  const { sessions } = getStartup();
  const session = sessions.redeem(query.get("ticket") ?? "");
  const next = query.get("next") ?? "/";
  const headers = new Headers({
    location: session && LOCAL_PATH.test(next) ? next : "/",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
  });
  if (session) headers.set("set-cookie", `${sessions.cookie}=${session}; Path=/; HttpOnly; SameSite=Strict`);
  return new Response(null, { status: 303, headers });
}
