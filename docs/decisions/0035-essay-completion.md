# 0035. Let the writer decide when an essay is complete

**Status** Accepted for manual completion and a configurable minimum of 500 words by default. The label **On hold**, counting rules and transition details below are proposed.

## Context

A writer may put an essay aside, return to a finished piece or continue past a target. A saved draft can be unfinished. An editable essay can be complete. The application needs a durable distinction because [Fauna](0033-flora-and-fauna.md) can now be unlocked independently under [0042](0042-personal-worlds.md).

## Decision

Keep one essay identity throughout. Store its progress as an enum separate from save status, essay type and any word target. A new essay starts in Draft. The reader sets the completion minimum in Settings. Below it, explain the shortfall and keep writing, saving and export available. At or above it, enable **Mark complete**. Crossing the threshold never changes status by itself.

This replaces the previous unrestricted completion rule for all essays, including mini-essays. The [mini-essay target](0032-notes-and-essays.md) remains an independent writing aid. Removing it has no effect on eligibility. At the same minimum the writer can unlock Fauna before completing the essay. Completing first still unlocks it. Each essay earns one creature. Preserve that fact across edits, retries and changed settings.

## Proposed transitions

Use `draft`, `on_hold` and `complete`. Allow Draft to move to On hold and back without losing work. Allow a completed essay to return to Draft explicitly. Editing or changing the minimum leaves existing status alone. Check the current minimum on each new completion request. Commit the latest text, requested status and any first unlock atomically. Reuse an earlier unlock. On failure preserve the prior state and offer retry. Render art later.

Count the writer's body text, excluding quoted sources, generated references and title. Before implementation agree on headings, tables, code, pasted quotations, multilingual segmentation, the setting range and whether zero disables the minimum.

## Alternatives and consequences

Automatic completion would surprise writers who are still drafting. Unrestricted completion would suit short pieces but would ignore the requested minimum. A configurable threshold lets readers choose a shorter goal. Revisit if counting discourages concise essays or writers cannot predict eligibility.

## Verification

Use [ED-05 and ED-07](../test-suites/01-private-writing.md) and [BW-07](../test-suites/05-book-worlds.md). With 499 words and the default setting the writer can export. At 500 they can unlock while staying in Draft or choose to complete. With a minimum of 300 the same 499 words qualify. Check that repeated completion produces only one discovery.
