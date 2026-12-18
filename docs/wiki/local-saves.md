# When is a draft saved on this device?

Show **Saved on this device** only after local storage commits the edit. Once sync exists, the same transaction must record the pending upload. The confirmation says nothing about whether a second device can open that edit.

Suppose the writer saves "April", changes it to "May" and the write fails. Export should still contain "May" while reopening the last confirmed save restores "April". The editor must identify which save succeeded.

## Evidence and status

[Decision 0001](../decisions/0001-local-saves.md) sets the requirement. [ED-01, W-01 and W-02](../test-suites/01-private-writing.md#first-milestone-smoke-test) are planned checks at revision `3251022`. Recheck this example when recovery or export behavior changes. No editor run is claimed.
