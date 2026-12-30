import type { Keyword } from "../keywords";
import { random, type Random } from "../random";
import type { Tuning } from "../tuning";
import type { Creature } from "./creature";
import { BODIES, CREATURES, HEADS, keyOf, type Look, NATURAL, UNREAL } from "./creatures";
import {
  ALSO,
  type Idea,
  IDEA_WORDS,
  IDEAS,
  ITEM_WORDS,
  type ItemKey,
  type Pattern,
  PATTERN_WORDS,
  PATTERNS,
  PLACE_WORDS,
  type PlaceKey,
} from "./words";

/** The entries that an essay's words point to, strongest first. */
function strongest<Key extends string>(words: readonly Keyword[], list: ReadonlyMap<string, Key>): Key[] {
  const totals = new Map<Key, number>();
  for (const { word, weight } of words) {
    const key = list.get(word);
    if (key) totals.set(key, (totals.get(key) ?? 0) + weight);
  }
  return [...totals].sort((one, other) => other[1] - one[1]).map(([key]) => key);
}

/** Animals an essay can name. The plainest one wins, so "bear" finds the bear and not the polar bear. */
const NAMED: ReadonlyMap<string, Creature> = new Map([
  ...[...ALSO].map(([word, name]) => [word, NATURAL.find((animal) => animal.name === name)!] as const),
  ...NATURAL.filter(({ name }) => !name.includes(" ")).map(
    (animal) => [animal.name.toLowerCase(), animal] as const,
  ),
]);

/** An animal that is not among this many leading keywords is only passing through. */
const LEADING = 12;
/** The animal an essay is about. "Could not bear it" is a verb, and says nothing about bears. */
const animalIn = (words: readonly Keyword[]) =>
  words
    .slice(0, LEADING)
    .map(({ word, kind }) => (kind === "noun" ? NAMED.get(word) : undefined))
    .find(Boolean);
const lastWord = ({ name }: Creature) => name.toLowerCase().split(" ").at(-1);
/** Whether one creature is a version of an animal, as "Winged bison" is of the bison and "Toolbox" is not of the ox. */
const isVersion = (creature: Creature, animal: Creature) => lastWord(creature) === lastWord(animal);

const isHinted = ({ hints }: Creature, words: readonly Keyword[]) =>
  words.reduce((total, { word, weight }) => (hints.includes(word) ? total + weight : total), 0);
/** Those an essay's words point to come first, strongest first. The rest follow in an order of their own. */
function ordered(choose: Random, from: readonly Creature[], words: readonly Keyword[]): Creature[] {
  return from
    .map((creature) => ({ creature, points: isHinted(creature, words), at: choose.next() }))
    .sort((one, other) => other.points - one.points || one.at - other.at)
    .map(({ creature }) => creature);
}

const distance = (one: Creature, other: Creature) =>
  [1, 3, 5].reduce(
    (total, at) =>
      total +
      Math.abs(
        parseInt(one.colors[0]!.slice(at, at + 2), 16) - parseInt(other.colors[0]!.slice(at, at + 2), 16),
      ),
    0,
  );
/** Two animals this close in color look like one, so a mix avoids them when it can. */
const DISTINCT = 90;
/** A head that shows up on this body: another kind of animal in another color. */
function headFor(choose: Random, body: Creature, idea: Idea): Creature {
  const others = HEADS.filter((head) => head.idea === idea && head !== body);
  const kinds = others.filter((head) => head.draw.kit !== body.draw.kit);
  const plain = kinds.length ? kinds : others;
  const clear = plain.filter((head) => distance(head, body) >= DISTINCT);
  return choose.pick(clear.length ? clear : plain);
}

/** How often a creature is one that could not exist. About a third at the middle, and always near the top. */
export const oddity = (fantasy: number) => Math.min(1, (fantasy / 90) ** 2);

/** How often an original that the essay's words point to is chosen over a mix, so like essays still differ. */
const POINTED = 0.6;

