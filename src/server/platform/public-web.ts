import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net, { type LookupFunction } from "node:net";
import os from "node:os";
import { Readable, type Transform } from "node:stream";
import zlib from "node:zlib";

/** The address belongs to this device, this network or nothing at all, so no reader's link may lead there. */
export class NotPublicError extends Error {}

/** IPv6 addresses anyone can reach all begin with 001. The lists below take out what is special among them. */
const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");
/** Special-purpose blocks from the IANA registries, with the ones that carry an IPv4 address inside. */
const SPECIAL = new net.BlockList();
for (const block of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.31.196.0/24",
  "192.52.193.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "192.175.48.0/24",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
]) {
  const [start, bits] = block.split("/") as [string, string];
  SPECIAL.addSubnet(start, Number(bits), "ipv4");
}
const SPECIAL_V6 = new net.BlockList();
for (const block of ["2001::/23", "2001:db8::/32", "2002::/16", "2620:4f:8000::/48", "3fff::/20"]) {
  const [start, bits] = block.split("/") as [string, string];
  SPECIAL_V6.addSubnet(start, Number(bits), "ipv6");
}

/**
 * This device and its neighbors, such as a router, can hold public addresses too. That is common with IPv6, and a site
 * that has just been asked knows part of them.
 */
function isNear(address: string): boolean {
  const near = new net.BlockList();
  for (const { address: held, family, cidr } of Object.values(os.networkInterfaces()).flatMap(
    (l) => l ?? [],
  )) {
    const kind = family === "IPv6" ? "ipv6" : "ipv4";
    if (cidr) near.addSubnet(held, Number(cidr.split("/")[1]), kind);
    else near.addAddress(held, kind);
  }
  return near.check(address, net.isIPv6(address) ? "ipv6" : "ipv4");
}

/** Whether an IP address is one that anybody on the internet can reach. Unknown forms are not. */
export function isPublicAddress(address: string): boolean {
  if (net.isIPv4(address)) return !SPECIAL.check(address, "ipv4") && !isNear(address);
  // An address with a zone, such as fe80::1%eth0, only means something on one network.
  if (!net.isIPv6(address) || address.includes("%")) return false;
  return GLOBAL_V6.check(address, "ipv6") && !SPECIAL_V6.check(address, "ipv6") && !isNear(address);
}

/** Only ordinary web addresses. Other ports belong to services that are not pages. */
const isWeb = (url: URL) =>
  ["http:", "https:"].includes(url.protocol) && url.port === "" && !url.username && !url.password;

/** Look a name up and refuse it unless every answer is public. The connection then uses exactly these answers. */
export const publicLookup =
  (resolve: typeof dns.lookup = dns.lookup): LookupFunction =>
  (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, found) => {
      const [first] = found ?? [];
      if (error || !first) return callback(error ?? new Error("no address"), "", 0);
      if (found.some(({ address }) => !isPublicAddress(address)))
        return callback(new NotPublicError("not public"), "", 0);
      if (options.all) callback(null, found);
      else callback(null, first.address, first.family);
    });
  };

/** A map, because the site chooses the name and an object also answers to "constructor". */
const UNPACK = new Map<string, () => Transform>([
  ["gzip", zlib.createGunzip],
  ["x-gzip", zlib.createGunzip],
  ["deflate", zlib.createInflate],
  ["br", zlib.createBrotliDecompress],
]);
const WITHOUT_BODY = new Set([204, 205, 304]);

export type OpenPage = (url: URL, options: { accept: string; signal: AbortSignal }) => Promise<Response>;

/**
 * Ask one public web address for its page and follow nothing. Unlike `fetch`, the check and the connection use the
 * same looked-up address, so a name cannot answer with a public one first and a private one later. No cookies, no
 * account and no referrer go along.
 */
export const openPublicPage =
  (agent: string, lookup = publicLookup()): OpenPage =>
  (url, { accept, signal }) =>
    new Promise((resolve, reject) => {
      const host = url.hostname.replace(/^\[|\]$/g, "");
      // Node connects to a written-out address without looking it up.
      if (!isWeb(url) || (net.isIP(host) && !isPublicAddress(host)))
        return reject(new NotPublicError("not public"));
      const request = (url.protocol === "https:" ? https : http).get(
        url,
        {
          // A new connection each time, so no earlier check stands in for this one and no proxy setting applies.
          agent: false,
          lookup,
          signal,
          headers: { "user-agent": agent, accept, "accept-encoding": "gzip, deflate, br" },
        },
        (reply) => {
          const status = reply.statusCode ?? 0;
          const headers = new Headers();
          for (const name of ["location", "content-type"] as const) {
            const value = reply.headers[name];
            // A header with other bytes than ASCII would be refused by Headers and is not needed.
            if (value && /^[\x20-\x7e]*$/.test(value)) headers.set(name, value);
          }
          if (status < 200 || status > 599 || WITHOUT_BODY.has(status)) {
            reply.destroy();
            return status < 200 || status > 599
              ? reject(new Error("unknown status"))
              : resolve(new Response(null, { status, headers }));
          }
          const unpack = UNPACK.get(reply.headers["content-encoding"]?.trim().toLowerCase() ?? "")?.();
          if (unpack) {
            reply.on("error", (error) => unpack.destroy(error));
            unpack.on("close", () => reply.destroy());
            reply.pipe(unpack);
          }
          const body = Readable.toWeb(unpack ?? reply) as ReadableStream<Uint8Array>;
          resolve(new Response(body, { status, headers }));
        },
      );
      request.on("error", reject);
    });
