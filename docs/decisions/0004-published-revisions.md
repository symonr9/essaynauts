# 0004. Publish an approved revision

**Status** Accepted for the design of future sharing

## Context

A writer may want to share an essay and continue revising it in private. A link to the latest draft could expose an unfinished paragraph on the next save.

## Decision

Require the writer to approve a specific synced revision and its selected citations. Serve a snapshot of that selection until the writer replaces or withdraws it. Editing the draft leaves the published copy unchanged.

## Consequences

A correction requires another approval. The application must track which revision readers see and prevent stale requests from restoring a withdrawn version. Revisit the design before adding collaborative publishing.

## Verification

Use [P-01 through P-04](../test-suites/08-public-sharing.md) to compare the approved revision with later edits, replacement, withdrawal, and changes to cited material. Sharing remains outside the first pilot.