export interface Choice {
  look: Look;
  /** The essay names this animal, so having seen one lately is no reason to choose another. */
  isNamed: boolean;
}

/**
 * Turn an essay's keywords into a creature. The first attempt fits them best. Later ones keep the idea and change the
 * animal, for when the first is too much like another discovery.
 */
export function chooseLook(seed: string, attempt: number, words: readonly Keyword[], tuning: Tuning): Choice {
  const once = random(seed, "look");
  const choose = random(seed, `look/${attempt}`);
  // At the usual setting everything follows the essay. Below it, chance takes over a little at a time.
  const follows = () => once.next() < tuning.source / 85;
  const ideas = strongest(words, IDEA_WORDS);
  const [isFaithful, anyIdea] = [follows(), once.pick(IDEAS)];
  const main = (isFaithful && ideas[0]) || anyIdea;
  const second = ideas.find((idea) => idea !== main) ?? null;
  const named = isFaithful ? animalIn(words) : undefined;
  const isOdd = once.next() < oddity(tuning.fantasy);

  let body: Creature;
  let head: Creature | null = null;
  if (!isOdd) {
    const near = ordered(
      random(seed, "animals"),
      NATURAL.filter(({ idea }) => idea === main),
      words,
    );
    body = named ?? near[attempt % near.length]!;
  } else {
    const kin = named && UNREAL.filter((creature) => isVersion(creature, named));
    const near = ordered(
      random(seed, "originals"),
      kin?.length ? kin : UNREAL.filter(({ idea }) => idea === main),
      words,
    );
    const pointed = near.filter((creature) => isHinted(creature, words) > 0);
    const bodies = BODIES.filter(({ idea }) => idea === main);
    if (kin?.length) body = near[attempt % near.length]!;
    else if (named) body = named;
    else if (attempt < pointed.length && choose.chance(POINTED)) body = pointed[attempt]!;
    else body = choose.chance(0.5) ? choose.pick(bodies) : choose.pick(near);
    if (BODIES.includes(body)) head = headFor(choose, body, second ?? main);
  }

  const items = strongest(words, ITEM_WORDS);
  const [patterned] = strongest(words, PATTERN_WORDS);
  const pattern: Pattern | null = patterned ?? (second ? choose.pick(PATTERNS) : null);
  const [item, beside]: (ItemKey | undefined)[] = items;
  const [place]: (PlaceKey | undefined)[] = strongest(words, PLACE_WORDS);
  return {
    look: {
      v: 1,
      body: keyOf(body),
      head: head && keyOf(head),
      item: item ?? null,
      beside: beside ?? null,
      place: place ?? null,
      pattern,
      ideas: second ? [main, second] : [main],
      color: tuning.color,
    },
    isNamed: named !== undefined,
  };
}

/** Why a creature looks as it does: each part, with the keywords that led to it. Parts left to chance are absent. */
export function reasonsFor(look: Look, words: readonly string[]): Partial<Record<Part, string[]>> {
  const [main, second] = look.ideas;
  const listed = <Key extends string>(list: ReadonlyMap<string, Key>, key: Key | null | undefined) =>
    key ? words.filter((word) => list.get(word) === key) : [];
  const body = CREATURES.get(look.body)!;
  const pointing = words.filter(
    (word) => body.hints.includes(word) || (NAMED.has(word) && isVersion(body, NAMED.get(word)!)),
  );
  const reasons: Record<Part, string[]> = {
    creature: [...new Set([...pointing, ...listed(IDEA_WORDS, main)])],
    head: look.head ? listed(IDEA_WORDS, second) : [],
    item: listed(ITEM_WORDS, look.item),
    beside: listed(ITEM_WORDS, look.beside),
    place: listed(PLACE_WORDS, look.place),
    pattern: listed(PATTERN_WORDS, look.pattern),
  };
  return Object.fromEntries(Object.entries(reasons).filter(([, found]) => found.length));
}
export type Part = "creature" | "head" | "item" | "beside" | "place" | "pattern";
