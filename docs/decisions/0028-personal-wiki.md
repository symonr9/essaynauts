# 0028. A personal wiki, backlinks and intellectual history in v1

**Status** Accepted for v1. Page layout, storage and optional AI features remain open.

## Context

A reader asks whether breaking a promise always shows disloyalty. Months later, another book makes them reconsider. Tags can recover both passages. The reader also wants to recover the argument they made, what challenged it and why they still agree or disagree.

## Decision

Give readers a visible, private place to browse and edit connected pages without opening an essay. The following three capabilities ship together in v1 and work offline without a model or hosted account.

| Capability | What the reader can do |
| --- | --- |
| Personal wiki | Create a page for a question, theme or character study. Use the same editable page structure with optional templates. Link existing highlights, observations, pages and earlier writing without copying them. Start [Challenge my thinking](0027-challenge-my-thinking.md) here. |
| Backlinks | Open a highlight or study and see which accessible pages and essays link to it. Follow a link in either direction. Renaming a page preserves links. Removing a link removes its backlink and leaves both records intact. |
| Basic intellectual history | Deliberately save dated reflections with their evidence. Reopen them in order, compare two judgments and explain what changed or why a view held up. Ordinary edits never imply a change of belief. |

For example, a reader links a character study to a question about loyalty. From the study they follow the backlink to the question, add a competing passage and save a second reflection. Their first judgment and the essay that used it remain intact.

## Reader control

- Let readers include approved earlier essays in local search. Control unfinished drafts separately and exclude recovery copies. Linking a record grants no new search or model permissions. Follow [source and consent settings](../ai/preferences.md).
- Require a preview and explicit acceptance before applying any suggested page change. Let readers edit or dismiss it. Preserve the distinction between generated suggestions, personal writing and exact source words.
- Export the knowledge web as readable Markdown with stable references and portable relationship data. Resolve only authorized content. A reader can remove selected reflections, retained versions and derived material. Explain affected links before deletion and preserve independent writing. A previously downloaded copy remains outside the app’s control.

## Consequences

Use explicit links to recover a reader’s reasoning. Similarity alone cannot establish that a passage challenged a particular judgment. Prefer deriving backlinks from one saved link, paging through incoming links and loading history on demand. Preserve revision-specific anchors for evidence and check access before showing titles, counts, previews or history. A changed source needs review before a citation moves.

A dated list keeps the first version small. Revisit richer timelines or constellations if readers struggle to trace an idea across pages. Neither visualization is required for v1. [Decision 0025](0025-rag.md) keeps retrieval and generation optional for these workflows.

## Verification

Use [WIKI-02 through WIKI-05](../test-suites/04-reading-prompts.md#personal-wiki-and-intellectual-history) for local use, history, portability and access. Use [WIKI-01](../test-suites/04-reading-prompts.md#choosing-a-search-or-writing-tool) when evaluating suggested updates.
