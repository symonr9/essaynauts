# 0056. Draw worlds from saved recipes

**Status** Proposed. In use since stage 1G, awaiting maintainer review. Covers the tasks in [stage 1G](../phase-1/web-app.md#1g-book-worlds-and-field-journal) and builds on [0033](0033-flora-and-fauna.md), [0042](0042-personal-worlds.md) and [0044](0044-living-worlds.md).

**Amended on 2026-12-30.** Finds that share a planet now meet in its log and become friends. The fixed stories under **Seen together** are gone. See [0089](0089-life-on-planets.md).

## Context

A reader adds a book about a lighthouse, reads it and writes two essays on it. They should find a world that could only be theirs, see it change and meet two creatures nobody drew in advance. All of it has to work offline, with no model, and still look the same after an update.

## Decision

### Worlds

1. **Code draws every picture.** A private starting value picks from hand-made parts: 18 kinds of landmark, six shapes of globe, six kinds of terrain and eight climates. No artwork is downloaded and no model is asked.
2. **The book chooses the landmark.** The app looks for places and objects in the description, then tags, genre and title. "Lighthouse" leads to a harbor. The same words choose the climate, the land and what changes with reading, so a desert story gets dunes and dry air. A second strong image stands far off, on the other side of the globe. Common words such as "house" count for less than vivid ones, and praise such as "bestseller" or a prize's name is left out. Reflections, Notes and essays are never read for this. If nothing fits, the world says it was imagined freely. The choice is made when the world is first shown, so **Add a book** asks what the book is about.
3. **Reading changes the same world twice.** A bridge, lights, flowers, a thaw or a flood grows when the reader starts and again when they finish. The landmark and land stay. Moons follow the preferred edition, one for every 250 pages and six at most.
4. **The reader can add one thing that stayed with them.** It appears in the distance, and later discoveries may take after it. Nothing already there changes. The choice is optional and made once.
5. **A title such as "The Second Tide (Tides, #2)" names its series.** The reader can correct this on the book's page. A title with two series uses the first. A missing volume keeps an open place, and a hidden one keeps its place without its title. The works in an anthology are typed into its edition, one per line.

**Revised on 2026-12-21.** A world is a tab of its book's page and the library shows planets beside covers. See [0063](0063-fewer-pages.md). An essay's card shows the cover, planet and Flora of its first book, with the essay's own Fauna or an empty place for it.

**Revised on 2026-12-22.** A creature has no outline before it is unlocked, planets show more of the book, and readers can tune and change what is made. See [0064](0064-world-tuning.md).

### Discoveries

1. **The recipe is saved, not the picture.** Each recipe has a version. It holds every choice and all of the words, so a later release can draw better without changing what someone found.
2. **The tier comes from the starting value alone.** Nothing that happens later can change it.
3. **Each discovery is a new species in that reader's library.** The app compares outlines, mirrored outlines, markings and behavior. It tries up to 72 designs and prefers habits the last 32 discoveries did not have. If none is distinct, the discovery stays owed and the page says so.
4. **Designs are made after a save, never during it.** The library, book, essay and Field Journal pages ask for them in batches of 40. Typing, saving, importing and exporting never wait. With many to make, the page opens first and offers to show the rest when they are ready.
5. **A locked creature has no shape.** The server sends nothing about it until the writer unlocks it. If the essay is about several books, each has the same chance of being its home. That is settled at unlock and never moves.
6. **Two residents can share something.** One offers what another needs. Both entries tell the same story. A newcomer never takes over a pair the reader knows. The story stops if one of them leaves.
7. **An imported world stays closed until the reader opens it.** Finding a creature there does not open it. The creature's entry still names the book.
8. **The journal shows when each discovery was made.** It can be narrowed by book, kind and day. Since [0087](0087-journal-spreads.md) it turns page by page and can also be narrowed by rarity, favorites and what has no observation.

### Motion

Only the world under the pointer or focus drifts, by two pixels, and it stops within five seconds. A journal portrait makes its gesture three times in under five seconds. Nothing on the writing page moves, apart from one short reveal that never repeats. Reduced motion stops all of it.

## Threats and checks

Scope covers designing, reading and naming discoveries, the creature of an essay and the journal in the writing export. Sessions and requests are covered in [0049](0049-local-session.md). Scores use DREAD out of 50 and describe the risk before the control.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| W1 | Disclosure. Another reader's world, entry or observation is shown. | 24 | Every read and write checks the owner | BW-21 in `worlds.test.ts` tries each address |
| W2 | Disclosure. A locked creature gives away its tier or its shape. | 16 | The server sends neither. Body and tier come from separate random streams. | BW-14 in `worlds.test.ts`. `worlds-art.test.ts` compares 20,000 bodies with their tiers. |
| W3 | Tampering. An update, retry or race changes something already found. | 26 | Discoveries are written once, and a planet changes only when its reader keeps a new look. Species and names are unique per reader in the database. | BW-04 and BW-21 in `worlds.test.ts`, pinned drawings in `worlds-art.test.ts` |
| W4 | Repudiation. A reader cannot tell why a world looks as it does. | 14 | The page names the word and where it was found, and the recipe keeps both | BW-11 in `worlds-art.test.ts` |
| W5 | Denial of service. Art holds up writing, or a crowded world takes too long. | 20 | Small batches after the save, a fixed number of attempts and indexed lookups | BW-06 in `worlds.spec.ts`, BW-13 and BW-16 in `worlds.test.ts` |
| W6 | Disclosure. A deleted essay stays linked to its creature. | 20 | Deleting removes the link. A creature that is not kept goes too. | TRASH-02 in `worlds.test.ts` |

## Results so far

Measured in 1G on one Windows development computer with 10,000 synthetic creatures spread across worlds. Each batch of 40 took 42 ms at the median and 88 ms at most. All 10,000 were distinct.

With 500 books and 2,500 creatures in one world, names run out long before shapes do. A new species then takes a used name with a number, such as "Quiet Margin Tallow No. 2". [1H](../phase-1/stage-1h.md#large-library) measured this library. Each batch took 133 ms at the median and 270 ms for 95 in 100.

## Limits

- The words that choose a landmark are English. Essay subject tags are not used.
- Worlds made before 2026-12-21 keep the look they were saved with. Only new worlds follow the plot this closely.
- The app can match a word with a second meaning. "Port" could be wine.
- Nobody has judged the art without labels yet. [BW-22](../test-suites/05-book-worlds.md) needs human reviewers.
- Journal searches travel in the address of a request to this device, as other searches do. The application never logs them.
- The recipe format is new. Approve it before using it with a real library.

## Alternatives

Saving images would freeze each drawing but take more space and need a second copy for every size. Drawing from the starting value alone, with no recipe, would let the next release change every world. Downloaded or generated art would need a connection, a license for each picture or a model.

Revisit if reviewers cannot match worlds to books, or if discoveries start to feel alike.
