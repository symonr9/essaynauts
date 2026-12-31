# Phase 1 implementation contract

A reader can install Essaynauts offline, bring in a book, save evidence, write an essay from a question, find it again and keep a discovery. The first editor milestone proves saving and export. Phase 1 covers the full journey.

To continue current work, open the [Stage 1H handoff](stage-1h.md). The order began at [P1A-001](stage-1a.md#a-project-and-checks). Use the [web application tasks](web-app.md) for the individual changes and [agent crew guidance](stage-1a.md#when-to-use-the-agent-crew) for focused help. Apply the [definition of done](stage-1a.md#definition-of-done) throughout 1A through 1H.

## Scope and authority

Use the [modular monolith](../decisions/0012-application-workers.md), [autosave policy](../decisions/0015-revision-storage.md), [Trash](../decisions/0040-trash.md) and [shared visual direction](../decisions/0041-prototype-and-components.md). Follow [0034](../decisions/0034-local-desktop.md), [0035](../decisions/0035-essay-completion.md), [0037](../decisions/0037-local-nextjs-sqlite.md), [0038](../decisions/0038-browser-launcher.md) and [0039](../decisions/0039-development-profiles.md). Follow accepted decisions for their stated scope, then this contract and the linked cases. A proposal, prototype or later online test cannot expand this release. Flag conflicting accepted rules before implementing the affected behavior. Continue independent work.

- Work without login, hosted services, models, browser persistence or external connectivity. Support an installed application with its own durable local store. Keep the web interface compatible with modern browsers under the [development guide](../development.md).
- Include lightweight [Challenge my thinking](../decisions/0027-challenge-my-thinking.md) in 1F and the welcome tour. Use curated questions, scoped keyword search, manual links and optional dated reflections. Keep automatic critique and model integration out of this workflow.
- The developer snapshot is a private working copy. Phase 2 covers [essay outlines](../decisions/0046-essay-templates.md), deeper guides, [backup and restore](../decisions/0060-backup-and-restore.md) and [more export formats](../decisions/0061-essay-files.md). Keep individual Markdown export and the linked writing checks in scope. Use one writable tab per essay locally. Defer cloud conflict handling, collaborative editing and SaaS to the later service phase.
- Optional local inference remains a proposal. Evaluate a user-configured local HTTP endpoint separately. Keep all model features off without setup. Never silently redirect to a hosted service. Require separate approval of data flows and provider contracts before integration.

## Implementation backlog

Each row depends on the listed stages. Work left to right inside a row. The cases below are starting points. Run all applicable local checks in the [suites](../test-suites/README.md), separating later service assertions. Record actual progress in the [handoff](#stage-handoff).

| Stage | Needs | Work in order | Exit evidence |
| --- | --- | --- | --- |
| 1A Foundation | None | Complete [P1A-001 through P1A-015](stage-1a.md) using the [local foundation](#local-foundation) steps. Set up Jest, Playwright, fixture reset, design tokens and welcome navigation. | [UI-01, applicable DESK-01 and DESK-02 paths and LOCAL-01 through LOCAL-05](../test-suites/01-private-writing.md) on clean Windows. Include the shell portions of ED-04 and O-04. Show a committed write surviving restart and a forced stop. |
| 1B Writing | 1A | Seed one quote. Implement efficient autosave, internal recovery, reopen and Markdown export. Exclude visible version history. Add formatting, sidebar state, completion and essay Trash in [B01 through B11 order](web-app.md#1b-writing). Verify both themes throughout. | [SAVE-01, SAVE-02, ED-01 through ED-08, W-01, W-02, W-07, AUTO-06, O-04, the writing paths of DESK-02 and LOCAL-04 with essays](../test-suites/01-private-writing.md). [FILE-01 through FILE-03](../test-suites/07-files-and-privacy.md) for local images. [SCALE-08 and SCALE-09](../test-suites/10-scalability.md) for local recovery and a full disk. Check formatting and sidebar state in ED-06. Defer backlink navigation to 1D. Prove failure recovery and the essay portions of [TRASH-01 and TRASH-02](../test-suites/07-files-and-privacy.md). Reserve a preview identity at creation. ED-07 records at most one unlock independently of completion. Verify visible reveals in 1G. |
| 1C Library | 1B | Enter a book manually, create its planet identity, attach Notes, highlights and Quotes, preview and apply Goodreads CSV, refresh safely. Connect the guided example. | [LIB-01 to LIB-03, LIB-05, I-01 to I-04, IMP-01, HL-01 and HL-02](../test-suites/02-library-and-imports.md). Reimport without losing edits. Check recorded milestones in [BW-04 and BW-06](../test-suites/05-book-worlds.md) and leave their artwork to 1G. Repeat [DESK-01 and LOCAL-04](../test-suites/01-private-writing.md) with the guided example and linked data. Extend [TRASH-01](../test-suites/07-files-and-privacy.md) to Notes and links. |
| 1D Connections | 1C | Link Notes and essays, follow backlinks after saving, compare dated judgments and export linked writing. | [WIKI-02 and WIKI-04](../test-suites/04-reading-prompts.md), ED-06 backlink navigation on successful and failed saves. |
| 1E Sidebar | 1D | Browse All quotes, find exact words and linked Quotes, check source revisions, cite, look up words and review repetition. | [SIDE-01 through SIDE-04 and S-04](../test-suites/03-writing-sidebar.md) with models disabled. Include PATH-01. |
| 1F Questions and challenges | 1E | Offer [model-free questions and exercises](../decisions/0043-writing-invitations.md) for books or periods and start empty drafts. Separately let readers test an existing claim, check selected evidence and revisit their reasoning. | [PRM-01, PRM-02, PRM-04, CHAL-01, CHAL-02 and WIKI-03](../test-suites/04-reading-prompts.md) offline with models off. Repeat DESK-01 with the updated tour. |
| 1G Book Worlds | 1C, 1B | Deliver [evolving worlds, interacting specimens and visible discovery tiers](../decisions/0044-living-worlds.md), [gentle motion](motion.md), the [silhouette and early unlock](../decisions/0042-personal-worlds.md), essay header and Field Journal. Use the original milestone context for earlier discoveries. Reconcile earlier eligible events exactly once. | [BW-01 through BW-23, BW-41 to BW-43 and PLANET-01 to PLANET-12](../test-suites/05-book-worlds.md) locally. Replay events after restart, inspect art in both themes and complete [TRASH-01 and TRASH-02](../test-suites/07-files-and-privacy.md). Repeat [ED-07 and LOCAL-04](../test-suites/01-private-writing.md) with visible discoveries. |
| 1H Release | 1A through 1G | Repeat the [reader journey](examples.md) on installed builds. Exercise upgrade failure, scale and accessibility. | Repeat [BW-20 through BW-22](../test-suites/05-book-worlds.md) on the installed candidate. Complete the checklist below with results. Resolve every **Needs human** check. |

## Local foundation

Follow the task order and reviews in the [Stage 1A backlog](stage-1a.md). This summary names the outcome of each group.

1. **P1A-001 through 003.** Establish the modular application and reproducible checks. Start locally without a cloud account, Docker or external assets.
2. **P1A-004 through 010.** Isolate profiles, verify a SQLite driver in a production bundle, test migrations and enforce local session boundaries. Commit and reopen an owned record, test fixtures and prove one-way cloning on synthetic data. Repeat LOCAL-04 with essays in 1B, linked books and assets in 1C and discoveries in 1G.
3. **P1A-011 through 015.** Build the shared interface and welcome flow, launcher and Inno Setup package. Test offline installation, tray behavior, updates, recovery and isolation on clean Windows. Close with an independent cumulative review. In 1H repeat the large profile and interrupted clone with constrained disk space.

Keep Netlify, PostgreSQL, Supabase and cloud sync outside 1A. Before hosted work, revisit identity, permission checks, database limits, dialect-specific search, transfer verification and offline recovery.

## Interaction and visual contract

- Open with a welcome screen and three or four short pages. Explain the library, writing with evidence and discoveries. Offer a guided sample book and essay, a real import and a blank essay. Make the example skippable and isolated from real progress. Extend the tour as features arrive.
- Use [Tiptap with editable Markdown and focus mode](../decisions/0045-tiptap.md). Keep a minimal editor with a persistent toolbar, selection controls and Markdown shortcuts. Typing after toggling bold and applying italics to a selection must both work. Preserve headings, emphasis, lists, links, code, quotes, citations and Markdown tables through preview and export. Warn before lossy conversion and keep original text recoverable. Include nested lists, local images and footnotes. Verify the dialect and conversion fixtures before freezing the document schema.
- Autosave continuously. Confirm only committed revisions. Before following a backlink, commit the latest edit. If it fails keep the current writing visible for retry or export. Restore each essay's sidebar state independently. Keep Night as default and persist Day locally.
- Give each reader distinct planets. Make the works that led to one visible in its terrain and ecology. Show distinct changes as finds move in and time passes, as [Decision 0088](../decisions/0088-planets.md) says. Let discovered specimens affect one another. Show Common, Rare or Mythical in the Field Journal and details after discovery. Keep locked previews unranked. Show the extraordinary quality itself in art and journal descriptions. Offer a grid and a map alongside existing [Book Worlds views](../test-suites/05-book-worlds.md). Keep discoveries integrated without a separate opt-out mode. Aim for a lively collection with varied silhouettes, markings and colors. Store each random result once. The [sprite guide](../decisions/0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna) governs art. A garden simulation is outside this release.
- Use the [approved prototype style](../decisions/0041-prototype-and-components.md). Reuse shared tokens and controls. Compare empty, populated, loading, error and recovery states in both themes. Check narrow windows and zoom against [accessibility requirements](../accessibility.md). Record intentional deviations.

Let readers optionally steer the interpretation while preserving the book connection. Give every individual Flora and Fauna a distinct species in its reader’s collection. Support bizarre but coherent forms. Keep unlocked Fauna stable through gestures. They evolve only as [Decision 0089](../decisions/0089-life-on-planets.md) allows, and every form is kept. [Additional discovery categories](../roadmap.md#phase-2-discoveries) belong to Phase 2.

Review the [generation proposal](generation.md) and [variety in worlds and questions](variety.md) before implementing 1F and 1G. Aim for surprising discoveries that remain stable and invitations that lead to different kinds of writing. Treat the experiments as options.

## Agent authority

Choose internal names, helpers, test organization and behavior-preserving refactors. Bring changes to scope, durable formats, privacy, external dependencies with new data access, destructive migrations and unresolved reader behavior to the maintainer. Document reversible assumptions. Do not invent a product rule to make a test pass.

Once authorized, run the ordered backlog through 1H. Automate builds, synthetic fixtures, failure injection, browser checks, benchmarks and independent reviews. Use the [crew](stage-1a.md#when-to-use-the-agent-crew) for focused work. Escalate new data access, irreversible operations, durable formats and unresolved product rules before relying on them. Continue safe independent work. Keep operational evidence separate from human sign-off.

| Checkpoint | What to show the maintainer |
| --- | --- |
| 1A | Offline installation, isolated profiles and recovery after a failed upgrade |
| 1B | One essay in both modes, a citation round trip, count boundaries and recovery after an interrupted save |
| 1C–1F | A conflicting import, linked evidence, tour, prompt sequence and one unanswered challenge |
| 1G | The [pixel renderer evaluation](renderer-evaluation.md), masked gallery, reader influence, distinct species and stable forms through interactions |
| 1H | A release candidate report with build and fixture versions, checks, measurements, unresolved risks, skipped work and a short manual walkthrough |

These reports are review opportunities. Pause affected work for actual decisions and blocking review findings. Never infer approval from silence or report release approval from automated checks.

Use disposable synthetic profiles for the 1A migration experiment. Bring the durable format to the maintainer before adopting it for real reader data. At B02 use synthetic fixtures to demonstrate citation mapping, unfinished Markdown and recovery before committing to the essay schema. Repeat the complete workflow at B08a.

## Decisions before implementation

The foundation can start at [P1A-001](stage-1a.md#a-project-and-checks) once the maintainer authorizes implementation. The maintainer has not settled these questions. Some have an answer in use with synthetic data, awaiting approval: [counting](stage-1b.md), a [wrong imported finish](../decisions/0052-library-records.md) and [binding a creature to a book](../decisions/0056-drawn-worlds.md#discoveries). Record the answer in the owning decision.

| When | Reader decision | Proposed starting point |
| --- | --- | --- |
| Phase 1 approval | Which installations must pass for release? | Require an offline Windows install first. Track macOS and Linux separately. Identify a clean Windows test environment before P1A-005. Record its build and hardware separately from the release support decision. |
| 1A package | How will updates arrive? | Start with a manually supplied installer. Verify recovery before offering other delivery paths. |
| Before 1B storage and export | Which source conversions are safe? | Try [the Tiptap fixture](../decisions/0045-tiptap.md), settle reference mapping and remaining [Trash dependencies](../decisions/0040-trash.md). |
| Before 1B completion | How should multilingual text, titles and footnotes count? | Compare fixtures in both modes under [the agreed counting rules](../decisions/0035-essay-completion.md). |
| Before 1C import | What if an imported finish was wrong? | Preserve earned discoveries on correction unless the reader explicitly removes them. Test the summary and individual reveals. |
| Before 1B preview and 1G artwork | What if the writer links a different book after seeing a silhouette? | Keep the original outline. Agree when to bind the creature to a book and which clues appear as the draft grows. With no book at unlock, use [independent Fauna](../decisions/0033-flora-and-fauna.md). Test an early link change before building the renderer. |

Use the [stage handoff](#stage-handoff) for engineering choices and evidence. A successful foundation review establishes installation and local persistence. The [release checklist](#release-checklist) covers the full reader journey.

## Local recovery

Keep the [accepted save guarantees](../decisions/0015-revision-storage.md). Verify the approved policy on synthetic documents before enabling cleanup.

| Failure or event | Required response | Evidence |
| --- | --- | --- |
| Paused or continuous typing | Start a save after 400 ms idle or two seconds of continuous input, whichever comes first. Coalesce pending edits. Flush on navigation, mode switch and orderly quit. | Measure total confirmation delay separately from database time. Delay an acknowledgment and continue typing. |
| Forced stop after confirmation | Reopen the confirmed revision even though no orderly quit ran. | Terminate the server process as soon as the confirmation appears, then run W-01. Sudden power loss remains a separate untested risk. |
| Interrupted write or conversion | Reopen the latest committed representation, even unfinished Markdown. If invalid storage prevents reopening, offer a verified recovery copy separately and preserve the damaged original. | Interrupt the write and the conversion independently. Compare exact text and citations. |
| History growth | Create a recovery point every five active minutes and before a risky conversion. Retain a rolling 24-hour window. Protect current and referenced revisions, including on interrupted cleanup. | Compare bytes and recovery time in SCALE-08. Keep Trash until explicitly emptied. |
| Disk full | Stop optional artwork and indexing. Keep the pending text in memory, offer Retry, Copy and export to another location. Block orderly shutdown until resolved or explicitly discarded. | Run SCALE-09. Explain that an abrupt process exit can lose uncommitted text. |
| Second tab | Offer read-only access and return to the active editor. Reject stale writes server-side and preserve conflicting text for copying. | Race two writes to the same revision and reopen the winner. |
| Upgrade failure | Verify a pre-migration copy before altering the library. Stop on insufficient space. Offer a compatible recovery path and never silently initialize an empty library. | Interrupt migration in an isolated profile and verify old writing and assets. |

Internal recovery points share the device's failure risks. A [backup kept elsewhere](../decisions/0060-backup-and-restore.md) covers those.

## Stage handoff

| Stage | Status | Evidence or next decision |
| --- | --- | --- |
| 1A | Needs human | Automated and packaged checks pass on a development computer. See the [results and remaining checks](stage-1a.md#results-so-far). |
| 1B | In progress | Writing, saving, Markdown, images, completion and Trash work. Continue from the [open work](stage-1b.md#state-of-each-task). |
| 1C | Needs human | Books, Notes, highlights, tags and Goodreads import work. Check them with a screen reader and one real export. See the [results](stage-1c.md#state-of-each-task). |
| 1D | Needs human | Linked writing works and its automated checks pass. Approve the records and export format, and try it with a screen reader. See the [handoff](stage-1d.md). |
| 1E | Needs human | The sidebar works and its automated checks pass. Approve the word source and try it with a screen reader and a touch screen. See the [handoff](stage-1e.md). |
| 1F | Needs human | Prompts and challenges work and their automated checks pass. Readers must judge whether the prompts feel different. See the [handoff](stage-1f.md). |
| 1G | Needs human | Worlds, discoveries and the Field Journal work and their automated checks pass. Approve the saved recipes, run the blind review and try the pages with a screen reader. See the [handoff](stage-1g.md). |
| 1H | Needs human | The package and the main installed journey pass on a development computer. A large library was measured and missed one proposed target. People still need to try a clean computer. See the [handoff](stage-1h.md). |

For each stage record status, baseline and candidate, dependencies, accepted decisions, open questions, changed files, failing reproduction, passing checks, fixture version, build and platform, manual observations, skipped checks and next task. Follow [AGENTS.md](../../AGENTS.md) for independent phase and final reviews. Review installer, local file, import, renderer and optional model boundaries as they change. Keep sensitive data out of evidence.

## Release checklist

- [ ] Verify Windows installation from an offline installer without developer tools. Verify the Inno Setup EXE, shortcut, browser launch and keyboard access to all tray actions. Track macOS and Linux builds separately. Agree which platforms block release before claiming support.
- [ ] Repeat DESK-02 and LOCAL-01 through LOCAL-05 with a release build and isolated development checkout. Confirm that an interrupted migration leaves the prior library recoverable.
- [ ] Run the complete journey with networking denied and zero provider calls. Add books by hand. Book search may stay on, since it sends nothing until the reader searches ([0059](../decisions/0059-open-library-search.md)). Compare Markdown outside the app. Verify relaunch and independence from browser data.
- [ ] Fail a save and an upgrade. Explain the failure, preserve the last usable data and provide a safe retry or recovery path. Never reset a library silently.
- [ ] Complete every [**Needs human** check](stage-1a.md#evidence-and-handoff) with a named build and an observed result. A recorded gap leaves this item open.
- [ ] Run keyboard, screen reader, input method, theme, zoom and reflow checks. Verify the web UI in Chromium, Firefox and WebKit and repeat critical paths in the installed browser workflow.
- [ ] Load 500 books and 10,000 essays together. Measure cold launch, map navigation, typing, saves, search and export during import and artwork generation. Bound visible work and background queues. Use [SCALE-01 to SCALE-04, SCALE-09 and SCALE-10](../test-suites/10-scalability.md). Record hardware, fixture, build, timings and limits. Report against the planning targets and WCAG 2.2 AA. Agree on measured gates and viewport floors before release.
- [ ] Confirm all onboarding paths work and no action is a placeholder. Complete the Book Worlds, Flora, Fauna and Field Journal checks, including evolving landmarks, both interaction orders, an accessible Mythical scene, still and moving views, unranked previews, accessible tiers after discovery and restoration without duplicate discoveries.
- [ ] Run the [renderer evaluation](renderer-evaluation.md) on the candidate build. Attach the fixture versions, exact failures, reviewed gallery, unresolved gaps and retest evidence.
- [ ] Block release on lost confirmed work, silent source corruption, unexpected disclosure or failed recovery. Resolve blocking reviews and record remaining gaps. Verify runtime behavior separately from documentation checks.
