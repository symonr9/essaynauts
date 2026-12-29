# 0058. Give the essay room and share one set of controls

**Status** Proposed, in progress on `feat/focused-layout`. The maintainer approved the direction and the mockups on 2026-12-20. Revises the screen layout in [0041](0041-prototype-and-components.md) and the sidebar placement in [0054](0054-writing-sidebar.md).

## Context

A writer scrolling a long essay lost the title and the sidebar, while a top bar, a prompt card, a books panel and linked writing took room above the text. List pages showed every filter at once, used text buttons to change views and archived or trashed an essay on one click. Each page solved these problems its own way.

## Decision

1. **The essay keeps one thin header in view.** Title, book and Fauna art, save status, Challenge, Focus, the sidebar toggle and an options menu stay at the top with the formatting toolbar. Download, Copy and Properties sit in the options menu. The views (Visual, Markdown and Preview) sit at the end of the toolbar, which spans the page above the sidebar.
2. **One sidebar toggle, in one place.** The button at the end of the header hides and shows the sidebar. The sidebar has no close button of its own. It stays beside the writing position and scrolls on its own. Linked writing, books and residents move into its Properties tab. A setting chooses whether new essays start with it shown.
3. **No top bar.** The theme switch and the profile label move to the foot of the navigation rail, which collapses to icons. The theme switch has a row of its own above Settings and the collapse button. The rail's state is a reader setting, because the desktop window starts each launch with an empty browser profile.
4. **Shared controls.** Every page uses the same icon tooltip, overflow menu, icon switch for views and sort orders and filter bar from `src/ui`, and the same page header and help button from `src/features/help`. Search is one compact box that says **Search**, with its full purpose in its accessible name. It stays in view and other fields sit behind Filters, which shows how many apply. Pressing the chosen sort turns it around, and its tooltip says the order and direction, such as **Date added DESC**. Icon buttons have no border, and tooltips appear after a short pause. Icons come from lucide-react behind the existing `Icon` names.
5. **Ask before moving an essay.** Archive, unarchive, Trash and restore open a confirmation from the essay's menu. Permanent deletion keeps its own dialog.
6. **Help is one page per area for now.** A question mark opens a short dialog from one catalog. A click outside closes it, as Escape and its X do. Phase 2 can add guided pages there without touching the screens.
7. **Home is a short summary.** One request returns counts, the essay to continue, up to four recent worlds, Field Journal progress and eight weeks of new Notes and essays. It returns titles and names only, and each part has a fixed limit. Four indexes in the layout migration keep its counts fast as a library grows.
8. **Status and help text say what happened, not where.** The save status reads **Saved**, and the tour, import, word tools and sign-in gate drop lines about the device, accounts and connections. Messages that report a missing image or a full disk still name the device, because the reader has to act on it.

**Revised on 2026-12-21.** The essay text fills its panel at every window width, with a small margin, and the sidebar is narrower. The options menu can archive or delete the essay, and both ask first. **Delete** moves it to Trash. Home puts **Continue writing** beside four counts, with recent worlds and the Field Journal underneath. Fields for short values such as a number, an email address or a folder keep a short width. The maintainer asked for this and for the pages in [0063](0063-fewer-pages.md).

**Revised on 2026-12-24.** The Filters panel is one row of small controls on every list page, and it wraps on a narrow screen. Reading status is a plain list there. The large status picker stays in the form where a reader records their progress. The maintainer found the old panel too big.

**Revised on 2026-12-29.** The maintainer asked for less empty space on the search page and a choice of grid or list. Its results are cards side by side at first, with the same **View** switch as Notes and Essays. They are [one collection](0065-library-search.md), no longer divided by type. The toolbar is one row, or two on a phone, and every control in it is 40 pixels high. Icons in the toolbar and on the cards have one size. The box still stops at a readable width, as the maintainer asked before.

**Revised on 2026-12-25.** Every dialog closes on a click outside, Escape and its X. A dialog asks first when the reader typed or chose something that is not saved, because one stray click would lose it. Discarding there also lets go of the draft, so the words do not return in the next empty form. A form's own **Cancel** asks the same question. It closed at once until later that day, when the maintainer asked for a question before anything typed is dropped. On a page, **Discard changes** asks too. While a save runs, the window stays until it ends. Text from a page the reader left without closing the form comes back as before. **New prompt** and **Import notes** moved into **New** on Home. The maintainer asked for this. UI-10 covers it.

**Revised on 2026-12-25, a second time.** The maintainer found the app cluttered and approved a list of changes from a review of every page.

