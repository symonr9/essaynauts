# Stage 1B handoff

A writer can start an essay, format it or edit its Markdown, quit, reopen it offline and download it. The stage is **In progress**. Later stages are built on it. The [current handoff](README.md#stage-handoff) lists them.

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`. CI also runs Firefox and WebKit. To repeat that, install both and set `ALL_BROWSERS=1`.
3. Take the first open row below. Commit and push after each logical piece.
4. Run `npm run package:test` on Windows after changing the launcher, installer or server start. A Linux cloud session cannot run it. Record that gap and continue with web work.

## State of each task

| Task | State | Evidence and remaining work |
| --- | --- | --- |
| B01, B04 | Verified | Essays, stable routes and one reserved creature survive restarts and a forced stop. An inserted Quote keeps its source. |
| B02, B08a | Needs human | Conversion, unfinished source, unknown formats, citations and relinking pass. Switching never asks, says what it left out and gives the exact text back ([0045](../decisions/0045-tiptap.md)). The [stored format](#stored-format) needs the maintainer's approval. |
| B03, B03a | Verified | `save-queue.test.ts`, `essays.test.ts`, `writing.spec.ts` and `leaving.spec.ts` cover SAVE-01 and SAVE-02, including text that outlives its page. |
| B03b | Verified | Recovery points, retention, damaged essays, repair and an interrupted conversion pass on synthetic copies. LOCAL-04 repeats with an essay, a citation and an image. |
| B05, B06 | Verified | Failed saves stay open and downloadable. Leaving and Quit wait until text is safe. Home, the tray and the last tour page open a blank essay. |
| B07, B08, B08c | Verified | Toolbar, selection actions, shortcuts, tables, lists, footnotes, preview, pasting and focus mode pass in Chromium and WebKit. |
| B08b | Verified | `writing-tools.spec.ts` attaches an image, sets its description and opens the ZIP. `essays.test.ts` covers hidden details, interrupted writes and locked files. |
| B09 | Needs human | Sidebar state, both themes and widths down to 320 pixels pass. `writing-focus.spec.ts` covers focus and announcements. A screen reader is untested. |
| B10, B10a | In progress | Unlock, completion, the 100-word floor, types and the 500-word target pass. The maintainer should confirm [what counts](#word-count). |
| B11 | In progress | Archive, Trash, restore and deletion with a choice for each Fauna pass. Emptying works one page at a time. |

Separate reliability, security and interface reviews of `5216442` found 23 issues, including two ways for a closing tab to replace saved text. A fresh review of `85142c8` found five more. All are fixed except the accepted limits in [0051](../decisions/0051-essay-content.md#limits). Each text-loss case has a check that failed before its fix. The last five fixes have not had their own review. The cumulative review in 1H covers them.

Also open for the stage:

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

- Text typed just before using the browser's Back button is saved in the background. If that save fails, the tab keeps trying and Quit waits. Closing the tab loses it after a warning.
- Permanent deletion overwrites the text in the library file. Copies made before an upgrade and files already downloaded are not changed.
- Saving a 50,000-word essay writes about 1 MB, twice its size, because the previous text is overwritten. `essays.test.ts` holds this below 2.5 times. Saving only the changed part would need a new stored format.
- A remote image is never requested. The writer attaches a file to replace it.
- Safari takes focus in the middle of an editor command. Changing the document at that moment crashes the page. The footnote cases in `writing.spec.ts` cover this, so run them in WebKit after changing the editor.
- Results come from one Windows 11 development computer. The writing checks pass there in Chromium and WebKit. Firefox does not start on it, so Firefox results come only from CI. The paste check supplies its own clipboard data, so also paste from a real page in Firefox. Moving an image by cut and paste is skipped in WebKit, whose Windows test build returns an empty clipboard. Two WebKit keyboard checks for the skip link fail on Windows.
