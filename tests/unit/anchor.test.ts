import { follow, isRange } from "@/features/notes/shared/anchor";

const at = (text: string, words: string, from = 0) => {
  const start = text.indexOf(words, from);
  return { start, end: start + words.length };
};

describe("HL-02 highlights after a correction", () => {
  it.each([
    ["before the edit", "The gate is open. We wait.", "The gate is open. We waited.", "gate"],
    ["after the edit", "Teh gate is open.", "The old gate is open.", "gate"],
    ["after an emoji is added", "We wait by the gate.", "🌊 We wait by the gate.", "the gate"],
  ])("keeps words that sit %s", (_where, before, after, words) => {
    expect(follow(before, after, at(before, words))).toEqual(at(after, words));
  });

  it("asks when an edit could have removed either of two equal phrases", () => {
    expect(follow("gate gate", "gate", { start: 0, end: 4 })).toBeNull();
    expect(follow("gate gate", "gate", { start: 5, end: 9 })).toBeNull();
  });

  it("keeps the chosen occurrence of a repeated phrase when the edit is elsewhere", () => {
    const before = "The gate. A wall. The gate.";
    const after = "The gate. A low wall. The gate.";
    expect(follow(before, after, at(before, "The gate", 5))).toEqual(at(after, "The gate", 5));
  });

  it("asks when a correction adds another copy of the words", () => {
    expect(follow("gate one.", "gate two gate one!", { start: 0, end: 4 })).toBeNull();
  });

  it("asks when the highlighted words themselves changed", () => {
    expect(
      follow("I left the gate open.", "I left the door open.", at("I left the gate open.", "the gate")),
    ).toBeNull();
  });
});

describe("HL-01 exact ranges", () => {
  const text = "🌊 The gate";
  it("never cuts an emoji in half", () => {
    expect(isRange(text, { start: 1, end: 6 })).toBe(false);
    expect(isRange(text, { start: 0, end: 1 })).toBe(false);
    expect(isRange(text, { start: 0, end: 2 })).toBe(true);
  });
  it("needs words inside the text", () => {
    expect(isRange(text, { start: 2, end: 3 })).toBe(false);
    expect(isRange(text, { start: 3, end: 99 })).toBe(false);
    expect(isRange(text, { start: 6, end: 6 })).toBe(false);
  });
});
