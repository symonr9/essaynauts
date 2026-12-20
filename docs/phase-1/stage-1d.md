# Stage 1D handoff

Stage 1D is in progress. The records, server operations and export work. The screens do not exist yet, so readers cannot use them.

## State of each task

| Task | Status | What is left |
| --- | --- | --- |
| D01 subjects, links and main essay | In progress | Subjects list and page. A "Linked writing" panel on Notes, essays and subjects. |
| D02 follow a backlink from unsaved text | In progress | `useSafeLinks` in `src/app/shell/shell.tsx` already saves before following a link and stays if the save fails. Prove it in a browser with a real backlink. |
| D03 dated reflections and export | In progress | Screens to save, compare, correct and remove a reflection, and a button for the export. |

Unit tests in `tests/unit/connections.test.ts` cover the server side of WIKI-02, WIKI-03 and WIKI-04. No browser check or independent review of 1D has run.

## Where the code lives

| Part | Location |
| --- | --- |
| Subjects, links, reflections and export | `src/features/connections` |
| Tables added | `drizzle/0004_connections.sql` |

A link has no direction and reads the same from both ends. A subject's main essay is always one of its links. Trash hides a link without removing it. A reflection keeps a copy of its evidence and says when the Quote has changed. Correcting its wording keeps the original date.

## Fix first: findings from the last 1C review

A fresh reviewer read the 1C fixes at `b193858` without running anything. These are not fixed or reproduced yet. Write a failing check for each before changing it.

1. **An undated import can hide that its values may be newer.** `saveLink` in `src/features/imports/server/imports.ts` keeps the older file's date. The next dated file then updates without asking. Store no date when the batch has none.
2. **Choosing a Quote's book again erases its edition.** See `onPick` and "Not from a book" in `note-form.tsx`, and `changeNote` in `notes.ts`.
3. **Setting a field back to its old value during a save is lost.** `clear(sent)` in `src/ui/use-draft.ts` must compare the latest shown value of every sent field.
4. **A row that joins an earlier, unselected row can become a second copy of the book.** `proposeAgain` ignores earlier rows in the file, and the index in `applyImport` misses books added in the same group.
5. **A first undated import fills blanks without asking.** `careful` in `previewImport` needs an earlier import to be true. The import page promises a question.

Smaller ones:

- `applyImport` uses row copies read before the group started, which can cause a false conflict.
- Applied rows still count as selected after a conflict.
- "Save highlight" accepts a double press.
- A new tag seems to disappear after Edit and Cancel on a Note.

## Before closing the stage

- Build the screens, then run the browser checks for WIKI-02, WIKI-04 and ED-06.
- Add decision 0053 with its threat table. Cover ownership of both ends of a link, removed reflections and private text in the export.
- Get fresh reliability, security, code and interface reviews.
- **Maintainer:** approve the stored records and the `essaynauts-writing` export format before they hold real writing.
