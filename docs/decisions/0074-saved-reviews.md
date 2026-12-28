# 0074. Save a review and add part of it

**Status** Accepted as a direction, details proposed. On 2026-12-24 the maintainer asked to add the Notes they had looked at, keep the others for later and find them again in a list beside the paste box. They also asked for tags on many Notes at once, filters by what comes in or stays out, and the name of the model on the page. This revises point 5 of [Decision 0071](0071-paste-and-sort-notes.md) and the consequences of [Decision 0073](0073-many-sources.md).

## Context

A review lived in its tab. Closing the tab lost the reader's changes and a reply a model may have been paid for. All Notes had to be added at once, so a long review had no good place to stop.

## Decision

1. **Save every review as soon as it is sorted.** Changes follow after a moment. A short paste uses the same table as the sources of a long one, `import_source`, marked as standing alone.
2. **Let the reader decide on each Note.** A Note is not reviewed, put in or left out, and a filter shows one of these. Without any decision, **Add** still takes every Note that is not left out, so a short import needs no extra step.
3. **Add what is put in and keep the rest.** The Notes enter the library and leave the review in one transaction. The rest opens again with works that were just added. A page that missed the answer cannot put an added Note back, because each save leaves out Notes the reader already has. A new work is added once, even when two open reviews name it.
4. **List what is unfinished on Import notes.** **Review in progress** stands beside the paste box, or below it in a narrow window. A long import is one row there and no longer takes over the page.
5. **One tab at a time.** The tab that opened a review last may change it. An older one is told so and saves nothing more.
6. **Keep the address.** It names the open review, so Back and a reload return to it.

## Alternatives

| Option | Why not |
| --- | --- |
| A **Save progress** button | It is easy to forget, and the page would have to warn about closing |
| Add only the selected Notes | A selection is for changing many at once and is easily cleared. A decision has to last |
| Put unreviewed Notes in the library with a mark | Search and answers would use words nobody has checked |
| Merge changes from two tabs | One reader seldom needs it, and a wrong merge would be hard to see |

## Consequences

Pasted words stay in the library file until their Notes are added or the review is deleted. The full paste goes with the first part that is added, so **Back to the text** ends there. A backup made meanwhile keeps them. Up to 50 short pastes can wait. A change made in the last moment before a tab closes can be lost, and the browser warns about it. Each save writes the whole review, which holds at most 2,000 Notes. **Undo** moves added Notes to Trash and does not put them back in the review.

## Verification

[NF-12 to NF-14](../test-suites/02-library-and-imports.md#importing-notes). Only Chromium was tried.

## Revisit

Revisit when saving a very long review feels slow, or when readers work on one review from two devices.
