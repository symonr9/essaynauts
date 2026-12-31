import { FAUNA_PLANS, type Outline } from "@/features/worlds/shared/fauna";
import { evolved, outlineChange as change } from "@/features/worlds/shared/evolution";
import { CREATURE_KEYS, LAST_INK } from "@/features/worlds/shared/menagerie/creatures";
import { FORM_PATHS } from "@/features/worlds/shared/menagerie/forms";
import { INK, type Raster } from "@/features/worlds/shared/raster";
import {
  drawSpecimen,
  type FaunaRecipe,
  makeFauna,
  pictureOf,
  signatureOf,
  specimenColors,
  specimenRecipe,
} from "@/features/worlds/shared/specimens";

const HOME = { motif: "tide", influence: null, settled: true, plants: [] } as const;
const outline = (plan: Outline["plan"]): Outline => ({
  v: 1,
  plan,
  wide: 7,
  tall: 7,
  legs: 4,
  reach: 5,
  tail: "fan",
  crest: "ears",
  lift: 0,
});
const older = (plan: Outline["plan"]) => makeFauna(`older ${plan}`, 0, HOME, outline(plan));
const keyword = (body: string): FaunaRecipe => ({
  ...makeFauna(`body ${body}`, 0, HOME, outline("walker")),
  look: {
    v: 1,
    body,
    head: null,
    item: null,
    beside: null,
    place: null,
    pattern: null,
    ideas: ["memory"],
    color: 50,
  },
});
const EVERY = [
  ...CREATURE_KEYS.map((key) => [key, keyword(key)] as const),
  ...FAUNA_PLANS.map((plan) => [`older ${plan}`, older(plan)] as const),
];

const filled = ({ data }: Raster) => data.reduce((sum, ink) => sum + (ink ? 1 : 0), 0);
const eyes = ({ data }: Raster) => data.filter((ink) => ink === INK.glint).length;

describe("LIFE-07 evolved forms", () => {
  it.each(EVERY)("changes the outline of %s twice and cuts nothing off", (name, first) => {
    const start = FORM_PATHS.indexOf(FORM_PATHS[name.length % FORM_PATHS.length]!);
    for (const step of [0, 3, 5]) {
      const [one, two] = [FORM_PATHS[(start + step) % 8]!, FORM_PATHS[(start + step + 3) % 8]!];
      const second = evolved(first, first, one, name).recipe;
      const third = evolved(second, first, two, name).recipe;
      const pictures = [first, second, third].map((recipe) => drawSpecimen(recipe));
      expect(change(pictures[0]!, pictures[1]!)).toBeGreaterThan(0.25);
      expect(change(pictures[1]!, pictures[2]!)).toBeGreaterThan(0.12);
      expect(filled(pictures[2]!)).toBeGreaterThan(filled(pictures[0]!) * 1.3);
      for (const [index, recipe] of [second, third].entries()) {
        const raster = pictures[index + 1]!;
        const { data, width, height } = raster;
        const edge = [...data.subarray(0, width)].some(Boolean);
        const side = Array.from(
          { length: height },
          (_, y) => data[y * width]! + data[y * width + width - 1]!,
        );
        expect([name, recipe.grown!.paths, edge || side.some(Boolean)]).toEqual([
          name,
          recipe.grown!.paths,
          false,
        ]);
        // Its own colors come first, and every ink has a color.
        const colors = specimenColors(recipe);
        expect(colors.slice(0, 11)).toEqual(specimenColors(first).slice(0, 11));
        expect(Math.max(...data)).toBeLessThanOrEqual(colors.length);
        expect(eyes(raster)).toBeGreaterThanOrEqual(Math.min(1, eyes(pictures[0]!)));
        expect(specimenRecipe.safeParse(recipe).success).toBe(true);
      }
    }
  });

  it("moves for its second pose and stays the same between visits", () => {
    const first = keyword("cat");
    const { recipe } = evolved(first, first, "bloom", "seed");
    expect(evolved(first, first, "bloom", "seed").recipe).toEqual(recipe);
    expect(drawSpecimen(recipe)).toEqual(drawSpecimen(pictureOf(recipe) as typeof recipe));
    expect(drawSpecimen(recipe, 1).data).not.toEqual(drawSpecimen(recipe).data);
  });

  it("takes a new name and keeps its rarity, habits and neighbors", () => {
    const first = keyword("cat");
    const second = evolved(first, first, "wind", "seed").recipe;
    const third = evolved(second, first, "star", "seed").recipe;
    expect(second.name).toMatch(new RegExp(` ${first.name}$`));
    expect(third.name.split(" ")[0]).toBe(first.name.split(" ")[0]);
    for (const { tier, offers, needs, habit, quirk, diet, size } of [second, third])
      expect({ tier, offers, needs, habit, quirk, diet, size }).toEqual({
        tier: first.tier,
        offers: first.offers,
        needs: first.needs,
        habit: first.habit,
        quirk: first.quirk,
        diet: first.diet,
        size: first.size,
      });
    expect(new Set([first, second, third].map(signatureOf)).size).toBe(3);
    // A name that is taken leaves others to try.
    const names = Array.from(
      { length: 12 },
      (_, attempt) => evolved(first, first, "wind", "seed", attempt).recipe.name,
    );
    expect(new Set(names).size).toBeGreaterThan(5);
  });

  it("leaves the inks of creatures that have not evolved alone", () => {
    expect(specimenColors(keyword("cat")).length).toBeGreaterThanOrEqual(LAST_INK);
  });
});
