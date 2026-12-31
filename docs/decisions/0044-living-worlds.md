# 0044. Let planets grow and specimens interact

**Status** Accepted for Phase 1. The reader can see rarity after discovery. Individual designs, motion timing, pairing rules, intermediate progress cues and statistical test tolerances remain open.

**Revised on 2026-12-22.** A creature no longer has an outline before it is unlocked. See [0064](0064-world-tuning.md).

**Amended on 2026-12-30.** Residents and time change a planet now, and reading does not. Notes grow Flora, and an import brings at most five planets. See [0088](0088-planets.md). The rarity rules still apply. [0089](0089-life-on-planets.md) lets Fauna evolve and finds become friends. It replaces the rule that unlocked Fauna keep their form.

## Context

A reader should recognize a book at a glance and notice something new on returning to it. The stable world in [0042](0042-personal-worlds.md) can change visibly without replacing its identity. The two reading milestones in [0033](0033-flora-and-fauna.md) already work for books with no page counts.

## Reading changes the landscape

| Reader action | What changes | What stays |
| --- | --- | --- |
| Add a work | Show a recognizable world with a book-specific feature and a clue to what might develop. | One personal planet per reader and work. Adding alone awards no Flora. |
| Start reading for the first time | Reveal a visible change in that feature or its surroundings and discover the first Flora. | Keep the original terrain and landmark recognizable. |
| Finish reading for the first time | Show the consequence of the earlier change. Reveal a new detail visible on the map and in the larger view. Discover the second Flora. | Keep the first specimen and the identity of the planet. |
| Reread, switch editions or reopen | Show the changes already earned. Edition-specific moons may change. | No reroll, duplicate awards or loss of earned scenery. |

Use recorded milestones rather than elapsed time. A reader can put a book down without the world decaying. Writing can unlock a creature before either reading milestone. Preserve that individual as the habitat develops. Optional page-based transitions cannot be required for the main sequence. An approved [Goodreads import](0005-library-imports.md) immediately records the planet and eligible Flora. A new unread work earns none, a started work one and a finished work both, even without dates. Apply only missing milestones per work. Separate reveal progress from ownership and allow **Reveal all** or individual reveals. Queue art without blocking the library. Rereads earn no duplicates. How to correct an erroneous award remains open.

## What changes after discovery

In Phase 1 the planet evolves and unlocked Fauna keep their original form. The reveal finishes an existing preview. Motion, an encounter or a change of scenery can show another side of an individual. None changes its resting anatomy, species, tier or intrinsic abilities. Preserve nicknames and observations separately. For example, a mouse can cross a newly frozen bridge without growing skates. Check the same individual before, during and after the encounter.

