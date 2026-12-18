# 0018. First-class highlights

**Status** Accepted

## Context

A phone scan often contains more text than the reader wants to cite. Copying the phrase into a second passage loses the connection to its surroundings.

## Decision

Make a sentence or phrase independently searchable, annotatable and citable within a saved passage. Keep personal notes separate. The proposed range representation appears in the [passage example](../ai/contracts.md).

## Consequences

Edits can move a selection. Revisit anchoring if repeated wording makes corrections unreliable.

## Verification

Use [HL-01 and HL-02](../test-suites/02-library-and-imports.md).
