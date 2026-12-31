# Architecture decisions

Essaynauts keeps writing available offline and gives the writer control over saved work. The [decision records](decisions/README.md) explain the status, trade-offs, and verification plan for each choice.

The [scalability plan](scalability.md) describes how to test these guarantees with long drafts, large libraries, and concurrent work.

## Writing surface

[Use Tiptap](decisions/0045-tiptap.md) for visual editing. Treat editable Markdown, focus mode and export as views of the same essay. Keep framework objects inside the editor adapter. The application owns revision checks, citation verification, attachment access and completion eligibility. Validate both editing paths before freezing a storage schema.

## Module boundaries

Use a [modular monolith](decisions/0012-application-workers.md). Ship one local application. The launcher manages its lifetime. Keep Next.js routes thin and direct dependencies inward toward the feature rules.

| Owner | Responsibility | Boundary |
| --- | --- | --- |
| Screens and routes | Display state, validate requests and resolve trusted identity | Call feature operations. Never open SQLite or decide ownership in the browser. |
| Writing | Documents, save ordering, completion and Trash | Commit a first unlock against the eligible revision independently of completion. Preserve recovery after failure. |
| Library and imports | Works, editions, reading milestones and approved CSV changes | Publish stable associations and reading events. Keep batch work bounded. |
| Notes, links and evidence | Source revisions, highlight ranges, links and citations | Supply authorized references and check availability again after removal. |
| Search and questions | Rebuildable indexes, selected evidence, prompts and reflections | Use public feature operations and exclude trashed material. |
| Book Worlds | Planets, plants, where each find lives, rendering and Field Journal | Count each work and Note once, in the transaction that saves it. [Earn and place finds](decisions/0088-planets.md) by those rules. Fill in each planet’s [log](decisions/0089-life-on-planets.md) when it is opened, once for each stretch of time. Never delay a save for generated art. |
| Shared UI and platform | Reusable controls, tokens, server-only storage and process adapters | Share controls without importing feature rules. Keep platform adapters out of client bundles. |

A use case coordinates a transaction across public operations where atomicity matters. Never duplicate a domain rule in the UI or let one feature manipulate another's tables. See [efficient autosave](decisions/0015-revision-storage.md), [Trash](decisions/0040-trash.md) and [visual reuse](decisions/0041-prototype-and-components.md).

### Where the code lives

| Folder | Contents |
| --- | --- |
| `src/app` | Pages, the shell and thin route files |
| `src/features/<name>` | One feature. `server` holds its operations, `client` its screens and `shared` its input rules. |
| `src/server` | Storage, sessions, profiles, the route table and fixtures |
| `src/ui` | Controls and the browser's API client |
| `packaging/windows` | Launcher, installer and the installed check |

Every data request goes through one [route table](decisions/0049-local-session.md). Lint stops browser code from importing storage and stops shared controls from importing a feature.

## Windows startup and shutdown

[Decision 0038](decisions/0038-browser-launcher.md) uses an offline Inno Setup executable. The lightweight launcher supervises the bundled Next.js server. It opens [its own window](decisions/0057-desktop-window.md) after verifying the instance and its readiness. A second launch returns to that window. Closing the last window quits. Without WebView2 the launcher uses the default browser, and closing a tab leaves the tray running.

**Quit Essaynauts** coordinates saves, closes the database and stops only the owned server. A failed write keeps recovery available. Keep session authority separate across instances. Different ports alone cannot isolate [cookies on the same host](https://www.rfc-editor.org/rfc/rfc6265.html#section-8.5). Test the [launcher and profile boundaries](test-suites/01-private-writing.md) with DESK-02 and LOCAL-03.

## Profile boundaries

[Decision 0039](decisions/0039-development-profiles.md) gives each development profile its own SQLite database and files. The installed launcher owns the personal profile. Resolve the selected profile before opening storage, running a migration or starting a session. Reject missing or invalid destinations instead of opening the personal store.

The only data flow from personal writing into development is an explicit local clone. Verify the snapshot and its assets before the development server can open it. Keep updates, migrations and resets confined to their own stores. [LOCAL-03 through LOCAL-05](test-suites/01-private-writing.md) check isolation and failed refreshes.

## Desktop storage

[Decision 0034](decisions/0034-local-desktop.md) requires durable application storage independent of browser data. Verify the [offline journey](phase-1/examples.md) on installed builds. [Decision 0037](decisions/0037-local-nextjs-sqlite.md) selects Next.js, SQLite and Drizzle.

| Flow | Phase 1 | Future hosted option |
| --- | --- | --- |
| Reader to application | React interface to a local Next.js process over loopback | Browser to Next.js on Netlify over HTTPS |
| Identity | Local session bound to the reader's profile | Authenticated account with server-enforced permissions |
| Application to records | Server-side Drizzle and a per-profile SQLite file | Separate Drizzle adapter and migrations for PostgreSQL |
| Attachments | Local files addressed by stable IDs | Authorized object storage |
| Save confirmation | Local transaction committed | Distinguish local save from sync acknowledgment |

The local process serves bundled assets and owns all file access. Restrict requests to the expected host and authorized local session. Check origin and protect mutations against forgery. Keep private responses out of shared caches. Return errors without writing content or session credentials to logs. Verify both boundaries with [LOCAL-01 and LOCAL-02](test-suites/01-private-writing.md).

## Connect writing and discoveries

A [Note or Essay](decisions/0032-notes-and-essays.md) has a stable identity. Book associations, tags and backlinks refer to it. A Quote points to the original passage or highlight. Renaming a study or lifting a word target preserves its links. Search indexes and optional model summaries can be rebuilt from authorized records.

[Flora and Fauna](decisions/0033-flora-and-fauna.md) belong to the reader. A [planet](decisions/0088-planets.md) belongs to a reader and keeps a list of the works that led to it. A growing plant keeps a list of the Notes it grew from. Each find records the work or essay it came from and, apart from that, the planet it lives on. A Fauna preview belongs to a reader and essay. Unlock it once, from a draft or on completion. A creature that evolves keeps every form, and a friendship belongs to a pair of finds. Never expose previews as unlocked journal entries. Keep the selected origin and traits independently of cached artwork. A delayed render must never block saving or exporting an essay.

## Save on the device first

Show **Saved** only after the write succeeds. If the device cannot save, keep the current text available for export. [Decision 0001](decisions/0001-local-saves.md)

[Offline reopening, failed writes, and export](test-suites/01-private-writing.md#first-milestone-smoke-test)

## Keep recovery copies for overlapping edits

Merge independent edits. When edits overlap, preserve both versions and tell the writer where to find the recovery copy. [Decision 0002](decisions/0002-conflict-recovery.md)

[Sync ordering and recovery](test-suites/06-accounts-and-sync.md#acknowledgments-merge-and-recovery)

## Keep writing independent of optional services

Typing, local saves, and export should work while search and AI services are unavailable. The proposed design limits provider requests to eligible sources. [Proposal 0003](decisions/0003-optional-services.md)

See [how a highlighted sentence reaches the sidebar](ai/README.md) and [when to use search, RAG or a wiki](decisions/0025-rag.md).

[Writing sidebar](test-suites/03-writing-sidebar.md) · [Reading prompts](test-suites/04-reading-prompts.md) · [Privacy and deletion](test-suites/07-files-and-privacy.md)
