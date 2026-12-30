# 0033. Tie Flora to reading and Fauna to writing

**Status** Accepted for v1. Replaces the initial fixed pair rule in BW-04 and retains [proposal 0017](0017-world-generation.md) for stable generation. [0042](0042-personal-worlds.md) revises world identity and unlock timing. The generation algorithm remains open.

**Amended on 2026-12-30.** [0088](0088-planets.md) ends the planet for each work and the plants for starting and finishing it. Notes grow Flora, and the reader chooses where a find lives. Finds from before keep their home.

## Context

A fixed pair per planet leaves later writing unrepresented. A count alone cannot establish completion. [Decision 0035](0035-essay-completion.md) adds a configurable eligibility minimum. Readers should be able to keep writing about the same book and discover something each time.

## Decision

Reserve planets for books. [0044](0044-living-worlds.md) ties visual growth to reading and introduces interactions among discovered specimens. Give each reader a distinct, book-shaped planet that remains stable across editions. Each reader has a private Field Journal.

- **Flora** appears automatically once when the reader starts a book and once when they finish. Rereading preserves both entries.
- **Fauna** begins as a silhouette. At the configured minimum a reader can unlock it while drafting or by completing the essay, including a mini-essay. Completion stays private and leaves the essay editable. No book has a Fauna limit.
- With one associated book, use its planet. With several, draw once at random with equal chances across distinct works. Repeated citations and editions add no weight. Save one origin per discovery. With no book, keep independent Fauna in the Field Journal.
- Draw varied pixel art traits at discovery and store the outcome. A redraw must preserve the individual.
- Preserve the result through retries, edits, changed links, reimports and generator upgrades. When [permanently deleting an essay](0040-trash.md), offer to retain its Fauna without the essay link. Remove private essay references from retained entries.

Generate locally from the essay’s subject and the selected habitat when available. A study of loyalty on a desert planet might yield a sand runner that pauses on each ridge until its companions catch up. Use a general local fallback when the subject is unknown. Treat each individual plant and creature as a [unique species](0042-personal-worlds.md#optional-influence-and-unique-species). Keep a permanent species name alongside an optional editable nickname. Record appearance, size, movement, temperament, diet and a distinctive quirk.

In the Field Journal, filter Flora and Fauna by book, kind and discovery date. Include independent entries. Show the habitat, traits and discovery date, allow private observations and link back to the originating essay when available. Flora includes growth habit, light and moisture needs. A reader can use the journal without artwork.

## Pixel art for Flora and Fauna

Use a **32 × 32 pixel** transparent canvas for one plant or creature. The sprite should be recognizable at its original size and have enough detail to reward a closer look in the Field Journal.

- Give the silhouette a distinctive shape. Let the longest dimension fill most of the canvas, roughly 27–32 pixels. Leave room around narrow leaves, tails and antennae. Preserve natural proportions.
- Use a dark stepped outline, small clusters of flat color and a few highlights and shadows. Aim for roughly 8–12 visible colors per sprite, including the outline. Treat these ranges as visual guides.
- Give each specimen one or two recognizable features. A desert lizard might have a folded turquoise sail and a curled tail. A desert plant might have a fan of thick leaves with pale tips and a single amber bloom. Both shapes should read clearly without color.
- Keep the surrounding pixels fully transparent. Leave scenery, ground, cast shadows, glows, labels and frames out of the sprite. Avoid gradients, soft edges and fine texture.
- For larger previews, enlarge the same pixels with nearest-neighbor scaling. Prefer whole multiples such as 64 × 64 or 96 × 96 where space allows. Keep names and traits available in text in both themes.

This scale lets readers pick out features that would be hard to fit into a smaller icon. Detailed habitat illustrations would compete with the silhouette in compact views. Revisit the target if readers struggle to distinguish specimens at journal or essay header size.

## Words in the Field Journal

Revised on 2026-12-29, at the maintainer's request. Entries were witty but hard to picture, so they now read like a friendly nature guide. A short paragraph says what the plant or creature looks like, where it lives and what it does. Rare and Mythical entries add their magic in plain words. A few traits follow with everyday labels, such as **Personality**, **Moves** and **Eats**.

- Words must suit the drawing. A plant without flowers gets no line about flowers, and one that lives in water is not given dry soil.
- An entry leaves out what it has already said. A creature that hums has no separate **Voice**.
- Discoveries made earlier get new words too, as the maintainer chose. `reworded` picks them when an entry is shown, the same ones each time. Nothing saved is rewritten, so names, pictures, rarity, nicknames, observations and old backups stay as they were.

A quirk's place in its list helps tell species apart. Keep the order and the length of those lists when changing their words. Saving the new words in the library was the alternative. It would have needed a migration each time a line improves.

## Consequences

Keep the [versioned recipe approach](0017-world-generation.md) as a proposal. Record the chosen result once per reader and milestone or essay. Reconcile duplicate offline unlocks before displaying synced results. Keep generation and rendering off the save and export path. Page through the growing journal and render visible artwork on demand. Revisit storage and rendering if [scale checks](../scalability.md) show growth per interaction.

## Verification

Check the [visual direction](0041-prototype-and-components.md). Plan [BW-04 through BW-22](../test-suites/05-book-worlds.md) and [SCALE-03 and SCALE-05](../test-suites/10-scalability.md) for repeated milestones, concurrent completion, private discoveries and large collections.
