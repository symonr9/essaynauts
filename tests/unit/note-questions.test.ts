import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ImportNote, Proposal } from "@/features/note-import/shared/import";
import { reviewInput } from "@/features/note-import/shared/import";
import {
  ANSWERS,
  applyAnswers,
  habits,
  habitsOf,
  MOST_ASKED,
  type Question,
  questionsFor,
  withKnown,
} from "@/features/note-import/shared/questions";
import type { SavedSources } from "@/features/note-import/shared/sources";
import { browserFor, openTestApp, removeTemporaryRoots, type TestApp } from "./support/library";

let app: TestApp;
let browse: ReturnType<typeof browserFor>;
let folder: string;
beforeEach(() => {
  app = openTestApp();
  browse = browserFor(app);
  // The full word list is made by a build, so a fresh checkout has none.
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "essaynauts-words-"));
  const words = ["known", "law", "literature", "mother", "sea", "well"];
  const sense = JSON.stringify([["n", "A meaning", [], [], []]]);
  fs.writeFileSync(path.join(folder, "words.txt"), words.map((word) => `${word}\t${sense}\n`).join(""));
  process.env.ESSAYNAUTS_WORDS = path.join(folder, "words.txt");
});
afterEach(() => {
  delete process.env.ESSAYNAUTS_WORDS;
  fs.rmSync(folder, { recursive: true });
  app.close();
});
afterAll(removeTemporaryRoots);
const ok = async (method: string, url: string, body?: unknown) => {
  const answer = await browse(method, url, body);
  if (answer.status !== 200) throw new Error(`${method} ${url}: ${answer.status} ${answer.text}`);
  return answer.body;
};
const sort = (text: string): Promise<Proposal & { id: string }> =>
  ok("POST", "/note-import/sort", { text, isPlain: true, bookId: null });
const EDITOR = "11111111-1111-4111-8111-111111111111";
/** Answer some of the questions of a review as the page does. */
const answered = (proposal: Proposal, change: Record<string, Partial<Question>>): Proposal => ({
  ...proposal,
  asked: {
    at: proposal.asked!.questions.length,
    questions: proposal.asked!.questions.map((one) => ({ ...one, isAnswered: true, ...change[one.type] })),
  },
});
const add = async ({ works, notes }: Proposal) => {
  const input = {
    works: works.map(({ title, author, medium, kind, url, book }) => ({
      ...{ title, author, medium, kind: kind ?? null, url: url ?? null, bookId: book?.id ?? null },
    })),
    notes: notes
      .filter(({ out }) => !out)
      .map(
        ({ id, kind, text, repaired, isRepaired, comment, speaker, work, chapter, page, tags, written }) => ({
          ...{ id, kind, comment, speaker, work, chapter, page, tags, written: written ?? null },
          text: isRepaired ? repaired! : text,
        }),
      ),
  };
  return ok("POST", "/note-import", input);
};
const LONG =
  "The lamp was lit again before the ships came in, and nobody on the shore said a word about it all winter.";
const VERSES = `1 ${LONG} 2 ${LONG} 3 ${LONG}`;

describe("NF-19 numbered thoughts in the library", () => {
  it("come in whole as Thoughts of the day they were written, from no work", async () => {
    const proposal = await sort(
      "# The Quiet Harbor, Ada Example\n\nLamps need oil.\n\nThought 7\n12/28/2025\n\nThe tide is early.\n\n*It* knows.",
    );
    const dated = proposal.notes.find(({ text }) => text.startsWith("Thought 7"))!;
    expect(dated).toMatchObject({
      ...{ kind: "thought", work: null, written: "2025-12-28", tags: [], chapter: "" },
      text: "Thought 7\n12/28/2025\n\nThe tide is early.\n\n*It* knows.",
    });
    await add(proposal);
    const saved = await ok("GET", `/notes/${dated.id}`);
    expect(saved.createdAt.slice(0, 10)).toBe("2025-12-28");
  });
});

