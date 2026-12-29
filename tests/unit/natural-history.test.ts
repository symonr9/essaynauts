import { lengthText, naturalHistoryOf, weightText } from "@/features/worlds/shared/natural-history";
import { outlineOf } from "@/features/worlds/shared/fauna";
import { makeFauna, makeFlora } from "@/features/worlds/shared/specimens";

const home = { motif: "tide" as const, influence: null, settled: true, plants: [] };
const SIZES = ["tiny", "small", "medium", "large", "vast"] as const;
/** Centimetres, kept apart from the size names so the test does not repeat the code. */
const centimetres = (text: string) => {
  const [, amount, unit] = /^([\d.]+) (cm|m)$/.exec(text) ?? [];
  return Number(amount) * (unit === "m" ? 100 : 1);
};

describe("BW-31 natural history of a discovery", () => {
  it("writes lengths and weights a reader can picture", () => {
    expect([lengthText(4), lengthText(150), lengthText(2400)]).toEqual(["4 cm", "1.5 m", "24 m"]);
    expect([weightText(12), weightText(4500), weightText(80_000), weightText(3_200_000)]).toEqual([
      "12 g",
      "4.5 kg",
      "80 kg",
      "3.2 tonnes",
    ]);
  });

  it("is the same every time and grows with the size class", () => {
    const tallest: Record<string, number> = {};
    for (let at = 0; at < 300; at++) {
      const seed = `history ${at}`;
      for (const recipe of [makeFauna(seed, 0, home, outlineOf(seed)), makeFlora(seed, 0, home)]) {
        const history = naturalHistoryOf(recipe);
        expect(naturalHistoryOf(structuredClone(recipe))).toEqual(history);
        expect(Object.values(history).every((value) => value.length > 0)).toBe(true);
        const measure = history.Height ?? history.Length ?? history.Wingspan ?? history.Width!;
        const size = centimetres(measure);
        expect(size).toBeGreaterThan(0);
        const index = SIZES.indexOf(recipe.size);
        // Each class ends below where the next one starts.
        if (index < SIZES.length - 1) expect(size).toBeLessThan([7, 36, 111, 401][index]!);
        tallest[recipe.size] = Math.max(tallest[recipe.size] ?? 0, size);
      }
    }
    expect(Object.keys(tallest).length).toBeGreaterThan(2);
  });

  it("gives Fauna and Flora their own measures and habits", () => {
    const fauna = naturalHistoryOf(makeFauna("kinds", 0, home, outlineOf("kinds")));
    const flora = naturalHistoryOf(makeFlora("kinds", 0, home));
    expect(Object.keys(fauna)).toEqual(expect.arrayContaining(["Weight", "Lifespan", "Active", "Voice"]));
    expect(Object.keys(flora)).toEqual([
      "Height",
      "Spread",
      "Lifespan",
      "Flowers",
      "Scent",
      "Visitors",
      "Spreads by",
      "Roots",
    ]);
  });
});
