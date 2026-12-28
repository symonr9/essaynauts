import { type NextRequest, NextResponse } from "next/server";

/**
 * Replaces and removes a worker that another program installed while it held this port. Essaynauts installs none.
 * Opening Essaynauts removes workers too. This also covers one that answers before that page can run.
 */
const NO_WORKER = `addEventListener("install",()=>skipWaiting());addEventListener("activate",(event)=>event.waitUntil(registration.unregister()));`;

/** Page protections. API routes make their own checks, and skip this so an upload is never buffered here. */
export function proxy(request: NextRequest) {
  const host = `127.0.0.1:${process.env.PORT ?? "3000"}`;
  if (request.headers.get("host") !== host) return new NextResponse(null, { status: 403 });
  if (request.headers.get("service-worker") === "script") {
    return new NextResponse(NO_WORKER, {
      headers: { "content-type": "text/javascript", "cache-control": "no-store" },
    });
  }
  const development = process.env.NODE_ENV === "development";
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${development ? ` ws://${host}` : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  // Next says that a page shown in a window was given no query, even when it was. The router then loads everything again,
  // or leaves the page under the window. This is the query as it was asked for.
  const query = new URLSearchParams(request.nextUrl.search);
  query.delete("_rsc");
  if (query.size) response.headers.set("x-nextjs-rewritten-query", query.toString());
  response.headers.set("content-security-policy", policy);
  response.headers.set("referrer-policy", "no-referrer");
  response.headers.set("x-content-type-options", "nosniff");
  response.headers.set("cross-origin-opener-policy", "same-origin");
  response.headers.set("cross-origin-resource-policy", "same-origin");
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|api/).*)",
    // A worker's script could have had any address.
    { source: "/:path*", has: [{ type: "header", key: "service-worker", value: "script" }] },
  ],
};
