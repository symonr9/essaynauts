/** One paragraph of writing and where it starts in the document. */
export interface TextBlock {
  text: string;
  start: number;
}

export interface Repeated {
  word: string;
  /** "double" is the same word twice in a row, such as "the the". */
  kind: "double" | "close";
  /** Places in the document, in reading order. */
  places: { start: number; end: number }[];
}

/** Two uses this many words apart or closer are worth a look. */
const NEAR = 40;

// Small words carry grammar, so repeating them is normal.
const SMALL = new Set(
  (
    "a about after again all also am an and any are as at be because been before being but by can could did do " +
    "does down each even ever every few for from get got had has have he her here hers him his how i if in into " +
    "is it its just like made make may me might more most much must my never no nor not now of off on once one " +
    "only or other our ours out over own said same say says she should so some still such than that the their " +
    "theirs them then there these they this those though through to too two under until up upon us very was we " +
    "were what when where which while who whom whose why will with without would yes yet you your yours " +
    "don't didn't isn't wasn't can't couldn't wouldn't won't it's i'm that's he's she's they're we're you're"
  ).split(" "),
);

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

/**
 * Words that come back soon after they were used. Capital letters and curly apostrophes make no difference. Different
 * forms, such as "wait" and "waited", count as different words.
 */
export function findRepeated(blocks: TextBlock[]): Repeated[] {
  const found = new Map<string, Repeated>();
  const add = (kind: Repeated["kind"], word: string, ...places: Repeated["places"]) => {
    const key = `${kind}:${word}`;
    const item = found.get(key) ?? { word, kind, places: [] };
    for (const place of places) {
      if (item.places.at(-1)?.start !== place.start) item.places.push(place);
    }
    found.set(key, item);
  };
  for (const { text, start } of blocks) {
    const last = new Map<string, { count: number; start: number; end: number }>();
    let count = 0;
    let before = null as { word: string; start: number; end: number } | null;
    for (const { segment, index, isWordLike } of segmenter.segment(text)) {
      if (!isWordLike) {
        // "No, no" and "end. End" are choices. Only a plain space makes a slip.
        if (segment.trim()) before = null;
        continue;
      }
      const word = segment.normalize("NFC").replaceAll("’", "'").toLowerCase();
      const here = { start: start + index, end: start + index + segment.length };
      count++;
      if (before?.word === word && /\p{L}/u.test(word)) add("double", word, before, here);
      before = { word, ...here };
      if (word.length < 3 || SMALL.has(word) || !/\p{L}/u.test(word)) continue;
      const earlier = last.get(word);
      if (earlier && count - earlier.count <= NEAR) add("close", word, earlier, here);
      last.set(word, { count, ...here });
    }
  }
  const result = [...found.values()].map((item) => ({
    ...item,
    places: item.places.map(({ start, end }) => ({ start, end })),
  }));
  // Slips first, then the words that come back most.
  return result.sort(
    (a, b) =>
      Number(b.kind === "double") - Number(a.kind === "double") ||
      b.places.length - a.places.length ||
      a.places[0]!.start - b.places[0]!.start,
  );
}
