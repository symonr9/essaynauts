# Essaynauts roadmap

Follow the [Phase 1 desktop contract](phase-1/README.md) for implementation order. [Next.js, SQLite and Drizzle](decisions/0037-local-nextjs-sqlite.md) run locally. Netlify with PostgreSQL remains an option for the hosted phase. The table groups reader workflows across releases. Milestones 1 through 5 cover local work. Stage 1F includes a lightweight, model-free Challenge my thinking. Phase 2 extends local features with guides, backup, restore and library transfer. Revisit milestone 6 and SaaS in Phase 3 or 4.

In v1, readers should be able to write offline, test their arguments against saved evidence and take a readable copy with them. [Challenge my thinking](decisions/0027-challenge-my-thinking.md) and [subjects, backlinks and intellectual history](decisions/0032-notes-and-essays.md) are v1 release requirements. The first editor milestone focuses on reliable writing, export and [Trash](decisions/0040-trash.md). Internal recovery protects writing without a version history screen. Book Worlds, Flora, Fauna and the Field Journal are required in Phase 1.

| Milestone | What a reader should be able to do | Test plan |
| --- | --- | --- |
| 1. Private editor | Write a draft, reopen the last confirmed save offline, and export Markdown. Start in Night mode and keep the chosen theme across visits. | [Private writing](test-suites/01-private-writing.md) |
| 2. Library, Notes and subjects | Link Notes, Essays and highlights offline, then follow backlinks. Import a Goodreads CSV, save passages with page and chapter references, and refresh the import without losing edits. | [Library and imports](test-suites/02-library-and-imports.md) and [subjects](test-suites/04-reading-prompts.md#subjects-and-intellectual-history) |
| 3. Writing sidebar | Follow links between Essays and Notes. Start a challenge from the sidebar or selected text. Find a related passage while drafting, check the source, and cite it. Look up words and review repetition. | [Writing sidebar](test-suites/03-writing-sidebar.md) |
| 4. Challenge my thinking and reading prompts | Test a claim from a draft, highlight, Note or subject. Compare dated reflections with their evidence. Start a new essay from a [model-free question or exercise](decisions/0043-writing-invitations.md) about selected books or a reading period. | [Challenges and prompts](test-suites/04-reading-prompts.md) |
| 5. Book Worlds and Field Journal | Browse series in order. Watch [planets change and specimens interact](decisions/0044-living-worlds.md). Preview and [unlock a creature while drafting](decisions/0042-personal-worlds.md). Keep private journal observations. | [Book Worlds](test-suites/05-book-worlds.md) |
| 6. Sync and private pilot | Continue on another device and recover both versions when edits overlap. | [Accounts and sync](test-suites/06-accounts-and-sync.md) |

## Before the pilot

Run the [v1 challenge checks](test-suites/04-reading-prompts.md#challenge-my-thinking) offline without an account or model. A reader can examine a competing interpretation, keep or change their view and reopen their reasoning with its source. A search with no useful evidence must leave the question open.

Run the [subject and history checks](test-suites/04-reading-prompts.md#subjects-and-intellectual-history). Reopen a subject offline, follow a backlink, compare two judgments, export the linked material and remove a reflection without losing independent writing.

Verify keyboard and screen reader access, readability in both themes, and typing performance while search is slow. Test account isolation, interrupted saves, and recovery from backup. See the [pilot checks](test-suites/09-delivery-and-operations.md).

## Phase 2 local improvements

These are built on `feat/phase-2` and wait for release checks in the installed app.

- [Back up the library to one file, restore it and make daily backups](decisions/0060-backup-and-restore.md).
- [Begin an essay from an outline and save your own](decisions/0046-essay-templates.md).
- [Download an essay for Word or to print](decisions/0061-essay-files.md).
- Step-by-step guides inside each help topic.
- [Search the whole library by words and meaning](decisions/0065-library-search.md).
- [Summarize your own passages with Claude, Ollama Cloud or Ollama](decisions/0066-grounded-answers.md).

## Phase 2 discoveries

Artifacts and celestial events are built. [Decision 0062](decisions/0062-more-discoveries.md) says what earns them, how repeats work and how a discovery differs from scenery. It proposes rules for ruins, minerals, geological formations, unusual weather and mysterious structures. Preserve existing planets and specimens. Phase 1 can still show these ideas as scenery or as living Flora and Fauna.

## Bringing in existing notes

[Import notes](note-import.md) is built. A reader pastes notes, a model sorts them, and the reader reviews them before they are added. A page with many sources is [divided and sorted in parts](decisions/0073-many-sources.md), and a review can be [saved and added in parts](decisions/0074-saved-reviews.md).

To do: an eval suite that scores how well each model sorts. Use made-up notes with answer keys, one score for each kind of mistake, a bar to pass and a runner that uses the reader's own key. A first version is in commit `0ed4f92`, in the history of the pull request that added importing. Run it before recommending a model and whenever the instructions change.

## Writing about other media

Expand the library beyond books so one essay can compare a novel, its film adaptation, a TV episode, a podcast and a video game. Keep free-form subjects available for other media. Schedule this after Phase 1. No delivery phase is assigned yet.

Start by exploring manual entries and links from one essay to several works. Distinguish films and cuts, TV shows and episodes, podcasts and episodes, and games and versions. Try timestamps, scenes, quests and level names as optional citation locations. Preserve the source of each passage. Design medium-specific prompts, worlds and milestones separately. Keep book milestones intact. Imports from other services, downloads and playback need separate decisions.

[Movies, TV shows and games](other-media/README.md) are built on a branch for phase 2. On 2026-12-22 the maintainer chose the same discovery rules as books and one entry for each TV show, then asked for the whole plan in one pull request. [Articles](decisions/0069-articles.md) are added from their link, on a branch that builds on it. Reading an article inside the app and importing many links at once have no plan yet. [Talks](decisions/0072-talks.md) cover podcasts, sermons, lectures, interviews and videos, on the same branch as the note importer.

## Later possibilities

Consider optional Fauna evolution in a later release. Explore whether a reader would want to preserve the original form, compare changes or decline them. No timing or trigger is agreed. Phase 1 keeps [unlocked Fauna stable](decisions/0044-living-worlds.md#what-changes-after-discovery) through interactions and planetary changes.

After v1, explore a Ship Garden where readers can display and interact with selected Flora and Fauna. Independent discoveries live in the Field Journal in v1.

Self-hosting, public sharing, and mobile capture are under consideration. Before offering self-hosting, verify installation, export, and restore with sample data and managed services disabled. Public sharing would require [explicit approval of each published version](test-suites/08-public-sharing.md).