Persistent evolution would require rules for reversibility, earlier portraits and the meaning of a discovery. [Revisit it later](../roadmap.md#later-possibilities). Keep additional collectible categories for [Phase 2](../roadmap.md#phase-2-discoveries). Phase 1 planet features remain part of the landscape and can have discovery details and rarity.

## One discovery can explain another

Show compatible Flora and Fauna or two creatures doing something together. A reader can see a relationship in the world or journal and read a short description from either entry. Give it a visible consequence, such as a flower folding into a shelter when a creature settles in it. A reader without animation or artwork must be able to discover the same connection.

Use only the same reader's available discoveries. Check both arrival orders. A lone specimen has its own complete behavior. Never expose an unrevealed silhouette's identity through a companion. Preserve the reader's observations separately from the fictional natural history. If a participant becomes unavailable, omit that interaction and leave other discoveries intact. Retained Fauna must never restore a permanently deleted essay link.

A relationship cannot create extra awards, change an essay, unlock writing features or require collecting a particular partner. Keep the [one creature per essay rule](0042-personal-worlds.md#from-silhouette-to-discovery).

## Rarity after discovery

Use **Common (78%)**, **Rare (20%)** and **Mythical (2%)** for eligible planet feature, Flora and Fauna draws. These are probabilities per draw, with no guaranteed quota per collection. Reading progress changes the landscape independently of tier. A Common world has a satisfying conclusion.

| Tier | Design expectation | Example from a book about a suspended ocean |
| --- | --- | --- |
| Common | A distinctive form and a memorable habit grounded in the book. | A pear porter carries seeds across the orchard and returns the stems. |
| Rare | An unexpected adaptation changes how a specimen or landmark behaves. | A plant folds its leaves into little boats. The porter uses them to cross the sky at high tide. |
| Mythical | A singular impossibility changes the scale, physics or ecology of this particular world. Its consequence must be recognizable in the art and the journal. | A creature the width of the orchard sleeps beneath the ocean. Its ribs float above its back. When it sighs, the tide hangs from them and the trees flower upside down. |

Use the book to decide which wonders fit. A tiny organism can be Mythical if it changes a whole landscape. A larger sprite, recolor or decorative glow alone does not qualify. An extraordinary specimen must remain interesting even when it is the only discovery present.

Show the tier as readable text alongside the discovered entry in the Field Journal and in its detail view. Use the same accessible label on a discovered planet feature’s details. Pair the label with the actual behavior, including a text equivalent of visual effects. Never rely on color alone. Preserve the surprise until discovery. The locked silhouette, clues and their accessible descriptions must not give away the tier. Keep odds, internal draws and ranking controls out of the reader interface.

This revises the earlier hidden-tier choice and renames Normal to Common. Showing the tier after discovery helps readers understand what they found while preserving the reveal. Keep the writing surface quiet.

The earlier split gave Rare one draw in ten and Mythic one in a hundred. Raising both rates makes unusual encounters more likely in small libraries while keeping Common the most frequent result. Use Mythical for the top label. Preserve existing discoveries when the weights change. Revisit the mix if ordinary habitats lose their character.

## Art and persistence

Keep [32 × 32 specimen portraits](0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna). Convey relative scale in a separate scene with landmarks or other specimens for reference. Use gaps in the silhouette for detached anatomy. Preserve the preview outline. Provide a readable still pose for motion, text for meaningful changes and an unobstructed route back to writing.

Give planets and specimens gentle motion where it helps readers notice a living detail. A still gallery alone misses that character. Moving every thumbnail would compete with writing and navigation. Keep a stable pose and hit area, respect reduced motion and stop work outside the visible scene. Use the [motion plan](../phase-1/motion.md) to review the first implementation.

Store each chosen outcome once. Do not redraw rarity on reimport, retry, reading progress, relinking, cache loss or a new renderer. Keep underlying world identity, earned changes and interactions separate from cached pixels. Derive relationships locally from stable identities and compatible traits. Bound work to affected habitats and visible scenes. For a crowded planet, try an index of compatible traits and a bounded candidate set before considering heavier machinery. Never scan every pair in the library on a save. Slow or failed artwork must leave editing and export usable.

## Alternatives and open choices

Static planets would miss the payoff of returning to a book. Updating every specimen continuously would add background work to an offline writing tool. Start with milestone-driven changes and interactions that can be understood in a still frame.

Choose a tier once per eligible discovery. A uniform integer from 0 through 99 gives 0–77 Common, 78–97 Rare and 98–99 Mythical. Select compatible art and traits within that tier. Never downgrade a result to avoid a repetition. Check the final output separately from the raw draw. A hand-picked gallery cannot establish frequency.

The [Fauna interaction study](../phase-1/variety.md#how-many-interactions-should-we-build) explores all six tier pairings and special Mythical encounters. This does not commit to universal compatibility or a unique scene per pair. Revisit if outcomes feel interchangeable, the book connection is lost or the map distracts from reading and writing.

## Verification

Use [BW-04 and BW-09 through BW-22](../test-suites/05-book-worlds.md), [TRASH-02](../test-suites/07-files-and-privacy.md#local-trash) and [SCALE-03](../test-suites/10-scalability.md). Compare [worked examples](../phase-1/variety.md) without disclosing tiers to reviewers. [Stage 1G](../phase-1/stage-1g.md#state-of-each-task) records the results. The comparison by reviewers is still open.
