# 0015. Bound revision growth without losing recovery history

**Status** Accepted for efficient autosave, internal recovery and no visible version history in Phase 1. The storage algorithm and retention settings remain proposed.

## Context

Keeping every autosave forever as a complete copy multiplies storage use. Keeping only the latest version would undermine recovery, citations, and publication history.

## Decision

Keep the latest committed draft recoverable on its own. Coalesce rapid edits and bound the time a continuously active writer waits for a save. Flush before following a backlink, switching drafts or quitting through the launcher. Preserve unfinished composition. Track edits made during a write. An older success cannot mark later typing as saved. Reject stale revisions and preserve the open text for retry and export after failure. Follow [0001](0001-local-saves.md).

Avoid retaining a complete document for every autosave. Keep recovery data separate from undo and the reader's deliberate dated reflections. Phase 1 offers no revision browser, named versions or restore-to-revision controls. Trash restores a removed item. Reconsider visible history later without promising that every edit is retained.

## Proposed storage experiment

Compare periodic full checkpoints plus ordered changes with a full-snapshot baseline. Keep the current local draft independently recoverable. Before compacting, identify every revision required for pending sync, merge bases, named versions, citations, recovery copies, and approved publications. Verify replacement data before retiring any eligible history.

## Consequences

Replaying changes adds read cost and makes format upgrades harder. Retention periods, checkpoint frequency, and deletion rules remain open. Test compaction on synthetic data until those policies are agreed. Prefer a current snapshot and bounded recovery checkpoints if added complexity brings little measured benefit. Do not enable destructive compaction until retention and reference rules are settled.

## Verification

Run [SAVE-01, W-01 and W-02](../test-suites/01-private-writing.md). Compare bytes written, retained size, save latency and reopen time with the same long draft and edit trace. Interrupt a checkpoint and recover the last commit. Use [SCALE-08 and SCALE-09](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
