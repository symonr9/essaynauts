import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Candidate } from "@/features/worlds/shared/keywords";

/** `scripts/words.mjs` makes this beside the thesaurus. */
const keywordFile = () =>
  path.resolve(/* turbopackIgnore: true */ process.env.ESSAYNAUTS_KEYWORDS ?? "words/keywords.txt");

/** Words too plain to say anything about an essay, and words about the work itself, which most essays share. */
const PLAIN = new Set(
  (
    "a an the i he she it we they you me him her us them my his its our their your this that these those and or but if " +
    "so as at by for from in into of on to with without not no nor never ever than then when while where who what which " +
    "how why be am is are was were been being have has had having do does did done doing can could will would may might must shall " +
    "should there here one two three four five six seven eight nine ten first last more most much many some any every " +
    "each all both few own same other another such only just even still again also very too up down out over under off " +
    "about after before between through because until like thing way lot get got make made go went gone come came say " +
    "said take took give gave let put see saw seen know knew known think thought want time day year people man men woman women nobody somebody " +
    "everyone someone twenty thirty forty fifty sixty hundred thousand really quite maybe perhaps yes often always almost already " +
    "around away back enough else instead once twice yet since though although whether within toward towards against " +
    "upon itself himself herself themselves myself yourself ourselves something anything everything nothing anyone kind sort bit being keep " +
    "kept mean seem little big old new good bad long short great young small next sure right left able half rather " +
    "whole part place show turn use used find ask found call tell name become became feel felt look bring brought " +
    "need try start begin began end happen point case fact example number side line hand head reason sense " +
    "well far near now today tomorrow yesterday ago later soon however therefore thus might " +
    "book novel author story chapter character narrator scene essay reader writer movie film show series episode game podcast"
  ).split(" "),
);
/** Common words whose plain form no ending gives away. */
const IRREGULAR = new Map(
  (
    "mice mouse teeth tooth feet foot geese goose lives life wives wife leaves leaf wolves wolf knives knife halves half " +
    "thieves thief selves self shelves shelf loaves loaf calves calf oxen ox children child " +
    "broke break broken break built build bought buy caught catch chose choose chosen choose drew draw drawn draw drank drink " +
    "drunk drink drove drive driven drive ate eat eaten eat fell fall fallen fall fought fight flew fly flown fly forgot forget " +
    "forgotten forget forgave forgive forgiven forgive froze freeze frozen freeze grew grow grown grow hid hide hidden hide " +
    "held hold heard hear laid lay led lead left leave lent lend lost lose lied lie met meet paid pay ran run rode ride ridden ride " +
    "rose rise risen rise sang sing sung sing sank sink sat sit sold sell sent send shook shake shaken shake shone shine shot shoot " +
    "slept sleep spoke speak spoken speak spent spend stood stand stole steal stolen steal struck strike swam swim swept sweep " +
    "taught teach tore tear torn tear threw throw thrown throw understood understand woke wake wore wear worn wear " +
    "wept weep won win wove weave woven weave wrote write written write dealt deal dug dig fed feed fled flee " +
    "hung hang burnt burn learnt learn dreamt dream dying die lying lie tying tie"
  )
    .split(" ")
    .flatMap((word, at, all) => (at % 2 ? [] : [[word, all[at + 1]!] as const])),
);
/** The plain forms a word could come from, likeliest first. */
function formsOf(word: string): string[] {
  const irregular = IRREGULAR.get(word);
  if (irregular) return [irregular];
  // A plural is likelier than a word that only ends in s.
  const forms = /[^s]s$/.test(word) ? [word.slice(0, -1), word] : [word];
  const cut = (ending: RegExp, ...instead: string[]) => {
    if (ending.test(word)) forms.push(...instead.map((end) => word.replace(ending, end)));
  };
  cut(/ies$/, "y");
  cut(/es$/, "", "e");
  cut(/ied$/, "y");
  cut(/ed$/, "", "e");
  cut(/ing$/, "", "e");
  cut(/(.)\1(ed|ing)$/, "$1");
  return forms.filter((form) => form.length > 1);
}

