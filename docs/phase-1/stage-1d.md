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

## Before closing the stage

- Build the screens, then run the browser checks for WIKI-02, WIKI-04 and ED-06.
- Add decision 0053 with its threat table. Cover ownership of both ends of a link, removed reflections and private text in the export.
- Get fresh reliability, security, code and interface reviews.
- **Maintainer:** approve the stored records and the `essaynauts-writing` export format before they hold real writing.
