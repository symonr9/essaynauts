import { createHmac } from "node:crypto";
import { api, apiInSteps } from "@/ui/api";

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

  describe("a reply in steps", () => {
    const inParts = (...parts: string[]) =>
      new Response(
        new ReadableStream({
          start(stream) {
            // Cut where a network would cut it, even inside a letter.
            for (const part of parts) stream.enqueue(Uint8Array.from(Buffer.from(part, "latin1")));
            stream.close();
          },
        }),
      );
    const bytes = (words: string) => Buffer.from(words, "utf8").toString("latin1");
    const read = async (...parts: string[]) => {
      answer = (url) => (url.includes("/proof") ? proofFor(url, unsent) : inParts(...parts));
      const steps: unknown[] = [];
      const reply = await apiInSteps("/answers/ask", {}, (step) => steps.push(step)).catch((error) => ({
        error,
      }));
      return { steps, reply };
    };

    it("hears each step and then the reply, however the lines are cut", async () => {
      const all = bytes(
        `{"step":{"at":"found"}}\n{"step":{"at":"reading"}}\n{"reply":{"text":"Misérables"}}\n`,
      );
      const cut = all.indexOf("\u00c3") + 1;
      const { steps, reply } = await read(all.slice(0, 9), all.slice(9, cut), all.slice(cut));
      expect(steps).toEqual([{ at: "found" }, { at: "reading" }]);
      expect(reply).toEqual({ text: "Misérables" });
    });

    it("shows the error that ended it", async () => {
      const { steps, reply } = await read(
        `{"step":{"at":"found"}}\n{"error":{"code":"answer_stale","status":409,"message":"Ask again."}}\n`,
      );
      expect(steps).toHaveLength(1);
      expect(reply).toMatchObject({ error: { code: "answer_stale", status: 409, message: "Ask again." } });
    });

    it("never takes a reply without its last line for a whole one", async () => {
      for (const end of ["", `{"reply":{"text":"Mis`]) {
        const { reply } = await read(`{"step":{"at":"found"}}\n${end}`);
        expect(reply).toMatchObject({ error: { code: "unreachable" } });
      }
    });
  });
});
