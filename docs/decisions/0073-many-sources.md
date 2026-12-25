# 0073. Import notes from many sources at once

**Status** Accepted as a direction, details proposed. On 2026-12-24 the maintainer pasted a page with notes on about 95 podcasts, sermons and books and asked for batches. They agreed to a list of sources to check first, sorting a few at a time and progress that is saved. This revises point 5 of [Decision 0071](0071-paste-and-sort-notes.md).

## Context

One request for a whole notebook passes every limit, takes many minutes and fails as a whole. A person cannot review 1,600 Notes in one go either.

## Decision

1. **Divide first, by rule.** An empty line or a heading followed by a short name begins a source. This needs no model, is immediate and never moves a word. The app divides by itself only when most parts look that way.
2. **The reader checks the list before anything is sorted.** They can rename, join, divide or leave out a source, or change many at once. A model may suggest the names from the first three lines of each source. A name that does not stand there is dropped.
3. **What the reader named wins.** Every Note of a source comes from it, whatever else its lines mention. Notes from a [podcast](0072-talks.md) belong to the show and carry the episode.
4. **Sort small sources together and long ones alone.** One request holds up to 12,000 characters. A hosted model gets three requests at a time and a model on this computer gets one. No Note may reach from one source into the next.
5. **Sort in rounds.** Firefox may end a request that stays silent for five minutes. After a minute a round starts no more requests and names the sources that are left, and the page asks for those. A round that meets a limit of the reader’s account says so. The page then waits a minute, since such limits are often counted by the minute.
6. **Save each part as it is done.** A table, `import_source`, holds the sources of one unfinished import. Stopping, an error or closing the app loses only the requests under way. A source that the model declined or could not sort is marked, and the others go on. The next time it goes last and alone.
7. **Review and add one source at a time,** with the page that short pastes use. Adding one opens the next. Its text and suggestions leave the table once its Notes are added.

## Alternatives

| Option | Why not |
| --- | --- |
| Let the model divide the text | It would have to read all of it twice, and a wrong cut is hard to see |
| A job that runs after the page closes | It could spend money when nobody is looking, and needs its own recovery |
| Half-price batches that take up to a day | Only one provider has them. Worth another look for very large notebooks |
| One review for everything | It would hold more than a thousand Notes, and one mistake would hold up all of them |

## Consequences

Pasted words now stay in the library file until their source is added or dropped. A backup made meanwhile keeps them for good. Changes made during a review are saved since [Decision 0074](0074-saved-reviews.md). Sorting stops when the reader leaves the page. While it runs, no other answer can be asked for.

## Verification

[SRC-01 to SRC-08](../test-suites/02-library-and-imports.md#importing-notes). A private page of 227,000 characters divided into its 95 sources in about 0.1 seconds in a local browser on 2026-12-24. No real model has sorted a long paste.

## Revisit

Revisit when a real run shows that 12,000 characters or three requests are the wrong size, or when readers want to add several sources at once.
