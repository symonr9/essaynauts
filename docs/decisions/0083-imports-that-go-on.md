# 0083. Keep an import going when its page is left

**Status** Accepted as a direction on 2026-12-29. The maintainer asked for an import to persist once it starts, with drafts, and for answers to be remembered when the reader leaves. Details proposed. Revises the parts of [0071](0071-paste-and-sort-notes.md) and [0073](0073-many-sources.md) that stop sorting with the page.

## Context

Sorting a long paste can take many minutes. Leaving the page stopped it, and a paste that was not sorted yet lived only in the tab. A closed tab could cost the text, the names the reader had corrected and a request that was already paid for.

## Decision

1. **The box is saved.** Its text, the chosen book and the sources it was divided into are one row in the library, written a moment after each change. The row has a revision. A tab that began from an older one cannot write over it, also after leaving and coming back, and the reader chooses which one to keep.
2. **A paste is in one place at a time.** When it is sent, it moves from the box into the list of imports in the same write. If sorting fails while the page is open, it moves back. If the page is gone, or another tab has filled the box, it stays in the list with the reason.
3. **Sorting belongs to the app and not to the page.** It goes on when the page is left or closed. Quitting the app cuts it short. It goes on the next time Import notes is open, because opening the app alone should send nothing.
4. **The model that was chosen is the only one that may go on.** Its name stands beside each paste that waits. With AI off, or another provider or model chosen since, sorting stops and says so.
5. **One request line for sorting.** Pastes and long imports take turns. The reader’s own questions to AI have another line and never wait for it.
6. **A restored library sends nothing by itself.** What waited in the backup waits for the reader.

## Alternatives

- Keeping drafts in the browser would need no table. It is one more place with private text, it is not in a backup, and clearing the browser loses it.
- Going on as soon as the app starts would finish sooner. Notes would then go to a provider without anyone looking.
- Going on with whichever model is chosen now is simpler. A reader who picked a model on their own computer for these notes might then send them elsewhere without knowing it.

## Trade-offs

Pasted text that was never imported stays in the library and its backups until the reader clears the box. The box is limited to 1,000,000 letters, twice what one import takes, so that a text that is too long can be shortened another day.

A page that shows progress asks for it every two seconds while something is being sorted.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Disclosure. Notes go to another provider than the one chosen for them. | The model’s name is stored with the paste and compared before every round | NF-15 in `note-runs.test.ts` |
| Disclosure. An old library sends notes after a restore. | The restore clears what was wanted | NF-15 in `note-runs.test.ts` |
| Disclosure. Words stay in the file after they are cleared. | The space is overwritten, and so is its log | NF-16 in `note-runs.test.ts` |
| Tampering. Two tabs overwrite each other. | The revision is compared in the same write | NF-16 in Jest and Playwright |
| Denial of service. Sorting repeats and spends without end. | A round that settles nothing ends the run, a limit is waited for once, and a run that failed waits for the reader | NF-15, SRC-06 |
| Denial of service. A very large draft fills the disk. | Limits on letters, sources and bytes | NF-16 in `note-runs.test.ts` |
| Repudiation. Nobody can tell that notes were sent while no page was open. | Each request and its end are in the activity log, as before | NF-02 |
| Spoofing, elevation. | The new routes sit behind the [local session](0049-local-session.md), and every read and write names its owner | LOCAL-01, NF-16 |

## Limits

- A change made less than a second before the tab closes can be lost, after a warning.
- The reason for a failure is forgotten when the app closes. The paste stays.
- No real model has sorted notes in the background yet. The checks use a stand-in.

## Revisit

Revisit if readers want sorting to go on as soon as the app starts, or when a hosted edition runs without an open app.
