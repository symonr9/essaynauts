# Web application backlog

Each row is one observable outcome. The [stage handoffs](README.md#stage-handoff) say which are done. Record the ID, state and evidence in the [handoff](stage-1a.md#evidence-and-handoff). A browser task does not close its parent until the remaining installer, storage and review checks pass.

The [phase plan](README.md#implementation-backlog) sets dependencies between stages. Within a stage follow table order unless independent work is identified. The case IDs refer to the [automation plan](../test-suites/automation.md). Run the applicable parts as each control appears and repeat those parts at stage exit. Carry deferred assertions forward to the [named later stages](stage-1a.md#what-carries-forward). For example, 1B checks ED-06 formatting and sidebar state, and 1D adds backlink navigation. Verify the full local release in 1H. Treat [creative experiments](variety.md) as proposals.

## 1A. Local web foundation

The digits after A identify the parent P1A task. The suffix identifies the subtask. Keep the three [review groups](stage-1a.md) and their dependencies. The following rows expand web work. The launcher and installer still have their own tasks.

| ID | Deliverable | Smallest useful check |
| --- | --- | --- |
| A001a | Pin the runtime and bootstrap the Next.js TypeScript project through npm. | A clean install from the lockfile builds without credentials. |
| A001b | Render a minimal local route with bundled fonts and icons. | Open the production build with external traffic denied. A missing asset produces a visible fallback. |
| A001c | Document development and production start, stop and restart. | Verify loopback binding and an intelligible failure on an occupied port. |
| A002a | Separate route input, feature use case and server adapter with a synthetic read. | Reject malformed input before the adapter runs. |
| A002b | Establish server-only imports and shared control ownership. | A disposable forbidden import fails the build or lint. The valid route renders. |
| A003a | Add Jest fixtures for the use case and environment reset. | A changed expected record fails, then two clean runs agree. |
| A003b | Add Playwright startup and teardown for the production route. | Verify a visible heading, keyboard entry and no external asset requests. Repeat after failure. |
| A003c | Connect lint, type checks, Jest, build and browser smoke to CI. | A failed assertion fails verification. Preserve synthetic evidence for diagnosis. |
| A004a | Resolve the selected profile before constructing server services. | An unknown profile opens no database. Test and personal roots cannot alias. |
| A004b | Expose only a safe development label to the browser. | Compare two profiles. No absolute paths or credentials appear in page data. |
| A005a | Run a production bundle against each candidate SQLite driver. | Record clean Windows read, write, snapshot and close results before selecting the driver. |
| A006a | Apply the first migration to a disposable empty profile. | Restart twice. The schema and owner remain stable. |
| A006b | Upgrade an older fixture and interrupt migration. | LOCAL-02 preserves a recoverable original. The page shows a safe recovery action. |
| A007a | Establish the local session and distinguish instance identity from port number. | LOCAL-01 accepts a valid session and rejects the sibling profile. |
| A007b | Check origin, host, input and ownership before mutations. | Unauthorized writes do not reach storage. Responses and logs omit private markers. |
| A008a | Commit a synthetic record through the real route and Drizzle adapter. | Compare the returned revision with a fresh read after restart. Repeat after a forced stop. |
| A008b | Hold a write and submit a stale revision. Abort a separate transaction. | A stale or aborted write leaves the last confirmed record intact. |
| A009a | Add fixture selectors, version markers and a guarded reset. | Two test workers cannot observe or reset each other's records. |
| A010a | Build and verify a staged snapshot of synthetic records and files. | LOCAL-04 proves independent edits and matching initial IDs. |
| A010b | Exercise cancellation, low disk space and failed activation. | LOCAL-05 leaves the prior snapshot usable. No sensitive details reach the browser. |
| A011a | Define shared Night and Day tokens for type, spacing, color, focus and motion. | Inspect both themes at zoom. A clean profile starts in Night. |
| A011b | Build the navigation rail, page header, content area and optional side panel. | Tab through landmarks at wide and narrow widths. Focus remains visible. |
| A011c | Reuse buttons, fields, status messages and dialogs across welcome and settings. | Compare keyboard activation, labels, focus return and disabled states in both views. |
| A011d | Add loading, empty, ready and failure states for the local page. | Hold and fail the synthetic read. Retry without losing the active profile. |
| A011e | Persist theme selection through the profile settings operation. | ED-04 survives process restart and leaves a second profile unchanged. |
| A011f | Build the three or four welcome pages with forward and back navigation. | DESK-01 and UI-01 cover focus, reflow and theme. Hide unfinished destinations. |
| A011g | Review screenshots against the [visual baseline](../decisions/0041-prototype-and-components.md). | Compare welcome and settings side by side, document deviations and inspect reused components. |
| A011h | Share the [motion preference](motion.md) across welcome, controls and scenes. | Start and switch to reduced motion. Check keyboard focus and instant state changes. |
| A012a | Connect the tray to the verified ready browser session and settings route. | Reopen after tab close and start twice. DESK-02 never opens an unrelated listener. |
| A014a | Repeat the browser checks against the installed build from P1A-013. | Clear browser data, restart offline and compare the committed record. Record browser and package versions. |

## 1B. Writing

| ID | Deliverable | Acceptance |
| --- | --- | --- |
| B01 | Seed one synthetic book and Quote. Add blank draft creation, one private preview identity and a stable draft route. | ED-01 and ED-02 distinguish two titles, bodies and IDs. |
| B02 | Integrate [Tiptap](../decisions/0045-tiptap.md) behind an adapter. Use disposable fixtures to demonstrate source conversion, unfinished edits, restart and citation verification for durable format review. | W-07 opens an older fixture and preserves unsupported content. Check ED-08 attribution before adoption and repeat in B08a. |
| B03 | Connect the reusable save indicator to committed revisions. | SAVE-01 covers continuous input, a delayed acknowledgment and later edits. |
| B03a | Coordinate a single writer, read-only second tab and revision checks. | SAVE-02 rejects a forced stale write. |
| B03b | Verify recovery points, retention and fallback on isolated copies. | SAVE-02, SCALE-08 and SCALE-09 check recovery and protected revisions. LOCAL-04 repeats the private snapshot with essays. |
| B04 | Reopen the confirmed edit after quit and offline restart. | W-01 checks title, citation, formatting and identity after a normal quit and a forced stop. |
| B05 | Export open text to Markdown and show recovery after a failed save. | ED-01 and W-02 compare the actual file with the last confirmed record. |
| B06 | Wire blank writing to onboarding and the tray. Coordinate quit and draft switching. | DESK-02 and ED-02 pause on failure. Undo stays in the correct draft. |
| B07 | Add the persistent toolbar, selection actions and shortcuts. | ED-03 and AUTO-06 preserve composition, paste and supported formatting. |
| B08 | Support tables, nested lists, code, links, footnotes, preview and conversion warnings. | ED-03 compares supported constructs and retains unsupported input. |
| B08a | Toggle editable Markdown and visual writing. Save unfinished source and cancel stale conversions. | ED-08 verifies restart, selection, reference identity and safe fallback. |
| B08b | Attach local images, set alt text and export with relative paths. | FILE-01 through FILE-03 cover unloaded remote images and missing files. |
| B08c | Sanitize rich paste, support plain paste and undo. Add focus mode. | ED-08 checks Word and web samples, keyboard exit, save errors and layout restoration. |
| B09 | Restore each essay's sidebar state and expose accessible status. | ED-06 and O-04 check two essays, keyboard and screen reader behavior. |
| B10 | Apply [the count policy](../decisions/0035-essay-completion.md) in both modes, persist last modified time and enable distinct unlock and completion actions at the configured minimum. | ED-07 preserves Draft on unlock and one outcome across retries. Capture context for 1G. |
| B10a | Offer the [five optional essay types](../decisions/0032-notes-and-essays.md#decision) and the removable 500-word mini-essay target. Keep both separate from the completion minimum. | ED-05 starts blank and with each type, crosses the target offline and expands without changing identity or citations. |
| B11 | Separate Archive, unarchive, Trash and restore. Confirm permanent deletion and the keep or remove choice for each creature. | TRASH-01 and applicable TRASH-02 cases cover cancellation, stale work and original identity. |

## 1C. Library and imports

| ID | Deliverable | Acceptance |
| --- | --- | --- |
| C01 | Build empty library, manual entry, work and edition detail. | LIB-01 assigns one planet identity per reader and work. Leave missing fields editable. Resolve provisional geography before relying on sparse cues. Keep original references when switching editions. |
| C02 | Save Notes and exact Quotes with optional locations. | LIB-02 and LIB-05 compare source text, attribution and private observations after restart. |
| C03 | Add tags, highlights and source corrections. | LIB-03 and HL-01 through HL-02 verify ranges and avoid silent retargeting. |
| C04 | Parse Goodreads CSV into an offline preview. | I-01 and IMP-01 cover malformed input, conflicts, limits and cancellation. |
| C05 | Apply approved rows in bounded batches with progress and recovery. | I-02 and I-03 resume after interruption without duplicates. |
| C06 | Refresh imports and reconcile changed rows. | I-04 requires a choice for conflicting ratings or status. |
| C06a | Review editions, rereads and skipped rows. Apply eligible milestones with approved rows. | I-03 and BW-04 compare an interrupted batch with a clean import. |
| C06b | Persist a summary and reveal progress. Connect art in 1G. | IMP-01 and BW-04 compare Reveal all, one at a time, restart and reimport. |
| C07 | Connect book selection to essays and record first start and finish separately from current reading status. | BW-04 and BW-06 retain the original context through edits, edition changes and retries. |
| C08 | Extend Trash to Notes and finish guided onboarding. | TRASH-01 preserves independent writing. DESK-01 reaches the sample and actual import separately. Repeat LOCAL-04. |

## 1D. Connections

| ID | Deliverable | Acceptance |
| --- | --- | --- |
| D01 | Add linked writing. Subjects came with it and [were removed](../decisions/0082-no-subjects.md). | WIKI-02 preserves IDs and independent records after unlinking. |
| D02 | Follow a backlink from a dirty draft. | ED-06 saves before navigation and leaves the writer in place on failure. |
| D03 | Compare dated reflections and export linked writing. | WIKI-04 removes a reflection and its derived references without deleting unrelated writing. |

## 1E. Sidebar

| ID | Deliverable | Acceptance |
| --- | --- | --- |
| E01 | Add All quotes and scoped exact search with empty results. | PATH-01 works with all models disabled. |
| E02 | Insert a whole Quote or selected range by button, keyboard or drag. Click through to the original. | SIDE-01 distinguishes editions and flags changed ranges. |
| E03 | Implement offline thesaurus lookup and repetition review. | SIDE-02 uses an approved redistributable word source and preserves typing focus. |
| E04 | Handle stale results, delays and offline fallback. | S-04 and local SIDE-03 and SIDE-04 checks preserve the caret and send no private text externally. |

## 1F. Prompts and challenges

| ID | Deliverable | Acceptance |
| --- | --- | --- |
| F01 | Select one book, several or a reading period. | PRM-01 explains scope and handles titles alone without invented details. |
| F02 | Curate model-free questions, constraints and imaginative exercises. Review sequences across visits. | PRM-04 checks for interchangeable questions with models disabled. |
| F03 | Inspect, save, dismiss or start from a prompt. | PRM-02 keeps an empty draft, chosen books and eligible origin. |
| F04 | Challenge a selected claim or start from a Note or highlight. | CHAL-01 and CHAL-02 permit a defense or an unanswered question. |
| F05 | Save and revisit reasoning and demonstrate the flow in onboarding. | WIKI-03 and DESK-01 preserve evidence and leave the draft unchanged. |

## 1G. Book Worlds and Field Journal

[Decision 0088](../decisions/0088-planets.md) changed C01, C06a, C07, G03c, G03d and G04 after they were built. Works lead to planets, Notes grow Flora, and reading changes neither. [PLANET-01 to PLANET-12](../test-suites/05-book-worlds.md#planets-and-homes) hold the current checks.

Requires 1B and 1C. The artwork work can proceed independently of 1D through 1F. Use the [variety study](variety.md) to compare designs.

| ID | Deliverable | Acceptance |
| --- | --- | --- |
| G01 | Build map navigation and series ordering from existing work IDs. | BW-01 and BW-02 preserve habitats across editions. |
| G02 | Reuse selection and filtering in list, grid and card views. | BW-03 preserves visible books, keyboard access and ordering. |
| G03 | Translate available book cues into geography and ecology. Draw different worlds for two readers. | BW-11 compares controlled reader and book changes, including limited metadata. |
| G03a | Render recognizable landmarks in map thumbnails and larger views. | BW-12 compares descriptions and artwork with labels hidden. |
| G03b | Draw Common at 78%, Rare at 20% and Mythical at 2%. Preserve the chosen outcome independently of the render cache. | BW-10 and BW-13 separate forced fixtures from frequency measurements. Repeat at 500 books. |
| G03c | Compose added, reading and finished views of the same book-shaped planet. | BW-15 compares recognizable terrain, milestone changes and a final payoff with no page count or essays. |
| G03d | Apply only earned scene changes on replay, edition change and reread. | BW-04 and BW-15 compare personal world ID, milestone flags, original traits and the current view after restart. |
| G03e | Try the [generator study](generation.md) with local cues, a reserved outline and separate landscape layers. | BW-10 through BW-14 compare book fit, sparse cues and repeatability through upgrades. |
| G03f | Build a development gallery for fixed seeds, silhouette comparisons, interaction poses and fallback review. | Keep forced examples separate from natural tier counts. Compare both themes at 32 × 32 and 8×. |
| G03g | Freeze the [renderer fixtures](renderer-evaluation.md) and write pixel checks before finalizing the drawing passes. | BW-20 proves the tests catch intentional corruption and allow declared gaps. |
| G03h | Offer skippable reader input. Handle species collisions without changing a saved discovery. | BW-21 checks sparse imports, concurrency, stable Fauna and fallback limits. |
| G03i | Run a masked gallery review for planets, Flora and Fauna. | BW-22 records controlled comparisons, calibration and disputed cases before 1G closes. |
| G04 | Reconcile start and finish Flora from recorded milestones. | BW-04 produces one stable individual per eligible event. |
| G05 | Render the reserved silhouette at essay creation. Try gradual hints without interrupting writing. | BW-14 verifies a stable outline, accessible progress and no premature journal entry. |
| G05a | Reveal the creature at explicit unlock or completion. Reconcile prior events using saved context. | ED-07, BW-07, BW-08 and BW-14 preserve one outcome through edits, retries and essays without books. |
| G06 | Render varied pixel art with transparent edges and accessible descriptions. | BW-09 and BW-10 check size, visual surprise, cache rebuild and missing artwork. |
| G06a | Resolve compatible discovered pairs locally in either arrival order. Evaluate [bounded rules and Mythical exceptions](variety.md#how-many-interactions-should-we-build) with a crowded fixture. | BW-16 covers a lone specimen, a Flora and Fauna pair, two Fauna, missing partners and profile isolation. |
| G06b | Show the interaction in a scene and prepare a description for both participants. | BW-16 prevents duplicate relationships on retries. Verify the journal views in G07. |
| G06c | Render a book-specific Mythical power, relative scale or detached anatomy in context. | BW-17 checks the portrait, world scene, reduced-motion still and text with and without a partner. |
| G07 | Add the journal spread, filtering, nicknames and private observations. Turn it [page by page](../decisions/0087-journal-spreads.md). | BW-05 and BW-16 verify both sides of each relationship, private observations and independent discoveries. BW-23 and BW-41 to BW-43 verify the pages, favorites, steps and saved pictures. |
| G07a | Reuse a text tier label on discovered Field Journal rows and details. Keep the locked preview unranked. | BW-18 checks all three labels visually and with a screen reader, before and after unlock and restart. |
| G07b | Give selected planets a gentle idle movement. Keep labels and targets fixed. | BW-19 checks keyboard and pointer selection, scrolling and hidden views. |
| G07c | Give selected specimens a fitting gesture. Reuse the resting pose for previews. | BW-09 and BW-19 check crisp pixels, tier secrecy and both themes. |
| G07d | Show a single change on unlock, a milestone or a compatible encounter. | Skip the motion and restart. BW-15 through BW-19 confirm the same text and outcome. |
| G08 | Connect the collapsible essay header, Trash and profile copies. | BW-06, BW-16, TRASH-01, TRASH-02 and LOCAL-04 preserve identity, suppress unavailable links and never duplicate a creature. |

## 1H. Installed release

| ID | Deliverable | Acceptance |
| --- | --- | --- |
| H01 | Run the [offline journey](examples.md) on an installed build. | Verify every welcome destination and tray action with networking denied. |
| H02 | Repeat BW-20 through BW-22 on the installed candidate with held-out examples. Exercise accessibility, motion and scale together. | Record typing, saves, exports and relationship checks per discovery with 500 books, 10,000 essays and delayed artwork. Check that unrelated worlds require no pair scans. |
| H03 | Verify recovery, isolation, installer upgrade and cumulative review. | Attach evidence for the [release checklist](README.md#release-checklist). Keep blocked outcomes open. |
