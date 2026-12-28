import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const HOST = "127.0.0.1:3000";
const ask = (path = "/", host = HOST) =>
  proxy(new NextRequest(`http://${HOST}${path}`, { headers: { host } }));

describe("page protections", () => {
  const port = process.env.PORT;
  beforeEach(() => void delete process.env.PORT);
  afterEach(() => void (port === undefined || (process.env.PORT = port)));

  it("answers only to its own address", () => {
    expect(ask().status).toBe(200);
    for (const host of ["evil.example:3000", "localhost:3000", "127.0.0.1:3001"])
      expect(ask("/", host).status).toBe(403);
  });

  it("runs only the scripts of the page it sends", () => {
    const [one, two] = [ask(), ask()].map(
      (reply) => /script-src ([^;]+)/.exec(reply.headers.get("content-security-policy")!)![1]!,
    );
    expect(one).toMatch(/^'self' 'nonce-[\w+/=]{16,}' 'strict-dynamic'$/);
    expect(two).not.toBe(one);
  });

  it("UI-15 hands the router the query as it was asked for", () => {
    const query = (path: string) => ask(path).headers.get("x-nextjs-rewritten-query");
    expect(query("/notes/new?kind=quote&_rsc=x")).toBe("kind=quote");
    expect(query("/notes?_rsc=x")).toBeNull();
  });
});
