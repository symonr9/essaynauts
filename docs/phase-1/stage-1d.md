# Stage 1D handoff

A reader can create subjects, link writing both ways, choose a main essay, record dated reflections and download all their writing. [Subjects were removed](../decisions/0079-no-subjects.md) on 2026-12-29. The rest still applies.

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`.
3. Continue with the [1E tasks](web-app.md#1e-sidebar). Commit and push after each logical piece.

Use synthetic writing until the maintainer approves the [stored records and export format](../decisions/0053-linked-writing.md).

## State of each task

| Task | Status | Evidence and remaining work |
| --- | --- | --- |
| D01 subjects, links and main essay | Verified | WIKI-02 in `connections.test.ts` and `connections.spec.ts`. Renaming, unlinking, Trash and permanent deletion keep every other record. |
| D02 follow a backlink from unsaved text | Verified | ED-06 in `journey.spec.ts`. The link waits for the save. A failed save keeps the writer on the page. |
| D03 dated reflections and export | Verified | WIKI-03 and WIKI-04. Starting a reflection from a highlight arrives in 1F. |

Separate reliability, security and interface reviews found no way to reach another reader's records. Their main findings are fixed:

- The export could include words from a citation the writer had removed.
- A reflection sent twice after a lost reply was saved twice.
- Two tabs could correct the same reflection without seeing each other's words.
- Unsaved text stayed in the tab after its subject or Note was deleted for good.

The image attachment check FILE-01 failed once during a full run and then passed in every repeat. The cause is unknown, so look at its trace if CI reports it.

Chromium and WebKit pass the 1D checks. Firefox does not start on the development computer, so CI runs it.

Also open for the stage:

- **Needs human:** linking and reflecting with a screen reader.
- **Maintainer:** approve the stored records and the `essaynauts-writing` export format.

## Where the code lives

| Part | Location |
| --- | --- |
| Subjects, links, reflections and export | `src/features/connections` |
| Saving before a link is followed | `useSafeLinks` in `src/app/shell/shell.tsx` |
| Table added | `drizzle/0004_connections.sql` |
