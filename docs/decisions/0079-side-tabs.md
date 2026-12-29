# 0079. Stand tabs beside their panel and let every ground follow the theme

**Status** Proposed. On 2026-12-29 the maintainer asked for every background to follow Day and Night, for left tabs like those in Settings where they fit, and for a small prompt card on the Essays page. The choice of pages and the details below await review. Revises the tabs in [0063](0063-fewer-pages.md) and the prompts in [0055](0055-prompts-and-challenges.md).

## Context

Settings lists its categories down the left, which is easy to scan. Essays and Notes had five tabs in a row above a toolbar, and a work had four. Some places kept a black sky in Day: the art in the essay header, the empty place for Fauna, the Library map and a system of worlds. The button that leaves focus was black by day and white by night.

## Decision

1. **Left tabs go where a page holds several lists or forms that a reader moves between.** Essays, Notes and the page of a work have them from 70rem wide. Each tab has an icon.
2. **A narrower window keeps the row.** It stays in the top of the page as before.
3. **The toolbar of a list belongs to its panel.** It stands beside the tabs, so a tab never moves when one list has a toolbar and the next has none. Both stay in view while the list scrolls.
4. **Every ground follows the theme.** The sky, its stars, the sun of a system and the empty place for Fauna have colors for each theme in `globals.css`. No part of a page asks for Night by itself. The scene of a world is a drawing with a sky of its own, so it looks the same in both.
5. **A small prompt sits under the tabs of the Essays list.** It can draw another prompt, start a draft or open the prompt page with the same prompt. A narrow window shows it above the list. It keeps to what the reader last chose under **Custom**.

## Where left tabs were left out

| Place | Reason |
| --- | --- |
| Library, Field Journal and Search | Each is one list with filters and views, so a column would take room from the cards. |
| Writing sidebar | It is too narrow for a second column. |
| Imports | Their steps come in order, and tabs would suggest that any can come first. |
| Adding a work, a note or an essay | Each form is short, and tabs would hide a required field. |
| Windows over a list | They are at most 48rem wide. |

## Consequences

The panel is about 15rem narrower, so a wide window shows one card fewer in each row. Drawing the small prompt counts as seeing it, like any other prompt, and the card keeps its question until the app closes or the reader asks for another. It keeps its quote too while Essays is open. After a visit to another page, the same question may come with another quote. Opening Essays sends one more request, which reads the same bounded selection as the prompt page.

Revisit if readers miss the room for cards, or if the small prompt uses up new prompts too soon.

Open: resizing across 70rem moves the tabs and the toolbar to another place in the page, so a control there loses focus. Typed words stay.

## Verification

UI-17 and UI-18 in [private writing](../test-suites/01-private-writing.md) and PRM-06 in [prompts](../test-suites/04-reading-prompts.md), in `tests/browser/day-and-night.spec.ts`. The first four checks failed on the build before this change. Pages were looked at in Chromium in both themes at 1440, 820 and 390 pixels. Not checked: a screen reader, and 200% zoom by hand.
