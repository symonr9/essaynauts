# 0087. Turn the Field Journal page by page

**Status** Accepted on 2026-12-30. The maintainer asked for pages instead of one long scroll, chose spreads with six finds on each side, favorites and more filters, and approved the plan. After seeing the plan built, they asked for the journal to open on Fauna alone, with the merged view as a choice. Changes how [0056](0056-drawn-worlds.md) and [0062](0062-more-discoveries.md) list discoveries.

## Context

The Field Journal looked like a book and worked like a feed. Fauna and Flora shared one list of up to 48, split over two facing pages. Artifacts and events were a second list below it, with page controls of its own. Pages held a cursor, so the app could not say how many there were or open the fifth. A reload lost the place. There was also little to do there besides reading.

## Decision

1. **One spread at a time, Fauna first.** The journal opens on Fauna, twelve to a spread. **Show** switches to Flora, to artifacts and events, or to **Everything**, where six Fauna face six Flora and artifacts and events follow on spreads of their own. An empty page points to the kinds that have finds. The journal, grid and list views show the same finds in the same order.
2. **One set of page numbers.** Buttons, numbers and the left and right arrow keys turn the pages. The arrow keys keep their usual meaning in a field, a menu or a switch, and under a window. A new search, filter or order starts at the first page. A page that no longer exists shows the last one.
3. **Count pages by offset.** The server skips the finds before the page, so any page can be opened at once. The World tab keeps its cursor.
4. **Favorites, rarity and what has no observation.** A heart marks any find. Filters show one rarity, or only finds the reader has not written about. Artifacts and events have neither a rarity nor observations, so those two leave them out.
5. **Mark what is new.** A plant or creature stays new until its entry is opened. An artifact or event has no entry, so being shown is enough. One that still forms stays new until its design is ready. Everything found before the update counts as seen.
6. **A heart or a look is not an edit.** Neither raises the find’s revision, so an observation being written can still be saved.
7. **Keep the place in the address.** It holds the page, view, order and filters, so Back and a reload return to them. It never holds searched words, or the page number among their results, because the words may be private and a browser keeps its history. The tab remembers those until it is reloaded.
8. **Steps go on past a spread.** The previous and next buttons in an entry fetch the next spread, and the journal underneath turns with them. Closing the entry puts focus on it there.
9. **Save a find as a picture.** An entry saves its art as a PNG, enlarged in whole steps so the pixels stay sharp. The file holds the art and its name is the species. The nickname, the work and the observations stay out.

## Alternatives

| Option | Why not |
| --- | --- |
| Load more while scrolling | It is the long scroll the maintainer wanted to leave, and it has no place to return to. |
| Numbered pages in every list | Notes and essays change while they are read, and a cursor never skips or repeats a row there. Finds are few and rarely removed. |
| Artifacts under every spread | Three lists would run out at different times, and one set of numbers could not describe them. |
| Searched words in the address | They would stay in the browser’s history. |
| A star for favorites | The star already stands for artifacts and events. |

## Trade-offs

Six is a guess at what fits a laptop screen. A new plant is not on the page the journal opens on. In **Everything**, a reader with many Flora and few Fauna sees an empty left side on later spreads. Opening a late page reads past every find before it. A find made while the reader turns pages moves the rest along by one. Writing about finds under **Not written about yet** takes them off the list, so the steps in an entry read the last spread again before the next one. Back to a plain `/journal` cannot be told from a link to it, so it shows the place kept last.

## Threat model

One new request reads a spread and two change a find. All three stay on the reader’s own computer and pass the same session, key and origin checks as every other.

| ID | Type | Threat | Control | Check |
| --- | --- | --- | --- | --- |
| JS-T1 | Elevation of privilege | A request marks another reader’s find | Both requests that change a find match the owner. A favorite answers that nothing was found, and a seen mark ignores the ID | BW-41 |
| JS-T2 | Information disclosure | Searched words stay in the browser’s history | They never enter the address | BW-41 |
| JS-T3 | Information disclosure | A saved picture tells who made it or what they read | Only the art is drawn, and the file is named after the species | BW-43 |
| JS-T4 | Denial of service | A huge page number or a long list of IDs | The page stops at the last one, and a request takes at most 12 IDs | BW-23, BW-41 |
| JS-T5 | Tampering | A heart overwrites words being saved | It leaves the revision and the words alone | BW-41 |

## Verification

- [BW-23 and BW-41 to BW-43](../test-suites/05-book-worlds.md) hold the checks. They run in `tests/unit/journal.test.ts` and `tests/browser/journal.spec.ts`.
- Migration 0031 adds two columns to Flora, Fauna, artifacts and events. `tests/unit/library-storage.test.ts` upgrades a library from the release before it, and `tests/unit/backup.test.ts` restores older backups.
- The library that `npm run test:scale` fills had 903 spreads in **Everything**. On 2026-12-30, in a Linux cloud container with four cores, it timed 40 server replies for each. The first spread took 44 ms at the 95th percentile and the last 20 ms, without drawing the page. The target is 300 ms.
- Independent reviews of the code, the screens and the documents found a heart that could show an old state, steps that skipped finds, links that missed the new default, and focus that was lost. Each was fixed and has a check.
- No reader has tried the pages with a screen reader yet.

## Revisit

Revisit the six if readers scroll within a spread, and the offset if opening a late page takes longer than the [scale budget](../test-suites/10-scalability.md#measure-a-large-library).
