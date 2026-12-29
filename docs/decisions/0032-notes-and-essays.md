# 0032. Organize writing around Notes and Essays

**Status** Accepted for v1. Supersedes [Decision 0028](0028-personal-wiki.md). The optional AI implementation remains open.

**Revised on 2026-12-29.** Subjects and their main essay are gone. See [0082](0082-no-subjects.md).

## Context

A reader can collect a passage, a memory and a character study about loyalty. Maintaining a separate wiki page would duplicate that work. Readers still need a way to find everything connected to loyalty and see how their thinking changed.

## Decision

Offer two forms of writing, Notes and Essays. Both work offline. Link either to zero, one or several books, subjects and other records. Keep the original source of a quote separate from these associations.

| Note | What readers save |
| --- | --- |
| Thought | An observation, idea or open question. |
| Quote | Exact words from a passage or highlight, with the original revision, edition and location when known. Keep commentary separate. |
| Anecdote | An experience or memory. Let readers distinguish when it happened from when they recorded it. |
| Link | An online resource with its URL, available attribution and optional commentary. Saving the link alone gives search no article text. Readers can save selected words as a Quote. |

Keep Anecdotes private by default. Allow local lookup. Let readers opt into sidebar suggestions independently of permission to send material to an external model. Never include a linked Anecdote automatically in published writing.

Start blank or choose one of five optional essay types.

| Type | Example |
| --- | --- |
| Review | What stayed with me after rereading a novel? |
| Character study | How do two characters respond to betrayal? |
| Literary analysis | How does one sentence develop a recurring theme? |
| Exploratory essay | Can loyalty justify breaking a promise? |
| Personal essay | When did I last change my mind about a friend? |

Review was called Book review until 2026-12-22. An essay can now be about any [work](0067-other-media.md), and the stored value stays the same. Any type can compare works. Start an essay from a Note by linking back to it and preserving the original. **Mini-essay** sets a 500-word target on the same essay. Allow typing and saving beyond it. **Expand to essay** clears the target and preserves identity, history, citations and discoveries. The target has no effect on the separate [completion minimum](0035-essay-completion.md).

## Subjects and history

Build each subject view from accessible links. A reader can designate a main essay, follow backlinks and start [Challenge my thinking](0027-challenge-my-thinking.md) from a subject, Note or highlight without a draft. Derive backlinks from saved links. Renaming preserves them and unlinking preserves both records. Check access before showing names, counts or previews.

Let readers deliberately save dated reflections with evidence and compare them offline. Editing prose alone records no new judgment. Preserve revision-specific evidence and require review before moving a changed citation. Export authorized records as readable Markdown with stable references and portable relationship data. Explain affected links before deletion. Let readers remove reflections, retained versions and derived data while keeping independent writing. Previously downloaded copies remain outside the app’s control.

## Consequences

Readers can maintain a main essay without maintaining a parallel page. A subject view depends on accessible links and may be sparse. Revisit the design if readers cannot find related writing or compare earlier judgments. The [optional derived wiki](../ai/README.md#derived-wiki) can help surface connections. Keep search scope, reader consent and original evidence under [Decision 0025](0025-rag.md).

## Verification

Plan [ED-05 and writing checks](../test-suites/01-private-writing.md), [Note and source checks](../test-suites/02-library-and-imports.md) and [WIKI-01 through WIKI-05](../test-suites/04-reading-prompts.md#links-and-intellectual-history).
