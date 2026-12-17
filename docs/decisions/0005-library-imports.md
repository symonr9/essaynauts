# 0005. Preview library imports and preserve local edits

**Status** Accepted

## Context

A reader might change a rating in Essaynauts and later import an older Goodreads export. Replacing the library with the file would erase that change. Always keeping the existing value would prevent legitimate updates.

## Decision

Start with a Goodreads CSV preview. Let the reader check the proposed changes and resolve uncertain matches before applying them. On a repeat import, distinguish untouched values from local edits. Preserve a passage’s original edition even if the reader later prefers another edition.

## Consequences

The application needs enough history to identify the last imported value. A refresh may require review. Revisit the matching rules when adding a second import format.

## Verification

Exercise [I-02 through I-04](../test-suites/02-library-and-imports.md#goodreads-csv-preview-and-refresh) with disputed identifiers, an interrupted import, and changed ratings. Check edition changes with [LIB-02](../test-suites/02-library-and-imports.md#books-quotes-and-tags).
