# 0002. Preserve overlapping edits

**Status** Accepted

## Context

Two devices can edit a draft while disconnected. Keeping only the last upload can discard newer work. Asking the writer to resolve every difference interrupts writing even when the edits affect unrelated paragraphs.

## Decision

Compare each version with the revision the edits started from. Merge changes to independent blocks. If edits overlap, keep the server version in the synced draft and preserve the complete device draft as a private recovery copy. Tell the writer how to open it. Retrying the same save must return the same outcome.

## Consequences

The writer may need to reconcile two copies. Both versions remain available, and a delayed acknowledgment cannot clear newer edits. Revisit finer-grained merging if recovery copies frequently interrupt writers.

## Verification

Use the [sync and recovery cases](../test-suites/06-accounts-and-sync.md#acknowledgments-merge-and-recovery) to exercise lost responses, retries, independent edits, and overlapping changes.
