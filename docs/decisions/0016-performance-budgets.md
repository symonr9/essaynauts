# 0016. Measure before enforcing performance budgets

**Status** Phase 1 targets accepted for planning. Benchmark conditions and enforced release thresholds remain proposed.

## Context

An idle laptop and a shared CI runner can report different times for identical code. A fast aggregate can also hide one reader waiting behind a large job.

## Decision

Use repeatable synthetic profiles and the [candidate budgets](../scalability.md#candidate-performance-budgets). Compare the same operations and report cache state, failures, and per-account results. Use deterministic assertions in routine CI. Measure time separately on a documented environment.

For the installed offline build target a cold start under 3 seconds, typing under 50 ms, confirmation within 1 second of a pause, and local search and draft opening under 300 ms each. The draft goal tightens the earlier 500 ms candidate. Test 500 books and 10,000 essays together. Check the full offline journey and target WCAG 2.2 AA. Measure separately from service workloads.

## Consequences

Controlled runs take time and maintenance. Treat the candidate numbers as hypotheses until the maintainer approves a baseline, sample size, and variance policy. Revisit them when supported devices, workload mix, or storage behavior change.

## Verification

Use [SCALE-01, SCALE-07, and SCALE-10](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
