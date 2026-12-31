# 0013. Page collections and limit rendered items

**Status** Proposed

## Context

A library view needs titles and reading status before it needs every note or cover. Fetching everything makes initial load grow with the entire collection. Deep offset pages can repeat work.

## Decision

Use cursor pagination with a deterministic sort and unique tie-breaker. Bind the cursor to the query and reauthorize each page. Fetch summary fields first. Load media on demand and render a bounded window of rows when profiling justifies it. Preserve keyboard focus, position, and a way to request the next page. The Field Journal is an exception. See [0087](0087-journal-spreads.md).

## Consequences

Cursors complicate arbitrary page jumps. Windowed lists can disrupt focus and reading order. Prefer ordinary paged lists if they meet the budget or windowing reduces accessibility. Define how concurrent changes affect traversal before promising a stable snapshot.

## Verification

Use [SCALE-02 and SCALE-03](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
