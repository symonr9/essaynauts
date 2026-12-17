# Architecture decisions

These decisions guide the planned editor and sync service. The application is still in development. Each decision links to the tests that will verify it.

## Save on the device first

A writer should know which edits will survive a restart. Show **Saved on this device** only after local storage confirms the write. When sync is enabled, save the pending upload in the same transaction.

If a write fails, keep the current text available for export and identify the last confirmed save. A device failure can still destroy local work. Markdown export gives the writer a separate copy.

[Offline reopening, failed writes, and export](test-suites/01-private-writing.md#first-milestone-smoke-test)

## Keep recovery copies for overlapping edits

Each save identifies the revision it started from. Compare both versions with that revision and merge independent changes by paragraph or block. When edits overlap, keep the server version in the synced draft and preserve the complete device draft in a private recovery copy. Tell the writer where to find it.

This can leave two copies to reconcile. It prevents a late response or an edit on another device from silently replacing the writer’s work.

[Sync ordering and recovery](test-suites/06-accounts-and-sync.md#acknowledgments-merge-and-recovery)

## Keep writing independent of optional services

Typing, local saves, and export should work while search and AI services are unavailable. Check ownership and source permissions before retrieving a passage or sending text to a provider. Discard stale suggestions when the draft or active account changes.

[Writing sidebar](test-suites/03-writing-sidebar.md) · [Reading prompts](test-suites/04-reading-prompts.md) · [Privacy and deletion](test-suites/07-files-and-privacy.md)
