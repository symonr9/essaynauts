# 0088. Let planets, Flora and Fauna come together

**Status** Accepted on 2026-12-30. The maintainer asked to end the one planet for each work, chose how each find is earned, saw mockups twice and approved the plan. Amends [0033](0033-flora-and-fauna.md), [0042](0042-personal-worlds.md), [0044](0044-living-worlds.md), [0062](0062-more-discoveries.md) and [0063](0063-fewer-pages.md). An activity log, interactions that build up and evolution are planned next and are not part of this record. [0089](0089-life-on-planets.md) added them.

## Context

Every work had a planet on a tab of its page, and two plants for starting and finishing it. The planet arrived with the work, so it was never a surprise. Notes, the most common thing a reader adds, brought nothing. A creature got its home by chance and stayed there. With 500 works came 500 planets, most of them empty.

## Decision

1. **Each habit brings its own find.** Works bring planets, Notes grow Flora and essays unlock Fauna.

   | Find | By default | In Settings |
   | --- | --- | --- |
   | Planet | The first work, then every fifth | 1 to 20 works |
   | Flora | The first Note on a work plants a seed, and the fifth completes it. The next Note plants another | 1 to 20 Notes |
   | Fauna | Unlocked once in an essay with enough words | The word minimum |

2. **Count once and never take back.** Each work and Note counts one time, by its ID and in the same transaction that saves it. A retry, a merge, a deletion or a changed setting neither repeats nor removes a find. A growing plant keeps the goal it started with. Two entries that are merged count as one work. An article counts once it is started, because links pile up unread. A hidden work waits until it is shown again.
3. **A planet is shaped by the works that led to it.** Its name is its own, and the reader can change it. Up to five works are named in a Dynamic request.
4. **Reading no longer changes a planet.** Its residents do. The newest three plants stand on it and color the ground around them, and the newest three creatures each build a hut, nest, den or tent. Its scenery fills in with the first resident or after 7 days, and again at half its capacity or after 30 days. It never goes back.
5. **The reader decides who lives where.** A find starts without a planet. One picker places it from an unlock, a message, an entry, a journal card or a planet. Several can move at once, **Place them** suggests a planet for everyone, and dragging is a shortcut. Every move can be undone, even back to a planet that holds more than a lowered limit. An Undo is refused when someone else took the place or the find has moved since.
6. **A planet holds 12 by default**, 1 to 24 in Settings. A lower limit moves nobody out. A move that does not fit changes nothing.
7. **Say it where it happens.** A new planet opens a small window. A planted seed and a full-grown plant show a message on any page, and the Notes in between change only the plant on the work's button. An import gives one summary, at most five planets and one plant for each work. The sidebar counts what was not seen, so a missed message loses nothing.
8. **Planets have a page.** It opens as a grid, with the map as a second view. A planet's page shows it beside its residents and links to its works. The **World** tab is gone. A work has a button for its related planets and Flora, and older addresses lead to the planet.
9. **An essay shows its Fauna and where it lives.** Its works moved to a button in the editor's header.
10. **Everything already found stays** with its look, names, observations and home. A planet from an import that was not opened yet can be opened if a find already lives on it. Counting starts with what is added after the update.

## Alternatives

| Option | Why not |
| --- | --- |
| Keep one planet for each work | It gives a planet without a surprise and leaves most of them empty. |
| Let the works shape the scenery as they are read | The maintainer wanted a planet to follow time and its residents. A planet with five works would also need a rule for each mix of reading states. |
| Find a planet or plant by chance | A reader could not tell what brings the next one. A count can be shown as a bar. |
| Place each find by itself | The maintainer wanted to combine them. **Place them** does it on request. |
| Show the landscape with everyone in it | It was drawn, and the maintainer preferred the planet with its residents beside it. |
| Count works and Notes from the tables | Deleting and adding again would earn twice, and a changed setting would change the past. |

## Trade-offs

A small library has few planets for a while. A growing plant shows Preset stages even in Dynamic mode, so its look can change when its own design arrives. A plant takes its shape from the Notes it had when its shape first showed. If the reply to a save is lost and sent again, its message is not repeated, and the sidebar still counts the find. **Place them** looks at 100 finds and 2,000 planets at a time. Searching planets reads their names and the titles of their works, which grows with the library. A plant from Notes on a work can be placed on any planet, so a planet may hold plants from works that never led to it.

## Threat model

Everything runs behind the [local session](0049-local-session.md) on the reader's own computer. Data crosses a boundary in two places: from a page to the server, and from the server to an AI provider in Dynamic mode. Scores are DREAD totals out of 50.

| ID | Type | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- | --- |
| PL-T1 | Elevation of privilege | A request moves another reader's find, or onto another reader's planet | 14 | Finds and planets are both matched to the owner before anything moves | PLANET-06 |
| PL-T2 | Tampering | Two tabs fill a planet past its limit, or an old Undo moves a find that moved since | 19 | One transaction counts the residents after the move. Undo names where each find has to be | PLANET-06 |
| PL-T3 | Tampering | A retry, a second tab or a merge earns a find twice | 21 | Each work and Note has one row that says it was counted | PLANET-02, PLANET-03 |
| PL-T4 | Information disclosure | Words of a Note reach an AI provider with a plant | 27 | Themes are matched on the device. The request holds at most three names from the app's own list | BW-38 |
| PL-T5 | Information disclosure | A hidden work is named by its planet, a plant or a request | 25 | Lists, search and requests leave hidden works out, and so do the themes of Notes about or quoted from one. Its planet stays without the title or the words that shaped it, and a reply is dropped when a work was hidden meanwhile | PLANET-02, PLANET-07, BW-38 |
| PL-T6 | Denial of service | An import earns hundreds of designs and spends money | 24 | Five planets and one plant for each work at most, on the existing line with its hourly limit | PLANET-04, BW-36 |
| PL-T7 | Denial of service | A huge move or search holds up saving | 15 | At most 124 moves in a request and pages of 48 planets. Designs are made after a save, never inside it | PLANET-06, SCALE-03 |
| PL-T8 | Repudiation | A reader cannot tell where a find came from or who moved it | 10 | Accepted. An entry names its work or essay, and moves are not logged because they can be changed freely. Since [0089](0089-life-on-planets.md) a planet's log tells who arrived | None |

Spoofing adds nothing to the session's own threats. A design named after a work can still hint at its title after the work is hidden. This is left as it is, because the planet stays the reader's.

## Verification

- [PLANET-01 to PLANET-12](../test-suites/05-book-worlds.md#planets-and-homes) hold the checks.
- Migration 0032 rebuilds the planet table. `tests/unit/library-storage.test.ts` upgrades a library from the release before it and compares every planet, find, name, observation and home. The app saves a recovery copy first.
- No reader has tried it with a screen reader or on a phone yet.

## Revisit

Revisit the counts if readers go weeks without a find or stop noticing them. Revisit the capacity if planets fill up faster than new ones come.
