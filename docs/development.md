# Development

The repository contains product specifications and tooling. There is no application server or database to start yet.

## Application development

Start with the [foundation backlog](phase-1/stage-1a.md). Apply its [definition of done](phase-1/stage-1a.md#definition-of-done) at each step. These choices apply once the application is scaffolded.

- Use Node.js and [npm](decisions/0009-npm.md) for the [local Next.js application](decisions/0037-local-nextjs-sqlite.md). Verify the [installed desktop build](phase-1/README.md) separately. Use `npm install` to add dependencies, `npm ci` for clean installs, and `npm run` for project scripts.
- Use [Jest](decisions/0010-jest.md) for unit and integration tests and Playwright for browser workflows.
- Stage 1A must document the supported Node.js version, SQLite driver, local start and stop commands, data directory, Drizzle migration process and synthetic fixture reset. Keep test data separate from reader profiles. See [local foundation](phase-1/README.md#local-foundation).
- [Docker is optional](decisions/0011-optional-docker.md). The first editor milestone will run without a database server.

## Switch between installed and development builds

The [Windows launcher](decisions/0038-browser-launcher.md) runs a packaged production build. Editing the checkout does not update that build. Rebuild and reinstall to test a packaged change. [Decision 0039](decisions/0039-development-profiles.md) requires separate profiles in stage 1A. The application scripts and profile settings do not exist yet.

| Goal | Proposed workflow |
| --- | --- |
| Write in your personal library | Launch the installed shortcut. Closing a tab leaves the server running. Reopen from the tray. |
| Work on code | After scaffolding, install dependencies with `npm ci` and start `npm run dev` from the checkout. Open the URL printed by the dev server. Use a visible development label, separate listener, session and data directory. Stop development with Ctrl+C in its terminal. |
| Compare versions | Keep both running in separate tabs. Use independent copies of the same synthetic fixture. Confirm the profile before editing or applying migrations. |
| Reproduce a data-dependent problem | Prefer synthetic data. Where necessary, quit cleanly and create a private, consistent copy of the library and referenced files outside the repository. Test migrations only on the copy. |
| Run automated tests | Use isolated temporary profiles. Reset commands must reject the installed library and any directory outside the designated test root. |

Two tabs opened against one running instance show that instance's code and library. A development server has its own code and migrations. Avoid pointing both builds at one live data directory, even when switching sequentially. A newer schema can prevent an older build from reopening the file.

## Development profiles

These are planned profiles. The npm script names are proposals. They are not available in this checkout yet.

| Profile | Intended entry point | Data |
| --- | --- | --- |
| Personal | Installed shortcut | Your everyday library. Development cannot select it as a working directory. |
| Development | `npm run dev` | Persistent scratch library for ordinary development. |
| Personal snapshot | `npm run dev:snapshot` | Last verified private clone. If missing, explain how to create one. |
| Demo | `npm run dev:demo` | Synthetic books and essays for demonstrations. |
| Empty | `npm run dev:empty` | Fresh temporary profile for onboarding. |
| Large library | `npm run dev:large` | Reproducible synthetic load of 500 books and 10,000 essays. |
| Test | Test runner | Disposable directory unique to each run or worker. |

### Reproduce an issue with your library

1. Prefer synthetic data. For private debugging, use a trusted checkout. Wait for **Saved on this device**, quit through the tray and stop any running snapshot session.
2. The proposed `npm run dev:clone-library` makes a one-way copy into a new private snapshot. Check the destination and confirm before replacing any prior snapshot. The ordinary development library stays untouched.
3. Start `npm run dev:snapshot` after verification. Check the profile label. You can now reopen the installed application and compare both builds side by side.
4. Keep edits in the snapshot. For example, renaming an essay there leaves the installed title unchanged. New personal edits appear only after a fresh clone. Keep private snapshots out of logs, screenshots, demos, test fixtures and external services.

See [the snapshot procedure](decisions/0039-development-profiles.md#proposed-first-implementation) for failure handling. A snapshot is a working copy and may be changed by development migrations.

## Run the repository checks

Use Git and Python 3.10 or later. From the repository root, run the following commands. Use `python3` if that is the Python 3 command on your system.

```sh
python -B -m unittest discover -s tests
python -B -m unittest discover -s .githooks -p 'test_*.py'
python -B -m unittest discover -s .agents/hooks -p 'test_*.py'
```

The first command checks tracked paths, Markdown formatting, local file and heading links, and the mapping between test cases, automation plans and Phase 1 stage exits. It reads working copies of tracked files. Stage new public documents before checking links. The second command tests the pre-commit guard in temporary repositories. The third tests the [assistant hooks](#assistant-hooks). All use the Python standard library. The [CI workflow](../.github/workflows/checks.yml) runs these checks on pushes and pull requests.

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

For every new shared skill, add `.agents/skills/<name>/SKILL.md` with a matching name and descriptive trigger. Add the matching entry under `.claude/skills/<name>/SKILL.md`. Copy the shared frontmatter, use the skill name as the heading and reuse the existing entry's single instruction with the new path. Leave out any `allowed-tools` line so a skill cannot approve its own commands. Keep all workflow steps and supporting files in the shared directory. Review permissions and referenced resources before sharing. Never copy an entire local installation. Run the repository checks to detect missing entries and drift. See [Decision 0030](decisions/0030-project-wiki.md).

### Update a third-party skill

[THIRD_PARTY.md](../.agents/skills/THIRD_PARTY.md) lists each source, revision, license and local change.

1. Compare the new upstream revision with the pinned copy. Read changed instructions and scripts as untrusted input.
2. Replace the folder, keep its license and record the new revision. List every local edit.
3. Refresh the Claude entry and run the repository checks. Test one relevant task before committing.

### Assistant hooks

Claude Code and Codex run the same [hook script](../.agents/hooks/agent_hooks.py). At session start it adds a checklist and reports the commit guard. Before a commit or push it stops a command that would skip the guard. At the end of a turn with uncommitted changes it runs the first repository check and asks for one more attempt if it fails. See [Decision 0047](decisions/0047-agent-hooks.md).

Codex skips project hooks until you review and trust them. Claude Code loads them when you trust the project. Hooks need Git, `sh` from Git and Python 3.10 or later. Start a new session after changing them. A fresh clone still needs the [guard setup](git-safety.md#enable-the-guard-in-each-checkout).

## Check a development brief

Use [sdlc-wiki](../.agents/skills/sdlc-wiki/SKILL.md) to check reusable answers against this checkout. Start with the [public save brief](wiki/local-saves.md). Try these requests.

- **Context** — When can the editor say **Saved on this device**? Check [Decision 0001](decisions/0001-local-saves.md) and [ED-01, W-01 and W-02](test-suites/01-private-writing.md#first-milestone-smoke-test). Distinguish planned checks from results.
- **Lint** — Would the answer survive a failed write? Flag any claim that export and reopen must show the same text after failure.
- **Learn** — After an authorized edit changes recovery behavior, verify which text export and reopen preserve. Apply the [automatic maintenance rules](../AGENTS.md#automatic-project-wiki-maintenance) and update the brief only if the answer changes.

Keep recurring answers short. Use the original contracts and test cases in independent review. The brief is optional and never replaces a repository check.

## Review the first editor milestone

The first acceptance test will use a sample book and passage. Write a paragraph, disconnect, edit again, and wait for local confirmation. Reopen the draft offline and compare the exported Markdown with the final text. Repeat with a failed write to check that the writer can still export unsaved text.

See the [first milestone smoke test](test-suites/01-private-writing.md#first-milestone-smoke-test) for the full procedure.
