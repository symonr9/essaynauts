# 0015. Bound revision growth without losing recovery history

**Status** Accepted for efficient autosave, internal recovery and no visible version history in Phase 1. The local recovery policy is accepted. Snapshot and change encoding remain open.

## Context

Keeping every autosave forever as a complete copy multiplies storage use. Keeping only the latest version would undermine recovery, citations, and publication history.

## Decision

Keep the latest committed draft recoverable on its own. Coalesce rapid edits and bound the time a continuously active writer waits for a save. Flush before following a backlink, switching drafts or quitting through the launcher. Preserve unfinished composition. Track edits made during a write. An older success cannot mark later typing as saved. Reject stale revisions and preserve the open text for retry and export after failure. Follow [0001](0001-local-saves.md).

Avoid retaining a complete document for every autosave. Keep recovery data separate from undo and the reader's deliberate dated reflections. Phase 1 offers no revision browser, named versions or restore-to-revision controls. Trash restores a removed item. Reconsider visible history later without promising that every edit is retained.

## Local recovery policy

Start a save after 400 ms idle or two seconds from the first unsaved edit, whichever comes first when storage is available. Do not reset the second timer on each keystroke. Flush on mode change too. Keep one active editor per essay. A second tab opens read-only with a way back to the writer. Check the expected revision at commit even if tab coordination fails.

Create an internal recovery point every five active editing minutes and before a risky conversion. Use a rolling 24-hour recovery window. Keep the current committed document and all required references independently of age. Validate replacement data and retention on synthetic copies before enabling cleanup. Approval of the window does not authorize erasing existing libraries. Trash stays until deliberately emptied.

Follow [the recovery cases](../phase-1/README.md#local-recovery) for disk exhaustion, failed conversions and pre-upgrade copies. Never overwrite a damaged original with a fallback. Recovery on the same device cannot protect against device loss.

## Proposed storage experiment

Compare periodic full checkpoints plus ordered changes with a full-snapshot baseline. Keep the current local draft independently recoverable. Before compacting, identify every revision required for pending sync, merge bases, named versions, citations, recovery copies, and approved publications. Verify replacement data before retiring any eligible history.

## Consequences

Replaying changes adds read cost and makes format upgrades harder. Measure retained size and restore latency with the approved intervals. Test compaction on synthetic data first. Prefer a current snapshot and bounded recovery checkpoints if added complexity brings little measured benefit. Never compact a revision with unknown dependencies.

## Verification

Run [SAVE-01, W-01 and W-02](../test-suites/01-private-writing.md). Compare bytes written, retained size, save latency and reopen time with the same long draft and edit trace. Interrupt a checkpoint and recover the last commit. Use [SCALE-08 and SCALE-09](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
