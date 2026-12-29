import { FAUNA_PLANS, outlineOf } from "@/features/worlds/shared/fauna";
import { FLORA_PLANS, hasFlowers, hasLeaves, hasSeeds } from "@/features/worlds/shared/flora";
import { MOTIF_KEYS } from "@/features/worlds/shared/motifs";
import { naturalHistoryOf } from "@/features/worlds/shared/natural-history";
import { encounter, FAUNA_QUIRKS, FLORA_QUIRKS, reworded } from "@/features/worlds/shared/specimen-words";
import {
  makeFauna,
  makeFlora,
  OFFERS,
  signatureOf,
  type SpecimenRecipe,
  specimenRecipe,
} from "@/features/worlds/shared/specimens";

const homeOf = (at: number) => ({
  motif: MOTIF_KEYS[at % MOTIF_KEYS.length]!,
  influence: null,
  settled: at % 5 > 0,
  plants: [],
});
/** Every discovery in a large, repeatable sample. */
const sample = (count: number): SpecimenRecipe[] =>
  Array.from({ length: count }, (_, at) => {
    const seed = `field guide ${at}`;
    return [makeFauna(seed, 0, homeOf(at), outlineOf(seed)), makeFlora(seed, 0, homeOf(at))];
  }).flat();
const sentences = (recipe: SpecimenRecipe) =>
  [recipe.shape, recipe.habitat, recipe.habit, recipe.quirk, recipe.power].filter((line) => line !== null);
const traits = (recipe: SpecimenRecipe) =>
  recipe.kind === "flora"
    ? [recipe.light, recipe.moisture]
    : [recipe.movement, recipe.temperament, recipe.diet];

describe("BW-32 words for Flora and Fauna", () => {
  const all = sample(3000);

  it("writes whole sentences and short traits, with every blank filled in", () => {
    const plans = new Set<string>();
    for (const recipe of all) {
      plans.add(`${recipe.kind} ${recipe.kind === "flora" ? recipe.growth.plan : recipe.outline.plan}`);
      const history = Object.values(naturalHistoryOf(recipe));
      for (const line of sentences(recipe)) expect(line).toMatch(/^[A-Z][^{}]*[^{} ]\.$/);
      for (const line of [...traits(recipe), ...history]) expect(line).toMatch(/^[A-Z0-9][^{}]*[^{}. ]$/);
      const lines = [...sentences(recipe), ...traits(recipe)];
      expect(new Set(lines).size).toBe(lines.length);
      expect(lines.join(" ")).not.toMatch(/\ba [aeiou]|\ban [^aeiouh]|\bthe (a|an|the)\b|'/i);
    }
    expect(plans.size).toBe(FAUNA_PLANS.length + FLORA_PLANS.length);
  });

  it("only gives a plant words about parts it is drawn with", () => {
    for (const recipe of all) {
      if (recipe.kind !== "flora") continue;
      const text = [recipe.habit, recipe.quirk].join(" ");
      const { growth } = recipe;
      if (!hasLeaves(growth)) expect(text).not.toMatch(/\bleaf|\bleaves/);
      if (!hasFlowers(growth)) expect(text).not.toMatch(/flower/i);
      if (!hasSeeds(growth)) expect(text).not.toMatch(/seed/i);
      const history = naturalHistoryOf(recipe);
      expect(history.Flowers === "None").toBe(!hasFlowers(growth));
      if (["caps", "crystal", "raft", "kelp"].includes(growth.plan))
        expect(history.Roots).not.toMatch(/taproot/);
      if (!hasSeeds(growth)) expect(history["Spreads by"]).not.toMatch(/seed/i);
      if (growth.plan === "raft" || growth.plan === "kelp") expect(recipe.moisture).toMatch(/water$/);
    }
  });

  it("does not contradict itself about sound, scent or time of day", () => {
    for (const recipe of all) {
      const history = naturalHistoryOf(recipe);
      if (/\bhums?\b|chimes|ticking/.test(recipe.quirk)) expect(history).not.toHaveProperty("Voice");
      if (/smells/.test(recipe.quirk)) expect(history).not.toHaveProperty("Scent");
      if (/night|all day|morning|evening/.test(recipe.quirk)) expect(history).not.toHaveProperty("Active");
    }
  });

  it("keeps the words of a new discovery exactly as they were drawn", () => {
    for (const recipe of all) expect(reworded(recipe)).toEqual(recipe);
  });

  it("gives an older discovery new words and changes nothing else", () => {
    const old = {
      habit: "It polishes a wet shell.",
      quirk: "It files its fallen hairs by length.",
      power: "Old.",
    };
    for (const recipe of all.slice(0, 1000)) {
      const saved = {
        ...recipe,
        ...old,
        power: recipe.power && old.power,
        shape: "An old shape.",
        habitat: /between worlds|any world|any planet/.test(recipe.habitat)
          ? "Belongs to no world. It drifts where the maps run out."
          : "Found close to the tall sea arch. Home is a shore that the tide keeps redrawing.",
        ...(recipe.kind === "flora"
          ? { light: "Full sun, and some praise.", moisture: "Damp roots, dry leaves." }
          : { movement: "Rests on warm air.", temperament: "Punctual.", diet: "Feeds on echoes." }),
      } as SpecimenRecipe;
      const shown = reworded(saved);
      expect(specimenRecipe.safeParse(shown).error).toBeUndefined();
      expect(reworded(structuredClone(saved))).toEqual(shown);
      // Words in use are kept, so showing it again settles nothing new.
      expect(reworded(shown)).toEqual(shown);
      const words = [...sentences(shown), ...traits(shown)];
      const before = new Set([...sentences(saved), ...traits(saved)]);
      expect(words.filter((line) => before.has(line))).toEqual([]);
      expect(/between worlds|any world|any planet/.test(shown.habitat)).toBe(
        /between worlds|any world|any planet/.test(recipe.habitat),
      );
      const bare = ({
        name,
        tier,
        theme,
        motif,
        colors,
        size,
        offers,
        needs,
        adaptation,
        wonder,
      }: SpecimenRecipe) => ({
        name,
        tier,
        theme,
        motif,
        colors,
        size,
        offers,
        needs,
        adaptation,
        wonder,
      });
      expect(bare(shown)).toEqual(bare(saved));
      expect(shown.kind === "flora" ? shown.growth : shown.outline).toEqual(
        saved.kind === "flora" ? saved.growth : saved.outline,
      );
      expect(shown.power === null).toBe(recipe.power === null);
    }
  });

  it("keeps the general quirks in the places that tell species apart", () => {
    expect([FAUNA_QUIRKS.length, FLORA_QUIRKS.length]).toEqual([18, 16]);
    for (const recipe of all.slice(0, 1000)) expect(signatureOf(recipe)).not.toMatch(/:-1$/);
  });

  it("gives an older species the new line for the quirk it was told apart by", () => {
    const old = "It files its fallen hairs by length.";
    for (const recipe of all.slice(0, 1000))
      expect(reworded({ ...recipe, quirk: old }, signatureOf(recipe)).quirk).toBe(recipe.quirk);
  });

  it("tells one meeting as a full sentence for every gift", () => {
    for (const offers of OFFERS)
      for (const kind of ["flora", "fauna"] as const) {
        const text = encounter({ name: "Tide Fan", kind, offers }, { name: "Salt Wren" });
        expect(text).toMatch(/^[A-Z][^{}]*\.$/);
        expect(text).toContain("he Tide Fan");
        expect(text).toContain("he Salt Wren");
      }
  });
});
