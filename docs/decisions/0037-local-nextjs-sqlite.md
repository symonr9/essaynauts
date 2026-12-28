# 0037. Run Next.js locally with SQLite and Drizzle

**Status** Accepted for Phase 1. Netlify with PostgreSQL is a future option. [Decision 0038](0038-browser-launcher.md) selects a tray launcher. [Proposal 0050](0050-windows-package.md) packages it as an MSI. [Decision 0057](0057-desktop-window.md) gives it a window. [Proposal 0048](0048-sqlite-driver.md) selects the SQLite driver.

## Context

A reader must be able to install Essaynauts offline and reopen an essay after clearing browser data. The [local product decision](0034-local-desktop.md) also calls for a Windows installer. We want to reuse the writing experience in a hosted edition without requiring an account, network service or separate database process today.

## Decision

Run a Next.js application on Node.js on the reader's computer. Use React and TypeScript for the interface. Serve the browser on loopback only. Package the runtime, application, assets, database driver and migrations for offline use. Keep the writable SQLite database and local files in the reader's application data directory outside the installation and web roots. Use [Drizzle ORM](https://orm.drizzle.team/docs/sql-schema-declaration) on the server and review versioned SQL migrations before shipping them.

Keep validation, document formats, completion rules, import reconciliation and discovery logic in shared application services. Pass a trusted local owner into those services. Keep database queries, search indexes, file operations and identity resolution behind narrow interfaces. Use stable UUIDs, UTC timestamps, explicit ownership, revision IDs and portable file references. Keep indexes rebuildable. Never accept a client-supplied owner or database path as authority.

Group writes that must succeed together in a transaction. Check the expected revision before saving. Confirm a save only after commit. Preserve the open edit for export if a write fails. Keep imports in bounded batches so saves can proceed. Test migration failure against an existing library and retain a recoverable original.

## Hosted option

A later decision may deploy [Next.js on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) with PostgreSQL from Netlify or another provider. Reuse the interface, business rules and behavior tests. Supply authenticated identity, server authorization, durable object storage and PostgreSQL queries. Maintain separate [Drizzle configurations](https://orm.drizzle.team/docs/drizzle-config-file), schemas and migrations per dialect. Verify the same contracts on each engine. An ORM cannot transfer a reader's existing files or database by changing a connection string.

Require explicit transfer consent, verify records and relationships, and retain the local copy until transfer succeeds. Design offline hosted editing and synchronization separately under [0001](0001-local-saves.md) and [0002](0002-conflict-recovery.md). Defer hosted dependencies, provisioning and account features.

## Alternatives and consequences

Browser-only storage would tie the library to browser data. Starting with hosted PostgreSQL would require a service for the first draft. A native shell could still provide a dedicated window later. Local Next.js adds process supervision and a local request boundary. Drizzle keeps SQL visible but dialect differences still need tests. Revisit the driver or packaging if clean installation fails, and revisit write scheduling if imports delay saves.

## Verification

Follow [stage 1A](../phase-1/README.md#local-foundation) and run [DESK-01, LOCAL-01, LOCAL-02, ED-01, W-01 and W-02](../test-suites/01-private-writing.md). Exercise [SCALE-01 and SCALE-09](../test-suites/10-scalability.md). [Stage 1A](../phase-1/stage-1a.md#results-so-far) records the results.
