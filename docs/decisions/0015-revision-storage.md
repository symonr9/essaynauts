# 0015. Bound revision growth without losing recovery history

**Status** Proposed

## Context

Keeping every autosave forever as a complete copy multiplies storage use. Keeping only the latest version would undermine recovery, citations, and publication history.

## Decision

Compare periodic full checkpoints plus ordered changes with a full-snapshot baseline. Keep the current local draft independently recoverable. Before compacting, identify every revision required for pending sync, merge bases, named versions, citations, recovery copies, and approved publications. Verify replacement data before retiring any eligible history.

## Consequences

Replaying changes adds read cost and makes format upgrades harder. Retention periods, checkpoint frequency, and deletion rules remain open. Test compaction on synthetic data until those policies are agreed. Keep full snapshots if the measured savings do not justify the recovery risk.

## Verification

Use [SCALE-08 and SCALE-09](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
