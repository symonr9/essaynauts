# 0043. Start with varied, model-free writing invitations

**Status** Accepted for Phase 1. Selection algorithms and catalog size remain open.

## Context

A list of questions that change only the book or theme can ask the reader to write the same paragraph repeatedly. A reader with a sparse library should still have a way to begin offline.

## Decision

Use locally curated prompts first. Mix genuine questions with invitations to notice, compare, defend, imagine, revise or try a constraint. Vary voice, form and the work asked of the writer. Never require a model, invent a detail or expand the chosen sources. Mark imaginative exercises clearly. Keep blank writing available. A prompt starts an empty essay. [Challenge my thinking](0027-challenge-my-thinking.md) examines an existing judgment.

## Alternatives and consequences

A fixed rotation is predictable. Unrestricted shuffling can repeat the same task in different words. Try preferring eligible prompts unlike recent ones, with a bounded local history. If options run out, offer a deliberate revisit or blank writing. A larger catalog adds editorial work. Revisit the selector after reviewing sequences across sessions. Optional generation would require a separate decision and the existing [model contracts](../ai/contracts.md).

## Verification

Use [PRM-01, PRM-02 and PRM-04](../test-suites/04-reading-prompts.md) and the [editorial experiment](../phase-1/variety.md). Ask whether one answer still fits successive prompts after the titles are hidden. Check the starting experience with no accounts, network or model.
