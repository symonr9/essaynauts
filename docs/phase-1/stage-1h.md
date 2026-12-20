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
| H01 | Needs human | `tests/browser/journey.spec.ts` follows the [offline journey](examples.md) on the installed files with every outside request refused. The tray menu and a clean computer need a person. |
| H02 | Needs human | The worlds checks pass on the installed files, and the [large library](#large-library) was measured. BW-22 needs two reviewers. |
| H03 | Needs human | Four separate reviews covered all of Phase 1, and two more read the fixes. Their [findings](#what-the-final-reviews-found) are fixed or listed below. |

## Release checklist results

The [checklist](README.md#release-checklist) stays unticked until a person confirms each item.

| Item | What ran | What is missing |
| --- | --- | --- |
| Installer | Install, start, upgrade while running, interrupted upgrade, return to the earlier version and removal | A clean Windows computer, the tray by keyboard, a signed installer |
| Profiles and migrations | DESK-02 and LOCAL-01 through LOCAL-05. A failed upgrade leaves the library unchanged. | A failing upgrade through the installer itself |
| Offline journey | The whole journey on the installed files, including a forced stop and the exported Markdown | Opening the export in other programs |
| Failed save and upgrade | Retry, copy and download after a failed save. A clear page after a failed upgrade. | A full disk and sudden power loss |
| Accessibility | Keyboard, focus, contrast, zoom, reflow, both themes and reduced motion in three browser engines | A screen reader, an input method editor and a touch screen |
| Large library | [Measured below](#large-library) | Agreed gates and the slowest computer to support |
| Book Worlds and art | BW-01 through BW-21 | BW-22, the review without labels |

## Large library

500 books, 2,000 Quotes and 10,000 essays, with a quarter of the essays about one book. Windows 11, i7-1165G7, 16 GB, Chromium, production build. Each target came from the [budgets](../scalability.md#candidate-performance-budgets) and is not yet agreed.

| Action | Middle result | 95 in 100 within | Target | Met |
| --- | ---: | ---: | ---: | --- |
| Save and unlock one essay | 6 ms | 8 ms | 250 ms | Yes |
| Design one batch of 40 | 138 ms | 285 ms | none | |
| Save while designs are made | 118 ms | 199 ms | 250 ms | Yes |
| Type one letter while designs are made | 5 ms | 17 ms | 50 ms | Yes |
| Find essays by title | 56 ms | 61 ms | 300 ms | Yes |
| Find Quotes by words | 22 ms | 33 ms | 300 ms | Yes |
| Find Quotes with no match | 22 ms | 27 ms | 300 ms | Yes |
| List books | 2 ms | 4 ms | 300 ms | Yes |
| List worlds | 25 ms | 29 ms | 300 ms | Yes |
| Open the crowded world | 8 ms | 13 ms | 300 ms | Yes |
| List the Field Journal | 8 ms | 9 ms | 300 ms | Yes |
| Offer a prompt | 8 ms | 11 ms | 300 ms | Yes |
| Show the books page | 214 ms | 229 ms | 1000 ms | Yes |
| Show the worlds page | 395 ms | 517 ms | 1000 ms | Yes |
| Show the Field Journal | 329 ms | 365 ms | 1000 ms | Yes |
| Open a draft from the list | 239 ms | 265 ms | 300 ms | Yes |
| Type one letter | 10 ms | 19 ms | 50 ms | Yes |
| Preview a Goodreads file of 500 rows | 110 ms | 110 ms | none | |
| Import one batch of rows | 80 ms | 98 ms | none | |
| Find essays, 20 searches at once | 243 ms | 649 ms | 300 ms | **No** |
| Start the server after a forced stop | 959 ms | 1035 ms | 3000 ms | Yes |

One target was missed. Twenty title searches sent at the same moment wait for each other, because one process answers them in turn. One reader types one search at a time, which stays within the target. Decide whether this matters before several people share a server.

The first full run found a fault that a small library hid. One crowded world used every creature name, and the server kept retrying the same designs. Creatures now get a number when a name is used, and the retry stops.

Not measured: frame times on the map, export of a very long essay, memory use and slower computers.

Run `npm run test:scale` to repeat it. These are results from one computer and no promise about others.

## What the final reviews found

No review found a way to lose confirmed writing. These problems are fixed, and each has a check:

- After Essaynauts quit, an open tab would send its next edit to any program that took the same port.
- Saving again after a lost reply could add the same book, Note or essay twice, or make a writer look like a second writer. Changing the form first still adds a second record, so no words are dropped.
- Words typed while a newer version was loading could disappear.
- A file over 10 MB could arrive without its last rows and still look complete.
- Switching views could undo a picture that arrived while the question was open.
- When the disk is full, a download may fail too. The text can now also be copied.
- The package named files from private folders.
- A development session could print searches from a private copy.
- The Essays page could not search titles.

`tests/browser/recovery.spec.ts` and `tests/unit/request-boundary.test.ts` hold most of the checks.

## What the maintainer needs to decide

1. **Stored formats.** Approve the tables, essay format, export format and saved world recipes before anyone uses a real library. See [0051](../decisions/0051-essay-content.md), [0052](../decisions/0052-library-records.md), [0053](../decisions/0053-linked-writing.md) and [0056](../decisions/0056-drawn-worlds.md).
2. **The shared port.** One [risk](../decisions/0049-local-session.md#when-another-program-takes-the-port) remains on computers with more than one account.
3. **Release.** Choose the platforms that block a release, a signing certificate and the measured gates.
4. **Trash.** It empties one page at a time. Subjects are deleted at once, after a warning.
5. **Storage check.** Settings still shows the small word test from 1A. Keep it or remove it.
6. **Reveal motion.** New arrivals move only when an essay unlocks one. Decide whether reading milestones should too.
7. **Anecdotes.** The sidebar never suggests them. [0032](../decisions/0032-notes-and-essays.md) allows an opt-in later.

The [other open decisions](../decisions/README.md) are marked as proposed.

## What people need to check

- Install and remove Essaynauts on a clean Windows computer with no developer tools.
- Use every tray action with the keyboard.
- Use each page with a screen reader.
- Write with an input method editor, and paste from Firefox.
- Import one real Goodreads export.
- Drag a Quote on a touch screen.
- Run the [blind art review](stage-1g.md#run-the-blind-review).
- Judge whether the prompts feel different from each other.
