# Development

Run Essaynauts from a checkout with synthetic data. Your installed library stays separate.

## Start the application

Install Node.js 24.22.3 with npm 11 and Git. You need no database server, Docker or cloud account.

```sh
npm ci
npx playwright install chromium
npm run dev
```

The terminal prints a link. Open it within a minute. It works once. Press Enter in the terminal for another, or Ctrl+C to stop. If the port is in use, stop the other server or run `node scripts/start.mjs dev development --port 3300`.

To run the production build from the checkout, use `npm run build` and then `npm start`.

| Command | What it does |
| --- | --- |
| `npm test` | Runs unit and integration tests against temporary SQLite files. |
| `npm run test:browser` | Drives the production build in Chromium. Run `npm run build` first. Set `ALL_BROWSERS=1` after installing Firefox and WebKit for Playwright. |
| `npm run verify` | Runs formatting, lint, types, tests, the build and the browser checks. It stops at the first failure. |
| `npm run test:scale` | Fills a disposable library with 500 books and 10,000 essays and [measures it](test-suites/10-scalability.md#measure-a-large-library). Run `npm run build` first. |
| `npm run format` | Formats application code. |

The [stage 1A backlog](phase-1/stage-1a.md) defines what a finished task needs. [Docker is optional](decisions/0011-optional-docker.md).

## Change the database

The tables are in `src/server/db/schema.ts`. Each library records the migrations it has applied.

1. Edit the schema and run `npm run db:generate -- --name short-description`.
2. Read the new SQL file in `drizzle/`. Never edit one that has already shipped.
3. Add an upgrade test beside `tests/unit/library-storage.test.ts` that starts from the previous version.

The application applies pending migrations when it opens a library. It first [keeps a checked copy](decisions/0048-sqlite-driver.md). To inspect a development library, stop the server and open its `library.sqlite` in a SQLite viewer.

## Build the Windows installer

Use 64-bit Windows and the Node.js version in `.nvmrc`.

| Command | Result |
| --- | --- |
| `npm run package:windows` | Writes the installer and a record of its version and checksum to `dist/`. |
| `npm run package:test` | Builds three test installers, then installs, runs, upgrades, interrupts and removes them in a temporary folder. The results are in `dist/installed-verification.json`. |

The first build downloads the pinned WebView2 SDK and checks it. Later builds work offline. The checks open Essaynauts windows for a few minutes, so leave those alone.

The test installer has its own identity and leaves the installed application alone. To upgrade a real installation, run a newer installer. To stop Essaynauts, choose **Quit Essaynauts** from the tray. See [how the package works](decisions/0050-windows-package.md).

## Publish a release

1. Set the version in `package.json` and `package-lock.json`, and describe it in `docs/releases/<version>.md`. Merge both through a pull request, so the full checks run.
2. Run the [Release workflow](https://github.com/symonr9/essaynauts/actions/workflows/release.yml) from `main`. It builds the installer, installs and removes it, then publishes it as a prerelease.

## Update the user guide

Edit the pages in [docs/guide](guide/Home.md) and link between them by file name, such as `Notes.md`. Start each file with its title and an empty line. Once a change is on `main`, a [workflow](../.github/workflows/wiki.yml) copies the pages to the [GitHub wiki](https://github.com/symonr9/essaynauts/wiki). Edits made on the wiki itself are overwritten.

## Switch between installed and development builds

Editing the checkout does not change the installed build. Rebuild and reinstall to test a packaged change.

| Goal | What to do |
| --- | --- |
| Write in your personal library | Open the installed shortcut. Closing the last window saves and quits. |
| Work on code | Run `npm run dev`. The page shows a **Development** label. |
| Compare versions | Keep both running in separate tabs. Each has its own library and session. |
| Reproduce a problem with your data | Prefer synthetic data. Otherwise [copy your library](#reproduce-an-issue-with-your-library) into a private snapshot. |

## Development profiles

Each profile has its own folder, session and port. Only the installed application can open the personal library.

| Profile | Start it with | Data |
| --- | --- | --- |
| Personal | Installed shortcut | Your library in `%LOCALAPPDATA%\Essaynauts\library`. |
| Development | `npm run dev` | A scratch library that stays between runs. |
| Personal snapshot | `npm run dev:snapshot` | The last private copy of your library. |
| Demo | `npm run dev:demo` | A few synthetic books, Quotes and essays. |
| Empty | `npm run dev:empty` | A new library each time, for trying the welcome pages. |
| Large library | `npm run dev:large` | 500 synthetic books and 10,000 essays. The first start takes several minutes. |
| Test | Test runner | A temporary folder for each test. |

Development libraries are in `%LOCALAPPDATA%\Essaynauts Development`. Clear a synthetic one with `npm run profile -- reset demo` and fill it again with `npm run profile -- seed demo`. Reset refuses the personal library and the snapshot.

### Reproduce an issue with your library

1. Prefer synthetic data. For private debugging, use a trusted checkout. Wait for **Saved**, quit through the tray and stop any running snapshot session.
2. Run `npm run dev:clone-library` and type yes. It makes a one-way copy and checks it before you can open it. To replace an earlier snapshot, run `npm run dev:clone-library -- --replace`. The ordinary development library stays untouched.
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

The first command checks tracked paths, Markdown formatting, local file and heading links, and the mapping between test cases, automation plans and Phase 1 stage exits. It reads working copies of tracked files. Stage new public documents before checking links. The second command tests the pre-commit guard in temporary repositories. The third tests the [assistant hooks](#assistant-hooks). All use the Python standard library. The [CI workflow](../.github/workflows/checks.yml) runs these checks, `npm run verify`, Firefox, WebKit and the Windows installer [once, before a pull request merges](decisions/0031-main-protection.md#when-the-checks-run).

Before committing, [enable and verify the guard](git-safety.md). Review the staged filenames with `git diff --cached --name-only` and inspect the changes locally. Keep private notes, design drafts, and real environment files out of Git.

## Writing Markdown

Use one top-level title and nest headings without skipping levels. Use plain headings without closing hashes and simple inline links such as `[Roadmap](roadmap.md)`. For a section, append its lowercase heading with punctuation removed and spaces replaced by hyphens. Close code fences, trim trailing whitespace, and finish each file with a newline.

The check covers this subset of Markdown. Avoid link titles, reference-style links, and complex formatting in headings. Check external URLs separately. Follow the [writing guide](../tone.md).

## Maintenance

Use the [Git conventions](git-conventions.md) for branches and commits. [Dependabot](../.github/dependabot.yml) is configured to check GitHub Actions weekly. npm packages are pinned and updated by hand. Review the upstream change, pinned commit, workflow permissions, and test results before merging an update.

## Change a workflow

For changes affected by data volume or concurrency, use the [scalability plan](scalability.md#how-to-test-a-change). Report what grows with the workload, what bounds it, and which [scale cases](test-suites/10-scalability.md) you ran or deferred.

1. Find the closest [test case](test-suites/README.md). Reproduce a bug with the smallest useful failing check before fixing it.
2. Update the behavior and rerun the check. Add a regression case for a new failure mode. Keep the case ID and [automation plan](test-suites/automation.md) in sync. When you change a label or control, also search `packaging/windows/verify.mjs` for it. Only the pull request checks and `npm run package:test` run that script.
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

- **Context** — When can the editor say **Saved**? Check [Decision 0001](decisions/0001-local-saves.md) and [ED-01, W-01 and W-02](test-suites/01-private-writing.md#first-milestone-smoke-test). Distinguish planned checks from results.
- **Lint** — Would the answer survive a failed write? Flag any claim that export and reopen must show the same text after failure.
- **Learn** — After an authorized edit changes recovery behavior, verify which text export and reopen preserve. Apply the [automatic maintenance rules](../AGENTS.md#automatic-project-wiki-maintenance) and update the brief only if the answer changes.

Keep recurring answers short. Use the original contracts and test cases in independent review. The brief is optional and never replaces a repository check.

## Review the first editor milestone

Use a sample book and passage. Write a paragraph, disconnect, edit again, and wait for local confirmation. Reopen the draft offline and compare the exported Markdown with the final text. Repeat with a failed write to check that the writer can still export unsaved text.

See the [first milestone smoke test](test-suites/01-private-writing.md#first-milestone-smoke-test) for the full procedure.
