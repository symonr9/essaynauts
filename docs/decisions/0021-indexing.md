# 0021. Indexing short selections

**Status** Proposed

**Revised on 2026-12-22.** Passages, highlights and thoughts are indexed separately, without surrounding text. See [0065](0065-library-search.md).

## Context

The phrase “your candlesticks” gives little clue that a reader saved the line as an example of mercy. One vector for a whole chapter can bury the line.

## Decision

Index the passage, selection and reader note separately within their permissions. Compare the selection alone against a bounded window from its authorized parent. Split long passages at sentence boundaries with offsets. Version the segmentation policy and embedding model together.

## Consequences

Additional vectors cost storage and rebuild time. Drop the window if it adds false associations or cannot respect narrower permissions.

## Verification

Use [SIDE-03 and SIDE-04](../test-suites/03-writing-sidebar.md).
