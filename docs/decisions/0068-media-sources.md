# 0068. Use free sources for other media and let readers bring covers

**Status** Proposed, in progress on a branch for phase 2. On 2026-12-22 the maintainer asked for free and open sources that suit a paid product, no Twitch account, no paid covers, and an easy way to bring in a cover with a search engine the reader chooses. After comparing what other services offer, they confirmed the same day to plan for free sources only, with a web search for covers. The sources and the design are this record's proposal. Read the live terms before accepting it for a hosted release.

## Context

[Book search](0059-open-library-search.md) fills in a book from Open Library. Movies, TV shows and games need the same help. Essaynauts is meant to become a paid service, which rules out sources that are free only for non-commercial use.

Details have open sources. Covers mostly do not, because posters and game art are copyrighted and rarely shared under an open licence.

## Decision

1. **Three open sources.** Use TVmaze for TV shows, Wikidata for movies and games, and Wikipedia for their descriptions. None needs a key or an account. Credit and link each one.
2. **Prove movie and game search first.** Run the [trial](../other-media/search-and-covers.md#the-search-trial) before building on Wikidata.
3. **One lookup, several providers.** Share the network limits, redirect checks and picture cleaning of book search. Each provider adds its own hosts, limits and field mapping.
4. **Let readers bring covers from the web.** This is the main way to get a cover for every medium, and it needs no API. **Search the web** opens the reader's search engine in its own window. **Paste cover** saves a copied picture. Upload, drop and keyboard paste also work. The same picker appears when adding a work and on its details page. The cover art shows the picture that will be saved, and the newest choice wins. Settings hold the search engine, so the picker does not ask.
5. **Offer more covers for books.** The picker also shows several Open Library covers. Other media have no source the app may offer. Leave out TVmaze posters unless it agrees that readers may save copies.
6. **No address box and no relay.** The server never fetches an address a reader types and never passes a search page through itself. [Decision 0069](0069-articles.md) makes one exception, for the page of an article and the picture it names.
7. **Suggest what the library lacks.** When a search in a picker finds nothing, the reader can look online for a book, movie, TV show, podcast or game. Nothing is sent until they choose which. Up to five results show, and choosing one adds it with its details and picks it. Podcasts come from Wikidata, by show and never by episode. The maintainer asked for this on 2026-12-29. How many podcasts Wikidata finds is not measured, because it refused searches from the build machine that day.
7. **Covers stay private.** They do not appear in public essays.

[Search and covers](../other-media/search-and-covers.md) describes the screens, the providers and the Windows app.

## Alternatives

| Option | Why not |
| --- | --- |
| TMDB or OMDb | Commercial use needs an agreement or is not allowed. |
| IGDB | Needs a Twitch account, and commercial use needs a partnership. |
| The richer free tiers for a local-only version | A library that moves to a hosted service would carry data the service may not use. |
| A paid image search or poster licence | The maintainer declined to pay for covers. |
| A search page in a frame | Google blocks it, and the app could not see which picture was picked. |
| A box for an image address | Lets a reader send the server to any address, including private ones. |
| Links to covers on other sites | Pictures would vanish, fail offline and tell other sites what a reader opens. |

## Consequences

Movies and games will often start without a cover. Copying and pasting takes a few steps, and phones will rely on upload. Descriptions under a share-alike licence need credit wherever they appear. A hosted service would share each provider's limit among all readers and would need a cache, a takedown process and legal review.

## Threat model

New boundaries: the local server to TVmaze, Wikidata and Wikipedia, and the reader's clipboard to the app. The threats in [0059](0059-open-library-search.md#threat-model) apply to each provider. A separate reviewer checked each threat against the code. MED-10 on Windows still needs a person.

| ID | Type | Threat | Control | Check |
| --- | --- | --- | --- | --- |
| MS-T1 | Spoofing | A redirect sends a request to another provider or host | Exact host list for each provider, HTTPS only, each hop checked | MED-07 |
| MS-T2 | Tampering | Search text changes a Wikidata query | Escape operators, and keep the type filter outside reader text | MED-12 |
| MS-T3 | Tampering | A summary carries markup, links or hidden characters | Remove markup and hidden characters, limit length, show plain text | MED-07 |
| MS-T4 | Tampering | A pasted or dropped file is not a picture, or strains the server | The byte and size limits and `cleanImage`, as for uploads | MED-10 |
| MS-T5 | Tampering | A custom search address runs a script or leaves HTTPS | Require `https://` and `%s`, encode the words, open with `noopener` | MED-11 |
| MS-T6 | Repudiation | Nobody can tell where a disputed cover came from | Store the Open Library cover number, or that the reader brought it, and audit each change without the title. The app never learns the site of a pasted picture. | MED-09 |
| MS-T7 | Information disclosure | Diagnostics or audit rows hold a title or search address | Record actions only | MED-07, MED-11 |
| MS-T8 | Information disclosure | The clipboard is read without the reader asking | Read only after pressing **Paste cover**, take only a picture, and ignore everything else | MED-10 |
| MS-T9 | Information disclosure | The Windows app allows more permissions than intended | Allow clipboard reading for the app's own address only, and deny the rest | MED-10, by hand on Windows |
| MS-T10 | Denial of service | One slow provider blocks search for all | A queue, deadline and limit for each provider | MED-07 |
| MS-T11 | Elevation of privilege | The page asks the server to fetch any record or picture | Serve only recently offered results and works in the library, with a strict key for each provider | MED-07, MED-09 |

The search engine sees the title a reader searches for. That is part of choosing to search the web, and the request comes from the reader's own browser.

## Verification

- A test page in Chromium refused to load a site with Google's kind of block in a frame, opened a side window and read a copied PNG after one press. Firefox, Safari, the Windows app and the real search sites were not tried.
- Provider terms come from search extracts because the providers' sites could not be opened. Treat them as unconfirmed.
- [The search trial](../other-media/search-and-covers.md#the-search-trial) found 17 of 20 movies and 19 of 20 games by title alone. The threshold was 18, so movies missed it by one. The year brought every miss to the top.
- TVmaze and Open Library answered real searches through the built code. Shows arrived with creators, seasons and network. *Dune* offered 47 covers.
- MED-07 to MED-12 in [the library suite](../test-suites/02-library-and-imports.md#other-media) hold the checks and what is open.

## Revisit

Revisit if the search trial fails, if a provider's terms differ from this record, if TVmaze or Open Library declines, or before a hosted release.
