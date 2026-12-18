# 0020. Hybrid ranking

**Status** Proposed

## Context

A paraphrase can share no words with the right passage. A semantic neighbor can also miss an exact quotation.

## Decision

Compare keyword order, reciprocal rank fusion and the [weighted ranking example](../ai/README.md#rank-search-results). Start with explicit signals that a reader can inspect. Keep exact lookup available.

## Consequences

Weights depend on comparable signal scales. Favor simpler ordering if evaluation shows unstable scores or worse recall.

## Verification

Use [RANK-01 and SIDE-03](../test-suites/03-writing-sidebar.md).
