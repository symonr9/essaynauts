# Stage 1B handoff

A writer can start an essay, format it or edit its Markdown, quit, reopen it offline and download it. The stage is **In progress**. Finish the open work below before starting [1C](web-app.md#1c-library-and-imports).

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`. CI also runs Firefox and WebKit. To repeat that, install both and set `ALL_BROWSERS=1`.
3. Take the first open row below. Commit and push after each logical piece.
4. Run `npm run package:test` on Windows after changing the launcher, installer or server start. A Linux cloud session cannot run it. Record that gap and continue with web work.

## State of each task

| Task | State | Evidence and remaining work |
| --- | --- | --- |
| B01, B04 | In progress | Essays, stable routes and one reserved creature survive restarts and a forced stop. Add a browser check that inserts the seeded Quote, restarts and finds the citation intact. |
| B02, B08a | In progress | `essay-format.test.ts` covers conversion both ways, unfinished source, unknown formats and citations. The [stored format](#stored-format) needs the maintainer's approval. Relinking a renamed reference works in the API and has no control yet. |
| B03, B03a | In progress | `save-queue.test.ts`, `essays.test.ts` and `writing.spec.ts` cover SAVE-01 and SAVE-02. Measure bytes written with a long essay. |
| B03b | In progress | Recovery points, retention, damaged essays and repair pass on synthetic copies. Repeat LOCAL-04 with essays and images. Interrupt a conversion. |
| B05, B06 | In progress | Failed saves stay open and downloadable. Leaving and Quit are refused until text is safe. Offer a blank essay from the last tour page. |
| B07, B08, B08c | In progress | Toolbar, shortcuts, tables, lists, footnotes, preview, pasting and focus mode exist. Add actions beside a selection. Add browser checks for focus mode, tables and keyboard use of the toolbar. |
| B08b | In progress | The server cleans, limits and serves images and builds the ZIP. Add a browser check that attaches one, sets its description and opens the export. |
| B09 | In progress | Each essay keeps its sidebar state. Check the editor and essay list in both themes, at zoom and at 320 pixels. |
| B10, B10a | In progress | Unlock, completion, the 100-word floor, types and the 500-word target pass. The maintainer should confirm [what counts](#word-count). |
| B11 | In progress | Archive, Trash, restore and deletion with a choice for each Fauna pass. Emptying works one page at a time. |

Also open for the stage:

- A fresh independent review of everything after `09c7b11`. None has run on this stage.
- STRIDE updates for pasted content, image files and ZIP export.
- **Needs human:** writing with a native input method, and using the editor and save status with a screen reader.

## Stored format

Each essay holds `{ "v": 1, "mode": "visual" | "source", "content": … }`. Only one form exists at a time. Visual content uses the editor's JSON. Source mode keeps the exact characters. Markup the editor does not know is shown as plain characters and exported unchanged. An essay with a newer `v` or an unknown element opens for download only.

Use synthetic essays until the maintainer approves this format. Changing it later needs a migration.

## Word count

Both views use the same count. Quotations, headings, tables, code and footnotes written by the reader count. The title, image descriptions, raw HTML and reference entries added by **Insert Quote** do not. Words follow the Unicode rules in `Intl.Segmenter`, so "gate-keeper" is two words.

## Where the code lives

| Part | Location |
| --- | --- |
| Format, conversion, citations and limits | `src/features/essays/shared` |
| Saving, recovery points, images, Trash and routes | `src/features/essays/server` |
| Editor, save queue, sidebar and lists | `src/features/essays/client` |
| Turn taking between tabs and waiting before Quit | `src/server/platform/writers.ts` |

## Limits to know

- Text typed just before using the browser's Back button is saved in the background. If that save fails, the text waits in the tab until the essay opens again. Closing the tab loses it.
- Permanent deletion overwrites the text in the library file. Copies made before an upgrade and files already downloaded are not changed.
- A remote image is never requested. The writer attaches a file to replace it.
- Safari takes focus in the middle of an editor command. Changing the document at that moment crashes the page. The footnote cases in `writing.spec.ts` cover this, so run them in WebKit after changing the editor.
- Results come from one Windows 11 development computer. The writing checks pass there in Chromium and WebKit. Firefox does not start on it, so Firefox results come only from CI. The paste check supplies its own clipboard data, so also paste from a real page in Firefox. Two WebKit keyboard checks for the skip link fail on Windows.