describe("NF-21 clean-up", () => {
  it("offers to join parted words, and only those that are words", async () => {
    const { notes, asked } = await sort(
      "The litera-ture of the sea is a well-known mother-in-law of zzgh-qwrt.",
    );
    expect(notes[0]).toMatchObject({
      repaired: "The literature of the sea is a well-known mother-in-law of zzgh-qwrt.",
      isRepaired: false,
    });
    expect(asked?.questions).toMatchObject([{ type: "words", answer: "yes" }]);
  });
  it("takes away what is left of bold letters", async () => {
    const { notes } = await sort("**Salt** keeps what it touches.");
    expect(notes[0]!.text).toBe("Salt keeps what it touches.");
  });
  it("leaves out copied pages of the Bible only once the reader agrees", async () => {
    const proposal = await sort(`${VERSES}\n\nLamps need oil.`);
    expect(proposal.notes.map(({ out }) => out)).toEqual(["", ""]);
    expect(proposal.asked?.questions).toMatchObject([{ type: "copied", answer: "out" }]);
    expect(applyAnswers(proposal).notes.map(({ out }) => out)).toEqual(["copied", ""]);
    expect(applyAnswers(answered(proposal, { copied: { answer: "keep" } })).notes[0]!.out).toBe("");
  });
});

describe("NF-20 links", () => {
  it("adds an article with its address", async () => {
    const proposal = await sort("Why Lamps Matter\nhttps://example.org/lamps\n\nLamps need oil.");
    expect(proposal.works).toMatchObject([
      { title: "Why Lamps Matter", medium: "article", url: "https://example.org/lamps" },
    ]);
    expect(proposal.notes.filter(({ out }) => !out)).toHaveLength(1);
    await add(proposal);
    const { books } = await ok("GET", "/books");
    const book = books.find(({ title }: { title: string }) => title === "Why Lamps Matter");
    expect((await ok("GET", `/books/${book.id}`)).url).toBe("https://example.org/lamps");
  });
});

const note = (id: string, more: Partial<ImportNote> = {}): ImportNote => ({
  ...{
    id,
    kind: "thought",
    text: `Words ${id}`,
    repaired: null,
    isRepaired: false,
    comment: "",
    speaker: "",
  },
  ...{ work: null, chapter: "", page: "", tags: [], suggested: [], checks: [], out: "" },
  ...more,
});
const HARBOR = { title: "The Quiet Harbor", author: "Ada Example", medium: "book" as const, book: null };
const about = (notes: ImportNote[], works: Proposal["works"] = [HARBOR]): Proposal => {
  const proposal = { works, notes, by: "" };
  return { ...proposal, asked: { questions: questionsFor(proposal), at: 0 } };
};

