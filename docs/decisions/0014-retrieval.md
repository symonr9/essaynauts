# 0014. Compare keyword and semantic retrieval

**Status** Proposed

**Revised on 2026-12-22.** The desktop app uses SQLite full-text search and a local model. See [0065](0065-library-search.md). The PostgreSQL plan below remains for a hosted edition.

## Context

A writer may recall a phrase exactly or remember only an idea. Exact matches and paraphrases need different evaluation examples. Indexing private text also creates storage and permission obligations.

## Decision

Start with PostgreSQL full-text search. Compare it with a combined keyword and pgvector search using labeled passages. Index only current eligible revisions, pin the model and dimensions for each index version, and refresh changed material in batches. Recheck access even while deletion or rebuilding is pending. Keep keyword search available during outages.

## Consequences

Semantic retrieval adds provider costs, rebuild work, and index storage. Keep it only where it improves source relevance. Evaluate a dedicated search service if profiling shows persistent contention after query and index tuning.

## Verification

Use [SCALE-04 and SCALE-05](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
