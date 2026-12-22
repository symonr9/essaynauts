# Movies, TV shows and games

A reader should be able to add a movie, TV show or video game the way they add a book, then rate it, keep notes, quote it and write about it beside other works. This folder is the plan. **Nothing here is built.** The maintainer asked on 2026-12-22 for the design to be written down and for implementation to wait.

## Before you start

1. Confirm with the maintainer that implementation should begin. The pause is theirs to lift.
2. Check that the application code is on your base branch. This plan was written against commit `2f52abb` of `feat/visual-updates`, which was still in pull request 5. If that branch has merged, start from `main`.
3. Read [Decision 0067](../decisions/0067-other-media.md) and [Decision 0068](../decisions/0068-media-sources.md). They say what is settled and what is still proposed.
4. Open [the build plan](build-plan.md) and take the first stage that is not done. Stage 1 needs no outside service.
5. Recheck any file or function named here before relying on it. Names were correct at `2f52abb`.

## Where to look

| Question | Read |
| --- | --- |
| What was decided, and why? | [0067. Other media](../decisions/0067-other-media.md) and [0068. Sources and covers](../decisions/0068-media-sources.md) |
| What is stored, and what does each screen say? | [Records and wording](records.md) |
| Where do details and covers come from? | [Search and covers](search-and-covers.md) |
| How do Letterboxd, IMDb and Grouvee files come in? | [Imports](imports.md) |
| What do I build first, and how do I know it works? | [Build plan](build-plan.md) |
| Which cases must pass? | [Other media cases](../test-suites/02-library-and-imports.md#other-media) |

## What the maintainer has settled

| Choice | Detail |
| --- | --- |
| Same as books | Ratings, notes, covers, tags, dates, reflections and essays work the same way for every medium. |
| Same discoveries | Movies, shows and games earn planets, Flora and Fauna by the same rules as books. |
| One entry for each TV show | Seasons and episodes are places in a quote, not separate entries. |
| Free and open sources | The product is meant to become a paid service, so each source must allow commercial use. No Twitch account and no key for readers. |
| Covers are optional and never paid for | Bringing one in must be easy, both when adding a work and on its details page. |
| Reader chooses the search engine | Web image search opens outside the app. |

## What is still open

| Question | Who or what settles it |
| --- | --- |
| Is Wikidata search good enough to pick a movie or game? | [The search trial](search-and-covers.md#trial-before-building-movie-and-game-search) before stage 3 |
| May readers save copies of TVmaze posters? | An answer from TVmaze. Leave its posters out until then. |
| May a paid service use Open Library at scale and store its covers? | An answer from Open Library before a hosted release |
| Which columns do real Letterboxd, IMDb and Grouvee files have? | A real export of each before stage 4 |
| Do cover uploads and share-alike text need changes to the terms? | A lawyer, before charging. See [Decision 0029](../decisions/0029-copyright.md). |
| Should shows have moons for their seasons? | The maintainer, in stage 5 |

## How sure is this?

The storage and import findings come from [experiments](records.md#what-was-tried) in a copy of the code. Provider terms are weaker. The providers' own sites could not be opened during research, so terms come from search extracts, some of them years old. Read each live page and record its date before building on it.
