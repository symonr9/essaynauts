# Development

The repository contains product specifications and tooling. There is no application server or database to start yet.

## Application development

These choices apply once the application is scaffolded.

- Run the application directly with Node.js and [npm](decisions/0009-npm.md). Use `npm install` to add dependencies, `npm ci` for clean installs, and `npm run` for project scripts.
- Use [Jest](decisions/0010-jest.md) for unit and integration tests and Playwright for browser workflows.
- [Docker is optional](decisions/0011-optional-docker.md). The first editor milestone will run without a database server.

## Run the repository checks

Use Git and Python 3.10 or later. From the repository root, run the following commands. Use `python3` if that is the Python 3 command on your system.

```sh
python -B -m unittest discover -s tests
python -B -m unittest discover -s .githooks -p 'test_*.py'
```

The first command checks tracked paths, Markdown formatting, local file and heading links, and the mapping between test cases and automation plans. It reads working copies of tracked files. Stage new public documents before checking links. The second command tests the pre-commit guard in temporary repositories. Both use the Python standard library. The [CI workflow](../.github/workflows/checks.yml) runs these checks on pushes and pull requests.

Before committing, [enable and verify the guard](git-safety.md). Review the staged filenames with `git diff --cached --name-only` and inspect the changes locally. Keep private notes, design drafts, and real environment files out of Git.

## Writing Markdown

Use one top-level title and nest headings without skipping levels. Use plain headings without closing hashes and simple inline links such as `[Roadmap](roadmap.md)`. For a section, append its lowercase heading with punctuation removed and spaces replaced by hyphens. Close code fences, trim trailing whitespace, and finish each file with a newline.

The check covers this subset of Markdown. Avoid link titles, reference-style links, and complex formatting in headings. Check external URLs separately. Follow the [writing guide](../tone.md).

## Maintenance

Use the [Git conventions](git-conventions.md) for branches and commits. [Dependabot](../.github/dependabot.yml) is configured to check GitHub Actions weekly. Review the upstream change, pinned commit, workflow permissions, and test results before merging an update.

## Change a workflow

For changes affected by data volume or concurrency, use the [scalability plan](scalability.md#how-to-test-a-change). Report what grows with the workload, what bounds it, and which [scale cases](test-suites/10-scalability.md) you ran or deferred.

1. Find the closest [test case](test-suites/README.md). Reproduce a bug with the smallest useful failing check before fixing it.
2. Update the behavior and rerun the check. Add a regression case for a new failure mode. Keep the case ID and [automation plan](test-suites/automation.md) in sync.
3. Review the affected data flows. For a permissions change, demonstrate both authorized access and rejection. For a storage change, demonstrate recovery after an interrupted write.
4. Record the commit, checks, results, and remaining risks. Review significant changes independently at each phase and again as a whole.

## Shared agent instructions

Start with [AGENTS.md](../AGENTS.md) in any assistant. If your tool needs a context file, point it there. For skills, list `git ls-files ".agents/skills/*/SKILL.md"` and load the matching file. This works without a provider account or a native skill loader.

[Claude Code project instructions](https://code.claude.com/docs/en/memory) import the root file through [CLAUDE.md](../CLAUDE.md). The [project skill](../.claude/skills/sdlc-wiki/SKILL.md) exposes `/sdlc-wiki` in [Claude Code](https://code.claude.com/docs/en/skills). In a trusted session, ask for Context on the local save example and confirm the response cites Decision 0001 without editing files.

For every new shared skill, add `.agents/skills/<name>/SKILL.md` with a matching name and descriptive trigger. Add the matching entry under `.claude/skills/<name>/SKILL.md`. Copy the shared frontmatter, use the skill name as the heading and reuse the existing entry's single instruction with the new path. Keep all workflow steps and supporting files in the shared directory. Review permissions and referenced resources before sharing. Never copy an entire local installation. Run the repository checks to detect missing entries and drift. See [Decision 0030](decisions/0030-project-wiki.md).

## Check a development brief

Use [sdlc-wiki](../.agents/skills/sdlc-wiki/SKILL.md) to check reusable answers against this checkout. Start with the [public save brief](wiki/local-saves.md). Try these requests.

- **Context** — When can the editor say **Saved on this device**? Check [Decision 0001](decisions/0001-local-saves.md) and [ED-01, W-01 and W-02](test-suites/01-private-writing.md#first-milestone-smoke-test). Distinguish planned checks from results.
- **Lint** — Would the answer survive a failed write? Flag any claim that export and reopen must show the same text after failure.
- **Learn** — After an authorized edit changes recovery behavior, verify which text export and reopen preserve. Apply the [automatic maintenance rules](../AGENTS.md#automatic-project-wiki-maintenance) and update the brief only if the answer changes.

Keep recurring answers short. Use the original contracts and test cases in independent review. The brief is optional and never replaces a repository check.

## Review the first editor milestone

The first acceptance test will use a sample book and passage. Write a paragraph, disconnect, edit again, and wait for local confirmation. Reopen the draft offline and compare the exported Markdown with the final text. Repeat with a failed write to check that the writer can still export unsaved text.

See the [first milestone smoke test](test-suites/01-private-writing.md#first-milestone-smoke-test) for the full procedure.
