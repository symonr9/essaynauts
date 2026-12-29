import { follow, placeName, step } from "@/ui/trail";

const walk = (...paths: string[]) => paths.reduce<string[]>((pages, path) => follow(pages, path), []);

describe("UI-07 where Back leads", () => {
  it("remembers each page once and forgets it on the way back", () => {
    const pages = walk("/library", "/library/a", "/notes/n");
    expect(pages.at(-2)).toBe("/library/a");
    expect(follow(pages, "/library/a")).toEqual(["/library", "/library/a"]);
    expect(follow(pages, "/notes/n")).toEqual(pages);
  });

  it("never leads back to a form that was only passed through", () => {
    expect(walk("/library/a", "/notes/new", "/notes/n")).toEqual(["/library/a", "/notes/n"]);
    expect(walk("/library/a", "/notes/new", "/library/a")).toEqual(["/library/a"]);
  });

  /** Each step is a page, or a window with the page under it, as in "/notes/n over /notes". */
  const go = (...steps: string[]) =>
    steps.reduce<{ trail: string[]; beneath: string[] | null }>(
      (now, path) => step(now, path.split(" over ")[0]!, path.split(" over ")[1] ?? null),
      { trail: [], beneath: null },
    ).trail;

  it("goes on where it was once a window closes", () => {
    expect(
      go("/library", "/library/a", "/notes/n over /library/a", "/subjects/s over /library/a", "/library/a"),
    ).toEqual(["/library", "/library/a"]);
    // An item seen before, and a page that is only passed through.
    expect(
      go(
        "/notes",
        "/notes/n over /notes",
        "/library/a",
        "/notes/n over /library/a",
        "/subjects/s over /library/a",
        "/library/a",
      ),
    ).toEqual(["/notes", "/notes/n", "/library/a"]);
    expect(go("/library", "/notes/new", "/notes/n over /notes/new", "/notes/new")).toEqual([
      "/library",
      "/notes/new",
    ]);
  });

  it("finds its place after Back led from another page to a window", () => {
    const over = (path: string) => `${path} over /library/a`;
    expect(
      go(
        "/library",
        "/library/a",
        over("/notes/n"),
        over("/subjects/s"),
        "/library/b",
        over("/subjects/s"),
        "/library/a",
      ),
    ).toEqual(["/library", "/library/a"]);
  });

  it("leads back to an item from a page that was opened in its window", () => {
    expect(go("/notes", "/notes/n over /notes", "/library/a")).toEqual(["/notes", "/notes/n", "/library/a"]);
  });

  it("stays short and names every kind of page", () => {
    const long = walk(...Array.from({ length: 100 }, (_, at) => `/notes/${at}`));
    expect(long).toHaveLength(40);
    expect(placeName("/library/abc")).toBe("your library entry");
    expect(placeName("/nowhere")).toBeNull();
  });
});
