# 0062. Let connections earn their own discoveries

**Status** In progress on `feat/phase-2`. The maintainer approved building artifacts and celestial events and writing rules for the other categories on 2026-12-21. The rules for those others are proposals. The stored record is this record's choice and needs approval before readers rely on it.

**Amended on 2026-12-30.** Rule 1 holds for artifacts and events. Planets and Flora are now earned by counting works and Notes. See [0088](0088-planets.md). [0089](0089-life-on-planets.md) lets time and events change a creature that was already found. It earns no new find.

## Context

Reading earns Flora and writing earns Fauna. Nothing marks the two habits Essaynauts cares about most: returning to an idea with evidence, and putting two books side by side. The [roadmap](../roadmap.md#phase-2-discoveries) listed seven categories and asked what earns each one, how repeats work and how a collectible differs from scenery.

## Rules for every category

1. One action earns it, and the reader can say which. Nothing is earned by time, streaks, counts or chance.
2. It is found once for its source. Undoing and repeating the action finds nothing new.
3. It stays when the writing it came from is deleted. The link to that writing goes.
4. It never unlocks a feature, changes a planet or alters Flora and Fauna.
5. Scenery belongs to a world and has no journal entry. A discovery has a name, a date and a source.

## Categories

| Category | What earns it | Once for each | State |
| --- | --- | --- | --- |
| Artifact | The first saved reflection that rests on a Quote from a book | Book | Built |
| Celestial event | Completing an essay about two or more books | Essay, and pair of books | Built |
| Ruin | A reflection that revises an earlier claim on the same subject | Subject | Proposed. Needs another action, because [subjects are gone](0082-no-subjects.md). |
| Mineral | Highlighting a passage and citing that highlight in an essay | Book | Proposed |
| Geological formation | Finishing every book the reader owns in a series | Series | Proposed. A later volume must not take it back. |
| Unusual weather | Completing an essay that cites a counterexample | Essay | Proposed. Needs a way for the reader to mark one. |
| Mysterious structure | Choosing a main essay for a subject with three linked records | Subject | Proposed. Needs another action, as above. |

## How the first two work

- A reflection with Quotes from three books can find three artifacts. A Quote with no book finds none.
- An essay about several books finds one event, for the first pair without one in the order the books were added. The next essay about them finds the next pair. Fifty linked books would otherwise earn 1,225 events at once.
- Books count when the writer links or cites them, as they do for Fauna. A cited book counts while the saved text still quotes it. The link behind a quotation that was taken out is kept, so undo can bring it back. This is checked at each save, and a Quote counts from the moment it is added. An essay that was not saved since this rule came keeps its earlier links until then, and unfinished Markdown can leave a book out until its reference reads again.
- Neither has a rarity tier. Each comes from a choice, not a draw.
- Reflections and essays finished before this release earn nothing by themselves. Saving another reflection, or returning an essay to Draft and completing it again, does.
- The design is drawn and saved with the reflection or the completion. It costs a few lookups, so the separate step that designs plants and creatures is not used.
- They live in their own table. Planets, residents, encounters and the Flora and Fauna counts cannot change by accident.
- A hidden book is not named. The entry says "A hidden book".

## Trade-offs

A name can repeat once a reader has most of the 84 names in a category. An artifact is an object and not a species, so a repeat is accepted. Entries have no nickname, observation or page of their own yet. The Home filter lists only books with plants or creatures, so an artifact from another book is found by search. Since [0087](0087-journal-spreads.md) artifacts and events have spreads of their own and can be favorites.

## Verification

DISC-01 to DISC-03 run in `tests/unit/wonders.test.ts` and `tests/browser/journal.spec.ts`. Whether readers enjoy these or find them distracting was not tested.

## Revisit

Revisit before building a third category, or if readers write shallow reflections to fill the journal.
