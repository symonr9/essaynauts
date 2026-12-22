# 0026. Reader control and traceability

**Status** Proposed

**Revised on 2026-12-22.** Three presets and **Why this match?** are in use. Custom weights, visible scores and search history are not built. See [0065](0065-library-search.md).

## Context

Readers need control over score visibility, ranking and how to trace a quote back to its source. A permanent record of search text would expose private reading habits.

## Decision

Offer a display-only score toggle, adjustable presets and a source trail. Compare [three layouts](../ai/preferences.md). Keep personal history optional and separate from restricted records of provider attempts.

## Consequences

Detailed controls can distract from writing. Revisit defaults after checking whether readers can explain a match, change it and restore the original order.

## Verification

Use [RANK-02 and RANK-03](../test-suites/03-writing-sidebar.md).
