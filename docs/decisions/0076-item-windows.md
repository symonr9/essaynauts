# 0076. Open an item over the list it came from

**Status** Accepted as a direction, details proposed. On 2026-12-25 the maintainer asked which pages would be better as a modal window that scrolls and keeps its actions in a compact foot, and approved the five below. Revises the pages for one thing in [0063](0063-fewer-pages.md).

## Context

Opening one Quote replaced the whole list. Coming back meant finding the place again, and most visits last a few seconds. The page of a short Quote was nearly empty, with its actions spread over two rows in the middle.

## Decision

1. **Four things open in a window.** They are a Note of any kind, New Note, an entry of the Field Journal, and Discoveries. A book, an essay and the import stay pages, because readers work in them for longer and they have tabs or an editor of their own. Subjects were a fifth until [they were removed](0082-no-subjects.md).
2. **The address still names the item.** Back closes the window and Forward opens it again. A reload, a bookmark or a new tab shows the same item as a full page.
3. **The page underneath stays as it was.** It keeps its scroll position, tab, filters and unsaved words. After a change in the window, its list is read again when the window closes. Since [0087](0087-journal-spreads.md) the Field Journal turns with the steps in its window.
4. **The title and the actions stay in view.** Only the middle scrolls. Simple actions are icons and the others keep a word. Below 48rem all of them are icons in one row, each with its full name for a screen reader.
5. **A phone gives the window the whole screen.**
6. **There is one window.** A link to another item shows it in the same window with a way back to the first. Closing leads to the page underneath from any depth.
7. **Closing asks about unsaved words.** This follows the rule for every dialog in [0058](0058-focused-layout.md). The browser's Back, a link and the steps of the Field Journal do not ask. The words wait in the tab and are there when the item opens again.

## How it works

The router of Next.js shows a second page beside the first through a [parallel slot](https://nextjs.org/docs/app/api-reference/file-conventions/parallel-routes) and [intercepting routes](https://nextjs.org/docs/app/api-reference/file-conventions/intercepting-routes) in `src/app/@window`. Both ways to open an item render the same component, which puts its top, messages and actions into the window when there is one.

Each entry in the browser's history holds the address of the page underneath and how many steps away it is. One press on Close leads straight there, and Back from another page can lead to a window with the right page under it.

## Alternatives

| Option | Why not |
| --- | --- |
| A dialog held in the state of each list | Back would leave the list, an item could not be linked or reloaded, and every list would need its own copy. |
| Change the address by hand under a dialog | The router would not know the address, so links inside the window and Forward would show the wrong page. |
| A panel at the side | It leaves less room for long Quotes and needs a second design for phones. |
| Only make the pages more compact | The reader would still lose the list. |

## Consequences

The page underneath stays in memory while a window is open, one page at most. It is read again after a change, with the same bounded request as before. A search, a sign that an essay is open and a request for designs are no change. After a reveal in Discoveries it is read once more when the designs are done. Two copies of a part can be on the page at once, so their IDs are made for each copy. A page underneath reads its address through `usePageSearch`, because the browser's address belongs to the window.

The import of notes moved from `/notes/import` to `/import/notes`, because the old address reads like the one of a Note and opened a window. Older links lead to the new address.

Saving on the full page for a new Note leads to the list of Notes with the saved one in a window over it.

Next.js 16.5.3 reports an empty query for every address it shows in a window. Its router then loads everything a second time, and leaves the page if a tab was in its address. `src/proxy.ts` answers with the query that was asked for, in the header `x-nextjs-rewritten-query`. That header is not a documented interface, so a test checks that a window opens without a reload and without further requests.

No permission or stored value changes.

## Verification

UI-15 and UI-16 in [private writing](../test-suites/01-private-writing.md), in `tests/browser/item-windows.spec.ts`. The windows were looked at in Chromium at 1280 and 320 pixels. They have not been tried on a real phone or with a screen reader.

## Revisit

Try removing the header from `src/proxy.ts` after each upgrade of Next.js. Revisit if readers often reload a window to get the full page, or if work inside one regularly grows past a few minutes.
