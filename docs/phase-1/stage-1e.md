# Stage 1E handoff

A writer can find Quotes by scope, insert all or part of one, look words up without a connection and check a draft for repetition.

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`.
3. Take the first open row below, then continue with [1F](web-app.md#1f-prompts-and-challenges). Commit and push after each logical piece.

## State of each task

| Task | Status | Evidence and remaining work |
| --- | --- | --- |
| E01 | Verified | Scopes in `library.test.ts` and PATH-01 in `sidebar.spec.ts`. No model is involved. |
| E02 | Verified | SIDE-01 in `sidebar.spec.ts` inserts by button, keyboard and drag, then follows the citation to its Quote. |
| E03 | Verified | `words.test.ts` and SIDE-02 in `sidebar.spec.ts`. |
| E04 | Verified | S-04 in `sidebar.spec.ts` holds and fails searches while typing. |

Separate code, security and interface reviews found no leak and no way to reach another reader's records. Their main findings are fixed, and each has a check:

- Inserting a Quote replaced any words selected in the essay.
- Changing views while a citation was being saved could replace the whole essay.
- A looked-up word could be replaced after it had grown into a longer one.
- The installer could not be built, because the script that adds the WordNet terms missed an import.

Chromium and WebKit pass the sidebar checks. Firefox does not start on the development computer, so CI runs it.

Also open for the stage:

- **Needs human:** choosing words and dragging with a screen reader and on a touch screen.
- **Maintainer:** approve [WordNet as the word source](../decisions/0054-writing-sidebar.md).

## Where the code lives

| Part | Location |
| --- | --- |
| Word lookup and repetition | `src/features/words` |
| Word file | `scripts/words.mjs` makes `words/`, which Git ignores |
| Sidebar, Quote cards and dragging | `src/features/essays/client` |
