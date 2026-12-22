# 0024. Retrieval evaluation

**Status** Proposed

**Revised on 2026-12-22.** A first synthetic set exists. It has no held-out part yet. See [0065](0065-library-search.md#evidence).

## Context

A convincing example cannot establish how well ranking works across a library.

## Decision

Label synthetic exact, paraphrase, ambiguous, repeated and no-match queries. Hold out a set by book. Compare the fraction of relevant items in the first five results and reciprocal rank of the first relevant hit by query type. Record latency, cost and index size separately.

## Consequences

Labels require review. Revisit the set when new source types arrive. Treat any unauthorized hit as a failure regardless of averages.

## Verification

Use [SIDE-03 and RANK-01](../test-suites/03-writing-sidebar.md).
