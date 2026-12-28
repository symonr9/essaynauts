# Movies, TV shows and games

A reader should be able to add a movie, TV show or video game the way they add a book, then rate it, keep notes, quote it and write about it beside other works. This folder describes how that works and why. The maintainer asked for the design on 2026-12-22, then the same day for all six stages in one pull request. [What was built](build-plan.md#what-was-built) lists the state of each stage.

## Before you start

1. Read [Decision 0067](../decisions/0067-other-media.md) and [Decision 0068](../decisions/0068-media-sources.md). They say what is settled and what is still proposed.
2. Check [what was built](build-plan.md#what-was-built) for the open checks.
3. Words that depend on the medium live in `src/features/library/shared/media.ts`. Change them there.
4. Each service has one file in `src/features/lookup/server/`. `service.ts` holds the limits they share.

## Where to look

| Question | Read |
| --- | --- |
| What was decided, and why? | [0067. Other media](../decisions/0067-other-media.md) and [0068. Sources and covers](../decisions/0068-media-sources.md) |
| What is stored, and what does each screen say? | [Records and wording](records.md) |
| Where do details and covers come from? | [Search and covers](search-and-covers.md) |
| How do Letterboxd and IMDb files come in? | [Imports](imports.md) |
| How do articles work? | [0069. Articles](../decisions/0069-articles.md) |
| How do talks work? | [0072. Talks](../decisions/0072-talks.md) |
| What was built, and what is left? | [Build plan](build-plan.md) |
| Which cases must pass? | [Other media cases](../test-suites/02-library-and-imports.md#other-media) |

## What the maintainer has settled

| Choice | Detail |
| --- | --- |
| Same as books | Ratings, notes, covers, tags, dates, reflections and essays work the same way for every medium. |
| Same discoveries | Movies, shows and games earn planets, Flora and Fauna by the same rules as books. |
| One entry for each TV show | Seasons and episodes are places in a quote, not separate entries. |
| Free and open sources | The product is meant to become a paid service, so each source must allow commercial use. No Twitch account and no key for readers. The maintainer confirmed on 2026-12-22 to plan for these sources only. |
| Covers come from a web search | They are optional and never paid for. Bringing one in must be easy, both when adding a work and on its details page. |
| Reader chooses the search engine | Web image search opens outside the app. |

## What is still open

| Question | Who or what settles it |
| --- | --- |
| May a paid service use Open Library at scale and store its covers? | An answer from Open Library before a hosted release |
| Which columns do real Letterboxd, IMDb and Grouvee files have? | A real export of each. The readers were built from reported columns. |
| Do cover uploads and share-alike text need changes to the terms? | A lawyer, before charging. See [Decision 0029](../decisions/0029-copyright.md). |
| Should shows have moons for their seasons? | The maintainer. They have none now, as other media have no pages. |

## How sure is this?

The storage and import findings come from [experiments](records.md#what-was-tried) in a copy of the code. TVmaze, Wikidata and Open Library were then tried with real titles. Provider terms are weaker. The pages that hold them could not be opened, so terms come from search extracts, some of them years old. Read each live page before a hosted release.
