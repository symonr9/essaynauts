# Stage 1A implementation backlog

Prove that a reader can install Essaynauts on clean Windows, launch offline, commit a small record, quit and reopen it without mixing profiles or losing the last successful write. Build one [modular monolith](../decisions/0012-application-workers.md). Use a synthetic record and a test harness for this proof. The full editor arrives in 1B.

## How to work

All tasks start **Planned**. See [results so far](#results-so-far). The Needs column uses numeric suffixes within this stage. Finish prerequisites and the preceding review before starting a group. For each task apply the [definition of done](#definition-of-done), update its status and attach a [handoff](#evidence-and-handoff). Keep blocked work visible. Record decisions that change a durable format or reader experience before implementing them.

Use [the phase contract](README.md), [development guide](../development.md) and [test methods](../test-suites/automation.md). Run the commands in the [development guide](../development.md#start-the-application).

Use the [web application tasks](web-app.md) inside each parent task. Record child IDs in its evidence. For example, P1A-011 covers A011a through A011h. Retain the parent review even when all its browser checks pass.

## When to use the agent crew

Use the [agent crew](../../.agents/crew/README.md) where an independent question or significant review warrants it. The coordinator owns edits, tests and integration. Keep focused reviewers read-only. For routine work, choose only the relevant roles. The [independent review requirements](../../AGENTS.md) still apply.

| Point in the work | Focused questions and roles |
| --- | --- |
| Scope or design uncertainty | Ask the product architect to trace dependencies or lead a creative experiment. Ask the product skeptic to compare a simpler option when the trade-off matters. |
| Foundation and build | Ask the systems engineer about packaging and module boundaries, or the test engineer whether a regression check can actually fail. |
| Saves, snapshots and profiles | Use the reliability reviewer for interruption and recovery and the security reviewer for trust boundaries. Run independent reviews in parallel against the same frozen candidate. |
| Interface, artwork and questions | Use the UX reviewer for keyboard flow and visual differences. Have the narrative editor read a sequence of prompts aloud for repetition and tone. |
| Handoff and completion | Use the documentation steward for contract drift and a fresh code reviewer for the cumulative implementation. |

Give each participant the role ID, question, acceptance criteria, baseline, candidate including working edits, relevant contracts and safe evidence. Report one brief and supporting evidence per participant, including untested limits. A design consultation cannot serve as the independent audit of its own proposal.

## A. Project and checks

| Task | Needs | Deliverable | Acceptance evidence |
| --- | --- | --- | --- |
| P1A-001 Scaffold | None | Pin a supported Node.js version. Scaffold Next.js, React and strict TypeScript with npm. Use package-lock.json as the only JavaScript package manager lockfile. Document clean setup. | From a fresh checkout run npm ci, development start, production build and local start without Docker or cloud credentials. Verify a local page with external networking blocked. |
| P1A-002 Module boundaries | 001 | Establish a route, feature use case, server adapter and shared control using the [module rules](../architecture.md#module-boundaries). Configure linting, formatting and type checks. | Show a forbidden client import of a server adapter fails a check in a disposable fixture. Remove the invalid import and pass. Check that build artifacts and personal data stay outside Git. |
| P1A-003 Verification | 002 | Wire Jest, Playwright, fixture cleanup and CI. Define npm run verify for lint, type checking, tests, production build and a browser smoke. Keep repository checks separate. | Demonstrate a broken assertion fails locally and in the check path. Restore it, run cleanly twice and record browser versions. No test requires a personal profile. |

**Review A.** Inspect dependency permissions, clean setup, client and server separation and the ability of CI to report a real failure. No empty passing suites.

## B. Local persistence and isolation

| Task | Needs | Deliverable | Acceptance evidence |
| --- | --- | --- | --- |
| P1A-004 Profiles | 003 | Resolve [profile identities](../decisions/0039-development-profiles.md) before opening storage. Separate assets, settings, caches, session and test roots. Label development visibly. | Check the profile roots from LOCAL-03 with synthetic directories and parallel test workers. Reject unknown names and aliased roots. Check reset behavior in 009. |
| P1A-005 SQLite driver | 004 | Compare driver compatibility with Drizzle, Node.js, snapshots and the packaged Windows runtime. Document the selected driver, runtime dependencies and rejected alternative. | Record the clean Windows test build and hardware. Build an isolated production bundle and read back a committed row there. Confirm close, reopen, failed write and snapshot capability. Repeat in the final installer. |
| P1A-006 Migrations | 005 | Use disposable synthetic profiles to test reviewed SQLite migrations and a minimal owned record with stable UUID, revision and UTC timestamps. Document how to create, apply and inspect migrations. | Exercise the migration portion of LOCAL-02 on empty and prior synthetic databases. Interrupt upgrade, recover the original, retry and verify IDs and schema. Never silently initialize over unreadable data. |
| P1A-007 Request boundary | 004 | Bind only to loopback. Establish the local session, validate host and origin, protect mutations and isolate profiles. Keep diagnostics free of secrets and writing. | Test the request and session portions of LOCAL-01 and LOCAL-03 against a test handler. Reject unrelated origins, stale sessions and owner or path overrides. Check denied calls never reach the handler and inspect diagnostics. Repeat with real storage in 008. |
| P1A-008 Save and reopen | 006, 007 | Route a synthetic write through a use case and server-only Drizzle adapter. Return the committed revision. Keep the last confirmed row recoverable. | LOCAL-02 and the storage part of W-02. Commit A, reject stale B, abort C and restart. Only A reopens. Retry a valid edit and verify it survives a second restart. Force the server process to stop immediately after a confirmed write and reopen that revision. |
| P1A-009 Fixtures | 008 | Provide isolated empty, development, demo, test and large profile entry points, reproducible seeds and a guarded reset. Define fixture versions and expected IDs. | Test LOCAL-03 fixture isolation and reset with temporary profiles. Rerun the seed and compare logical data. Verify an empty profile stays empty and reset affects only its intended disposable root. Populate feature-specific records as their schemas land. |
| P1A-010 Private snapshot | 009 | Implement explicit [one-way cloning](../development.md#reproduce-an-issue-with-your-library) of committed data and assets. Validate a staged copy before activation. | LOCAL-04 and LOCAL-05 using synthetic personal data. Test independent edits, declined replacement, active destination, bad links, disk exhaustion, interruption and retry. No source writes or reverse sync. |

**Review B.** Trace authorization, migrations, commit acknowledgment and snapshot recovery. Inspect the server and storage portions of LOCAL-01 through LOCAL-05. Run the full installed-versus-development LOCAL-03 case and all packaged paths in 014. Do not use real writing for review.

## C. Interface and Windows delivery

| Task | Needs | Deliverable | Acceptance evidence |
| --- | --- | --- | --- |
| P1A-011 Shared interface | 003, 004 | Implement [prototype styling](../decisions/0041-prototype-and-components.md), Night and Day tokens, navigation, fields, buttons, focus states and status messages. Build welcome navigation and settings with the same components. | UI-01 and the applicable ED-04 and O-04 checks. Compare both themes at narrow widths and zoom, use only the keyboard, and complete a screen reader walkthrough. Mark it **Needs human** until someone records the result. |
| P1A-012 Launcher and tray | 007, 008, 011 | Select a lightweight launcher implementation. Own one verified process per installed profile. Wait for readiness, open the default browser and support the [tray lifecycle](../decisions/0038-browser-launcher.md). | DESK-02 with a busy port, double launch, tab close, restart and failed shutdown. Verify no unrelated process stops. Check implemented tray actions by keyboard. |
| P1A-013 Offline installer | 005, 006, 010, 012 | Package the production server, runtime, assets, SQLite dependencies, migrations, launcher and shortcut in a Windows installer. Document reproducible build, install, stop and upgrade procedures. | DESK-01 on clean Windows without developer tools or internet. Install, launch, save, quit and upgrade with the tray active. Interrupt a second upgrade and recover the original data. |
| P1A-014 Installed verification | 013 | Provide a Windows verification entry point and report. Run the installed build beside development and repeat the offline lifecycle. | DESK-01, DESK-02, LOCAL-01 through LOCAL-05 and UI-01. Record package identity, operating system, browser, fixture and network observations. Compare the committed revision before and after clearing browser data and restarting. |
| P1A-015 Cumulative review | 014 | Resolve review C findings, rerun affected checks and obtain a fresh independent review of the complete candidate. Update the [stage handoff](README.md#stage-handoff). | Link actual evidence for each applicable case, unresolved risks, explicit deferrals and the first 1B task. Block completion on data loss, disclosure, unsafe isolation or failed recovery. |

**Review C.** After 014 review the installed build, accessible shell, lifecycle and upgrade behavior against the candidate. Inspect the installed application. A development server run cannot establish installer readiness.

## What carries forward

- **1B** connects New essay and blank writing, then repeats quit with unsaved text, export after a failed save and an actual restart. Check SAVE-01 and the essay portion of TRASH-01. Reserve one preview identity at essay creation. Record a single unlock on request at the minimum or on completion, even before art exists.
- **1C** connects import and the guided book example. Extend snapshots to linked data and Trash to Notes. **1F** adds Challenge to the tour. **1G** verifies every earned discovery in the Field Journal. **1H** verifies every onboarding path, tray action and the populated scale profile.
- In intermediate builds hide unavailable entry points or explain their unavailable state. Never mark a later workflow passed because a placeholder rendered. Full onboarding, all six tray actions and Book Worlds are release requirements.

## Definition of done

Apply this checklist to every implementation task in Phase 1. Mark an item inapplicable with the reason. An untested required outcome stays open. Recording a gap explains it and never closes it.

- [ ] Identify the task, prerequisites, accepted decisions, relevant case IDs and exclusions. Record unresolved policy without inventing defaults.
- [ ] Show the smallest useful failing check before a behavior change where feasible. Record the reason for failure, then demonstrate the passing check and a negative or recovery case.
- [ ] Keep feature ownership, reusable controls, typing and server boundaries intact. Review new dependencies and data access. Check the diff for unrelated changes and private material.
- [ ] Run applicable repository checks, lint, type checks, Jest, production build and browser scenarios. Exercise real storage for persistence and an installed build for packaging claims.
- [ ] For interface changes compare the approved style in both themes. Verify keyboard, focus, announcements, contrast and reflow. Record manual results. Mark any check you cannot perform **Needs human**.
- [ ] For changed boundaries update the STRIDE review, including audit evidence and failure paths. For growing work select [scale cases](../test-suites/10-scalability.md), bound per-action work and report comparable measurements before making performance claims.
- [ ] Update affected contracts, decisions, cases, wiki and handoff. Record skipped checks, reasons and remaining risks. Resolve blocking findings and rerun checks on the actual candidate.

At each significant phase boundary use a fresh read-only reviewer with the baseline, candidate including working edits, acceptance criteria and relevant contracts. Run independent scopes in parallel when applicable. Follow [project review rules](../../AGENTS.md) for a separate cumulative review before merge or release.

## Evidence and handoff

For each task record the ID, state, dependencies, baseline and candidate, changed files, decisions, fixture version, environment, commands, observed results, manual evidence, review findings, retests, remaining gaps and next task. Use Planned, In progress, Blocked, Needs human or Verified.

Use **Needs human** when the automated checks pass and a required observation needs a person, a device or a clean machine. Name the check, the build to use, the steps and the expected result. Independent work may continue. The task and its stage stay open until a person records what happened, and neither can be Verified or released. An assistant's inspection, a simulated reading or silence cannot supply the result.

Keep evidence synthetic and omit credentials and machine paths.

## Results so far

Checked on a Windows 11 development computer with Node.js 24.22.3 and Playwright's Chromium 161. These results do not stand in for a clean computer or a person.

| Task | State | Evidence |
| --- | --- | --- |
| P1A-001 to 003 | Verified | `npm run verify` passes. A deliberately broken assertion stopped it. `module-boundaries.test.ts` shows a forbidden import failing lint. |
| P1A-004 to 008 | Verified | `profiles`, `library-storage` and `request-boundary` tests. They cover LOCAL-01 to LOCAL-03, a forced stop and an interrupted upgrade. See [0048](../decisions/0048-sqlite-driver.md) and [0049](../decisions/0049-local-session.md). |
| P1A-009, 010 | Verified with synthetic data | `snapshot.test.ts` covers LOCAL-04 and LOCAL-05. Repeat as essays and images arrive. |
| P1A-011 | Needs human | `foundation.spec.ts` checks keyboard use, contrast, narrow widths and reduced motion in both themes. Open the tour and Settings with a screen reader. Each page and choice should be announced with its state. |
| P1A-012 | Needs human | [Launcher checks](../decisions/0050-windows-package.md#verification) pass. Reach each tray action with Windows+B, the arrow keys and Enter. |
| P1A-013, 014 | Needs human | `npm run package:test` passes on the development computer. Repeat the install, save, quit and upgrade on clean Windows with networking off. |
| P1A-015 | In progress | Separate security, reliability and interface reviews of `b7734ff` found 27 issues. A fresh review of `09c7b11` found nine more and no lost saves or mixed profiles. All are fixed. The [1B review](stage-1b.md#state-of-each-task) should confirm the nine. |

Later stages are listed in the [current handoff](README.md#stage-handoff).
