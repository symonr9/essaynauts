# Stage 1F handoff

A reader can find a prompt for any book, chosen books or a reading period, start an empty draft from it and test a claim against their own saved words.

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`.
3. Take the first open row below, then continue with [1G](web-app.md#1g-book-worlds-and-field-journal). Commit and push after each logical piece.

## State of each task

| Task | Status | Evidence and remaining work |
| --- | --- | --- |
| F01 | Verified | PRM-01 in `prompts.test.ts` covers period ends, missing dates and other readers. |
| F02 | Needs human | PRM-04 in `prompts.test.ts` and `prompts.spec.ts` finds no repeats. Readers must judge whether the prompts feel different. |
| F03 | Verified | PRM-02 in both files saves, sets aside and starts from a prompt, then loses its Quote. |
| F04 | Verified | CHAL-01, CHAL-02 and WIKI-03 in `prompts.spec.ts`. |
| F05 | Verified | Reflections reopen with their question and words. DESK-01 in `foundation.spec.ts` covers the tour. |

Separate code, security and interface reviews found no way to reach another reader's records. Their main findings are fixed, and each has a check:

- A Quote moved to Trash could still show on the Prompts page.
- A claim taken from two lines joined their words together.
- Challenging other words while a reflection was being saved could lose the new one.
- The guided example asked readers to test a claim its own passage disproved.

Also open for the stage:

- **Needs human:** read ten prompts in a row and mark any two that would get the same answer.
- **Maintainer:** review the prompt wording and [Decision 0055](../decisions/0055-prompts-and-challenges.md).

## Where the code lives

| Part | Location |
| --- | --- |
| Prompt catalog, choice and page | `src/features/prompts` |
| Challenge questions | `src/features/connections/shared/challenges.ts` |
| Challenge form | `src/features/connections/client/reflections.tsx` |
| Tour and guided example | `src/app/shell` |
