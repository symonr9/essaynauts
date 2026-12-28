# Git conventions

## Branches

Admins may push routine changes directly to `main` after the local checks. GitHub Actions runs only when a pull request is about to merge, so nothing checks a direct push afterwards. Use a short-lived branch and pull request for a major feature. When it is ready, choose **Enable auto-merge**. That starts the full checks, and GitHub merges when they pass. See [Decision 0031](decisions/0031-main-protection.md). Name it `<type>/<short-description>` in lowercase with hyphens, for example `feat/offline-editor` or `fix/draft-recovery`. For tools with a configured branch prefix, prepend it to this pattern. Keep working on the current branch when continuing an existing change.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). Start with a type, an optional scope in parentheses, and a short description of the outcome. Use the imperative and omit the final period.

| Type | Use |
| --- | --- |
| `feat`, `fix` | New behavior or a correction |
| `docs`, `test` | Documentation or test coverage |
| `refactor`, `perf` | Internal restructuring or a performance improvement |
| `build`, `ci` | Build tools and dependencies or continuous integration |
| `chore`, `revert` | Maintenance or reversal of an earlier change |

```text
feat(editor): export a draft as Markdown
fix(sync): preserve edits after a delayed acknowledgment
docs: explain how to recover a draft
```

Use a body to explain a non-obvious trade-off or migration. Mark breaking changes with `!` before the colon and explain the upgrade path in a `BREAKING CHANGE:` footer.

## Review

Keep a behavior change with its tests and relevant documentation. Separate unrelated cleanup and bulk formatting. Review the staged files and [verify the guard](git-safety.md) before committing. Follow the [pull request template](../.github/pull_request_template.md) when opening a review. Record skipped checks and explain how to recover affected data.
