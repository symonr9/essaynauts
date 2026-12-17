# 0003. Keep writing independent of optional services

**Status** Proposed

## Context

A writer may disable AI, lose connectivity, or change accounts while waiting for a result.

## Decision

Keep typing, local saves, and export independent of search and prompt requests. Before sending any material to a provider, check the active account, source permissions, and consent for the requested use. Limit the request to eligible material. Discard results that belong to an earlier account or draft revision.

## Consequences

Readers can keep writing during an outage. The sidebar must explain when results are unavailable, and the application must check eligibility again before showing delayed results.

## Verification

Check [sidebar results](../test-suites/03-writing-sidebar.md) and [reading prompts](../test-suites/04-reading-prompts.md) with services disabled, a delayed response, and a change in permission.
