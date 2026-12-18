# 0016. Measure before enforcing performance budgets

**Status** Proposed

## Context

An idle laptop and a shared CI runner can report different times for identical code. A fast aggregate can also hide one reader waiting behind a large job.

## Decision

Use repeatable synthetic profiles and the [candidate budgets](../scalability.md#candidate-performance-budgets). Compare the same operations and report cache state, failures, and per-account results. Use deterministic assertions in routine CI. Measure time separately on a documented environment.

## Consequences

Controlled runs take time and maintenance. Treat the candidate numbers as hypotheses until the maintainer approves a baseline, sample size, and variance policy. Revisit them when supported devices, workload mix, or storage behavior change.

## Verification

Use [SCALE-01, SCALE-07, and SCALE-10](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
