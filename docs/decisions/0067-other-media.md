# 0067. Keep movies, TV shows and games in the same library

**Status** Proposed, in progress on a branch for phase 2. On 2026-12-22 the maintainer chose the same features and discovery rules as books and one entry for each TV show, then asked for the plan to be built in one pull request. The storage design is this record's proposal, to be settled in that review.

## Context

A reader who wants to compare a novel with its film can save only the novel as a work. The [roadmap](../roadmap.md#writing-about-other-media) listed other media as a later idea. The maintainer wants ratings, notes, covers and titles to work the same way as for books, with details that suit each medium.

The library record is called `book` throughout the code. Notes, essays, milestones, worlds, wonders, imports and backups refer to it. The constraint that matters most is that existing libraries keep working and look the same.

## Decision

1. **One record with a medium.** Add `medium` to the book record, with `book` as the default. Movies are `film`, TV shows are `show` and games are `game`. Details that only one medium has go in a checked JSON field.
2. **Stored names stay.** Keep `book` and `bookId` in code, routes and storage. Change only the words a reader sees, from one shared module.
3. **The same rewards.** Starting and finishing earn a planet's changes and Flora, and essays earn Fauna, by the rules for books. An essay about a novel and its film can find a celestial event.
4. **One entry for each TV show.** Seasons and episodes are places in a Quote. A finish means the reader is caught up. A new season never takes back a discovery or counts as a rewatch.
5. **Versions use editions.** A director's cut or a PC release is an edition of the work. A remake is another work.
6. **The year helps identify a work.** Movies and games with the same title and different years are different works. The same title in two media is never a duplicate.

[Records and wording](../other-media/records.md) has the fields, labels and matching rules.

## Alternatives

| Option | Why not |
| --- | --- |
| A table for each medium | Notes, essays, prompts, worlds and imports would each need a link for every table. |
| Books with a tag such as "movie" | Needs no code, but labels, matching, prompts and search would stay wrong. |
| Rename the record to "work" everywhere | Clearer code, but it changes storage and routes across about 100 files and gives readers nothing. |
| An entry for each season | Fits shows whose seasons stand alone. The maintainer chose one for each show, and a reader can still add seasons by hand. |

## Consequences

Code will say `book` for a movie, which new contributors must learn. The JSON field cannot be searched or sorted as easily as columns, so a detail that needs a filter should become a column. Every place that shows the word "book" needs a check. Backups carry the new columns without extra work, but an older app cannot open a newer library.

## Verification

An experiment added the two `book` columns in a copy of the code. The [results](../other-media/records.md#what-was-tried) show a small migration, a clean type check and three unit tests that needed a new entry in their lists.

MED-01 to MED-06 and MED-16 in [the library suite](../test-suites/02-library-and-imports.md#other-media) check the built feature and list what is open. A test upgrades a library from the release before and compares every earlier column.

## Revisit

Revisit if readers want ratings for seasons, if a fifth medium does not fit these fields, or if filters on details become common.
