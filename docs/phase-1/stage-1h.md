# Stage 1H handoff

Phase 1 works end to end from an installed copy on a development computer. It is not ready to release. A person still needs to try it on a clean computer, and the maintainer needs to approve what it stores.

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`.
3. On Windows, run `npm run package:test`. It installs a separate test copy, checks it and removes it.
4. Work through [what people need to check](#what-people-need-to-check).

## State of each task

| Task | Status | Evidence and remaining work |
| --- | --- | --- |
| H01 | Needs human | `tests/browser/journey.spec.ts` follows the main path of the [offline journey](examples.md) on the installed files and refuses every outside browser request. One [step](#steps-the-installed-journey-leaves-out) is left out. The tray menu and a clean computer need a person. |
| H02 | Needs human | The worlds checks pass on the installed files, and the [large library](#large-library) was measured. BW-22 needs two reviewers. |
| H03 | Needs human | Four separate reviews covered all of Phase 1, and four more read the fixes and this record. Their [findings](#what-the-final-reviews-found) are fixed or listed below. |

## Release checklist results

The [checklist](README.md#release-checklist) stays unticked until a person confirms each item.

| Item | What ran | What is missing |
| --- | --- | --- |
| Installer | Install, start, upgrade while running, an upgrade that fails at its last step, return to the earlier version and removal | A clean Windows computer, the tray by keyboard, a signed installer |
| Profiles and migrations | DESK-02 and LOCAL-01 through LOCAL-05. A failed upgrade leaves the library unchanged. | A library that the installed new version cannot upgrade |
| Offline journey | The main path on the installed files, including a forced stop and the exported Markdown | The [left out step](#steps-the-installed-journey-leaves-out), a run with the computer's network off, and opening the export in other programs |
| Failed save and upgrade | Retry, copy and download after a failed save. A clear page after a failed upgrade. | A full disk and sudden power loss |
| Accessibility | Keyboard, focus, contrast, zoom, reflow, both themes and reduced motion. Chromium runs on the development computer and the installed files. Firefox and WebKit run in [CI](https://github.com/symonr9/essaynauts/actions/workflows/checks.yml). | A screen reader, an input method editor and a touch screen |
| Large library | [Measured below](#large-library) | Several [required measurements](#not-measured), agreed gates and the slowest computer to support |
| Book Worlds and art | Checks for BW-01 through BW-21 except BW-10 run on the source. The pages in `worlds.spec.ts` also run on the installed files. | BW-10, the gallery compared with its source premises, and BW-22, the review without labels |

## Steps the installed journey leaves out

[The planet that changes](examples.md#revisit-a-changed-planet) is the one step left out. Checks on the source cover parts of it.

`journey.spec.ts` has a second journey since 2026-12-22. It covers the guided example, bold text and a table, linking a Note to Trust, finding a passage by its words, a challenge beside an unrelated Note, and a failed save while following a link. The two journeys use separate libraries. Nobody has run the whole list in one.

## Large library

500 books, 2,000 Quotes and 10,000 essays, with a quarter of the essays about one book. Windows 11, i7-1165G7, 16 GB, Chromium, production build. Each target came from the [budgets](../scalability.md#candidate-performance-budgets) and is not yet agreed.

| Action | Samples | Middle result | 95 in 100 within | Target | Met |
| --- | ---: | ---: | ---: | ---: | --- |
| Save and unlock one essay | 400 | 6 ms | 8 ms | 250 ms | Yes |
| Design one batch of 40 | 184 | 133 ms | 270 ms | none | |
| Save while designs are made | 124 | 116 ms | 204 ms | 250 ms | Yes |
| Type one letter while designs are made | 248 | 5 ms | 16 ms | 50 ms | Yes |
| Find essays by title * | 40 | 58 ms | 65 ms | 300 ms | Yes |
| Find Quotes by words * | 40 | 23 ms | 31 ms | 300 ms | Yes |
| Find Quotes with no match * | 40 | 23 ms | 28 ms | 300 ms | Yes |
| List books * | 40 | 2 ms | 3 ms | 300 ms | Yes |
| List worlds * | 40 | 22 ms | 31 ms | 300 ms | Yes |
| Open the crowded world * | 40 | 8 ms | 13 ms | 300 ms | Yes |
| List the Field Journal * | 40 | 8 ms | 11 ms | 300 ms | Yes |
| Offer a prompt * | 40 | 8 ms | 10 ms | 300 ms | Yes |
| Show the books page | 10 | 217 ms | 233 ms | 1000 ms | Yes |
| Show the worlds page | 10 | 369 ms | 423 ms | 1000 ms | Yes |
| Show the Field Journal | 10 | 330 ms | 367 ms | 1000 ms | Yes |
| Open a draft from the list | 20 | 247 ms | 270 ms | 300 ms | Yes |
| Type one letter | 248 | 9 ms | 20 ms | 50 ms | Yes |
| Preview a Goodreads file of 500 rows | 1 | 107 ms | 107 ms | none | |
| Import one batch of rows | 10 | 77 ms | 101 ms | none | |
| Find essays, 20 searches at once * | 20 | 270 ms | 678 ms | 300 ms | **No** |
| Start the server after a forced stop | 5 | 920 ms | 970 ms | none | |

Rows marked * time the server's reply and leave out drawing the result. Rows with few samples are only a first look.

One target was missed. Twenty title searches sent at the same moment wait for each other, because one process answers them in turn. One reader types one search at a time, which stays within the target. Decide whether this matters before several people share a server.

The first full run found a fault that a small library hid. One crowded world used every creature name, and the server kept retrying the same designs. Creatures now get a number when a name is used, and the retry stops.

### Not measured

The [release checklist](README.md#release-checklist) asks for more than this run covers:

- Cold launch from the shortcut to a usable page. The server start above is only part of it.
- Typing, saving, searching and exporting while an import runs.
- Searching and exporting while designs are made.
- Moving around the map, exporting a very long essay, and memory use.
- A slower computer.
- SCALE-01, SCALE-02, SCALE-04 and SCALE-10 as [written](../test-suites/10-scalability.md).

Run `npm run test:scale` to repeat it. These are results from one computer and no promise about others.

## What the final reviews found

No review found a way to lose confirmed writing. These problems are fixed. Each has a check except the development searches, which rely on one setting in `next.config.ts`:

- After Essaynauts quit, an open tab would send its next edit to any program that took the same port.
- Saving again after a lost reply, even after closing and reopening the form, could add the same book, Note or essay twice, or make a writer look like a second writer. Changing the form first still adds a second record, so no words are dropped.
- Words typed while a newer version was loading could disappear.
- A file over 10 MB could arrive without its last rows and still look complete.
- Switching views could undo a picture that arrived while the question was open.
- When the disk is full, a download may fail too. The text can now also be copied.
- The package named files from private folders.
- A development session could print searches from a private copy.
- The Essays page could not search titles.
- A creature's outline arrived just after an essay opened and moved the page, so a press could land on the wrong control.
- Forty creatures with no free design could keep every newer one waiting.

`tests/browser/recovery.spec.ts` and `tests/unit/request-boundary.test.ts` hold most of the checks.

## What the maintainer needs to decide

1. **Stored formats.** Approve the tables, essay format, export format and saved world recipes before anyone uses a real library. See [0051](../decisions/0051-essay-content.md), [0052](../decisions/0052-library-records.md), [0053](../decisions/0053-linked-writing.md) and [0056](../decisions/0056-drawn-worlds.md).
2. **The shared port.** One [risk](../decisions/0049-local-session.md#when-another-program-takes-the-port) remains on computers with more than one account.
3. **Release.** Choose the platforms that block a release, a signing certificate and the measured gates.
4. **Trash.** Subjects are deleted at once, after a warning. [Emptying Trash](../decisions/0040-trash.md) now takes one action.
5. **Storage check.** Removed from Settings on 2026-12-21. Its server route remains as the smallest record for storage and access tests.
6. **Reveal motion.** New arrivals move only when an essay unlocks one. Decide whether reading milestones should too.
7. **Anecdotes.** The sidebar never suggests them. [0032](../decisions/0032-notes-and-essays.md) allows an opt-in later.

The [other open decisions](../decisions/README.md) are marked as proposed.

## What people need to check

- Install and remove Essaynauts on a clean Windows computer with no developer tools.
- Use every tray action with the keyboard.
- Use [the window](../decisions/0057-desktop-window.md) on two screens with different scaling, and start Essaynauts on a computer without WebView2.
- Use each page with a screen reader.
- Write with an input method editor, and paste from Firefox.
- Import one real Goodreads export.
- Drag a Quote on a touch screen.
- Run the [blind art review](stage-1g.md#run-the-blind-review).
- Judge whether the prompts feel different from each other.
