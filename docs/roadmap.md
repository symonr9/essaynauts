# Essaynauts roadmap

The first release should let a reader write an essay offline and take a readable copy with them. The milestones below describe planned work. Their order may change as we test each workflow.

| Milestone | What a reader should be able to do | Test plan |
| --- | --- | --- |
| 1. Private editor | Write a draft, reopen the last confirmed save offline, and export Markdown. Start in Night mode and keep the chosen theme across visits. | [Private writing](test-suites/01-private-writing.md) |
| 2. Library and quotes | Import a Goodreads CSV, save passages with page and chapter references, and refresh the import without losing edits. | [Library and imports](test-suites/02-library-and-imports.md) |
| 3. Writing sidebar | Find a related passage while drafting, check the source, and cite it. Look up words and review repetition. | [Writing sidebar](test-suites/03-writing-sidebar.md) |
| 4. Reading prompts | Choose books or a reading period, explore questions, and inspect the passages behind a prompt. | [Reading prompts](test-suites/04-reading-prompts.md) |
| 5. Book Worlds and Field Journal | Browse books as planets or in a grid, see series in order, and record private observations. | [Book Worlds](test-suites/05-book-worlds.md) |
| 6. Sync and private pilot | Continue on another device and recover both versions when edits overlap. | [Accounts and sync](test-suites/06-accounts-and-sync.md) |

## Before the pilot

Verify keyboard and screen reader access, readability in both themes, and typing performance while search is slow. Test account isolation, interrupted saves, and recovery from backup. See the [pilot checks](test-suites/09-delivery-and-operations.md).

## Later possibilities

Self-hosting, public sharing, and mobile capture are under consideration. Before offering self-hosting, verify installation, export, and restore with sample data and managed services disabled. Public sharing would require [explicit approval of each published version](test-suites/08-public-sharing.md).
