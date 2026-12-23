# When is a draft saved on this device?

Show **Saved** only after local storage commits the edit. Once sync exists, the same transaction must record the pending upload. The confirmation says nothing about whether a second device can open that edit.

Suppose the writer saves "April", changes it to "May" and the write fails. Export should still contain "May" while reopening the last confirmed save restores "April". The editor must identify which save succeeded.

## Can I browse every autosave?

Phase 1 keeps internal recovery data without a version history screen. If you type “June” while “May” is being saved, the confirmation for “May” cannot certify “June”. [Decision 0015](../decisions/0015-revision-storage.md) sets a recovery point every five active minutes and before a risky conversion. Keep a rolling 24 hours of recovery points and protect the latest committed draft and required references. The [local recovery plan](../phase-1/README.md#local-recovery) covers tests for interrupted conversions, full disks and overlapping edits. [SAVE-01](../test-suites/01-private-writing.md) is checked on synthetic essays. Use [Trash](../decisions/0040-trash.md) to restore a removed essay or Note.

## What if I leave while a save is running?

The text is captured when its page closes and the tab finishes the save. If that fails, the tab keeps trying and Quit waits. If another tab saved something newer, that version opens and the older text is offered as a download. A late save once replaced an essay with the version from when it was opened. The checks in `tests/browser/leaving.spec.ts` prevent that. [0051](../decisions/0051-essay-content.md) explains the rules.

## What if I type before the page has finished opening?

The title field can appear a moment before saving is ready. A title typed in that gap once stayed on screen as Saved and was never stored. The editor now shows it as not saved yet and saves it once it can. The SAVE-01 check in `tests/browser/writing.spec.ts` types the title as the field appears.

## What if I open the essay twice?

The second tab opens read-only. While storage is available, the active editor starts saving after 400 ms idle or two seconds of continuous editing. A save starting is different from a confirmed write. If the disk fills, copy the current text or export elsewhere before closing. [SAVE-02](../test-suites/01-private-writing.md) passes for two tabs, a stale save and a damaged essay. Filling a real disk is untested.

A tab that hears of a newer version opens it in place of its own. If reading that version fails, for example because Essaynauts just stopped, the tab keeps the text it has. It once went back to the text from when the essay was opened, which is a blank page for a new essay. It also asked again many times a second. The confirmed save was not affected. Two SAVE-02 checks in `tests/browser/leaving.spec.ts` cover this.

## Where does the draft live?

In Phase 1 the browser talks to Next.js on the same computer. The server uses Drizzle to write a SQLite file in the reader's application data directory. Closing the browser or clearing its data must leave committed drafts intact. Clearing a profile on disk or losing the device can still destroy the only copy.

For example, after a confirmed edit, quit the local server, clear browser data and restart Essaynauts offline. The same document and revision should reopen. An aborted transaction should leave that revision unchanged. The same revision should also survive if the server is forced to stop right after the confirmation. [W-01](../test-suites/01-private-writing.md#first-milestone-smoke-test) covers both. Forced stops pass on a development computer. Clearing browser data and quitting the installed app have not been repeated with an essay. Sudden power loss is a separate risk with no planned check yet.

## Could the same editor run on Netlify?

Yes, as a future option. The editor and writing rules can be shared. A hosted edition would need authenticated access, a PostgreSQL adapter and its own migrations. Installing a hosted build would not transfer a local library or provide offline sync.

## What if a reply is lost?

The page repeats the same request with the same identity, and the server recognizes it. One book stays one book. If another program has taken Essaynauts' port, the tab [checks first](../decisions/0049-local-session.md#when-another-program-takes-the-port) and sends nothing. `tests/browser/recovery.spec.ts` covers both.

## Evidence and status

[Decision 0001](../decisions/0001-local-saves.md) sets the requirement. [ED-01, W-01 and W-02](../test-suites/01-private-writing.md#first-milestone-smoke-test) have automated checks in `tests/browser/writing.spec.ts` and `tests/unit/essays.test.ts`. `tests/browser/writing-tools.spec.ts` covers its citation. [Decision 0034](../decisions/0034-local-desktop.md) requires reopening the installed application independently of browser data. [Decision 0037](../decisions/0037-local-nextjs-sqlite.md) selects the local stack. LOCAL-01 and LOCAL-02 cover access and migration failures. Recheck this page if the storage engine, hosting plan or save acknowledgment changes. See the [current results](../phase-1/stage-1b.md#state-of-each-task).
