import { createHmac } from "node:crypto";
import { api } from "@/ui/api";

describe("LOCAL-01 page requests", () => {
  const unsent = "known-only-to-the-page";
  let answer: (url: string) => Response;
  let asked: string[];

  beforeEach(() => {
    asked = [];
    const values: Record<string, string> = { "essaynauts-key": "travels", "essaynauts-unsent": unsent };
    Object.assign(globalThis, { localStorage: { getItem: (name: string) => values[name] ?? null } });
    jest.spyOn(globalThis, "fetch").mockImplementation((url) => {
      asked.push(String(url));
      return Promise.resolve(answer(String(url)));
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    Reflect.deleteProperty(globalThis, "localStorage");
  });

  const proofFor = (url: string, value: string) => {
    const nonce = new URL(url, "http://127.0.0.1").searchParams.get("nonce");
    return Response.json({ proof: createHmac("sha256", value).update(`server ${nonce}`).digest("hex") });
  };

  it("sends nothing to a server that knows only the key", async () => {
    answer = (url) => proofFor(url, "travels");
    await expect(api("PUT", "/essays/1", { title: "Harbor" })).rejects.toMatchObject({ code: "no_session" });
    expect(asked).toHaveLength(1);
  });

  it("treats a reply that stops halfway as unanswered", async () => {
    const broken = new ReadableStream({ start: (stream) => stream.error(new Error("cut")) });
    answer = (url) => (url.includes("/proof") ? proofFor(url, unsent) : new Response(broken));
    await expect(api("PUT", "/essays/1", {})).rejects.toMatchObject({ code: "unreachable", status: 0 });
  });
});
