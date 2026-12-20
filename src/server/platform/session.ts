import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const TICKET_LIFETIME_MS = 60_000;
const CONTROL_LIFETIME_MS = 30_000;

const matches = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/** Values that may be used once. Entries leave when they could no longer be accepted anyway. */
class UsedOnce {
  private seen = new Map<string, number>();
  claim(value: string, expiresAt: number, now: number): boolean {
    for (const [key, expiry] of this.seen) if (expiry <= now) this.seen.delete(key);
    if (this.seen.has(value)) return false;
    this.seen.set(value, expiresAt);
    return true;
  }
}

/**
 * Local access for one running instance. The launcher and this server share a secret that never reaches the
 * browser. The launcher signs a short-lived ticket, the browser trades it for a cookie, and the cookie's name
 * carries the profile identity because cookies ignore port numbers.
 *
 * Browsers send cookies to every port on this address, so another local program could receive one. Data requests
 * therefore also need a key that the page keeps in storage, which browsers do separate by port.
 *
 * Another program can take the port after this one quits. The page therefore holds one more value that it never sends,
 * and asks the server to prove it knows that value before each request.
 */
export class Sessions {
  private readonly active = new Map<string, { key: string; unsent: string }>();
  private readonly used = new UsedOnce();
  readonly cookie: string;

  constructor(
    private readonly secret: string,
    profileId: string,
    private readonly now: () => number = Date.now,
  ) {
    if (secret.length < 32) throw new Error("ESSAYNAUTS_CONTROL_SECRET must hold at least 32 characters.");
    this.cookie = `essaynauts-${profileId}`;
  }

  private sign(text: string): string {
    return createHmac("sha256", this.secret).update(text).digest("hex");
  }

  issueTicket(): string {
    const expires = this.now() + TICKET_LIFETIME_MS;
    const nonce = randomBytes(16).toString("hex");
    return `${expires}.${nonce}.${this.sign(`ticket ${expires} ${nonce}`)}`;
  }

  /** Trade a ticket for a session, or return null when it is forged, expired or already used. */
  redeem(ticket: string): { session: string; key: string; unsent: string } | null {
    const [expires = "", nonce = "", signature = ""] = ticket.split(".");
    if (!matches(signature, this.sign(`ticket ${expires} ${nonce}`))) return null;
    const expiry = Number(expires);
    if (!(expiry > this.now()) || !this.used.claim(nonce, expiry, this.now())) return null;
    const session = randomBytes(32).toString("hex");
    const key = randomBytes(32).toString("hex");
    const unsent = randomBytes(32).toString("hex");
    this.active.set(session, { key, unsent });
    return { session, key, unsent };
  }

  /** Enough to show a page frame. Pages carry no writing until a data request succeeds. */
  isActive(session: string | undefined): boolean {
    return session !== undefined && this.active.has(session);
  }

  allowsData(session: string | undefined, key: string | null): boolean {
    const expected = session === undefined ? undefined : this.active.get(session)?.key;
    return expected !== undefined && matches(expected, key ?? "");
  }

  /** Prove to a tab that this is the server that opened it, without repeating a value it keeps. */
  proveTo(session: string | undefined, nonce: string): string | null {
    const unsent = session === undefined ? undefined : this.active.get(session)?.unsent;
    if (unsent === undefined || !/^[0-9a-f]{32}$/.test(nonce)) return null;
    return createHmac("sha256", unsent).update(`server ${nonce}`).digest("hex");
  }

  /** Check a launcher request. Returns the proof that tells the launcher it reached this server. */
  verifyControl(header: string | null, method: string, path: string): string | null {
    const [at = "", nonce = "", signature = ""] = (header ?? "").split(".");
    if (!matches(signature, this.sign(`control ${method} ${path} ${at} ${nonce}`))) return null;
    const age = Math.abs(this.now() - Number(at));
    if (!(age < CONTROL_LIFETIME_MS)) return null;
    if (!this.used.claim(nonce, this.now() + 2 * CONTROL_LIFETIME_MS, this.now())) return null;
    return this.sign(`proof ${nonce}`);
  }
}