/** How often WordNet's sample used a word as each part of speech, or null where it cannot be one. */
interface Entry {
  noun: number | null;
  verb: number | null;
}
/** Read only the lines an essay needs. The file is opened once for each unlock and nothing stays in memory. */
function entriesFor(wanted: ReadonlySet<string>): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  for (const line of fs.readFileSync(keywordFile(), "latin1").split("\n")) {
    const end = line.indexOf("\t");
    const word = line.slice(0, end);
    if (!wanted.has(word)) continue;
    const [noun, verb] = line.slice(end + 1).split("\t");
    entries.set(word, {
      noun: noun ? Number(noun) : null,
      verb: verb ? Number(verb) : null,
    });
  }
  return entries;
}

const countWords = (text: string) => {
  const counts = new Map<string, number>();
  // An ending such as 's belongs to the word before it.
  for (const word of text
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .match(/\p{L}+/gu) ?? [])
    if (/^[a-z]{3,40}$/.test(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
};

/**
 * Words that look like names: ones with a capital inside a sentence, and never without one. A word that only ever starts
 * sentences could be either, and counts as a name when English does not know it as a common word.
 */
export function namesIn(text: string): (word: string, common: number) => boolean {
  const inside = new Set<string>();
  const plain = new Set<string>();
  const plainText = text.replace(/[’']s\b/g, "");
  let end = 0;
  // Matching the text before a word as well would start again at each character of a long table of numbers.
  for (const { 0: word, index } of plainText.matchAll(/\p{L}+/gu)) {
    const before = plainText.slice(end, index);
    end = index + word.length;
    const key = word.toLowerCase();
    if (/^\p{Ll}/u.test(word)) plain.add(key);
    // Only the start of the text, a line or a sentence gives any word a capital.
    else if (before && !/[.!?…\n\r]/.test(before)) inside.add(key);
  }
  return (word, common) => !plain.has(word) && (inside.has(word) || common < 2);
}

/**
 * The nouns and verbs in a title and the writer's own paragraphs, in their plain forms. Everything happens on this device.
 * Without the word file there are none, and a creature is designed from its themes alone.
 */
export function readCandidates(title: string, own: string): Candidate[] {
  const [inTitle, inBody] = [countWords(title), countWords(own)];
  const written = new Set([...inTitle.keys(), ...inBody.keys()].filter((word) => !PLAIN.has(word)));
  if (!written.size) return [];
  let entries: Map<string, Entry>;
  try {
    entries = entriesFor(new Set([...written].flatMap(formsOf)));
  } catch {
    return [];
  }
  const isName = namesIn(own);
  const found = new Map<string, Candidate>();
  for (const word of written) {
    const forms = formsOf(word);
    // "Hoping" could come from "hop" or "hope". The commoner one is the better guess.
    const plain = (part: "noun" | "verb") => {
      const known = forms.filter((form) => entries.get(form)?.[part] != null);
      return known.includes(word) || /[^s]s$/.test(word)
        ? known[0]
        : known.sort((one, other) => entries.get(other)![part]! - entries.get(one)![part]!)[0];
    };
    const [noun, verb] = [plain("noun"), plain("verb")];
    const common = (form: string | undefined, part: "noun" | "verb") =>
      form ? entries.get(form)![part]! : -1;
    const kind = common(noun, "noun") >= common(verb, "verb") ? "noun" : "verb";
    const base = kind === "noun" ? noun : verb;
    if (!base || PLAIN.has(base) || !/^[a-z]{3,40}$/.test(base)) continue;
    const known = found.get(base) ?? {
      word: base,
      kind,
      title: 0,
      body: 0,
      common: Math.max(common(noun, "noun"), common(verb, "verb")),
    };
    // One plain use of any of its forms is enough to call it a word. The title is sent whole, so its words are no secret.
    known.isName = (known.isName ?? true) && !inTitle.has(word) && isName(word, known.common);
    known.title += inTitle.get(word) ?? 0;
    known.body += inBody.get(word) ?? 0;
    found.set(base, known);
  }
  return [...found.values()];
}
