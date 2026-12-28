import { discardOvertaken, keepOvertaken, overtakenText } from "@/features/essays/client/closed-essays";
import type { EssayDocument } from "@/features/essays/shared/document";

const text = (words: string) => ({
  title: "Gate",
  document: { mode: "source", source: words } as unknown as EssayDocument,
  revision: 1,
});

describe("SAVE-02 text that a newer version overtook", () => {
  beforeAll(() => {
    globalThis.window ??= { addEventListener() {}, removeEventListener() {} } as unknown as typeof window;
  });
  it("is kept once when two checks hand it over, and other text is kept beside it", () => {
    keepOvertaken("e", text("First."));
    keepOvertaken("e", text("First."));
    expect(overtakenText("e")).toHaveLength(1);
    keepOvertaken("e", text("Second."));
    expect(overtakenText("e")).toHaveLength(2);
    for (const item of overtakenText("e")) discardOvertaken("e", item);
    expect(overtakenText("e")).toHaveLength(0);
  });
});
