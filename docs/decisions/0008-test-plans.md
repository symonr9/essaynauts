# 0008. Separate test plans from executable checks

**Status** Accepted

## Context

The editor has a defined recovery requirement before there is an application to exercise. A passing repository check could easily be mistaken for proof that an offline save survived a restart.

## Decision

Give each scenario a stable ID. Use the same ID in the [workflow suites](../test-suites/README.md) and the [automation plan](../test-suites/automation.md). Check that the IDs correspond and keep actual execution results separate.

## Consequences

A missing or duplicate plan can fail CI. Matching IDs alone cannot verify the assertions, the implementation, or a reader’s experience. As application tests become runnable, link the relevant IDs to their test code and record what each run actually exercised.

## Verification

The [repository tests](../../tests/test_repository.py) compare IDs and reject duplicates. For the editor, [W-02](../test-suites/01-private-writing.md#first-milestone-smoke-test) will require an actual failed write, a successful export, and a reload to verify recovery.
