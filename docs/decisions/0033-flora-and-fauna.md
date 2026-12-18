# 0033. Tie Flora to reading and Fauna to writing

**Status** Accepted for v1. Replaces the initial fixed pair rule in BW-04 and retains [proposal 0017](0017-world-generation.md) for stable generation. The generation algorithm remains open.

## Context

A fixed pair per planet leaves later writing unrepresented. A word count reward would discourage concise essays. Readers should be able to keep writing about the same book and discover something each time.

## Decision

Reserve planets for books. Keep their shared habitat stable across editions. Each reader has a private Field Journal.

- **Flora** appears automatically once when the reader starts a book and once when they finish. Rereading preserves both entries.
- **Fauna** appears once on the first deliberate completion of each essay, including a mini-essay. Completion stays private and leaves the essay editable. No book has a Fauna limit.
- With one associated book, use its planet. With several, draw once at random with equal chances across distinct works. Repeated citations and editions add no weight. Save one origin per discovery. With no book, keep independent Fauna in the Field Journal.
- Preserve the result through retries, edits, changed links, reimports and generator upgrades. When deleting an essay, offer to retain its Fauna without the essay link. Remove private essay references from retained entries.

Generate locally from the essay’s subject and the selected habitat when available. A study of loyalty on a desert planet might yield a sand runner that pauses on each ridge until its companions catch up. Use a general local fallback when the subject is unknown. Keep a permanent species name alongside an optional editable nickname. Record appearance, size, movement, temperament, diet and a distinctive quirk.

In the Field Journal, filter Flora and Fauna by book, kind and discovery date. Include independent entries. Show the habitat, traits and discovery date, allow private observations and link back to the originating essay when available. Flora includes growth habit, light and moisture needs. A reader can use the journal without artwork.

## Consequences

Keep the [versioned recipe approach](0017-world-generation.md) as a proposal. Record the chosen result once per reader and milestone or essay. Reconcile duplicate offline completions before displaying synced results. Keep generation and rendering off the save and export path. Page through the growing journal and render visible artwork on demand. Revisit storage and rendering if [scale checks](../scalability.md) show growth per interaction.

## Verification

Plan [BW-04 through BW-08](../test-suites/05-book-worlds.md) and [SCALE-03 and SCALE-05](../test-suites/10-scalability.md) for repeated milestones, concurrent completion, private discoveries and large collections.
