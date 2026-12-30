# 0064. Let readers shape how worlds are made

**Status** Proposed, in use on `feat/visual-updates`. The maintainer asked for these controls, for a way to randomize a planet and for later Fauna on 2026-12-21. The stored format needs their approval. Revises [0056](0056-drawn-worlds.md). [0070](0070-source-led-worlds.md) adds a seventh control and removes landmarks from Common worlds. [0080](0080-keyword-fauna.md) replaces how Fauna follow an essay and keeps its keywords.

## Context

Every reader got the same balance of natural and strange, and a planet could not be changed. A creature showed its outline when an essay began, before the writer had said anything it could grow from. Planets used at most two images from a book.

## Decision

1. **A creature has no shape until it is unlocked.** The essay shows a plain shaded square. It is the same for every essay and says nothing about what is coming.
2. **Fauna grow from the essay first, then its books.** At unlock the app keeps the names of up to two themes, such as "tide", that the essay's title and own paragraphs dwell on. Headings, code and quoted passages do not count. No writing is kept. The body, name and habits follow those themes and the landmarks of the essay's books. The journal entry shows both.
3. **Planets show more of the book.** They read the description, tags, genre, saved Quotes, series, contents and title, in that order of trust. Besides the landmark and the far place, up to four smaller landmarks stand on the face. An everyday word such as "family" never earns one of those. Notes, essays and reflections are still never read for a planet. A reader who set up [answers](0066-grounded-answers.md) can also have a model name the book's places, objects and themes.
4. **Settings has six controls.** Realistic or fantastical, colors, how much of the book to show, and luck for planets, Flora and Fauna. Three styles set them together. A sample shows the effect. They guide what is made next and never change what exists.
5. **Luck multiplies the odds of Rare and Mythical.** At 1 they are 78, 20 and 2 in a hundred, and the draw is the same as before. At 0 nothing is rare. At 10 about two in three are Rare.
6. **A reader can change a world they have.** **Randomize** draws from the same book again. **Surprise me** ignores the book. The landmark, weather, land, shape and colors can also be picked. Nothing is saved until they keep it, and the last look can be brought back while the page is open. Flora and Fauna that live there keep their own story.

## Trade-offs

Randomizing makes rarity on a planet a matter of patience. That is accepted, because nothing else depends on it. Flora and Fauna cannot be drawn again. The middle setting keeps the earlier odds, colors and mix of shapes. The designs themselves are new, because planets show more and Fauna grow from other sources. Everything already found keeps its saved recipe.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Tampering. A crafted request saves a design the app cannot draw. | The recipe is checked against the same schema as every stored one. The server works out the rarity. | BW-29 in `worlds.test.ts` |
| Disclosure. A locked creature gives something away. | The server sends no shape, seed or tier | BW-14 in `worlds.test.ts` |
| Disclosure. Writing stays behind after its essay is deleted. | Theme names from a fixed list are kept. Keywords go with the essay, as [0080](0080-keyword-fauna.md) explains. | BW-27 in `worlds.test.ts` and BW-34 in `keyword-fauna.test.ts` |
| Repudiation. A reader cannot tell why a world changed. | The page says "Shaped by you" or "Imagined by chance". A randomized look names the words it came from. The change is in the audit log without its content. | BW-29 in `worlds.spec.ts` |

## Limits

- Theme words are English. An essay in another language grows from its books alone.
- Nobody has judged the new worlds without labels.

## Revisit

Revisit if readers want to keep several looks, or if luck makes finds feel cheap.
