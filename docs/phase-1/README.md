# Phase 1 implementation contract

A reader can install Essaynauts offline, bring in a book, save evidence, write an essay from a question, find it again and keep a discovery. The first editor milestone proves saving and export. Phase 1 covers the full journey.

Start at [P1A-001](stage-1a.md#a-project-and-checks). Use the [web application tasks](web-app.md) for the individual changes and [agent crew guidance](stage-1a.md#when-to-use-the-agent-crew) for focused help. Apply the [definition of done](stage-1a.md#definition-of-done) throughout 1A through 1H.

## Scope and authority

Use the [modular monolith](../decisions/0012-application-workers.md), [autosave policy](../decisions/0015-revision-storage.md), [Trash](../decisions/0040-trash.md) and [shared visual direction](../decisions/0041-prototype-and-components.md). Follow [0034](../decisions/0034-local-desktop.md), [0035](../decisions/0035-essay-completion.md), [0037](../decisions/0037-local-nextjs-sqlite.md), [0038](../decisions/0038-browser-launcher.md) and [0039](../decisions/0039-development-profiles.md). Follow accepted decisions for their stated scope, then this contract and the linked cases. A proposal, prototype or later online test cannot expand this release. Flag conflicting accepted rules before implementing the affected behavior. Continue independent work.

- Work without login, hosted services, models, browser persistence or external connectivity. Support an installed application with its own durable local store. Keep the web interface compatible with modern browsers under the [development guide](../development.md).
- Include lightweight [Challenge my thinking](../decisions/0027-challenge-my-thinking.md) in 1F and the welcome tour. Use curated questions, scoped keyword search, manual links and optional dated reflections. Keep automatic critique and model integration out of this workflow.
- The developer snapshot is a private working copy. Phase 2 covers deeper guides, reader-facing whole-library transfer, backup and restore, automatic backup options and more export formats. Keep individual Markdown export and the linked writing checks in scope. Defer cloud conflict handling, multi-tab sync policy and SaaS to the later service phase.
- Optional local inference remains a proposal. Evaluate a user-configured local HTTP endpoint separately. Keep all model features off without setup. Never silently redirect to a hosted service. Require separate approval of data flows and provider contracts before integration.

## Implementation backlog

Each row depends on the listed stages. Work left to right inside a row. The cases below are starting points. Run all applicable local checks in the [suites](../test-suites/README.md), separating later service assertions. Record actual progress in the [handoff](#stage-handoff).

| Stage | Needs | Work in order | Exit evidence |
| --- | --- | --- | --- |
| 1A Foundation | None | Complete [P1A-001 through P1A-015](stage-1a.md) using the [local foundation](#local-foundation) steps. Set up Jest, Playwright, fixture reset, design tokens and welcome navigation. | [UI-01, applicable DESK-01 and DESK-02 paths and LOCAL-01 through LOCAL-05](../test-suites/01-private-writing.md) on clean Windows. Show a committed write surviving restart. |
| 1B Writing | 1A | Seed one quote. Implement efficient autosave, internal recovery, reopen and Markdown export. Exclude visible version history. Add formatting, sidebar state, completion and essay Trash in [B01 through B11 order](web-app.md#1b-writing). Verify both themes throughout. | [SAVE-01, ED-01 through ED-07, W-01, W-02, W-07, AUTO-06, O-04](../test-suites/01-private-writing.md). Check formatting and sidebar state in ED-06. Defer backlink navigation to 1D. Prove failure recovery and the essay portion of [TRASH-01](../test-suites/07-files-and-privacy.md). Reserve a preview identity at creation. ED-07 records at most one unlock independently of completion. Verify visible reveals in 1G. |
| 1C Library | 1B | Enter a book manually, create its planet identity, attach Notes, highlights and Quotes, preview and apply Goodreads CSV, refresh safely. Connect the guided example. | [LIB-01 to LIB-03, LIB-05, I-01 to I-04, IMP-01, HL-01 and HL-02](../test-suites/02-library-and-imports.md). Reimport without losing edits. Extend [Trash checks](../test-suites/07-files-and-privacy.md) to Notes and links. |
| 1D Connections | 1C | Link writing to subjects, follow backlinks after saving, compare dated judgments and export linked writing. | [WIKI-02 and WIKI-04](../test-suites/04-reading-prompts.md), ED-06 backlink navigation on successful and failed saves. |
| 1E Sidebar | 1D | Browse All quotes, find exact words and related subjects through explicit links, check source revisions, cite, look up words and review repetition. | [SIDE-01 through SIDE-04 and S-04](../test-suites/03-writing-sidebar.md) with models disabled. Include PATH-01. |
| 1F Questions and challenges | 1E | Offer [model-free questions and exercises](../decisions/0043-writing-invitations.md) for books or periods and start empty drafts. Separately let readers test an existing claim, check selected evidence and revisit their reasoning. | [PRM-01, PRM-02, PRM-04, CHAL-01, CHAL-02 and WIKI-03](../test-suites/04-reading-prompts.md) offline with models off. Repeat DESK-01 with the updated tour. |
| 1G Book Worlds | 1C, 1B | Deliver [evolving worlds, interacting specimens and visible discovery tiers](../decisions/0044-living-worlds.md), [gentle motion](motion.md), the [silhouette and early unlock](../decisions/0042-personal-worlds.md), essay header and Field Journal. Use the original milestone context for earlier discoveries. Reconcile earlier eligible events exactly once. | [BW-01 through BW-19](../test-suites/05-book-worlds.md) locally. Replay events after restart, inspect art in both themes and complete [TRASH-02](../test-suites/07-files-and-privacy.md). |
| 1H Release | 1A through 1G | Repeat the [reader journey](examples.md) on installed builds. Exercise upgrade failure, scale and accessibility. | Complete the checklist below with results and gaps. |

## Local foundation

Follow the task order and reviews in the [Stage 1A backlog](stage-1a.md). This summary names the outcome of each group.

1. **P1A-001 through 003.** Establish the modular application and reproducible checks. Start locally without a cloud account, Docker or external assets.
2. **P1A-004 through 010.** Isolate profiles, verify a SQLite driver in a production bundle, test migrations and enforce local session boundaries. Commit and reopen an owned record, test fixtures and prove one-way cloning on synthetic data. Repeat LOCAL-04 with essays in 1B, linked books and assets in 1C and discoveries in 1G.
3. **P1A-011 through 015.** Build the shared interface and welcome flow, launcher and Inno Setup package. Test offline installation, tray behavior, updates, recovery and isolation on clean Windows. Close with an independent cumulative review. In 1H repeat the large profile and interrupted clone with constrained disk space.

Keep Netlify, PostgreSQL, Supabase and cloud sync outside 1A. Before hosted work, revisit identity, permission checks, database limits, dialect-specific search, transfer verification and offline recovery.

## Interaction and visual contract

- Open with a welcome screen and three or four short pages. Explain the library, writing with evidence and discoveries. Offer a guided sample book and essay, a real import and a blank essay. Proposed default is a skippable example isolated from real progress. Extend the tour as features arrive.
- Keep a minimal editor with a persistent toolbar, selection controls and Markdown shortcuts. Typing after toggling bold and applying italics to a selection must both work. Preserve headings, emphasis, lists, links, code, quotes, citations and Markdown tables through preview and export. Warn before lossy conversion and keep original text recoverable. Agree on dialect, footnotes and unsupported nodes before locking export fixtures.
- Autosave continuously. Confirm only committed revisions. Before following a backlink, commit the latest edit. If it fails keep the current writing visible for retry or export. Restore each essay's sidebar state independently. Keep Night as default and persist Day locally.
- Give each reader a distinct planet per work. Make book influences visible in terrain and ecology. Show distinct changes when reading starts and finishes. Let discovered specimens affect one another. Show Common, Rare or Mythical in the Field Journal and details after discovery. Keep locked previews unranked. Show the extraordinary quality itself in art and journal descriptions. Offer map and list navigation alongside existing [Book Worlds views](../test-suites/05-book-worlds.md). Keep discoveries integrated without a separate opt-out mode. Aim for a lively collection with varied silhouettes, markings and colors. Store each random result once. The [sprite guide](../decisions/0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna) governs art. A garden simulation is outside this release.
- Use the [approved prototype style](../decisions/0041-prototype-and-components.md). Reuse shared tokens and controls. Compare empty, populated, loading, error and recovery states in both themes. Check narrow windows and zoom against [accessibility requirements](../accessibility.md). Record intentional deviations.

Review [variety in worlds and questions](variety.md) before implementing 1F and 1G. Aim for surprising discoveries that remain stable and invitations that lead to different kinds of writing. Treat the experiments as options.

## Agent authority

Choose internal names, helpers, test organization and behavior-preserving refactors. Bring changes to scope, durable formats, privacy, external dependencies with new data access, destructive migrations and unresolved reader behavior to the maintainer. Document reversible assumptions. Do not invent a product rule to make a test pass.

## Decisions before implementation

The foundation can start at [P1A-001](stage-1a.md#a-project-and-checks) once the maintainer authorizes implementation. The following recommendations are open for review. Record the answer in the owning decision before relying on it. Continue unrelated tasks while a question is open.

| When | Reader decision | Proposed starting point |
| --- | --- | --- |
| Phase 1 approval | Which installations must pass for release? | Require an offline Windows install first. Track macOS and Linux separately. Name the Windows versions and test hardware before packaging. |
| 1A welcome screen | Does the tutorial change my library? | Keep the example disposable. Let readers skip to their own book or a blank essay. |
| Before 1B storage and export | What survives a round trip? | Test one essay with a table, footnote, citation and unsupported formatting. Agree on Markdown dialect, recovery retention and [Trash dependencies](../decisions/0040-trash.md) before freezing formats or deleting data. |
| Before 1B completion | Which words earn a discovery? | Count original prose in headings and table cells. Exclude the title, marked source quotations, references and code. Settle multilingual counting, whether zero disables the threshold and the [status transitions](../decisions/0035-essay-completion.md). |
| Before 1C import | What appears after importing a finished book? | Preview historical milestones. Apply confirmed start and finish once, with one summary for the batch. Decide how corrections affect existing discoveries. Offer a reader cue for sparse metadata without blocking import. |
| Before 1B preview and 1G artwork | What if the writer links a different book after seeing a silhouette? | Keep the original outline. Agree when to bind the creature to a book, which clues appear as the draft grows and how to handle an essay without a book. Test an early link change before building the renderer. |

Use the [stage handoff](#stage-handoff) for engineering choices and evidence. A successful foundation review establishes installation and local persistence. The [release checklist](#release-checklist) covers the full reader journey.

## Stage handoff

| Stage | Status | Evidence or next decision |
| --- | --- | --- |
| 1A | Planned | Start [P1A-001](stage-1a.md#a-project-and-checks). Follow the three review groups and cumulative review. |
| 1B | Planned | Agree on Markdown conversion and word counting. |
| 1C | Planned | Resolve sparse book cues and whether imports award discoveries retroactively. |
| 1D | Planned | Exercise linked writing after a failed save. |
| 1E | Planned | Choose an offline word source with suitable redistribution terms. |
| 1F | Planned | Review successive invitations for repetition. Verify the tour, a supported judgment and an unanswered question. |
| 1G | Planned | Check 78% Common, 20% Rare and 2% Mythical. Review the [interaction proposal](variety.md#how-many-interactions-should-we-build), sampling tolerances and preview milestones. Compare stills across reading states and both discovery orders. Review surprise within one habitat and across a 500-book map. Compare map and list navigation. |
| 1H | Planned | Agree on platform gates, window sizes and measured performance budgets. |

For each stage record status, baseline and candidate, dependencies, accepted decisions, open questions, changed files, failing reproduction, passing checks, fixture version, build and platform, manual observations, skipped checks and next task. Follow [AGENTS.md](../../AGENTS.md) for independent phase and final reviews. Review installer, local file, import, renderer and optional model boundaries as they change. Keep sensitive data out of evidence.

## Release checklist

- [ ] Verify Windows installation from an offline installer without developer tools. Verify the Inno Setup EXE, shortcut, browser launch and keyboard access to all tray actions. Track macOS and Linux builds separately. Agree which platforms block release before claiming support.
- [ ] Repeat DESK-02 and LOCAL-01 through LOCAL-05 with a release build and isolated development checkout. Confirm that an interrupted migration leaves the prior library recoverable.
- [ ] Run the complete journey with networking denied and zero provider calls. Compare Markdown outside the app. Verify relaunch and independence from browser data.
- [ ] Fail a save and an upgrade. Explain the failure, preserve the last usable data and provide a safe retry or recovery path. Never reset a library silently.
- [ ] Run keyboard, screen reader, input method, theme, zoom and reflow checks. Verify the web UI in Chromium, Firefox and WebKit and repeat critical paths in the installed browser workflow.
- [ ] Load 500 books and 10,000 essays together. Measure cold launch, map navigation, typing, saves, search and export during import and artwork generation. Bound visible work and background queues. Use [SCALE-01 to SCALE-04, SCALE-09 and SCALE-10](../test-suites/10-scalability.md). Record hardware, fixture, build, timings and limits. Agree on timing budgets and viewport floors before release.
- [ ] Confirm all onboarding paths work and no action is a placeholder. Complete the Book Worlds, Flora, Fauna and Field Journal checks, including evolving landmarks, both interaction orders, an accessible Mythical scene, still and moving views, unranked previews, accessible tiers after discovery and restoration without duplicate discoveries.
- [ ] Block release on lost confirmed work, silent source corruption, unexpected disclosure or failed recovery. Resolve blocking reviews and record remaining gaps. Verify runtime behavior separately from documentation checks.
