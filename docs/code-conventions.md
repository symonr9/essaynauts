# Code conventions

Use the [product terminology](terminology.md) for concepts shared by the interface, application, and tests. Follow the [Git conventions](git-conventions.md) for branches, commits, and reviews.

## Formatting and dependencies

- Follow [.editorconfig](../.editorconfig) and [.gitattributes](../.gitattributes). Use UTF-8, a final newline, and LF for text except Windows command scripts. Indent with two spaces, or four in Python.
- When scaffolding the application, pin a formatter and linter in the repository. Format touched code and keep bulk changes separate.
- Comment on the reason for an unusual constraint or trade-off close to the code it affects. For example, explain why an acknowledgment can clear only the matching revision.
- Before adding a dependency, check existing capabilities. Explain what the dependency provides, its maintenance cost, and any change to the data it can access.

## Structure and naming

- Group code by feature. Keep routes thin and put permission checks, business rules, and writes in the operation shared by callers.
- Name functions for the action they perform. For example, `saveDraft` and `publishDraftRevision` have different effects and permissions.
- Use `camelCase` for values and functions, `PascalCase` for types and components, and `snake_case` for SQL identifiers. Use kebab-case filenames unless the language or framework specifies another convention.

## Data and privacy

- Use strict TypeScript. Validate external data at runtime, including imports, stored documents, and service responses. Give expected outcomes such as conflicts and expired sessions distinct types.
- Check ownership on every operation that reads or changes private data. Test access with a second account and with no session.
- Commit related writes together. Make retries safe and test recovery before changing stored formats.
- Keep draft text, passages, credentials, and provider payloads out of logs. For consequential actions, record the actor, action, object identifier, result, and time in a restricted audit record.

## Storage and imports

- Store event timestamps in UTC. Preserve calendar dates, such as a reading date, without time zone conversion. Keep ISBNs as strings so leading zeros survive a round trip.
- Distinguish an omitted field, an unknown value, and a writer’s explicit removal. A repeat import must preserve local edits. See the [import cases](test-suites/02-library-and-imports.md#goodreads-csv-preview-and-refresh).
- Use parameterized queries and enforce invariants with database constraints where practical. Add a new migration for each change to a released schema. Verify both a clean install and an upgrade with prior-version data.
- Version local draft formats. Preserve unsupported documents for recovery. Identify each save by operation and base revision so a retry cannot duplicate the write or clear newer edits.

## Services and failures

- Validate configuration at startup. Identify missing settings by name without printing their values. Document required settings and use placeholders in environment examples. Keep optional services disabled when unconfigured.
- Isolate provider calls behind small interfaces. Set timeouts and retry limits. Keep network calls outside long database transactions and recheck access before dispatching work or storing a result.
- Make repeated jobs safe. Use a stable operation ID, reject stale workers, and distinguish an uncertain provider outcome from a confirmed failure.
- Return stable error codes with a clear recovery action for the writer. Correlate requests and jobs using identifiers in structured logs. Keep sensitive content out of diagnostics.

## Interface and writing

Use semantic HTML, visible focus, and keyboard controls. Follow the [accessibility review](accessibility.md) for both themes, zoom, and screen reader output. Start with Baseline Widely available browser features. Test fallbacks in the affected browsers.

Keep the search box on the Search page narrower than the page. It may fill the width of a phone. The maintainer asked for this on 2026-12-22, and SEARCH-01 checks it.

Let a link take the press when its picture can arrive late. Browsers drop a click when the pressed element leaves the page before release. BW-03 checks this in the library.

Keep the place of art that loads after its page, and end any wait for it with `afterPress`. The world in a work's header had neither. It pushed the tabs down by up to 73 pixels, and a slow Firefox then lost the press on a tab in some runs. BW-03 holds the reply to check both.

Ask before dropping what a reader typed. In a dialog, use `CancelButton`, which asks as Escape does. On a page, use `DiscardButton`. UI-10 covers both. Show dates with `shownDate` for a date the reader gave and `shownDay` for a moment the app recorded.

Do not use `content-visibility: auto` on a list whose items hold controls or words from the reader. A skipped item has only a guessed height, and it clips what does not fit, so a name too long for a phone was cut off without a sign. Drawing all 371 Notes of a long import took about 50 ms more on a processor slowed four times, in Chromium. NF-08 and SRC-07 cover both lists.

Load lists and records with `useResource`. It holds a reply that arrives during a press until the press ends, for at most two seconds, so nothing moves under the pointer. CHAL-01 in `note-press.spec.ts` checks this on a Note.

Send changes to one record in the order they were made. Settings wait for the save before them, and W-02 in `foundation.spec.ts` checks it.

Show at most two buttons with words in one row. Give the main action its words and the others only an icon, with `iconOnly` as the name and tooltip. The maintainer asked for this on 2026-12-30. Filters that show one choice at a time are not actions and keep their words. Also keep the words where a wrong press can lose writing, as in the messages about unsaved text, and at the end of the welcome tour.

Use the same terms for the same state across the interface and documentation. Reserve **Saved** for a confirmed local write and **Synced** for confirmed synchronization. Follow the [writing guide](../tone.md) for public copy.

## Tests

Name tests after observable behavior, such as `keeps newer edits after a delayed acknowledgment`. Start with the smallest check that demonstrates the behavior. Use synthetic data and control time, network responses, and request order. Test parsing and merge rules in isolation, permissions through the service, and offline behavior in a real browser. See the [test suites](test-suites/README.md).
