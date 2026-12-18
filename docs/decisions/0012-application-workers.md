# 0012. Separate interactive requests from background work

**Status** Proposed

## Context

A long import or stalled AI request can consume resources needed by a writer saving a draft. Running everything in a request keeps deployment simple but makes work hard to resume after an interruption.

## Decision

Start with a modular monolith. Keep the web application and workers in one codebase with shared ownership and validation rules. Persist jobs with the changes that require them. Run workers separately, with bounded retries, fair scheduling across accounts, and limits by job type. Keep local editing independent of the queue.

## Consequences

A durable queue adds operational work. Track queue age, retry counts, connection use, and progress by job type. Consider separate services only if independent worker scaling cannot isolate a measured bottleneck.

## Verification

Use [SCALE-06 and SCALE-07](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
