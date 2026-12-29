# 0080. Grow Fauna from an essay's keywords

**Status** Accepted as a direction on 2026-12-29, details proposed. The maintainer asked for far more variety, for Fauna that clearly match their essay, for about 40 keywords that grow with its length, and for those words to be kept. The weights and drawings await review. Revises the second point of [0064](0064-world-tuning.md).

## Context

Fauna followed at most two themes from a fixed list. Most essays led to a creature that seemed to have nothing to do with them, and many creatures looked alike.

## Decision

1. **Keywords are the only part of an essay that shapes its Fauna.** At unlock the app picks nouns and verbs from the title and the writer's own paragraphs. Headings, code and quoted passages do not count. The same rule holds with or without AI.
2. **Longer essays give more keywords.** The usual rate is 8 for every 100 words, so 40 for 500 words, with at least 12 and at most 400. Common words are left out. Words in the title and words about ideas, such as grief, count for more.
3. **Each part has a reason.** Keywords choose the creature, what it carries, what stands beside it, where it lives and its pattern. An animal counts when it is a noun among the 12 leading keywords, so an essay about wolves gets a wolf at any setting, and "could not bear it" gets no bear. The journal entry lists the words behind each part.
4. **There are 249 drawn creatures.** They include 137 real animals, and 97 bodies can take one of 77 heads from another creature. A picture shows each one where it lives. The Fantasy setting decides how often the strange ones appear.
5. **Keywords stay with the creature until the essay is permanently deleted.** They are hidden while the essay is in Trash. The drawing keeps only choices from fixed lists, such as "wolf" or "letter". A [Dynamic creature](0081-dynamic-designs.md#decision) also has a name and story written for the essay, which stay with a creature the reader keeps.
6. **Settings has four more controls under Advanced.** They set how many keywords to keep, how much titles and ideas count, and the share of verbs.

Creatures already found keep their look. One unlocked before this change, but not yet designed, follows the earlier rules.

## Alternatives

- Reading the whole essay each time needs the text again and makes it hard to say why a creature looks as it does.
- Keeping only theme names stores less, but it cannot show the reader their own words or support a later redraw.
- A language model could pick the words. A word list built from WordNet works offline, gives the same answer each time and takes milliseconds.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Disclosure. Words stay behind after the essay is deleted. | Permanent deletion removes them, even when the creature is kept or still waiting for its design | BW-34 in `keyword-fauna.test.ts` |
| Disclosure. A quoted passage is kept as the writer's own. | Quoted passages, headings and code are left out before any word is counted | BW-34 in `keyword-fauna.test.ts` |
| Tampering. A saved design names a creature the app cannot draw. | The recipe is checked against the fixed lists every time it is read | BW-34 in `keyword-fauna.test.ts` |
| Denial of service. A very long essay slows its save. | At most 400 words are kept. Picking them took 0.6 seconds for a million words in one local run. Names are found in one pass, after a review found that a long table of numbers took time with the square of its length. | Manual timing |
| Repudiation. A reader cannot tell why they got a creature. | The entry lists the words behind each part | BW-34 in `worlds.spec.ts` |

## Limits

- The word list is English. An essay in another language follows the earlier rules.
- A word with two meanings can mislead. "Cross" gives a creature streaks even when it means crossing a river.
- A backup made before a deletion still holds the essay and its keywords.

## Revisit

Revisit when AI can design new creatures, if readers want to choose the keywords themselves, or if the matches feel too literal.
