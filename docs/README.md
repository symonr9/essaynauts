# Essaynauts documentation

For an overview of the reading and writing experience, start with the [project introduction](../README.md). The [roadmap](roadmap.md) separates the first editor milestone from later work on the library, prompts, Book Worlds, and sync.

See [Windows startup and shutdown](architecture.md#windows-startup-and-shutdown), [the local stack decision](decisions/0037-local-nextjs-sqlite.md) and [how local storage works](wiki/local-saves.md). See the [development profiles and snapshot workflow](development.md#development-profiles). Start implementation with the [Phase 1 contract and backlog](phase-1/README.md) and [offline reader journey](phase-1/examples.md).

See [Tiptap and editable Markdown](decisions/0045-tiptap.md), [essay outlines](decisions/0046-essay-templates.md) and [implementation checkpoints](phase-1/README.md#agent-authority).

See the [current handoff](phase-1/stage-1h.md), [1G results](phase-1/stage-1g.md), [1F results](phase-1/stage-1f.md), [1E results](phase-1/stage-1e.md), [1D results](phase-1/stage-1d.md), [1C results](phase-1/stage-1c.md), [1B results](phase-1/stage-1b.md), [web app tasks](phase-1/web-app.md), [crew guidance](phase-1/stage-1a.md#when-to-use-the-agent-crew), [motion plan](phase-1/motion.md), [generation study](phase-1/generation.md), [pixel renderer evaluation](phase-1/renderer-evaluation.md) and [variety experiments](phase-1/variety.md). Use the [Stage 1A backlog](phase-1/stage-1a.md) and [definition of done](phase-1/stage-1a.md#definition-of-done). See [module boundaries](architecture.md#module-boundaries), [Trash](decisions/0040-trash.md) and [prototype styling](decisions/0041-prototype-and-components.md).

See [planets, growing Flora and choosing homes](decisions/0088-planets.md), [logs, friendships and evolution](decisions/0089-life-on-planets.md), [interacting specimens and rarity](decisions/0044-living-worlds.md), [personal worlds and Fauna unlocks](decisions/0042-personal-worlds.md) and [model-free writing invitations](decisions/0043-writing-invitations.md).

## Project conventions

| Topic | Guide |
| --- | --- |
| Project research and engineering examples | [Public wiki](wiki/README.md) and [shared agent instructions](development.md#shared-agent-instructions) |
| Critical thinking in v1 | [Challenge my thinking](decisions/0027-challenge-my-thinking.md) and [release checks](test-suites/04-reading-prompts.md#challenge-my-thinking) |
| Writing and links | [Notes, Essays and backlinks](decisions/0032-notes-and-essays.md) and [history checks](test-suites/04-reading-prompts.md#links-and-intellectual-history) |
| Reading and writing discoveries | [Flora and Fauna](decisions/0033-flora-and-fauna.md), [pixel art guide](decisions/0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna) and [Field Journal checks](test-suites/05-book-worlds.md) |
| Copyright and hosted terms | [Private notebooks and public excerpts](decisions/0029-copyright.md) |
| Product language | [Books, passages, and draft states](terminology.md) and [writing style](../tone.md) |
| Design choices | [Product and engineering decisions](decisions/README.md) and [architecture overview](architecture.md) |
| Search and AI | [Data flow and ranking](ai/README.md), [choosing between search, RAG and a wiki](decisions/0025-rag.md), [settings options](ai/preferences.md), [JSON schemas and examples](ai/contracts.md) |
| Movies, TV shows and games | [Overview](other-media/README.md) and [build plan](other-media/build-plan.md) |
| Importing notes from other apps | [Paste, sort, review and add](note-import.md) |
| Scalability | [Workload profiles and candidate budgets](scalability.md) and [resource limit tests](test-suites/10-scalability.md) |
| Local storage, sessions and packaging | [SQLite driver](decisions/0048-sqlite-driver.md), [local session](decisions/0049-local-session.md) and [Windows package](decisions/0050-windows-package.md) |
| Implementation | [Code, storage, and service conventions](code-conventions.md) and [accessibility checks](accessibility.md) |
| User guide | [Pages of the GitHub wiki](guide/Home.md) and [how they are published](development.md#update-the-user-guide) |
| Releases | [Version 0.1.0](releases/0.1.0.md) and [how to publish one](development.md#publish-a-release) |
| Repository workflow | [Branches and commits](git-conventions.md), [development checks](development.md), and [Git safety](git-safety.md) |
| Assistant setup | [Shared skills](../.agents/skills/THIRD_PARTY.md) and [hooks](development.md#assistant-hooks) |
| Review roles | [Agent crew](../.agents/crew/README.md) and [optional local setup](../.agents/crew/setup.md) |

## Review the first milestone

What happens if a writer closes the editor immediately after seeing **Saved**?

1. Read [how local saves work](architecture.md#save-on-the-device-first). The editor should confirm a save only after the device has stored the draft.
2. Check the [private writing scenarios](test-suites/01-private-writing.md#first-milestone-smoke-test). **ED-01** follows a draft through offline editing and export. **W-01** checks what survives a restart. **W-02** covers a failed write and the writer’s ability to export unsaved text.
3. Find those IDs in the [automation plan](test-suites/automation.md#private-writing-and-offline-use). It specifies how to tell the latest edit from an older copy and which results to compare.

These checks run today. See the [stage 1B results](phase-1/stage-1b.md#state-of-each-task).

## Explore the design

| Review question | Where to look |
| --- | --- |
| How does a passage stay connected to its source? | [Books, quotes, and tags](test-suites/02-library-and-imports.md#books-quotes-and-tags) and [citations in the writing sidebar](test-suites/03-writing-sidebar.md) |
| What can a reader do when AI is unavailable? | [Optional services](architecture.md#keep-writing-independent-of-optional-services) and [reading prompts](test-suites/04-reading-prompts.md) |
| What stays the same when a reader imports a book again? | [Goodreads imports](test-suites/02-library-and-imports.md#goodreads-csv-preview-and-refresh) and [Book Worlds and the Field Journal](test-suites/05-book-worlds.md) |
| What if two devices change the same paragraph? | [Recovery copies](architecture.md#keep-recovery-copies-for-overlapping-edits) and [sync scenarios](test-suites/06-accounts-and-sync.md#acknowledgments-merge-and-recovery) |
| What stays private when a writer exports or shares an essay? | [Files and account privacy](test-suites/07-files-and-privacy.md) and [approval of public revisions](test-suites/08-public-sharing.md) |
| How would the maintainer verify a release or restore a backup? | [Delivery, operations, and recovery](test-suites/09-delivery-and-operations.md) |

The [test suite index](test-suites/README.md) lists all ten suites, when each applies, and the sample data needed to reproduce the scenarios. Some suites cover features still under consideration.

## Verify the repository

The [development guide](development.md) explains how to run the application and its checks. The [repository tests](../tests/test_repository.py) check tracked paths, Markdown formatting, local links and headings, and the match between case IDs and automation plans. The [guard tests](../.githooks/test_pre_commit.py) use temporary repositories to check which commits the guard accepts or blocks. The [hook tests](../.agents/hooks/test_agent_hooks.py) check the shared assistant hooks. The [CI workflow](../.github/workflows/checks.yml) runs all three groups.

## Propose a change

Read the [contribution guidelines](../CONTRIBUTING.md) before starting substantial work. Follow the [code conventions](code-conventions.md) and [writing guide](../tone.md). The [Git safety guide](git-safety.md) explains how to enable the local guard and review staged files. For a suspected vulnerability, use the [private reporting instructions](../SECURITY.md).
