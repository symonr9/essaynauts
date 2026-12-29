# 0063. Keep each thing in one place

**Status** Proposed, in use on `feat/visual-updates`. The maintainer asked for this grouping on 2026-12-21. Revises the page list in [0041](0041-prototype-and-components.md) and the screens in [0055](0055-prompts-and-challenges.md), [0056](0056-drawn-worlds.md) and [0058](0058-focused-layout.md).

## Context

A reader opened a book in the library to rate it, then opened the same book under Worlds to see its planet. Prompts were kept apart from the essays they start, and subjects apart from the Notes they gather. The rail had eight entries, and two of them listed the same books.

## Decision

1. **A book and its world are one page.** The top of the book page shows the cover, the planet and who lives there. **World** is one of its tabs.
2. **The library shows both.** Relaxed cards, Compact grid and List show the cover beside the planet. Map shows planets alone. Filters cover reading status, tags and the kind of world together.
3. **Prompts live with essays.** The essays page has **Essays**, **New prompt**, **Saved prompts**, **Archive** and **Trash**.
4. **Subjects and reflections live with Notes.** The Notes page has **All Notes**, **All quotes**, **All subjects**, **All reflections** and **Trash**. A subject keeps an address of its own and opens [over the list](0076-item-windows.md).
5. **The rail has six entries and Settings.** They are Home, Search, Library, Notes, Essays and Field Journal. Notes stays marked while a subject is open.
6. **The address names the tab.** Reloading, Back and a link all open the same tab. Older addresses lead to the new places.
7. **Home adds anything.** **New** offers an essay, a book or a Note, and opens the same form as the page it belongs to. Tabs on a book page have their own add buttons.
8. **Every page that shows one thing has a Back button.** It sits at the top left and names the page the reader came from, such as Search or the book. Opened directly, it leads to the list the thing belongs to. Lists keep their place. Since [0076](0076-item-windows.md), Notes, subjects, Field Journal entries and Discoveries open in a window over the list, and closing it leads back.
9. **The same actions wherever a thing appears.** A Note can start an essay, be copied or go to Trash from the Notes list and from a book. A book can gain a Quote, a Note or an essay from its page and from every view of the library except Map.
10. **Long sections fold.** Settings and the lower half of a Note open and close by heading and stay as the reader left them. Settings begins with links to its sections.

**Revised on 2026-12-29.** In a wide window the tabs of Essays, Notes and a work [stand down the left](0079-side-tabs.md).

## Alternatives

Keeping both pages and linking them more clearly would leave two lists of the same books to filter and sort. Showing planets only on the book page would lose the map of a whole library.

## Consequences

The list request for books can carry their worlds. It reads one page of worlds in a fixed number of queries, so the plain list costs no more than before. `GET /api/worlds` is gone.

Revisit if readers look for prompts or subjects in the rail, or if five tabs become hard to scan.

## Verification

BW-01, BW-03, BW-25 and BW-26 in [Book Worlds](../test-suites/05-book-worlds.md), LIB-07 in [the library](../test-suites/02-library-and-imports.md) and UI-05 in [private writing](../test-suites/01-private-writing.md).
