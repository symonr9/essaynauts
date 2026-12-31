import { beginWrite, onChanged, readAgain, showsArt } from "@/ui/changes";

describe("UI-15 reading again after a window closed", () => {
  it("reads as each earlier change lands, and never waits for a longer one", () => {
    const read = jest.fn();
    const stop = onChanged(read);
    const endAnswer = beginWrite();
    const endMove = beginWrite();
    readAgain();
    expect(read).toHaveBeenCalledTimes(1);
    endMove(true);
    expect(read).toHaveBeenCalledTimes(2);
    // What begins later is the business of whoever began it.
    beginWrite()(true);
    expect(read).toHaveBeenCalledTimes(2);
    endAnswer(false);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
  });
});

it("reads again only what shows a design when one arrives", () => {
  const shown = [
    "/home?weeks=a",
    "/homes",
    "/books?q=a",
    "/books/one",
    "/essays?q=a",
    "/journal/one",
    "/spreads?kind=fauna&page=1",
    "/planets?sort=name",
    "/planets/one",
    "/plants/one",
    "/books/one/related",
    "/discoveries",
  ];
  expect(shown.filter((path) => !showsArt(path))).toEqual([]);
  const other = [
    "/answers",
    "/answers/ollama",
    "/backup",
    "/tags",
    "/notes?book=one",
    "/search/status",
    "/books/one/research",
  ];
  expect(other.filter(showsArt)).toEqual([]);
});
