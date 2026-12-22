# 0051. Keep essay content safe from paste to deletion

**Status** Proposed. In use since stage 1B, awaiting maintainer review. Implements [0001](0001-local-saves.md), [0015](0015-revision-storage.md), [0040](0040-trash.md) and [0045](0045-tiptap.md). The [stored format](../phase-1/stage-1b.md#stored-format) needs its own approval.

## Context

An essay holds text from many places. A writer types it, pastes it from web pages, attaches photos and opens it in two tabs. Saves can arrive late or fail after the page has closed. Each case can lose words, leak details or leave private files behind.

## Decision

1. **One tab writes.** The server remembers which tab has the turn. Every save also names the revision it was written on, and the server refuses a stale one.
2. **Unsaved text outlives its page.** If an essay closes before its save succeeds, the tab keeps trying and Quit waits. Reopening continues that text only if nothing newer was saved. Otherwise the newer version opens and the writer can download or discard the other.
3. **Pasted content is rebuilt.** The editor keeps only known elements. Values that reach a style or a loop must come from a short list or a small range. Remote images become placeholders and are never requested.
4. **Images are rewritten.** The server copies only the parts that draw the picture. It records a file before writing it and keeps the record until the file is gone, so no private image is left without a way to find it.
5. **Deletion reports what happened.** Text, recovery points and records go in one transaction. If another program holds an image, the writer is told and the next start removes it. Earlier audit entries lose the essay's identity.

## Threats and checks

Scope covers the pasted text, the image upload, the ZIP, the tabs, the essay store and the asset folder. Sessions and requests are covered in [0049](0049-local-session.md). Scores use DREAD out of 50 and describe the risk before the control.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| E1 | Spoofing. Another tab saves as the writer. | 22 | Writer turn and revision check | SAVE-02 |
| E2 | Spoofing. A copied reference name claims a source it does not quote. | 18 | Exact words must match the saved Quote | ED-08 |
| E3 | Tampering. A late save replaces newer text. | 35 | The text is captured when its page closes. Its revision decides whether it can continue. | SAVE-01, SAVE-02 in `leaving.spec.ts` |
| E4 | Tampering. Pasted table alignment adds styles that cover the page. | 24 | Allowed values at paste and at save | ED-08 in `writing.spec.ts` and `essay-limits.test.ts` |
| E5 | Tampering. Switching views drops text silently. | 30 | Raw text is kept in view, an unchanged switch back is exact while the page is open, and a notice lists what was left out | ED-08 in `essay-limits.test.ts` and `writing-tools.spec.ts` |
| E6 | Repudiation. Nobody can tell whether a Fauna was kept. | 12 | The deletion entry records the outcome without the essay | TRASH-02 |
| E7 | Disclosure. A photo keeps its location. | 30 | Images rebuilt on the server, including data between scans and after the end | FILE-01 |
| E8 | Disclosure. Deleted images or text stay on disk. | 33 | Records outlive files, overwritten pages and a truncated log | TRASH-02 |
| E9 | Disclosure. Opening an essay contacts a website. | 28 | Placeholders, no remote requests and a content policy | AUTO-06 |
| E10 | Denial of service. Unusual text freezes or exhausts the application. | 24 | Linear scans, limits on table spans, nesting and ZIP size | SCALE cases in `essay-limits.test.ts` |
| E11 | Elevation. Pasted scripts run with access to the library. | 34 | Fixed elements, safe link schemes and a content policy | ED-08 |

Elevation does not apply to the asset folder or ZIP because neither runs content. File names come from stored records, so a request cannot choose a path.

## Limits

- Copies in `recovery/` made before an upgrade can still hold removed text.
- Closing the tab discards text that never reached the server. The browser warns first.
- The ZIP is built in memory and stops at 200 MB of images. The text can still be downloaded.
- The large-image and locked-file checks use synthetic failures. A real photo from a phone and a file held by another Windows program are untested.

## Alternatives

Merging two versions automatically could mix sentences nobody wrote together. Sweeping the asset folder for unknown files could delete images after an older library is restored, so cleanup follows records instead.

Revisit when sync, sharing or imported documents add a second source of changes.
