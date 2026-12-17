# 0006. Keep essay authorship with the reader

**Status** Accepted

## Context

A reader may remember a theme across several books without remembering the passage that prompted it. A generated paragraph would make it harder to distinguish the reader’s argument from a suggestion.

## Decision

Offer questions and related passages. Let the writer inspect sources and choose what to cite. Starting from a prompt opens an empty essay body. Keep a blank page and curated prompts available without AI.

## Consequences

The quality of a suggestion depends on whether the reader can find useful evidence and verify it. Evaluate the relevance and accuracy of sources. Revisit how suggestions appear if they interrupt drafting or obscure attribution.

## Verification

Check the [writing sidebar](../test-suites/03-writing-sidebar.md) with a paraphrased query. Use [PRM-02 and PRM-03](../test-suites/04-reading-prompts.md#reader-workflow-and-grounding) to inspect a prompt, start a draft, and test the experience without consent.
