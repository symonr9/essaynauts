# 0022. Quote attribution

**Status** Proposed

## Context

A model can paraphrase a line or supply a page from the wrong edition.

## Decision

Resolve temporary evidence references to a specific authorized source revision. Load exact words and known location from that record. Require explicit citation and preserve its edition. Exclude unverified matches.

## Consequences

This requires another lookup and a stale-source state. Revisit the confirmation flow if corrections interrupt citation frequently.

## Verification

Use [S-02 and SIDE-01](../test-suites/03-writing-sidebar.md).
