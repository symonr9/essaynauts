# Essaynauts test suites

These ten suites describe application behavior. Phase 1 cases have checks in `tests/unit` and `tests/browser`. MED cases are [planned and not built](../other-media/README.md). NF-08 to NF-12 are [planned and not built](../note-import/README.md#build-stages). Search there for a case ID. Each case identifies what to try, what should happen, and how to verify the outcome. For a walkthrough of the first three cases, see [Review the first milestone](../README.md#review-the-first-milestone).

The [automation plan](automation.md) maps each case ID to a test method, sample inputs, and expected results. It also identifies where a person needs to assess usability or verify behavior in a live environment. The [repository checks](../development.md#run-the-repository-checks) verify that the case IDs match across documents. They do not run the application scenarios.

Use the [test-driven development and regression procedure](../development.md#change-a-workflow) when implementing a case or fixing a bug. Treat these IDs as coverage targets. One test or parameterized suite can cover several IDs when it proves each applicable outcome.

Use the [Stage 1A backlog and definition of done](../phase-1/stage-1a.md) for the initial run order. Extend the [Trash cases](07-files-and-privacy.md#local-trash) as writing, Notes and discoveries arrive.

## Workflows and suites

| Workflow | Test suite | Run when |
| --- | --- | --- |
| Start an essay, format text, save on the device, reopen offline, change theme, and export Markdown | [Private writing and offline use](01-private-writing.md) | First writing milestone |
| Add or look up a book, save notes and quotations, use tags, preview and refresh Goodreads CSV | [Library, quote bank, and imports](02-library-and-imports.md) | Library milestone |
| Find, open, or cite a source while writing, look up a word, and spot repetition | [Writing sidebar and word tools](03-writing-sidebar.md) | Sidebar milestone |
| Open a subject, follow backlinks, challenge an argument, revisit dated reflections or start a draft from a question about selected books | [Challenge my thinking, reading prompts and AI jobs](04-reading-prompts.md) | Library through challenges and prompts |
| Browse the solar map and card views, discover Flora and Fauna, log an observation, and use the essay book header | [Book Worlds and Field Journal](05-book-worlds.md) and [renderer evaluation](../phase-1/renderer-evaluation.md) | Book Worlds milestone |
| Sign in, sync on request, switch accounts, resolve conflicts, and recover a draft | [Accounts, sync, and recovery copies](06-accounts-and-sync.md) | When account or cloud sync ships, before the private pilot |
| Attach images, export an essay ZIP, export account data, or delete an account | [Images, exports, and deletion](07-files-and-privacy.md) | With each feature, before its applicable release |
| Approve a public version, publish or withdraw an essay, and handle a public report | [Public sharing and moderation](08-public-sharing.md) | Later public release |
| Run CI and jobs, deploy and restore, verify audit records, install self-hosted, and reconcile hosted billing | [Delivery, operations, and billing](09-delivery-and-operations.md) | At the applicable build, pilot, or hosted release gate |
| Edit long drafts, browse large libraries, and recover under resource pressure | [Scalability and resource limits](10-scalability.md) | From the first editor milestone, then as each workflow grows |

[Roadmap](../roadmap.md) · [Architecture decisions](../architecture.md)

## How to implement the cases

Use [Jest](../decisions/0010-jest.md) for application unit and integration tests. Use Playwright for browser tests.

- **Unit tests** check rules with small, fixed inputs. Use them for conversions, CSV parsing, moon counts, and merge decisions. Check exact values and run each listed variant independently when it exercises a different rule.
- **Integration tests** call the real application service or request handler with disposable storage. Use the same database role the app uses and verify stored state, side effects, and retries. Replace external catalog, model, email, storage, and billing services with controlled substitutes where the test does not need the provider itself.
- **Browser tests** use the screens, with installed builds and real application storage for desktop offline cases. Open independent contexts for different accounts and use two tabs in the same context when a test is about a shared session. Drive offline, storage error, and download cases through the app. Inspect downloaded contents as well as visible status.
- **Manual checks and rehearsals** cover screen readers, native input methods, staging deployments, and restore. Record the exact build, device or environment, steps, and what happened.
- **Evaluation** uses a small, labeled set of writing samples. Track useful sources, unsupported claims, response time, and cost where applicable. Agree on thresholds with the maintainer before using an evaluation as a release gate.

For delayed responses, workers, and concurrent saves, hold requests at a known point and release them in the order the case specifies. Use a controllable clock for expiration and backoff. Prefer checking visible or stored results to waiting an arbitrary number of seconds. For access rules, show first that the owner can perform the action, then try the same action as another account, signed out, or with an expired or reduced role. Check both the response and any resulting records, files, jobs, or audit entries.

## Shared test data

| Fixture | What to include |
| --- | --- |
| Accounts | Two synthetic writers, A and B, with different drafts, notes, imports, and prompts. Give both an entry for the same catalog work. Use a signed-out context and separate scoped and unprivileged operator roles where applicable. |
| Books and CSV | Two editions of one work, two works with similar titles, an ISBN-free book, a series with a missing middle volume, and two anthology editions. Keep a small first export and a refresh with conflicts, blank values, and missing rows. |
| Drafts and files | One seeded book and quote, multilingual rich text, the previous and an unsupported editor schema, two device snapshots and their shared base, an approved and an excluded citation, and small synthetic images and ZIP files. |
| Search and prompts | An exact match, a useful paraphrase, a plausible distractor, disagreement between two works, sparse reading history, a stale revision, and a tempting result owned by the other account. Mark expected matches and whether each prompt claim has evidence. |
| Jobs and recovery | A controllable provider response, an expired lease, an interrupted batch, and a backup followed by accepted privacy changes. Use unique run IDs and synthetic text markers that can be searched for in outputs or logs. |

## Build and run order

1. Start with the [seeded writing smoke test](01-private-writing.md#first-milestone-smoke-test) and its save-failure companion. Add a clean setup and fixture reset so another contributor can reproduce them.
2. Add the cases for each changed workflow to pull request checks as the app gains that workflow. Start with fast checks and the writing smoke test. Run the affected Chromium, Firefox, and WebKit scenarios on editor and sync changes. Use staging for operational rehearsals and any approved live provider checks.
3. Before the private pilot, run the complete reader flow in OPS-03 and the isolated restore rehearsal. Record the case ID, target build, fixture version, runner or browser, observed outcome, and any skipped case with its reason. Record supported migration and editor schema versions when they matter. Treat lost confirmed work, cross-account disclosure or mutation, and failed recovery as release blockers. [Pilot and restore checks](09-delivery-and-operations.md)

For undecided policies, test the agreed behavior first. Add thresholds and policy assertions when the maintainer records the decision.
