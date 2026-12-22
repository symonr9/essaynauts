import { asDoc } from "@/features/essays/shared/markdown";
import { ownWords } from "@/features/essays/shared/document";
import { askAgain, challenge, CHALLENGES, claimsIn } from "@/features/connections/shared/challenges";

const LONGEST = 2000;
const claim = "Breaking a promise always shows disloyalty.";
const texts = [
  "# A heading that says always and never",
  `The gate stood open last night. ${claim} Is that so?`,
];

describe("CHAL-03 a question at once", () => {
  it("starts with the sentence that claims the most and asks about its own words", () => {
    const first = challenge({ texts }, LONGEST);
    expect(first.passage).toBe(claim);
    expect(first.question).toContain("“always”");
    const second = challenge({ texts }, LONGEST, first);
    expect(second.passage).toBe("The gate stood open last night.");
    expect(CHALLENGES).toContain(second.question);
    expect(challenge({ texts }, LONGEST, second).passage).toBe(claim);
  });

  it("leaves out headings, questions and text too short or too long to weigh", () => {
    expect(claimsIn([...texts, "Too short."], LONGEST)).toEqual([claim, "The gate stood open last night."]);
    expect(claimsIn([claim], 10)).toEqual([]);
  });

  it("asks about selected words as they are", () => {
    const asked = challenge({ selected: "a debt", texts }, LONGEST);
    expect(asked.passage).toBe("a debt");
    expect(challenge({ selected: "a debt", texts }, LONGEST, asked)).toMatchObject({ passage: "a debt" });
  });

  it("goes through every question before one comes back", () => {
    let asked = challenge({ texts: [claim] }, LONGEST);
    const seen = new Set<string>();
    while (!seen.has(asked.question)) {
      seen.add(asked.question);
      asked = askAgain(asked);
    }
    expect(seen.size).toBe(CHALLENGES.length + 1);
  });

  it("still asks something about a blank page, and moves on when it is asked again", () => {
    const first = challenge({ texts: [""] }, LONGEST);
    expect(first).toMatchObject({ passage: "", question: expect.stringMatching(/\?$/) });
    expect(challenge({ texts: [""] }, LONGEST, first).question).not.toBe(first.question);
  });

  it("reads other languages, and never more than it needs of a long essay", () => {
    expect(claimsIn(["O portão ficou aberto a noite toda."], LONGEST)).toHaveLength(1);
    const long = Array.from({ length: 5000 }, (_, at) => `Sentence number ${at} says something plain.`);
    expect(claimsIn([long.join(" ")], LONGEST).length).toBeLessThanOrEqual(1000);
  });
});

describe("CHAL-01 whose words they are", () => {
  it("leaves out quoted passages, headings, code and sources wherever they stand", () => {
    const content = [
      "# Title here",
      "My claim is always true.",
      "",
      "As she says:",
      "> Nobody ever breaks a promise.",
      "",
      "Some text",
      "## Promises are kept",
      "",
      "Setext heading",
      "=====",
      "",
      "- A point of mine",
      "",
      "  ```",
      "  never code",
      "  ```",
      "- > A quoted point",
      "",
      "    A second line of mine",
      "",
      "Noted.[^1]",
      "",
      "[^1]: A. Vale, never cited.",
      "",
      "    More of the source.",
    ].join("\n");
    const words = ownWords(asDoc({ v: 1, mode: "source", content })).map((text) => text.trim());
    expect(words).toEqual(
      expect.arrayContaining([
        "My claim is always true.",
        "As she says:",
        "Some text",
        "A point of mine",
        "Noted.",
      ]),
    );
    expect(words.join("|")).not.toMatch(
      /Nobody|Promises|Setext|Title|code|quoted point|Vale|More of the source/,
    );
  });

  it("says when the reader chose the words", () => {
    const first = challenge({ selected: "She never came back.", texts: [] }, 1000);
    expect(first.chosen).toBe(true);
    expect(askAgain(first)).toMatchObject({ passage: "She never came back.", chosen: true });
    expect(challenge({ texts: ["She never came back again."] }, 1000).chosen).toBeUndefined();
  });
});
