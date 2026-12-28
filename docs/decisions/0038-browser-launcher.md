# 0038. Open the installed application in the default browser

**Status** Accepted for Phase 1 on Windows. [Decision 0057](0057-desktop-window.md) replaces the default browser with a window. The tray and shutdown rules below still apply. [Proposal 0050](0050-windows-package.md) selects the launcher language and replaces Inno Setup with an MSI. The update source remains open. [Decision 0039](0039-development-profiles.md) settles profile isolation and cloning.

## Context

Readers should be able to open Essaynauts from a shortcut without installing development tools or managing a server. [Decision 0037](0037-local-nextjs-sqlite.md) keeps Next.js, Drizzle and SQLite on the reader's computer. A browser tab can close while the application is still saving.

## Decision

Build the Windows setup executable with [Inno Setup](https://jrsoftware.org/isinfo.php). Bundle a lightweight launcher, the Node.js runtime, the production Next.js build, local assets, SQLite dependencies and reviewed migrations. Provide a Start menu shortcut. Keep the library outside the installation directory. No separate MSI or dedicated webview is required for this milestone.

The launcher owns the local process and system tray icon. On launch, find the current user's verified instance for this installation and profile. Reuse it or start one server on loopback. Wait for the application and database to be ready before opening the default browser. If another process occupies a port, choose another safe port or report the conflict. Never open an unverified listener or terminate an unrelated process.

Closing a tab or the browser leaves the tray and server running. Launching again opens the same running application. Do not promise to restore uncommitted browser text. The [local save guarantee](0001-local-saves.md) applies to committed revisions.

| Tray action | Behavior |
| --- | --- |
| Open Essaynauts | Open the local application in the default browser. |
| New essay | Open the blank writing flow in this profile. |
| Open data folder | Reveal this profile's data directory in File Explorer. |
| Settings | Open settings for this instance. |
| Check for updates | Handle an explicit request. Explain offline or unavailable checks and keep writing available. |
| Quit Essaynauts | Coordinate open editors, finish pending saves, close SQLite, stop the owned server and remove the icon. |

If an open editor reports unsaved changes or a write fails, pause quit and offer a return to the editor for retry or export. Never claim an unconfirmed edit was saved. An installer update must respect the same shutdown path. Automatic updates and a background update service are outside this decision.

## Development and personal writing

Keep tests separate from personal data. Under [0039](0039-development-profiles.md), development uses its own profile, session and listener alongside the installed build. Use a distinct development label. See the [development workflow](../development.md#switch-between-installed-and-development-builds) for comparing builds against equivalent data. Sharing one live library across builds is outside the approved workflow.

## Alternatives and consequences

A dedicated desktop window would give more control over closing and focus. A terminal-only launch would leave process management to the reader. The browser keeps the existing interface and avoids bundling another rendering engine. The launcher must now handle session isolation, repeated starts, shutdown and failure recovery. Revisit the window choice if browser behavior prevents accessible navigation or reliable saving. Other operating systems need separate packaging decisions.

## Verification

Run [DESK-01, DESK-02, LOCAL-01 and LOCAL-03](../test-suites/01-private-writing.md) on clean Windows. Repeat shutdown with W-02 after editing exists. Check keyboard access to each tray action. Record installer, browser and observed results. [Stage 1A](../phase-1/stage-1a.md#results-so-far) records what has run. Clean Windows is still open.
