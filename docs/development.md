# Development

The repository contains product specifications and tooling. There is no application server or database to start yet.

## Run the repository checks

Use Git and Python 3.10 or later. From the repository root, run the following commands. Use `python3` if that is the Python 3 command on your system.

```sh
python -B -m unittest discover -s tests
python -B -m unittest discover -s .githooks -p 'test_*.py'
```

The first command checks tracked paths, local Markdown file links, and the mapping between test cases and automation plans. The second tests the pre-commit guard in temporary repositories. Both use the Python standard library. The [CI workflow](../.github/workflows/checks.yml) runs these checks on pushes and pull requests.

Before committing, [enable and verify the guard](git-safety.md). Review the staged filenames with `git diff --cached --name-only` and inspect the changes locally. Keep private notes, design drafts, and real environment files out of Git.

## Change a workflow

1. Find the closest [test case](test-suites/README.md). Reproduce a bug with the smallest useful failing check before fixing it.
2. Update the behavior and rerun the check. Add a regression case for a new failure mode. Keep the case ID and [automation plan](test-suites/automation.md) in sync.
3. Review the affected data flows. For a permissions change, demonstrate both authorized access and rejection. For a storage change, demonstrate recovery after an interrupted write.
4. Record the commit, checks, results, and remaining risks. Review significant changes independently at each phase and again as a whole.

## Review the first editor milestone

The first acceptance test will use a sample book and passage. Write a paragraph, disconnect, edit again, and wait for local confirmation. Reopen the draft offline and compare the exported Markdown with the final text. Repeat with a failed write to check that the writer can still export unsaved text.

See the [first milestone smoke test](test-suites/01-private-writing.md#first-milestone-smoke-test) for the full procedure.
