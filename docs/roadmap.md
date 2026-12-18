# Essaynauts roadmap

In v1, readers should be able to write offline, test their arguments against saved evidence and take a readable copy with them. [Challenge my thinking](decisions/0027-challenge-my-thinking.md) and the [personal wiki, backlinks and basic intellectual history](decisions/0028-personal-wiki.md) are v1 release requirements. The first editor milestone remains focused on reliable writing and export.

| Milestone | What a reader should be able to do | Test plan |
| --- | --- | --- |
| 1. Private editor | Write a draft, reopen the last confirmed save offline, and export Markdown. Start in Night mode and keep the chosen theme across visits. | [Private writing](test-suites/01-private-writing.md) |
| 2. Library, quotes and personal wiki | Create and edit pages offline. Link studies, questions and highlights, then follow backlinks. Import a Goodreads CSV, save passages with page and chapter references, and refresh the import without losing edits. | [Library and imports](test-suites/02-library-and-imports.md) and [wiki](test-suites/04-reading-prompts.md#personal-wiki-and-intellectual-history) |
| 3. Writing sidebar | Follow links between essays and wiki pages. Start a challenge from the sidebar or selected text. Find a related passage while drafting, check the source, and cite it. Look up words and review repetition. | [Writing sidebar](test-suites/03-writing-sidebar.md) |
| 4. Challenge my thinking and reading prompts | Test a claim from a draft, highlight, observation or wiki page. Compare dated reflections with their evidence. Start a new essay from questions about selected books or a reading period. | [Challenges and prompts](test-suites/04-reading-prompts.md) |
| 5. Book Worlds and Field Journal | Browse books as planets or in a grid, see series in order, and record private observations. | [Book Worlds](test-suites/05-book-worlds.md) |
| 6. Sync and private pilot | Continue on another device and recover both versions when edits overlap. | [Accounts and sync](test-suites/06-accounts-and-sync.md) |

## Before the pilot

Run the [v1 challenge checks](test-suites/04-reading-prompts.md#challenge-my-thinking) offline without an account or model. A reader can examine a competing interpretation, keep or change their view and reopen their reasoning with its source. A search with no useful evidence must leave the question open.

Run the [wiki and history checks](test-suites/04-reading-prompts.md#personal-wiki-and-intellectual-history). Reopen a page offline, follow a backlink, compare two judgments, export the linked material and remove a reflection without losing independent writing.

Verify keyboard and screen reader access, readability in both themes, and typing performance while search is slow. Test account isolation, interrupted saves, and recovery from backup. See the [pilot checks](test-suites/09-delivery-and-operations.md).

## Later possibilities

Self-hosting, public sharing, and mobile capture are under consideration. Before offering self-hosting, verify installation, export, and restore with sample data and managed services disabled. Public sharing would require [explicit approval of each published version](test-suites/08-public-sharing.md).
