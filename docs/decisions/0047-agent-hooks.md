# 0047. Share skills and hooks with every checkout

**Status** Accepted for development tooling.

## Context

A cloud session starts from a fresh clone. It has no locally installed skills and no active [commit guard](../git-safety.md), because Git never copies `core.hooksPath`. Written instructions alone let an assistant miss both. The maintainer asked for the same skills and hooks in Claude Code and Codex.

## Decision

Commit the five development skills with their [pinned sources and license terms](../../.agents/skills/THIRD_PARTY.md). Keep one [hook script](../../.agents/hooks/agent_hooks.py). The [Claude settings](../../.claude/settings.json) and [Codex hooks](../../.codex/hooks.json) call it for the same events.

| Event | What it does | What it leaves alone |
| --- | --- | --- |
| Session start | Adds a short checklist and reports whether the commit guard is active. Mentions that local crew preferences exist. | Never reads the preferences or changes Git settings. |
| Before a shell command | Stops a commit or push that skips the guard or runs while it is inactive. | Every other command. |
| End of a turn | Runs the repository checks when there are uncommitted changes. A failure asks the assistant to continue once. | Clean checkouts and a second attempt. Application tests take minutes, so run `npm run verify` yourself before a commit. |

## Alternatives

- Ignored local skills kept the repository small. Each new checkout then lacked guidance that [AGENTS.md](../../AGENTS.md) requires.
- Turning on the guard automatically would save a step. It could also replace hooks a contributor already uses.
- A reminder after every file edit would repeat itself. The session checklist covers skill selection.

## Trust boundary

Opening and trusting the project lets its hooks run with the contributor's own permissions. The end-of-turn check also runs the Python files in `tests`, including files just written by an assistant or supplied by a branch. Trust a branch before opening it with hooks enabled. Review these files like application code. Codex asks for review again when a hook definition changes. A change to the shared script alone may not trigger that prompt.

| ID | Risk and control | How to verify |
| --- | --- | --- |
| HOOK-01 | A changed script could run unwanted code (tampering, elevation). Keep the script local and dependency-free. It cannot restrict what a test file does, so require review of changes. | Read the diff of `.agents/hooks`, both configurations, `tests` and any Python file in the repository root. |
| HOOK-02 | Output could expose a private alias, command or test result (disclosure). Report fixed text only. | A synthetic alias stays absent from session output. |
| HOOK-03 | A failing check could trap a session (denial of service). Continue once and set time limits. | A second stop passes while the check still fails. |
| HOOK-04 | An unusual command could avoid the text match (spoofing). Treat the hook as a reminder. Git's guard and review stay responsible for commits. | Blocked and allowed command examples run in both tools. |
| HOOK-05 | A missed check could be reported as a pass (repudiation). Hooks record no approval. CI keeps the attributable result. | Compare the commit with its Actions run. |

A vendored skill is text that an assistant may follow. Treat an update as untrusted until reviewed. A pinned skill can still call an unpinned tool. Web guidance runs the latest npm release, so approve that command when it runs and avoid a standing allowance. Claude entries omit upstream tool permissions.

## Consequences

The repository carries third-party files under their own licenses. The STRIDE skill declares GPL-3.0-or-later while the project uses MIT. It stays in its own folder and never ships with the application. Codex skips new project hooks until the contributor trusts them. A Claude cloud session that opens several repositories may not load these hooks. Revisit if upstream offers a pinned installer or the checks become slow.

## Verification

The [hook tests](../../.agents/hooks/test_agent_hooks.py) run each configured command from a subdirectory in a disposable repository. The [repository tests](../../tests/test_repository.py) compare skill entries and check that sources and license files are present. Check that each client loads the hooks in a new session.
