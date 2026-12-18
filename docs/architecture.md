# Architecture decisions

The planned editor keeps writing available offline and gives the writer control over saved work. The [decision records](decisions/README.md) explain the status, trade-offs, and verification plan for each choice.

The [scalability plan](scalability.md) describes how to test these guarantees with long drafts, large libraries, and concurrent work.

## Save on the device first

Show **Saved on this device** only after the write succeeds. If the device cannot save, keep the current text available for export. [Decision 0001](decisions/0001-local-saves.md)

[Offline reopening, failed writes, and export](test-suites/01-private-writing.md#first-milestone-smoke-test)

## Keep recovery copies for overlapping edits

Merge independent edits. When edits overlap, preserve both versions and tell the writer where to find the recovery copy. [Decision 0002](decisions/0002-conflict-recovery.md)

[Sync ordering and recovery](test-suites/06-accounts-and-sync.md#acknowledgments-merge-and-recovery)

## Keep writing independent of optional services

Typing, local saves, and export should work while search and AI services are unavailable. The proposed design limits provider requests to eligible sources. [Proposal 0003](decisions/0003-optional-services.md)

See [how a highlighted sentence reaches the sidebar](ai/README.md) and [when to use retrieval before generation](decisions/0025-rag.md).

[Writing sidebar](test-suites/03-writing-sidebar.md) · [Reading prompts](test-suites/04-reading-prompts.md) · [Privacy and deletion](test-suites/07-files-and-privacy.md)
