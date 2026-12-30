import {
  addressOf,
  freshJournal,
  type JournalPlace,
  placeAt,
  START,
} from "@/features/worlds/client/journal-place";
import { pagesShown } from "@/ui/page-numbers";

const read = (address: string) => placeAt(new URLSearchParams(address));

describe("BW-41 the journal's place in the address", () => {
  it.each<Partial<JournalPlace>>([
    {},
    { kind: "both", page: 3 },
    { tier: "rare", unwritten: "1", favorite: "1", view: "list" },
    { since: "2026-01-02", until: "2026-02-03", book: "b", sort: "name", dir: "asc" },
  ])("comes back whole: %j", (change) => {
    expect(read(addressOf({ ...START, ...change }))).toEqual({ ...START, ...change });
  });

  it("leaves out searched words and the page among their results", () => {
    expect(addressOf({ ...START, q: "harbor", page: 4, kind: "flora" })).toBe("kind=flora");
    expect(read("q=harbor").q).toBe("");
  });

  it("starts as usual where the address is wrong", () => {
    for (const wrong of [
      "kind=birds",
      "page=-2",
      "page=1.5",
      "tier=huge",
      "since=soon",
      "dir=up",
      "view=map",
    ])
      expect({ wrong, place: read(wrong) }).toEqual({ wrong, place: START });
  });

  it("tells a link to a new find from the same place kept earlier", () => {
    const [, asked] = freshJournal("wonders").split("?");
    expect(read(asked!)).toEqual({ ...START, kind: "wonders" });
    expect(asked).not.toBe(addressOf({ ...START, kind: "wonders" }));
  });
});

it.each([
  [1, 1, [1]],
  [1, 903, [1, 2, 903]],
  [4, 9, [1, 3, 4, 5, 9]],
  [903, 903, [1, 902, 903]],
])("page %i of %i keeps the ends and its neighbors in reach", (page, pages, near) => {
  const shown = pagesShown(page, pages);
  for (const number of near) expect(shown).toContain(number);
  expect(shown.length).toBeLessThan(10);
});
