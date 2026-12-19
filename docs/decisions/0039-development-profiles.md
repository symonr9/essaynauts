# 0039. Keep separate development profiles and clone a personal library

**Status** Accepted for Phase 1. The command names and the initial snapshot procedure are proposed implementation details.

## Context

A developer needs repeatable sample libraries and a way to reproduce a problem that depends on their own books and essays. Development may migrate a database beyond the installed version's capabilities. Even alternating between builds can damage the only copy of a library if they share a file.

## Decision

Reserve the personal profile for the [installed application](0038-browser-launcher.md). Give development, demo, empty, large-library and test workloads their own data. Provide an explicit personal snapshot profile for local debugging. Show the active development profile in the interface. Keep each profile's SQLite database, writable assets, caches, settings and session separate. Isolate concurrent test runs. Resolve profile names to controlled directories outside the checkout. Never fall back to the personal library.

Only a deliberate local developer action may read the personal library to make a snapshot. Copy committed records and referenced assets together. Preserve library IDs and relationships but assign the destination its own profile identity. Exclude credentials, sessions, logs, caches and provider configuration. Keep the snapshot private, offline and out of automated tests, demos and source control. A development server must never open the live personal database for editing, migration or reset.

Verify the copy before making it available. Edits stay in the profile where they were made. Refresh requires another explicit clone. Protect existing development work from silent replacement. There is no reverse copy or synchronization. Reader-facing backup, restore and library transfer remain Phase 2 work.

## Proposed first implementation

After saving and quitting the installed application, acquire exclusive access for the copy so it cannot reopen mid-snapshot. Refuse an active destination. Read the source without migrating it. Use a [SQLite snapshot](https://www.sqlite.org/backup.html) and stream referenced files into a fresh private staging directory. Reject path aliases and references outside the source asset directory. Create independent files. Validate integrity, references and schema compatibility. Apply any development migration only to the staged copy. Activate the new snapshot only after verification. Leave the source and last usable snapshot intact on interruption, insufficient disk space or failure. Record the operation and outcome without content or private paths.

## Alternatives and consequences

Synthetic profiles support repeatable tests but can miss interactions in a real collection. A shared database saves disk space at the cost of migration and reset safety. A snapshot uses additional space and becomes stale. Revisit the temporary shutdown requirement if copying large collections interrupts writing. Profile separation prevents accidental mixing. Only open a private snapshot in a trusted checkout because local development code can read its contents.

## Verification

Use [LOCAL-03 through LOCAL-05](../test-suites/01-private-writing.md) with disposable synthetic libraries. Verify independence after editing, migration and restart. Repeat failure cases under [SCALE-09](../test-suites/10-scalability.md). See the [development workflow](../development.md#development-profiles). No clone tool has been implemented yet.