describe("NF-22 questions about many notes", () => {
  it("asks once for all notes from one work, with the best guess ready", () => {
    const flags = ["check_work" as const];
    const proposal = about([note("a", { work: 0, flags }), note("b", { work: 0, flags }), note("c")]);
    expect(proposal.asked!.questions).toMatchObject([
      { type: "work", notes: ["a", "b"], answer: "yes", work: 0 },
    ]);
    expect(applyAnswers(proposal).notes.map(({ work }) => work)).toEqual([0, 0, null]);
    const none = answered(proposal, { work: { answer: "none", except: ["a"] } });
    expect(applyAnswers(none).notes.map(({ work }) => work)).toEqual([0, null, null]);
    const yes = answered(proposal, { work: { except: ["a"] } });
    expect(applyAnswers(yes).notes.map(({ work }) => work)).toEqual([null, 0, null]);
    const book = { id: "x", title: "Storm Signals", author: "Bo Sample", medium: "book" as const };
    const other = applyAnswers(answered(proposal, { work: { answer: "other", book } }));
    expect(other.works[1]).toMatchObject({ title: "Storm Signals", book });
    expect(other.notes.map(({ work }) => work)).toEqual([null, 1, 1, null]);
  });
  it("never asks more than five, the ones about the most notes first", () => {
    const names = Array.from({ length: 9 }, (_, at) => `Name${"abcdefghi"[at]}`);
    const notes = names.flatMap((speaker, at) =>
      Array.from({ length: at + 1 }, (_, n) =>
        note(`${at}-${n}`, { speaker, kind: "quote", flags: ["check_speaker"] }),
      ),
    );
    const { questions } = about(notes).asked!;
    expect(questions).toHaveLength(MOST_ASKED);
    expect(questions.map(({ notes: all }) => all.length)).toEqual([9, 8, 7, 6, 5]);
  });
  it("gives the other answer to those that were taken out of it", () => {
    const flags = ["check_kind" as const];
    const proposal = about([note("a", { kind: "quote", flags }), note("b", { kind: "quote", flags })]);
    const some = applyAnswers(answered(proposal, { kind: { except: ["b"] } }));
    expect(some.notes.map(({ kind }) => kind)).toEqual(["quote", "thought"]);
    expect(some.asked).toBeUndefined();
  });
  it("puts bullets back below their line, also when that line is no note", () => {
    const flags = ["check_parts" as const];
    const under = { line: 1, text: "Endings" };
    const parts = [
      note("a", { line: 2, under, flags, comment: "Context: Endings" }),
      note("b", { line: 3, under, flags }),
    ];
    const joined = applyAnswers(answered(about(parts), { bullets: { answer: "together" } }));
    expect(joined.notes).toMatchObject([{ id: "a", text: "Endings\n- Words a\n- Words b", comment: "" }]);
    const parent = note("p", { line: 1, text: "Endings are hard." });
    const below = applyAnswers(answered(about([parent, ...parts]), { bullets: { answer: "together" } }));
    expect(below.notes).toMatchObject([{ id: "p", text: "Endings are hard.\n- Words a\n- Words b" }]);
    const one = applyAnswers(
      answered(about([parent, ...parts]), { bullets: { answer: "apart", except: ["b"] } }),
    );
    expect(one.notes.map(({ id }) => id)).toEqual(["p", "a"]);
  });
  it("makes a heading a tag or a work", () => {
    const proposal = about([note("a", { chapter: "Storm Signals - Bo Sample", flags: ["heading"] })], []);
    expect(proposal.asked!.questions).toMatchObject([{ type: "heading", answer: "chapter" }]);
    expect(applyAnswers(answered(proposal, { heading: { answer: "work" } }))).toMatchObject({
      works: [{ title: "Storm Signals", author: "Bo Sample" }],
      notes: [{ work: 0, chapter: "" }],
    });
    expect(applyAnswers(answered(proposal, { heading: { answer: "tag" } })).notes[0]!.tags).toHaveLength(1);
  });
  it("keeps the hint on a note that nobody was asked about", () => {
    const flags = ["check_kind" as const];
    const checks = ["Is this a quote or your own thought?"];
    const proposal = about([note("a", { flags, checks })]);
    expect(applyAnswers(proposal).notes[0]!.checks).toEqual(checks);
    expect(applyAnswers(answered(proposal, {})).notes[0]!.checks).toEqual([]);
  });
  it("saves the place, the answers and nothing that is not known", async () => {
    const proposal = await sort(`${VERSES}\n\nLamps need oil.`);
    const { id, ...rest } = proposal;
    await ok("POST", `/note-import/sources/${id}/open`, { editor: EDITOR });
    const now = answered(rest, { copied: { answer: "keep" } });
    await ok("PUT", `/note-import/sources/${id}`, { editor: EDITOR, proposal: now });
    const opened = await ok("POST", `/note-import/sources/${id}/open`, { editor: EDITOR });
    expect(opened.proposal.asked).toMatchObject({ at: 1, questions: [{ answer: "keep", isAnswered: true }] });
    const bad = { ...now, asked: { at: 0, questions: [{ ...now.asked!.questions[0]!, answer: "burn" }] } };
    expect(reviewInput.safeParse({ editor: EDITOR, proposal: bad }).success).toBe(false);
  });
});

