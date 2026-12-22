# Build plan

Six stages, planned as separate pull requests. The maintainer then asked for one pull request into the phase 2 branch, so they were built together. The stages below keep the original plan and its reasons.

## What was built

| Stage | State | Left to do |
| --- | --- | --- |
| 1. Add by hand | Built | None known |
| 2. Find a cover | Built | Try Firefox, Safari and the Windows app by hand, and open each built-in search address |
| 3. Shared lookup and TV search | Built. TVmaze and Open Library answered real searches. | None known |
| 4. Movie and game search | Built. See the [trial](search-and-covers.md#the-search-trial). | Agree hosted use with Wikimedia |
| 5. File imports | Letterboxd and IMDb built from reported columns | Try a real export of each. Grouvee waits for a real file. |
| 6. Prompts, worlds and Ask | Built. No new prompts were added, and shows have no moons. | The maintainer decides on moons for seasons |

`tests/unit/media*.test.ts` and `tests/browser/media.spec.ts` hold the checks. The [case list](../test-suites/02-library-and-imports.md#other-media) says which cases have gaps.

## The original plan

| Stage | Reader gets | Estimated lines | Waits for |
| --- | --- | ---: | --- |
| [1](#stage-1-add-by-hand) | Movies, shows and games by hand | 1,500 to 2,500 | Maintainer approval to begin |
| [2](#stage-2-find-a-cover) | Web search for covers, with one-press paste | 600 to 1,000 | Stage 1 |
| [3](#stage-3-shared-lookup-and-tv-search) | TV search, and more covers to pick from for books | 1,000 to 1,500 | Stage 1 |
| [4](#stage-4-movie-and-game-search) | Movie and game search | 1,000 to 1,500 | Stage 3 and the search trial |
| [5](#stage-5-file-imports) | Letterboxd, IMDb and Grouvee files | 1,500 to 2,000 | Stage 1 and real files |
| [6](#stage-6-prompts-worlds-and-ask) | Prompts, worlds and answers that name each medium | 600 to 1,000 | Stage 1 |

Stages 1 and 2 already give every medium manual entry and covers without an API. Stages 5 and 6 do not need search either, so they can go ahead of 3 and 4.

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

## Stage 2. Find a cover

This stage calls no outside service from the server.

Build:

- **Search the web**, **Paste cover**, drop and upload, in the add form and on the details page. Works of every medium use them, books included.
- The search engine setting, with a custom address.
- The option to show a work's planet when it has no cover.
- The clipboard exception in `packaging/windows/Window.cs`.

Follow [bringing a cover from the web](search-and-covers.md#bringing-a-cover-from-the-web).

Done when a reader can go from no cover to a saved one in both places with the mouse or the keyboard alone. Cases MED-10 and MED-11. Try the Windows app, Firefox and Safari by hand.

## Stage 3. Shared lookup and TV search

Build:

- The shared lookup module, in a commit with no change in behavior.
- The TVmaze provider, with credit and a link.
- Several Open Library covers to pick from for a book, in the same picker.

Done when the existing book search checks pass unedited, a show arrives with its details, and a reader can pick another cover for a book. Cases MED-07 and MED-09.

## Stage 4. Movie and game search

Run the [trial](search-and-covers.md#the-search-trial) first and record its results in Decision 0068. Then build the Wikidata provider, with a Wikipedia description fetched only for the picked result.

Done when the trial titles still give the right work in the first 12 results through the built provider, and ports, expansions and remakes follow the [game rules](#games). Cases MED-08 and MED-12.

## Stage 5. File imports

Fix the [four faults](imports.md#faults-that-were-fixed-first), with Goodreads tests unedited. Then add Letterboxd, IMDb and Grouvee in that order, each with a synthetic file that copies the structure of a real one. Never commit a real export.

Done when importing the same file twice changes nothing, sources do not affect one another, and Goodreads results are identical. Cases MED-13 to MED-15.

## Stage 6. Prompts, worlds and Ask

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
- An expansion can be added by itself. The reader names its parent.
- A bundle that Wikidata lists as a game compilation can be found and is one entry.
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
| Wikidata search is poor | The trial misses its target | Skip stage 4 and keep manual entry |
| A provider changes its terms | A live check differs from this folder | Turn the provider off. Works keep their saved details unless the terms require removal. |
| Wording checks spread through components | Many tests of `medium` outside `media.ts` | Move the choice into the shared module |
| Scope grows | Episode tracking, playtime sync or streaming links | Take it to the maintainer. None of it is planned. |

## Not in scope

Podcasts, comics, music, episode tracking, playback, streaming availability, social features, public covers and automatic syncing with another service. The [roadmap](../roadmap.md#writing-about-other-media) mentions podcasts and other media as later ideas. The design leaves room for another value of `medium`.
