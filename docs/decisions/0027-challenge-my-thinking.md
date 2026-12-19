# 0027. Challenge my thinking in v1

**Status** Accepted for the product goal and v1 milestone. The entry points and reader controls below are accepted. The example wording is illustrative.

## Context

A reader argues that breaking a promise always shows disloyalty. They recall a character who broke a promise to protect a friend. Finding the passage helps them check what happened. Deciding whether it weakens their argument takes another step.

## Decision

Help readers practise independent judgment as they write. Include **Challenge my thinking** in v1. Readers must be able to examine a claim against their saved evidence, consider another interpretation and decide for themselves whether to keep, qualify or revise the claim. This must work locally with models off under [Decision 0025](0025-rag.md).

General reading prompts help someone begin an essay. A challenge starts from a judgment the reader already holds. Leaving this to a general prompt or a future AI assistant would make that practice easy to miss. A reader can always write without requesting a challenge.

## Phase 1 scope

Deliver a lightweight version in [stage 1F](../phase-1/README.md). Introduce it in the welcome tour. Reuse curated questions, explicit links, keyword search within the selection and optional dated reflections. A general writing prompt alone would miss the chance to examine an existing judgment. Automatic claim detection, semantic counterexample retrieval and generated critiques can wait for a later decision. Keep the reader in control of what counts as evidence.

## How readers start a challenge

Offer a prominent sidebar action and a shortcut from selected text. Readers can also begin from a highlight, Note or [subject](0032-notes-and-essays.md) without opening a draft. Let the reader initiate each challenge.

Use the reader’s chosen library material by default. External research would require a separate request. When the evidence runs out, clearly label hypothetical questions and never invent a passage. Ask about assumptions and reasoning before considering automated fallacy labels.

Offer revisiting a judgment as a voluntary action. Avoid unsolicited reminders. Explore an optional confidence indicator without requiring a numerical rating. Neither confidence controls nor automated fallacy labels are v1 requirements.

## Example experience

1. Select a claim or write one in the sidebar. Choose **Challenge my thinking**.
2. Ask “Which of my saved passages challenge this argument?” Start with counterexamples the reader has linked. Offer search within the chosen material and a question such as “Whose trust did the character protect, and whose did they break?”
3. Open the passage in context. The reader decides whether it challenges the claim. A search match alone establishes relevance at most. If nothing fits, offer “What evidence would change your mind?” Leave the question open.
4. Save an optional reflection alongside the evidence. For example, “I still think the promise mattered, but I need to say who was owed loyalty.” Return to the unchanged draft. Only the writer edits it.
5. Later, compare a dated reflection with an earlier one. Ask “How has my thinking changed?” Let the reader explain the difference. Editing a sentence alone does not establish a change of belief.

## Consequences

Start with existing notes, manual links, source revisions and curated questions. A saved question can collect competing readings over time. Keep the original words, reader judgments and any generated suggestions distinct. An earlier essay can document what the reader once thought. Verify a literary quotation against its original passage.

Reuse [source selection and grounding](../ai/README.md) for optional assistance. Never widen a selection or include earlier drafts by default. No background critique, verdict or automatic rewrite is needed. Revisit richer history views and visual connections if readers return to earlier judgments and find comparison difficult.

## Verification

Check the updated tour with [DESK-01](../test-suites/01-private-writing.md). Use [CHAL-01, CHAL-02 and WIKI-03](../test-suites/04-reading-prompts.md#challenge-my-thinking) for the local release check. In the pilot, ask readers to explain a competing interpretation and point to the words that informed their response. Record where the workflow got in their way. Keeping a well-supported view is a valid outcome.
