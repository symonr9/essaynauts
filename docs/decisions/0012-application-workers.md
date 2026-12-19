# 0012. Separate interactive requests from background work

**Status** Accepted for the Phase 1 modular monolith and responsive local writing. Separate workers and durable queues remain proposed.

## Context

A long import or stalled AI request can consume resources needed by a writer saving a draft. Running everything in a request keeps deployment simple but makes work hard to resume after an interruption.

## Decision

Ship one [local Next.js application](0037-local-nextjs-sqlite.md). Group behavior by feature. Each module owns its rules, use cases, data access contracts and tests. Routes and screens validate inputs and call use cases. Only server adapters access Drizzle, files and process services. A module uses another module's public operations instead of reaching into its tables or components. Keep reusable interface controls independent of storage and feature rules.

For example, unlocking Fauna records the eligible essay revision and unique discovery in the same transaction, whether or not the reader completes the essay. Book Worlds can then resolve the specimen without delaying the save. Bound imports and indexing in batches. Artwork, search and optional inference can fall behind while writing and export continue. See the [module boundaries](../architecture.md#module-boundaries).

## Proposed background processing

Measure contention before adding a separate worker or queue. If durable jobs become necessary, persist them with their triggering changes, bound retries and concurrency, and preserve owner isolation. A launcher supervising a local server does not require a distributed service architecture.

## Consequences

A durable queue adds operational work. Track queue age, retry counts, connection use, and progress by job type. Consider separate services only if independent worker scaling cannot isolate a measured bottleneck.

## Verification

Check the [foundation backlog](../phase-1/stage-1a.md) and [SCALE-01](../test-suites/10-scalability.md) locally. For future workers use [SCALE-06 and SCALE-07](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
