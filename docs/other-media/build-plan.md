# Build plan

Five stages, each a pull request that is useful by itself. Do not combine them. Line counts are estimates based on the size of the current book search and import, and include tests.

| Stage | Reader gets | Estimated lines | Waits for |
| --- | --- | ---: | --- |
| [1](#stage-1-add-by-hand) | Movies, shows and games by hand | 1,500 to 2,500 | Maintainer approval to begin |
| [2](#stage-2-shared-lookup-tv-search-and-covers) | TV search and the cover picker | 1,600 to 2,500 | Stage 1. Posters also wait for TVmaze. |
| [3](#stage-3-movie-and-game-search) | Movie and game search | 1,000 to 1,500 | Stage 2 and the search trial |
| [4](#stage-4-file-imports) | Letterboxd, IMDb and Grouvee files | 1,500 to 2,000 | Stage 1 and real files |
| [5](#stage-5-prompts-worlds-and-ask) | Prompts, worlds and answers that name each medium | 600 to 1,000 | Stage 1 |

Stages 4 and 5 do not need search. Swap them ahead of 2 and 3 if the search trial fails.

## For every stage

1. Follow [AGENTS.md](../../AGENTS.md), including its client-side, review and wiki rules. Check the [commit guard](../git-safety.md).
2. Write the failing cases first. The planned cases are [MED-01 to MED-16](../test-suites/02-library-and-imports.md#other-media).
3. Show that book behavior did not change. Existing library, import, lookup and backup tests pass without edits, apart from the lists named in stage 1.
4. For a changed trust boundary, update the [threat model](../decisions/0068-media-sources.md#threat-model) and link its tests.
5. Check keyboard use, focus, names, contrast and a 320 px width against the [accessibility guide](../accessibility.md).
6. Get a fresh independent review before the next stage.
7. Update the status of each case, this page and the decision records with what ran.

Interface wording has three standing rules from the maintainer. Keep text boxes narrower than the page. Leave out lines that reassure readers about privacy or local storage. Never put a real key in a commit or pull request.

## Stage 1. Add by hand

Build:

- `medium` and `facts` in `schema.ts`, with one migration.
- `media.ts` with a facts schema and all wording for each medium.
- The choice of medium in `add-book.tsx`. Switching keeps every shared field. Book search shows only for books.
- Wording and details on the work's page, in lists, pickers, menus, Home, the tour and help.
- A **Show** filter for All, Books, Movies, TV shows and Games. Use `medium` in the address.
- `describePlace` with the medium, and new labels in the Note form.
- The rewatch rule for shows in `changeBook`.
- The medium in exports.

Update these lists when the migration is added, or three tests fail:

- `SHIPPED` in `tests/unit/library-storage.test.ts`
- `UNDO` in `tests/unit/backup.test.ts`, newest first. It serves two tests.

Done when a reader can add a movie, show and game by hand, quote each, link all three in one essay, and back up and restore them, while an existing library looks and behaves the same. Cases MED-01 to MED-06.

## Stage 2. Shared lookup, TV search and covers

Build:

- The shared lookup module, in a commit with no change in behavior.
- The TVmaze provider, with credit and a link.
- The [cover picker](search-and-covers.md#choosing-a-cover) in the add form and on the details page. Offer several Open Library covers for a book.
- **Search the web**, **Paste cover** and the search engine setting.
- The clipboard exception in `packaging/windows/Window.cs`.

Done when the existing book search checks pass unedited, a show arrives with its details, and a reader can bring a cover from the web in both places. Cases MED-07 to MED-11. Try the Windows app, Firefox and Safari by hand.

## Stage 3. Movie and game search

Run the [trial](search-and-covers.md#trial-before-building-movie-and-game-search) first and record its results in Decision 0068. Then build the Wikidata provider, with a Wikipedia description fetched only for the picked result.

Done when the trial titles still give the right work in the first 12 results through the built provider, and ports, expansions and remakes follow the [game rules](#games). Cases MED-08 and MED-12.

## Stage 4. File imports

Fix the [four faults](imports.md#fix-these-first), with Goodreads tests unedited. Then add Letterboxd, IMDb and Grouvee in that order, each with a synthetic file that copies the structure of a real one. Never commit a real export.

Done when importing the same file twice changes nothing, sources do not affect one another, and Goodreads results are identical. Cases MED-13 to MED-15.

## Stage 5. Prompts, worlds and Ask

Build the wording and new prompts in [records](records.md#prompts), the proposed moons for shows, the changed model instructions with their schema versions, and labels and a filter in library search.

Done when no screen, prompt or model instruction calls a movie a book. Case MED-16.

## Cases that need care

### Movies

- The year is part of a movie's identity. Show it beside every title in results.
- Several directors share one field, as several authors do.
- A cut is a version. A remake is another work.

### TV shows

- A show has one entry, with no list of episodes.
- An anthology or miniseries follows the same rule.
- A revival counts as the same show only if the source treats it as one.

### Games

- A port is a version of the same game.
- A remake or remaster is its own entry in the same series.
- An expansion can be added by itself and names its parent.
- Leave bundles out of search results at first.
- A game without an ending can stay at Playing. Never suggest that it needs finishing.

### Every medium

- An unreleased work may have no year.
- A work without a creator is valid. Matching must cope.
- Titles in any script must sort, match and display.
- A work with no cover still looks finished.
- A backup made before this change must restore. An older version of the app must refuse a newer backup with a clear message, as it does now.

## Risks

| Risk | Sign | Response |
| --- | --- | --- |
| Book behavior changes by accident | An existing test needs an edit | Stop and find out why. Only the two migration lists should change. |
| Wikidata search is poor | The trial misses its target | Skip stage 3 and keep manual entry |
| A provider changes its terms | A live check differs from this folder | Turn the provider off. Works keep their saved details unless the terms require removal. |
| Wording checks spread through components | Many tests of `medium` outside `media.ts` | Move the choice into the shared module |
| Scope grows | Episode tracking, playtime sync or streaming links | Take it to the maintainer. None of it is planned. |

## Not in scope

Podcasts, comics, music, episode tracking, playback, streaming availability, social features, public covers and automatic syncing with another service. The [roadmap](../roadmap.md#writing-about-other-media) mentions podcasts and other media as later ideas. The design leaves room for another value of `medium`.
