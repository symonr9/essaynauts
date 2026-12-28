# 0034. Deliver a complete local desktop product first

**Status** Accepted for product direction and scope. [Decision 0037](0037-local-nextjs-sqlite.md) selects local Next.js, SQLite and Drizzle. [Decision 0038](0038-browser-launcher.md) selects a lightweight tray launcher. [Proposal 0050](0050-windows-package.md) packages it as an MSI. [Decision 0057](0057-desktop-window.md) opens it in its own window. Platform order after Windows remains open.

## Context

A reader should be able to install Essaynauts, bring in books, write with evidence and keep discoveries without a connection, a subscription or a model. The first editor milestone proves one part of that experience. The former browser profile tests assumed that opening a site online prepared it for offline use.

## Decision

Start with a Windows installer and a local store owned by the desktop application. Target macOS and Linux with the same reader workflows. A clean offline install must work. Clearing browser data must leave writing, preferences promised across visits and discoveries intact. Keep temporary interface state in memory. Preserve the [local save guarantee](0001-local-saves.md) across failed writes and upgrades.

Use the [Phase 1 contract](../phase-1/README.md) for stages 1A through 1H. Include onboarding, the editor, Goodreads CSV, manual entry, Notes, Quotes, subjects, links, search, curated questions, Markdown export, Book Worlds and the Field Journal. [Essay completion](0035-essay-completion.md) governs eligibility for Fauna.

Revised 2026-12-20: "offline" means the core workflow. Reading, saving evidence, writing, finding it again and keeping discoveries must work with no connection. A peripheral feature may reach a service when the reader asks for it, if adding the book by hand stays available and nothing is sent before the reader acts. Book search through Open Library is the first. See [Decision 0059](0059-open-library-search.md).

Keep optional inference outside the required path. [Decision 0066](0066-grounded-answers.md) lets a reader turn on summaries from Claude, Ollama Cloud or Ollama. Defer whole-library transfer, backup and restore, additional export formats and interactive guides to Phase 2. Revisit hosted accounts, synchronization and paid services in Phase 3 or 4. This revises the earlier service timing in [0025](0025-rag.md). [0027](0027-challenge-my-thinking.md) places the model-free challenge in stage 1F.

## Alternatives and consequences

A hosted web app would simplify distribution but would need another answer for first launch offline and durable local ownership. Keeping the interface portable leaves that option open. A desktop release adds installer, runtime, upgrade and platform testing costs. Revisit distribution if these costs prevent reliable offline installation. A local copy can still be lost with the device. Explain that limit before a reader entrusts work to it.

## Verification

Run DESK-01, ED-01, W-01 and W-02 in [private writing](../test-suites/01-private-writing.md) on packaged builds. Record each platform separately in the [release checklist](../phase-1/README.md#release-checklist). No platform has passed yet.
