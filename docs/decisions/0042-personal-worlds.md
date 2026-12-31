# 0042. Give each reader a world shaped by the book

**Status** Accepted for Phase 1. Replaces the shared planet in [0017](0017-world-generation.md) and completion-only unlock in [0033](0033-flora-and-fauna.md) and [0035](0035-essay-completion.md). [0044](0044-living-worlds.md) adds evolving landscapes, specimen interactions and rarity shown after discovery. Intermediate preview hints, origin timing and generation algorithms remain open.

**Revised on 2026-12-22.** A creature no longer has an outline before it is unlocked. See [0064](0064-world-tuning.md).

**Amended on 2026-12-30.** A planet now comes from several works, and reading milestones earn nothing. See [0088](0088-planets.md).

## Book first, reader second

Every planet must reflect its book in major features such as geography, climate, architecture or ecology. A reader should be able to point to the connection. Two readers of the same work get different personal interpretations. Keep one stable world per reader and work across editions, reimports and redraws. Keep edition-dependent moon counts separate.

Make an extraordinary landmark visible in the art. If a tree spans the world, a few stepped pixels of crown should break the rim even in a small view. Show more of its trunk, roots and inhabitants in the larger view. Keep a text description available. A landmark that exists only in a paragraph misses the goal.

Generate surprising, sometimes plausible and sometimes absurd habitats, Flora and Fauna. Include genuinely rare outcomes. Keep features compatible with the book and each other. Preserve the two reading milestones for Flora. A rare result never grants extra entries. No fixed species count, archetype quota or paid model is required. Keep the [specimen art guide](0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna).

## Optional influence and unique species

Offer readers a skippable way to influence their world. A reader might emphasize the tide or the missing address in a story about island mail. Both worlds still need a temporary crossing. Skipping must work offline, including bulk imports. Do not require a preference, private writing analysis or a model. An influence can guide new work. It cannot reroll saved outcomes or undo earlier observations. The wording, timing and matching algorithm remain proposals.

Every individual Flora and Fauna is a distinct species within the reader’s collection. Reuse techniques, body plans and relationships. Give each discovery a distinguishing design and natural history. A new ID, nickname, mirror image or color alone cannot turn a duplicate into a new species. Reopening, retrying and restoring preserve the original individual. Independent offline libraries need no shared registry.

Allow a walking building, sentient furniture, a living instrument, weather with intentions, an abstract geometric organism, a colony acting as one creature or disconnected objects that form one animal. Give the form a reason to exist in its book and a readable silhouette. A cloud that grazes on static is Fauna. A passing storm can be scenery without creating a new collectible category.

Recurring species would simplify generation but weaken individual discoveries. Unrestricted reader control could obscure the book. Test the balance with [the renderer evaluation](../phase-1/renderer-evaluation.md). Revisit the drawing rules if a crowded library forces cosmetic duplicates or the same book becomes unrecognizable.

## From silhouette to discovery

| Reader action | Result |
| --- | --- |
| Start an essay, including a blank or mini-essay | Reserve one private creature identity per reader and essay. Show its silhouette in the editor with an accessible description of what is known. No unlocked journal entry yet. |
| Write below the configured minimum | Keep writing, saving and export available. The preview persists across restarts. |
| Reach the minimum, 500 words by default | Offer **Unlock Fauna** and **Mark complete** separately. The word count alone triggers neither action. |
| Choose **Unlock Fauna** | Commit the eligible revision and one discovery. Reveal the creature and add it to the Field Journal. Leave essay status unchanged. |
| Choose **Mark complete** first | Preserve the existing completion path. Complete the eligible essay and unlock its creature together. If already unlocked, reuse that entry. |
| Edit, retry, relink books, change settings or restore from Trash | Keep the same unlocked creature and origin. Never withdraw it or award another for this essay. |

At either action validate ownership, active essay, expected revision and current count against the same committed content. A stale or failed operation cannot show a new success. Keep one durable outcome through simultaneous requests. Resolve the render separately so unavailable art cannot block saving or export. A preview must not disclose unrevealed traits through text alternatives or the journal.

## Proposed implementation

Use the [generator study](../phase-1/generation.md) to compare alternate silhouettes, relationships and interpretations from local cues. Prefer an authored constraint when arbitrary combinations lose the book connection. Revisit the rules if a blind review cannot distinguish different works or readers.

- Use book-specific evidence available locally. Prefer explicit setting, genre and motifs. With only a recognizable title, let its words inspire the picture and label the connection as imaginative. An opaque title or ISBN cannot establish a plot. Try a provisional planet with a reader-chosen cue before fixing its geography. Keep the planet ID and allow import and writing to continue. Decide how to handle missing cues before 1C.
- Save a recognizable outline and individual name independently of a changing book list. Try revealing the name after the first committed sentence, then a habit, a marking and a clue about movement. Keep revealed hints consistent. Avoid revealing a habitat claim until the origin is settled. Apply a high-water mark to hints while checking current eligibility at unlock. Test very short thresholds, edits, sentence boundaries and pasted text before adopting the sequence.
- At first successful unlock, choose among current distinct associated works using [0033](0033-flora-and-fauna.md). No work means independent Fauna. Save the source context, outcome and stable appearance once. Let the habitat explain a fixed shape. A forked tail can catch seeds on one world or whistle through hollow cliffs on another.
- Keep the tier draw independent of freshness filtering. Evaluate a bounded number of compatible candidates. Persist enough information to recover the same outcome after upgrades. Follow the [accepted odds](0044-living-worlds.md#rarity-after-discovery) and agree on statistical test tolerances. Opening, refreshing or retrying must never reroll a discovery.

## Alternatives and verification

Shared worlds would make comparison easier but lose personal surprise. Rerolling the preview when books change risks replacing a creature the reader has come to recognize. A finite set of parts helps pixel legibility, accessibility and testing. It need not define every possible species. Optional AI design tools can be evaluated separately. The installed experience must work with models disabled.

Run [ED-07](../test-suites/01-private-writing.md) and [BW-10 through BW-14 and BW-20 through BW-22](../test-suites/05-book-worlds.md). Review [the gallery experiment](../phase-1/variety.md) before choosing a generator. Revisit when repeated shapes, weak book connections or distracting progress cues make writing less enjoyable.
