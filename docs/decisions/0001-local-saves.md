# 0001. Confirm saves on the device

**Status** Accepted

## Context

Writers need to know which edits will survive closing the editor when a network connection is unavailable. Waiting for a server acknowledgment would leave offline writers without a useful save confirmation.

## Decision

Show **Saved on this device** after local storage commits the draft. Once sync exists, store the pending upload in the same transaction. If the write fails, identify the last confirmed save and keep the current text available for export.

Revised 2026-12-20: the label is now **Saved**. The rule for when it appears is unchanged. See [Decision 0058](0058-focused-layout.md).

## Consequences

Writing can continue offline. A local save cannot protect against losing the device or clearing its storage. Export gives the writer a separate copy. Revisit the wording if writers mistake a local confirmation for a backup.

## Verification

Run [ED-01, W-01, and W-02](../test-suites/01-private-writing.md#first-milestone-smoke-test) to check offline export, restart, and storage failure.