describe("NF-23 answers for the other sources of a long import", () => {
  const start = async () => {
    const source = {
      title: "",
      person: "",
      show: "",
      medium: null,
      kind: null,
      text: `${VERSES}\n\nLamps need oil.`,
    };
    await ok("POST", "/note-import/sources", {
      sources: ["One", "Two"].map((title) => ({ ...source, title })),
    });
    await ok("POST", "/note-import/run", { isPlain: true });
    for (;;) {
      const now: SavedSources = await ok("GET", "/note-import/sources");
      if (!now.run.isRunning) return now.sources;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  const open = (id: string) => ok("POST", `/note-import/sources/${id}/open`, { editor: EDITOR });
  it("asks about how the reader writes only once", async () => {
    const [one, two] = await start();
    const { proposal } = await open(one!.id);
    expect(proposal.asked.questions).toMatchObject([{ type: "copied" }]);
    const now = answered(proposal, { copied: { answer: "out" } });
    const habits = habitsOf(now.asked!);
    expect(habits).toEqual({ copied: "out" });
    await ok("PUT", `/note-import/sources/${one!.id}`, {
      editor: EDITOR,
      proposal: applyAnswers(now),
      habits,
    });
    const second = (await open(two!.id)).proposal;
    expect(second.asked).toBeUndefined();
    expect(second.notes[0].out).toBe("copied");
    // The next import begins without them.
    await ok("DELETE", "/note-import/sources");
    const [again] = await start();
    expect((await open(again!.id)).proposal.asked.questions).toHaveLength(1);
  });
  it("leaves a review alone whose questions are under way", () => {
    const flags = ["check_kind" as const];
    const proposal = about([note("a", { flags })]);
    const begun = answered(proposal, {});
    expect(withKnown(begun, { thought: "quote" })).toBe(begun);
    expect(withKnown(proposal, { thought: "quote" })).toMatchObject({ notes: [{ kind: "quote" }] });
  });
});

describe("NF-24 answers lose nothing", () => {
  it("keeps who said it and the remark when a bullet goes back below its line", async () => {
    const proposal = await sort(
      `- Mara waits for the ship.\n  - ${LONG} ${LONG}\n  - ${LONG} ${LONG} Again.`,
    );
    const [first, second] = proposal.notes.filter(({ under }) => under);
    const said = { ...first!, kind: "quote" as const, speaker: "Ada Lane", comment: "Said at sea." };
    const notes = proposal.notes.map((note) => (note.id === first!.id ? said : note));
    const asked: Question = {
      ...{ type: "bullets", notes: [first!.id, second!.id], except: [], answer: "together" },
      ...{ isAnswered: true, work: null, name: "", book: null },
    };
    const { notes: made } = applyAnswers({ ...proposal, notes, asked: { questions: [asked], at: 1 } });
    const words = made.map(({ text, comment }) => `${text}\n${comment}`).join("\n");
    for (const part of [LONG, "Ada Lane", "Said at sea.", "Again."]) expect(words).toContain(part);
  });

  it("keeps what a reader said about quotes apart from what they said about thoughts", () => {
    const kind = (name: string, answer: string): Question => ({
      ...{ type: "kind", notes: ["a"], except: [], answer, isAnswered: true, work: null, name, book: null },
    });
    expect(habitsOf({ at: 2, questions: [kind("quote", "quote"), kind("thought", "thought")] })).toEqual({
      quote: "quote",
      thought: "thought",
    });
  });

  it("refuses a habit that is no answer", () => {
    expect(habits.safeParse({ quote: "poem" }).success).toBe(false);
    expect(habits.safeParse({ copied: "out" }).success).toBe(true);
  });

  it("does not take a thought about a chapter for a copy of it", async () => {
    const { notes } = await sort(`Romans 8 is the chapter I return to. ${LONG}`);
    expect(notes[0]!.flags ?? []).not.toContain("copied");
  });

  it("shows a link that no work kept", async () => {
    const { notes } = await sort(
      "Salt roads\nhttps://a.example/x\n\nHarbors\nhttps://b.example/y\n\nMy note.",
    );
    expect(notes.map(({ text }) => text).join("\n")).toContain("https://a.example/x");
  });

  it("dates no note later than today", async () => {
    const proposal = await sort("Mara waits.");
    const notes = proposal.notes.map((note) => ({ ...note, written: "9999-12-31" }));
    await add({ ...proposal, notes });
    const { notes: saved } = await ok("GET", "/notes");
    expect(JSON.stringify(saved)).not.toContain("9999");
  });

  const wordsOf = (text: string) => new Set(text.match(/[\p{L}\p{N}]+/gu));
  it.each([
    [["speaker", "copied"], `Harbor Life: *a store of salt*\n\n*The salt keeps.*\n- Courage\n\n${VERSES}`],
    [
      ["bullets", "words"],
      `- Mara waits.\n  - ${LONG} The litera-ture.\n  - ${LONG} Ada Lane: “It is late.”\n  - ${LONG}`,
    ],
  ])("keeps every word whatever the reader answers about %j", async (types, text) => {
    const proposal = await sort(text);
    const { questions } = proposal.asked!;
    expect(questions.map(({ type }) => type)).toEqual(expect.arrayContaining(types));
    for (const { type } of questions)
      for (const answer of ANSWERS[type])
        for (const isExcept of [false, true]) {
          const about = questions.filter((one) => one.type === type).flatMap(({ notes }) => notes);
          const made = applyAnswers(
            answered(proposal, { [type]: { answer, except: isExcept ? about : [] } }),
          );
          const kept = wordsOf(JSON.stringify([made.notes, made.works]));
          const lost = [...wordsOf(text.replace("litera-ture", ""))].filter((word) => !kept.has(word));
          expect({ type, answer, isExcept, lost }).toEqual({ type, answer, isExcept, lost: [] });
        }
  });

  it("joins words that were split in bullets that go back together", async () => {
    const proposal = await sort(`- Mara waits.\n  - ${LONG} The litera-ture.\n  - ${LONG} ${LONG}`);
    const { notes } = applyAnswers(answered(proposal, { bullets: { answer: "together" }, words: {} }));
    expect(notes).toHaveLength(1);
    expect(notes[0]!.text).toContain("literature");
  });

  it("puts no new bullet into a note that stays out", async () => {
    const first = await sort("- Mara waits for the ship.");
    await add(first);
    const again = await sort(`- Mara waits for the ship.\n  - ${LONG} ${LONG}\n  - ${LONG} ${LONG} Again.`);
    const { notes } = applyAnswers(answered(again, { bullets: { answer: "together" } }));
    expect(notes.find(({ out }) => !out)!.text).toContain("Again.");
  });

  it("does not replace what the reader chose on the first slide", async () => {
    const proposal = await sort("*Salt keeps*\n\n*Low tide*");
    const [one] = proposal.asked!.questions;
    const chosen = { ...proposal, asked: { at: 0, questions: [{ ...one!, except: [one!.notes[0]!] }] } };
    expect(withKnown(chosen, { quote: "thought" })).toBe(chosen);
  });

  it.each([
    ["work", { answer: "none" }],
    ["work", { answer: "other", book: { id: "b", title: "Else", author: "", medium: "book" as const } }],
    ["work", { answer: "yes", except: ["a"] }],
  ] as [string, Partial<Question>][])(
    "shows a title that no note is from any more, after %s %j",
    (type, answer) => {
      const proposal = about([note("a", { work: 0, flags: ["check_work"] })]);
      const { notes } = applyAnswers(answered(proposal, { [type]: answer }));
      expect(notes).toMatchObject([{ text: "The Quiet Harbor, Ada Example", out: "heading" }, { id: "a" }]);
    },
  );
  it("adds no title while a note is still from it", () => {
    const flags = ["check_work" as const];
    const proposal = about([note("a", { work: 0, flags }), note("b", { work: 0, flags })]);
    const { notes } = applyAnswers(answered(proposal, { work: { answer: "yes", except: ["a"] } }));
    expect(notes).toHaveLength(2);
  });
  it("keeps all of a heading that is too long for a tag", () => {
    const chapter = "What the harbor keeper said about the long dark winter nights - Ada Example";
    const proposal = about([note("a", { chapter, flags: ["heading"] })], []);
    expect(applyAnswers(answered(proposal, { heading: { answer: "tag" } })).notes[0]!.comment).toBe(chapter);
  });
});
