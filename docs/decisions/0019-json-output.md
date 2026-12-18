# 0019. Structured JSON output

**Status** Accepted

## Context

Free-form replies mix source words, commentary and citations. Parsing prose would make it hard to list every result or reject an invented reference.

## Decision

Require versioned JSON contracts for model outputs and quote results. Use matching .json files for fixtures and structured exports. Keep human-readable prose in named fields. Validate both shape and references before accepting output.

## Why JSON instead of free-form text

A reader can enumerate the items in a page, follow the cursor and open a highlight by ID without interpreting a sentence from a model. A question can cite only the temporary IDs issued for its request. Reject malformed output and keep the original sources available. See the [schemas and example files](../ai/contracts.md).

## Consequences

Schemas add migration work. Revisit individual fields when a new task cannot fit them. Preserve the separation of generated interpretation and source text.

## Verification

Use [JSON-01 and GROUND-01](../test-suites/04-reading-prompts.md).
