# Code conventions

Use these conventions as the application takes shape. Follow the formatter and build settings in the repository once they exist.

## Structure and naming

- Group code by feature. Keep routes thin and put permission checks, business rules, and writes in the operation shared by callers.
- Name functions for the action they perform. For example, `saveDraft` and `publishDraftRevision` have different effects and permissions.
- Use `camelCase` for values and functions, `PascalCase` for types and components, and `snake_case` for SQL identifiers. Use kebab-case filenames unless the language or framework specifies another convention.

## Data and privacy

- Use strict TypeScript. Validate external data at runtime, including imports, stored documents, and service responses. Give expected outcomes such as conflicts and expired sessions distinct types.
- Check ownership on every operation that reads or changes private data. Test access with a second account and with no session.
- Commit related writes together. Make retries safe and test recovery before changing stored formats.
- Keep draft text, passages, credentials, and provider payloads out of logs. For consequential actions, record the actor, action, object identifier, result, and time in a restricted audit record.

## Interface and writing

Use semantic HTML, visible focus, and keyboard controls. Check both themes, zoom, and screen reader output. Start with Baseline Widely available browser features. Test fallbacks in the affected browsers.

Use the same terms for the same state across the interface and documentation. Reserve **Saved on this device** for a confirmed local write and **Synced** for confirmed synchronization. Follow the [writing guide](../tone.md) for public copy.

## Tests

Start with the smallest check that demonstrates the behavior. Use synthetic data and control time, network responses, and request order. Test parsing and merge rules in isolation, permissions through the service, and offline behavior in a real browser. See the [test suites](test-suites/README.md).
