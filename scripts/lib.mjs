import { createHmac, randomBytes } from "node:crypto";
import http from "node:http";
import net from "node:net";

/** Sign launcher requests the same way the Windows launcher does. */
export function controlClient(secret, port) {
  const sign = (text) => createHmac("sha256", secret).update(text).digest("hex");
  return {
    sign,
    ticket() {
      const expires = Date.now() + 60_000;
      const nonce = randomBytes(16).toString("hex");
      return `${expires}.${nonce}.${sign(`ticket ${expires} ${nonce}`)}`;
    },
    /** Uses node:http because fetch adds browser headers that the control boundary refuses. */
    call(action, query = "") {
      const path = `/api/control/${action}`;
      const at = Date.now();
      const nonce = randomBytes(16).toString("hex");
      const signature = sign(`control POST ${path} ${at} ${nonce}`);
      return new Promise((resolve, reject) => {
        const request = http.request(
          {
            host: "127.0.0.1",
            port,
            path: path + query,
            method: "POST",
            headers: { "x-essaynauts-control": `${at}.${nonce}.${signature}`, "content-length": 0 },
            timeout: 30_000,
          },
          (response) => {
            let text = "";
            response.on("data", (chunk) => (text += chunk));
            response.on("end", () =>
              resolve({
                status: response.statusCode,
                trusted: response.headers["x-essaynauts-proof"] === sign(`proof ${nonce}`),
                body: text ? JSON.parse(text) : null,
              }),
            );
          },
        );
        request.on("timeout", () => request.destroy(new Error("timeout")));
        request.on("error", reject);
        request.end();
      });
    },
  };
}

export function portFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

export async function waitReady(client, stillRunning, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end && stillRunning()) {
    try {
      const reply = await client.call("ready");
      if (reply.trusted) return reply.body;
    } catch {
      // The listener is not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("Essaynauts did not become ready.");
}
