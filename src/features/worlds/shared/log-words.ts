import type { Mark } from "./marks";
import type { FormPath } from "./menagerie/forms";
import type { MotifKey } from "./motifs";
import { type Random } from "./random";
import { fill, TEMPERS } from "./specimen-words";

/*
 * Every built-in line of a planet's log. {a} and {b} are finds and {work} is a work, all named when the log is read.
 * {landmark}, {where} and {thing} come from the place the planet takes after. Anyone can be a steam train or a moss, so
 * no line names a paw, a wing or a leaf that might not be there.
 */

/** What an event is about. The log has an icon for each. */
export const EVENT_KINDS = [
  "found",
  "sky",
  "mark",
  "day",
  "meeting",
  "squabble",
  "work",
  "arrival",
  "friends",
  "changing",
  "evolved",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const FOUND = ["You found this planet."];

/** Weather and sky, by the change each can set off. */
export const SKY: Readonly<Record<FormPath, readonly string[]>> = {
  bloom: [
    "Something green came up overnight in a place that was bare yesterday.",
    "Pollen drifted across the whole planet, and everything turned slightly yellow.",
    "Moss crept a little farther up {landmark}.",
    "A patch of tiny flowers opened before sunrise and closed again by noon.",
    "Seeds blew in from somewhere else. It isn’t clear where somewhere else is.",
    "It rained softly all morning, and the ground smelled wonderful.",
    "Mushrooms appeared in a perfect circle. Nobody has stepped inside it.",
    "New shoots came up around {landmark}.",
  ],
  ember: [
    "A thunderstorm rolled over and lit up {landmark} eleven times.",
    "The ground was warm all day, and steam rose from the puddles.",
    "Lightning struck the same spot twice. The spot is getting nervous.",
    "A dry wind blew sparks past {landmark}.",
    "The sunset was so red that the puddles looked like tomato soup.",
    "Something rumbled deep underground, then thought better of it.",
    "Hot springs bubbled up {where}. They smell a bit like eggs.",
    "A storm arrived without warning and left without apologizing.",
  ],
  star: [
    "A comet passed close enough to cast a shadow.",
    "Shooting stars fell all night. Somebody should have been counting.",
    "Two moons lined up behind {landmark} and stayed that way for an hour.",
    "The night was so clear that even the puddles were full of stars.",
    "A small meteor burned up overhead with a noise like tearing paper.",
    "A new star showed up. It’s either very far away or very small.",
    "A comet took the long way around the planet. It seems to like the view.",
    "Stardust settled on everything, and it’s going to be hard to sweep up.",
  ],
  tide: [
    "The tide came in farther than usual and left a {thing} behind.",
    "Fog rolled in from the water and didn’t leave until dinnertime.",
    "The rain came down sideways for most of the afternoon.",
    "The tide went out and forgot to come back until evening.",
    "A flood tide reached the foot of {landmark} and stopped there politely.",
    "It poured all night. By morning there were six new puddles.",
    "Waves could be heard from everywhere on the planet at once.",
    "The low clouds finally gave up and rained.",
  ],
  wind: [
    "A strong wind rearranged the clouds, then rearranged them back.",
    "The wind whistled around {landmark}. It’s getting better at the tune.",
    "A whirlwind carried a {thing} all the way around the planet and set it down where it started.",
    "The wind changed direction four times before lunch.",
    "Clouds went by in a long line, like they were late for something.",
    "The air was so still that you could hear the grass grow. Then it wasn’t.",
    "A warm wind blew in and stayed for the day.",
    "A gust knocked something off {landmark}. It wasn’t anything important.",
  ],
  frost: [
    "The first snow fell and melted before it could show off.",
    "Frost drew patterns on every flat surface.",
    "It hailed for four minutes, very loudly.",
    "Icicles formed along {landmark} and dripped in rhythm all afternoon.",
    "It snowed only on one side of the planet. The other side was sunny.",
    "A cold night left the puddles frozen solid by morning.",
    "Snow fell so quietly that it took a while to notice.",
    "Northern lights came out, green first and then a color without a name.",
  ],
  moon: [
    "There was an eclipse. It lasted just long enough to be eerie.",
    "The moon rose huge and orange behind {landmark}.",
    "Night fell a little early and was in no hurry to leave.",
    "The shadows were longer than they had any right to be.",
    "Moonlight was bright enough to read by.",
    "Mist gathered in the low places after dark and glowed a little.",
    "The moon took all night to cross the sky and looked tired by the end.",
    "It was darker than usual. Everything echoed.",
  ],
  hearth: [
    "The light turned golden late in the day, and everything looked better for it.",
    "The whole planet smelled like cinnamon, and nobody could say why.",
    "A rainbow ended right next to {landmark}. There was no gold, only a {thing}.",
    "The evening stayed warm long after the sun went down.",
    "Nothing much happened today, and it was very nice.",
    "The sun came out after three gray days.",
    "The clouds looked like a loaf of bread, then a bigger loaf of bread.",
    "A long, quiet sunrise made it all the way to breakfast.",
  ],
};

/** Changes to the landscape that go away again, on any planet. */
export const LAND: readonly string[] = [
  "A pebble rolled all the way down from {landmark}. It took most of the day.",
  "A stream changed its mind and went the other way around a rock.",
  "Something buried a {thing} and left no note.",
  "Overnight, a {thing} turned up {where}. Nobody has claimed it.",
  "A crack opened in the ground, looked around and closed again.",
  "Dust settled on {landmark}. More dust settled on that dust.",
  "A small hill turned out to be two smaller hills.",
  "An echo from yesterday finally came back.",
  "A stone fell off {landmark} and landed upright. It looks deliberate.",
  "Someone or something left a trail that goes in a circle.",
  "A puddle was exactly the shape of the planet for about an hour.",
  "The ground settled a little. It had been meaning to.",
];

/** What stays on a planet's face after an event. */
export const LASTING: Readonly<Record<Mark, readonly string[]>> = {
  crater: [
    "A meteor landed with a thump and left a crater. The crater is staying.",
    "A piece of a comet fell and left a round crater, still warm at the bottom.",
  ],
  lake: [
    "It rained for so long that a new lake formed. It looks like it was always there.",
    "An underground spring broke through, and by evening there was a lake.",
  ],
  ring: [
    "An old moon came apart very gently, and the planet has a ring now.",
    "Dust from a passing comet stayed behind and settled into a ring.",
  ],
  canyon: [
    "The ground shook and split, and now there’s a canyon.",
    "A river finally finished the canyon it had been working on.",
  ],
  volcano: [
    "A volcano pushed up out of the ground. It’s small, but it has ambitions.",
    "A hill started smoking. It turns out it was a volcano all along.",
  ],
};

export const ARRIVED: readonly string[] = [
  "{a} moved in and picked a spot {where}.",
  "{a} arrived and went all the way around the planet before settling down.",
  "{a} moved in. It brought one {thing} and nothing else.",
  "{a} arrived, yawned and went straight to sleep.",
  "{a} moved in near {landmark} and already acts like it’s always lived there.",
  "{a} showed up and introduced itself to everything, including the rocks.",
];
export const PLANTED: readonly string[] = [
  "{a} took root {where}.",
  "{a} was planted near {landmark}, where the light is good.",
  "{a} settled into the soil and already stands a little straighter.",
  "{a} put down roots today. It seems to like it here.",
  "{a} has a spot of its own now, and it fits perfectly.",
];

/** Two creatures who became friends. */
export const FRIENDS: readonly string[] = [
  "{a} and {b} are friends now. They stopped pretending it was a coincidence.",
  "{a} saved {b} a seat, and that settled it. They’re friends.",
  "{a} and {b} spent the whole day together without noticing. They’re friends now.",
  "{a} shared its favorite spot with {b}. It has never done that before.",
  "{a} and {b} have a joke now that nobody else gets.",
  "{a} waited for {b} this morning, and {b} was already on its way.",
  "{a} gave {b} its best {thing}. They’re friends for good.",
  "{a} and {b} watched the sun go down and agreed to do it again tomorrow.",
  "{a} and {b} sat through a whole storm together. They came out of it friends.",
  "It’s official. Where {a} is, {b} isn’t far away.",
];

/** A creature, {a}, that made friends with a plant, {b}. */
export const FRIENDS_WITH_PLANT: readonly string[] = [
  "{a} came back to sit by {b} again today. They’re friends now.",
  "{a} has stopped looking for a better spot than the one next to {b}. They’re friends.",
  "{a} told {b} good morning before anyone else. That makes them friends.",
  "{a} sat through a whole storm next to {b}. They came out of it friends.",
  "{a} brought {b} its best {thing}. They’re friends for good.",
];
export const PLANT_FRIENDS: readonly string[] = [
  "{a} and {b} have grown toward each other for days. They’re friends now.",
  "The roots of {a} and {b} are thoroughly tangled, and neither seems to mind. They’re friends.",
  "{a} and {b} share one patch of light now, and there’s enough of it. They’re friends.",
];

/** Any creature on its own. */
export const ALONE: readonly string[] = [
  "{a} napped {where} and woke up facing the other way.",
  "{a} found a {thing} and has been carrying it around since.",
  "{a} tried to reach the top of {landmark}. It got about a third of the way.",
  "{a} spent the afternoon looking for something and seemed pleased not to find it.",
  "{a} had lunch, then second lunch.",
  "{a} moved its bed two steps to the left. It’s much better there, apparently.",
  "{a} listened to the ground for a long time and then nodded.",
  "{a} sneezed, and it echoed off {landmark}.",
  "{a} went all the way around the planet and was home before dark.",
  "{a} followed its own shadow until the shadow got away.",
  "{a} dug a hole, looked into it and filled it back in.",
  "{a} lined up nine pebbles by size. It’s not happy with number six.",
  "{a} got caught in the rain and decided to enjoy it.",
  "{a} stared at the horizon until something else came up.",
  "{a} practiced making a noise it has never made before.",
  "{a} slept late. There was nothing on the schedule.",
  "{a} hid a {thing} and is already looking for it.",
  "{a} sat very still in the sun until it was warm all the way through.",
  "{a} raced a cloud and claims it won.",
  "{a} spent the evening near {landmark} and came home quieter than usual.",
  "{a} ate something new. The results are still coming in.",
  "{a} found an old trail and followed it back to its own front door.",
  "{a} tidied its corner of the planet, then sat in the middle of it.",
  "{a} watched the stars come out one at a time and got to forty.",
];
export const ALONE_PLANT: readonly string[] = [
  "{a} turned a little more toward the light.",
  "{a} grew about the width of a fingernail. It counts.",
  "{a} perked up for an hour at noon, just to see.",
  "{a} swayed a little and pretended it was the wind.",
  "{a} caught the last of the evening sun.",
  "{a} held on to a drop of dew until almost lunchtime.",
  "{a} sent a root out toward {landmark}.",
  "{a} smelled stronger than usual after the rain.",
  "{a} leaned into the wind and leaned back again.",
  "{a} is a little bigger than yesterday. It’s keeping quiet about it.",
  "{a} cast a very handsome shadow this evening.",
  "{a} let one small piece go. It landed {where}.",
  "{a} stood in a shaft of light all morning, looking pleased.",
  "{a} dried out a little, then got rained on. Perfect timing.",
  "{a} rustled for a while with no wind at all.",
  "A beetle spent the night on {a} and left refreshed.",
  "{a} pushed a pebble aside with one root. It took a week.",
  "{a} folded up early. It must have been a long day.",
  "{a} found a crack in the ground and made the most of it.",
  "{a} shook off the morning frost by ten.",
  "{a} grew one stem slightly crooked and seems fond of it.",
  "{a} glittered with dew until the sun got all of it.",
];
/** A creature on its own, by its temperament. In the order of TEMPERS. */
const BY_TEMPER: readonly (readonly string[])[] = [
  [
    "{a} hid behind {landmark} all morning, then came out to see if anyone had noticed.",
    "{a} took one look at a {thing} and hid. It came back for a second look.",
  ],
  [
    "{a} said good morning to every single thing it passed, including a rock.",
    "{a} tried to make friends with its own echo.",
  ],
  [
    "Lightning struck nearby. {a} looked up, then went back to what it was doing.",
    "{a} sat through the whole windstorm without moving an inch.",
  ],
  [
    "{a} set out for {landmark} and got as far as an interesting {thing}.",
    "{a} forgot what it was doing twice and had a lovely time.",
  ],
  [
    "{a} found a puddle and spent a while admiring who was in it.",
    "{a} did something impressive near {landmark}, then checked whether anyone saw.",
  ],
  [
    "{a} waited all day for the light to hit {landmark} just right. It did.",
    "{a} watched one puddle dry up from start to finish.",
  ],
  [
    "{a} skipped breakfast, and everyone kept their distance until lunch.",
    "{a} growled at an empty bowl until it wasn’t empty.",
  ],
  [
    "{a} looked under every stone {where}. It isn’t saying what it found.",
    "{a} read somebody else’s tracks like a morning paper.",
  ],
  [
    "{a} left half its lunch by the path in case anyone came by.",
    "{a} built a second nest, just in case someone needs one.",
  ],
  [
    "{a} circled a {thing} for an hour before touching it.",
    "{a} tested the ice, then the ground next to the ice, then the ice again.",
  ],
  [
    "{a} played with its food, then with its bowl, then with a nearby hill.",
    "{a} slid down the side of {landmark} six times.",
  ],
  [
    "{a} found its favorite spot full of rain and sat there anyway.",
    "{a} dragged a fallen branch out of its spot, then a little farther, to be safe.",
  ],
  [
    "{a} carried a lost beetle all the way home.",
    "{a} let a butterfly rest on it and didn’t move for an hour.",
  ],
];

/** Two creatures who got along. */
export const TOGETHER: readonly string[] = [
  "{a} and {b} shared a meal {where}. Neither would take the last bite.",
  "{a} showed {b} the way up {landmark}. Neither of them knew the way down.",
  "{a} and {b} fell asleep back to back.",
  "{a} tried to teach {b} its favorite game. They made up better rules.",
  "{a} and {b} found the same {thing} at the same moment and let it be nobody’s.",
  "{a} told {b} a long story. {b} stayed for all of it.",
  "{a} and {b} raced to {landmark} and forgot to check who won.",
  "{b} was lost for a while. {a} pretended to be lost too, and walked it home.",
  "{a} kept {b} company through the storm.",
  "{a} brought {b} a {thing}. {b} brought it back, and now it’s a game.",
  "{a} and {b} sat {where} and said nothing for a very comfortable hour.",
  "{a} let {b} borrow its best sunny spot until noon.",
  "{a} and {b} watched the sky from the same rock.",
  "{b} had an itch it couldn’t reach. {a} could.",
  "{a} and {b} built a small dam and were very proud of the puddle.",
  "{b} did a silly dance, and {a} laughed so hard that {b} did it again.",
  "{a} and {b} spent the day going around the planet in opposite directions and waving when they passed.",
  "{a} heard {b} singing and joined in with the wrong song.",
  "{a} and {b} compared their collections and traded a {thing}.",
  "{a} and {b} waited out the rain under the same ledge.",
  "{a} and {b} counted the stars and got two different numbers.",
  "{b} couldn’t sleep, so {a} stayed up as well.",
  "{a} gave {b} directions to {landmark}. They were terrible, and {b} had a great day.",
  "{a} and {b} dug all afternoon and found nothing, but it’s a very good hole.",
  "{a} copied everything {b} did until {b} noticed.",
  "{a} and {b} had breakfast together. It was mostly the eating kind of quiet.",
  "{a} saw {b} coming from a long way off and put out a second bowl.",
  "{a} and {b} moved a big rock together for no particular reason.",
];
/** A creature, {a}, and a plant, {b}. */
export const IN_THE_SHADE: readonly string[] = [
  "{a} napped in the shade of {b}.",
  "{a} brought {b} some water, one mouthful at a time.",
  "{a} told {b} all about its day. {b} is a good listener.",
  "{a} waited out the rain under {b}.",
  "{a} chased the bugs off {b} and looked very official about it.",
  "{a} smelled {b}, sneezed and smelled it again.",
  "{a} moved its things a little closer to {b}.",
  "{a} went the long way around {b} to keep off its roots.",
  "A bit of {b} stuck to {a} and got a ride halfway around the planet.",
  "{a} leaned on {b} and watched the clouds go by.",
  "{b} bent over in the wind, and {a} propped it back up with a {thing}.",
  "{a} sat by {b} until the last of the light was gone.",
  "{a} hid behind {b}. Everyone could see it, but nobody said anything.",
  "The first light reached {b} this morning, and {a} was there for it.",
  "{a} hung a {thing} on {b}. It does look better.",
  "{a} fell asleep next to {b} and woke up covered in dew.",
  "{a} cleared the snow off {b} before its own front door.",
  "{a} hummed to {b} all afternoon. {b} may have grown a little.",
  "{a} told {b} a secret and then asked it to forget.",
  "{a} measured {b} against itself. {b} is winning.",
  "{a} dragged a {thing} over to {b} so it would have something to look at.",
  "{b} leaned left all day, and {a} leaned with it.",
  "{a} picked up everything {b} had dropped and put it in a neat pile.",
  "{a} had its breakfast next to {b} and left the crumbs as a gift.",
  "{a} kept the wind off {b} until it calmed down.",
  "{a} asked {b} for advice, waited a while and seemed to get some.",
  "{b} smelled so good after the rain that {a} forgot where it was going.",
  "{a} tried to count every part of {b} and lost its place near the end.",
  "{a} found a caterpillar on {b} and walked it to a new home.",
  "{a} stood exactly where the shadow of {b} would be, and waited for it.",
  "{a} dug a small moat around {b}. It fills up nicely when it rains.",
  "{a} said good night to {b} twice, in case it hadn’t heard.",
];
/** Two plants. */
export const SIDE_BY_SIDE: readonly string[] = [
  "The roots of {a} and {b} met underground and agreed to share.",
  "{a} leaned over just enough to let {b} have some sun.",
  "{a} and {b} swayed in time for most of the afternoon.",
  "{a} passed the rain along to {b}, drop by drop.",
  "A bee went back and forth between {a} and {b} all morning, carrying gossip.",
  "{b} grew a little toward {a}.",
  "{a} sheltered {b} from the worst of the storm.",
  "{a} and {b} caught the first light at the same minute.",
  "Something nested between {a} and {b}, and neither of them moved until it left.",
  "{a} is spreading in the direction of {b}. It’s a compliment.",
  "{a} and {b} held up the same spiderweb all day.",
  "The shadow of {a} reached {b} just before sunset.",
  "A little of {a} blew onto {b}, and it looks good there.",
  "{a} and {b} both leaned away from the wind and nearly touched.",
  "{a} kept the frost off {b} until morning.",
  "{b} tried to grow taller than {a}. It’s close.",
  "The same moss started up the side of {a} and the side of {b}.",
  "{a} and {b} turned to follow the sun and ended up facing each other.",
];
export const SQUABBLES: readonly string[] = [
  "{a} and {b} argued over a {thing}. It didn’t belong to either of them.",
  "{a} sat in the spot {b} was saving. {b} sat down anyway, very close.",
  "{a} and {b} disagreed about which way is north.",
  "{b} ate the last bite. {a} will remember this until at least Thursday.",
  "{a} and {b} passed each other without saying hello. Both noticed.",
  "{a} told {b} how to dig a better hole. {b} hadn’t asked.",
  "{a} woke {b} up to ask if it was asleep.",
  "{a} and {b} both wanted to be first up {landmark}. They got stuck side by side.",
  "{b} laughed at the wrong moment, and {a} went home.",
  "{a} borrowed a {thing} from {b} and gave back a different one.",
];
/** A creature, {a}, that has had enough of a plant, {b}. */
export const PRICKLES: readonly string[] = [
  "{a} tripped over the roots of {b} and blamed {b}.",
  "{b} dropped something sticky on {a}. It took all day to get off.",
  "{a} tried a tiny nibble of {b} and made a face. {b} did not apologize.",
  "{a} had a favorite path until {b} grew right across it.",
  "{a} wanted some sun, but {b} was in the way and wouldn’t budge.",
];

export const NOTE_WORK: readonly string[] = [
  "Word got around about a new note on {work}. Everyone had an opinion.",
  "A new note on {work} drifted in, and the air smelled like ink for a while.",
  "There’s a new note on {work}. A fresh patch of green came up right after.",
  "Your note on {work} landed {where} and hasn’t moved since.",
  "A thought about {work} blew past {landmark} and lit it up for a second.",
];
export const NOTE_BY: readonly string[] = [
  "{a} heard about your note on {work} and has been thinking about it all day.",
  "{a} found your note on {work} and read it twice.",
  "{a} asked everyone what they thought of your note on {work}.",
  "{a} got a little taller after your note on {work}, or stood up straighter.",
];
export const FINISHED_WORK: readonly string[] = [
  "You finished {work}, and bells rang somewhere near {landmark}.",
  "You finished {work}. The whole planet stayed up late talking about it.",
  "The last of {work} settled over the planet like good weather.",
  "You finished {work}. The stars came out early to celebrate.",
];
export const ESSAY_BY: readonly string[] = [
  "{a} heard you were writing again and couldn’t sit still.",
  "You worked on the essay {a} came from. {a} looked very pleased.",
  "{a} spent the day muttering words from its essay and picking its favorites.",
  "{a} heard you worked on its essay and has been acting like a celebrity.",
  "{a} felt something change in its essay and went to tell everyone.",
];

export const CHANGING: readonly string[] = [
  "Something is changing about {a}.",
  "{a} has been very quiet since this morning. It might be about to change.",
  "{a} is glowing a little around the edges. That’s new.",
  "{a} is staying out of sight today. It says to come back later.",
];
/** {was} and {now} are the names of its forms, and {why} is what set it off. */
export const EVOLVED: readonly string[] = [
  "{a} evolved into {now} {why}.",
  "{a} went to sleep as usual and woke up as {now}. It happened {why}.",
  "{a} changed into {now} {why}. Everyone had to be introduced again.",
  "It took all night, but {a} is {now} now. It started {why}.",
];
/** What the sky did, for the path it led to. */
export const WHY_SKY: Readonly<Record<FormPath, readonly string[]>> = {
  bloom: ["on a soft, green morning", "while everything around it was growing"],
  ember: ["on a hot, restless day", "while the ground was still warm"],
  star: ["under a very bright sky", "on a night full of stars"],
  tide: ["on a day full of water", "when everything was dripping"],
  wind: ["on a day of changing air", "when the air began to move"],
  frost: ["in the cold", "on the coldest night so far"],
  moon: ["in the dark", "on a long, strange night"],
  hearth: ["on a quiet golden evening", "at the end of a perfectly good day"],
};
/** What a friend did. */
export const WHY_FRIEND: readonly string[] = [
  "after so many afternoons with {b}",
  "after one more day with {b}",
  "after {b} kept it company all week",
  "after staying up all night with {b}",
];

/** Lines for a creature on its own. Its temperament is one of a known list, except in a design a model made. */
export const alone = (temperament: string): readonly string[] => {
  const own = BY_TEMPER[TEMPERS.indexOf(temperament)];
  return own ? [...ALONE, ...own, ...own] : ALONE;
};

/** Whether there is something here that this planet has not heard lately. */
export const hasFresh = (lines: readonly string[], motif: MotifKey, recent: string[]): boolean =>
  lines.some((line) => !recent.includes(fill(line, motif)));

/** A line that this planet has not had lately. When it has had them all, the one that was used longest ago. */
export function pickLine(
  lines: readonly string[],
  motif: MotifKey,
  choose: Random,
  recent: string[],
): string {
  const filled = [...new Set(lines)].map((line) => fill(line, motif));
  const fresh = filled.filter((line) => !recent.includes(line));
  if (fresh.length) return choose.pick(fresh);
  return filled.reduce((oldest, line) =>
    recent.lastIndexOf(line) < recent.lastIndexOf(oldest) ? line : oldest,
  );
}
