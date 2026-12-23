import { expectedHost } from "@/server/http/api";
import { getStartup } from "@/server/platform/app";

export const dynamic = "force-dynamic";

/** Only paths inside this application. Anything else falls back to the first page. */
const LOCAL_PATH = /^\/(?:[a-z0-9-]+\/?)*$/;

/**
 * Trade the launcher's one-time ticket for a session. The cookie travels with every request, and the key stays in
 * this origin's storage, so neither is enough alone. Another program may have held this port before and left a worker
 * in the browser, so every worker is removed first. Essaynauts installs none.
 */
export function GET(request: Request) {
  const host = expectedHost();
  if (request.headers.get("host") !== host) return new Response(null, { status: 403 });
  const query = new URL(request.url).searchParams;
  const { sessions } = getStartup();
  const opened = sessions.redeem(query.get("ticket") ?? "");
  const headers = new Headers({ "cache-control": "no-store", "referrer-policy": "no-referrer" });
  if (!opened) {
    headers.set("location", "/");
    return new Response(null, { status: 303, headers });
  }
  const asked = query.get("next") ?? "/";
  const next = LOCAL_PATH.test(asked) ? asked : "/";
  headers.set("set-cookie", `${sessions.cookie}=${opened.session}; Path=/; HttpOnly; SameSite=Strict`);
  headers.set("content-type", "text/html; charset=utf-8");
  // These values were checked or made here, so they need no escaping.
  return new Response(
    `<!doctype html><html lang="en"><title>Opening Essaynauts</title><body>
<noscript>Essaynauts needs JavaScript in this browser.</noscript>
<script nonce="${request.headers.get("x-nonce") ?? ""}">
(async () => {
  const workers = (await navigator.serviceWorker?.getRegistrations().catch(() => [])) ?? [];
  await Promise.all(workers.map((worker) => worker.unregister().catch(() => {})));
  localStorage.setItem("essaynauts-key", "${opened.key}");
  localStorage.setItem("essaynauts-unsent", "${opened.unsent}");
  location.replace("${next}");
})();
</script></body></html>`,
    { headers },
  );
}
