import { follow, placeName } from "@/ui/trail";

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

  it("stays short and names every kind of page", () => {
    const long = walk(...Array.from({ length: 100 }, (_, at) => `/notes/${at}`));
    expect(long).toHaveLength(40);
    expect(placeName("/library/abc")).toBe("the book");
    expect(placeName("/nowhere")).toBeNull();
  });
});