- **Cards share one edge.** Everything on a card lines up with the same padding, bands along its side or foot included. A Library card holds the cover and its words, and the world it grew into runs along the foot. Its residents stand beside their count in one line, so a world without any leaves no gap. A Note or an essay opens from anywhere on its card. A Note's card names its work and up to three tags.
- **Icon buttons come first.** A repeated or minor action is an icon with a tooltip and a full accessible name. The main action of a page keeps its words, and so does a choice that an icon cannot explain. Since 2026-12-28 the same holds inside cards and the writing sidebar: a small component has one row of icons and no stack of buttons with words. Forms, confirmations and offers to try again keep their words, because a wrong guess there costs more. So do **Mark complete** and **Unlock Fauna**, because unlocking happens once and cannot be undone. A finger sees no tooltip, so an action that starts a model names it in words beside the icon. **Challenge my thinking** is an icon beside a sentence that says what it does.
- **The order of a list is a menu.** It names the order in words, and one button beside it turns the order around. This replaces the row of sort icons. The count and the Select button share the row with Search.
- **A phone has its places along the foot.** A bar holds six places under a slim strip with the theme and Settings. A window lower than 30rem, such as one at a high zoom, keeps them above the page, where they cover nothing.
- **Forms put the essentials first.** Adding a work starts with its title, author and status. The rest sits under **More details**. That section began closed. The maintainer asked for it to be open from the start later that day. Once closed, it says what it holds. A new Note offers up to four works in progress and suggests tags. Ctrl+Enter saves it, and Alt+N starts one from any page.
- **A Note shows what it has.** What it lacks is one row of buttons under its words. A section that the reader opens stays for that visit, and holds focus.
- **Home pairs what is being read with the four newest Notes.** The Notes come from the Notes list, so Home's own summary still holds no written words.

Alt+N does nothing while a text field has focus, because some keyboards type a letter with it. A single key was considered and left out, because it would fire by accident for people who use speech input. UI-12 to UI-14 and LIB-34 to LIB-36 cover these changes.

The full-width text makes long lines on a wide screen. The maintainer prefers the room. Revisit if readers find long lines tiring.

**Revised on 2026-12-29, a second time.** Every row of tabs looks like folder tabs. The chosen one opens onto the page below it, and the others are filled. The maintainer asked for this after [trying tabs at the left](0079-theme-grounds.md#tried-and-left-out).

## Alternatives

| Option | Reason against it now |
| --- | --- |
| Material UI icons | They need `@mui/material` and Emotion, a second styling system for icons alone. |
| Native `title` tooltips | They do not appear on keyboard focus and cannot be dismissed with Escape (WCAG 1.4.13). |
| Popover hints and anchor positioning only | Interest invokers and anchor positioning are not yet widely available. The controls use the popover where present and position themselves from script. |
| Remember layout in browser storage | The desktop window clears its profile at every start. |

## Consequences

Tests that found controls by their old text buttons need the menus, switches and new names. Each list page takes the shared filter bar, so a change to it reaches every page at once.

## Verification

Cases: UI-02, UI-03, UI-04, UI-12 to UI-14 and ED-09 in [private writing](../test-suites/01-private-writing.md), SIDE-05 in [the writing sidebar](../test-suites/03-writing-sidebar.md), LIB-07 and LIB-34 to LIB-36 in [the library](../test-suites/02-library-and-imports.md), BW-23 in [Book Worlds](../test-suites/05-book-worlds.md) and TRASH-03 in [files and privacy](../test-suites/07-files-and-privacy.md).

Results on 2026-12-20, from the `feat/focused-layout` working tree on Windows 11 with Playwright's Chromium:

- The 27 new browser checks failed on a build made before the page changes. Only the UI-03 choice-detail check passed there, because that shared change was already in the build.
- On the final build all 115 browser checks and 319 Jest tests passed. The editor and the Essays list were checked in both themes at 1440, 720 and 320 pixels wide, and the Field Journal at 320.
- Two Jest checks were confirmed to fail when the archived-draft filter or the hidden-book rule was removed.
- One full run failed CHAL-02 once. It passed 10 of 10 repeated runs on this build and on the earlier build, so the cause is unknown.

Not checked: screen readers, Windows High Contrast in a real session, 200% zoom, and browsers other than Chromium.

Open:

- Fixed after review: Home's weeks were seven-day steps from the reader's first Monday. After a daylight saving change the last week ended an hour early, so work started in the last hour of Sunday was missing from the chart. The page now sends its nine local Mondays and the server counts between them.
- Fixed in Phase 2: Field Journal entries showed a hidden book's title. They now say **A hidden book** (BW-24).
- Fixed in Phase 2: a failed book or link change was not shown after switching sidebar tabs, and a half-typed tag or Quote search was lost when the sidebar hid (SIDE-06).
