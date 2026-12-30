# 0072. Keep podcasts, sermons and other talks

**Status** Accepted as a direction, details proposed. On 2026-12-24 the maintainer asked for a **Talk** medium with a kind (podcast, sermon, lecture, interview or video), a link and a cover image. They also decided that a podcast is one entry in the library.

## Context

Many notes come from something heard, not read. Filing them under a book or an article would be wrong, and the note importer had nowhere to put them.

## Decision

1. **A talk is a medium.** It gets the same ratings, Notes, essays and discoveries as a book, and its planet from the beginning.
2. **Its kind is one of its details.** The kind is a checked `facts` value, `kind`, and may be empty. The library and the page of a talk show it in place of "Talk".
3. **A podcast is one entry.** An episode is a place in a Note, as it is for a TV show. Catching up on a new episode does not count as hearing the show again.
4. **Links work as they do for an article.** The `url` column, **Get details** and the rules for reaching only the public web come from [Decision 0069](0069-articles.md). A page can give the title, speaker, date, length, kind and picture.
5. **Podcasts can be searched.** [Decision 0085](0085-podcast-search.md) adds a search and reads the chosen show’s feed.
6. **Covers work as they do for everything else.** Upload, paste, drop or search the web, or take the picture from the page.
7. **The library filters by kind.** **Show** lists all talks and then each kind, such as **Sermons**. A talk without a kind appears only under **All talks**. The maintainer asked for this on 2026-12-24.

## Alternatives

| Option | Why not |
| --- | --- |
| A medium called "Other" | Its wording would have to stay vague, and a model that is unsure would put things there. A Note can already have no work. |
| A medium for each kind | Five more choices in every list, with almost the same details. |
| An entry for each episode | One podcast would fill the library with planets. |

## Consequences

The kind has one list of values. A video of a sermon can be either, so the reader chooses. The new boundary is the one of Decision 0069 with the same limits, so its threat model covers it.

## Verification

TALK-01 to TALK-04 in [the library suite](../test-suites/02-library-and-imports.md#talks). No real podcast page has been tried.

## Revisit

Revisit when a real source fits no kind. The kind sits inside the details, so its filter reads every talk. Give it a column if that becomes slow.
