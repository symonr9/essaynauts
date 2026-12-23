# Stage 1C handoff

A reader can add books, keep Quotes and other Notes, highlight words, tag anything, import a Goodreads export and reveal what it earned. Essays can be linked to books and started from a Note.

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`.
3. Take the first open row below, then continue with [1D](web-app.md#1d-connections). Commit and push after each logical piece.

Use synthetic books until the maintainer approves the [stored records](../decisions/0052-library-records.md).

## State of each task

| Task | State | Evidence and remaining work |
| --- | --- | --- |
| C01 | Verified | `library.test.ts` and LIB-01 in `library.spec.ts` cover manual entry, editions, search and one planet for each book. |
| C02 | Verified | All four kinds of Note survive restarts. Exact words and the reader's thoughts stay apart. |
| C03 | Verified | `anchor.test.ts`, LIB-03 and HL-01 cover tags, highlights chosen by keyboard, corrections and confirming a highlight's place. |
| C04, C05 | Verified | `imports.test.ts` covers damaged files, limits, cancelling, interruption and stale approval. A preview and import of 3,000 synthetic rows took about 10 seconds on the development computer. |
| C06, C06a | Verified | A later export asks about values both sides changed. Old and undated files ask about every change. |
| C06b | Verified | Discoveries can be revealed one at a time or together, and wait until then. Their art arrived in [1G](stage-1g.md). |
| C07 | Verified | An essay shows each chosen or cited book once. First start and finish are recorded once. |
| C08 | Verified | Notes move to Trash, return with their links or are deleted. The guided example saves nothing. LOCAL-04 repeats with a library and an open import. |

Separate reliability, security, code and interface reviews of `03c779f` found four ways to lose or replace a reader's words, and about 40 smaller issues. The four are fixed and each has a regression check:

- Ticking a book in the preview could approve a comparison made before a later edit.
- Finding a Quote's book also saved the unfinished Note.
- Words typed while a form was saving disappeared.
- Saving highlight thoughts or edition details could replace newer ones from another tab.

Chromium and WebKit pass the library checks. Firefox does not start on the development computer, so CI runs it.


Also open for the stage:

- **Needs human:** highlighting, importing and the new forms with a screen reader.
- **Maintainer:** approve the stored records and decide how books move to Trash.

## Where the code lives

| Part | Location |
| --- | --- |
| Books, editions, tags and discoveries | `src/features/library` |
| Notes, highlights and All quotes | `src/features/notes`. `shared/anchor.ts` follows a highlight through a correction. |
| Goodreads file, preview, matching and apply | `src/features/imports` |
| Paged lists and unsaved form text | `src/ui/paged.tsx`, `src/ui/use-draft.ts` |
| Tables added | `drizzle/0002_library.sql`, `drizzle/0003_note_page.sql` |

## Limits to know

- The essay sidebar offers to link a copied quotation to its source only if that Quote is among the 50 newest. Search finds the rest.
- Applying a large import slows as the library grows, because matching reads all books again for each group of 50.
- A public Goodreads export may use columns or values that the synthetic files lack. Check one real export before release.
