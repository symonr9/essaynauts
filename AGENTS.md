# Essaynauts agent instructions

Read and follow [tone.md](tone.md) before any work in `brainstorming/` and before writing or editing documentation anywhere in this repository.

Start with the [development guide](docs/development.md), [roadmap](docs/roadmap.md), and [test suites](docs/test-suites/README.md).

In the maintainer checkout, also follow `brainstorming/sdlc/repository-profile/README.md` and its local contracts when present. Use the detailed code conventions, review and STRIDE procedures in `brainstorming/sdlc/` and the regression procedure in `brainstorming/ai-sdlc/testing-and-regressions.md`. Keep this directory private. Public checkouts use the tracked guidance below.

## Git and private material

Before committing, verify the [pre-commit guard](docs/git-safety.md) is active and review the staged filenames. Keep credentials, real environment files, and original conversations local. Publish only reviewed summaries and placeholder-only environment examples.

If the guard blocks a commit, fails to run, or is missing, stop the commit or push and alert the user immediately. Give the safe path and line if available, the reason, and whether anything was staged, committed, or pushed. Keep matching values, private content, and conversation URLs out of tool output and user messages. Keep the guard enabled and resume only after the issue is resolved and the check passes.

## Client-side work

Before implementing or changing HTML, CSS, or client-side JavaScript or TypeScript, use Google's `modern-web-guidance` skill. Run its search and retrieve the relevant guides before writing code or choosing browser APIs. Apply the same workflow to client-side changes in React components, the essay editor, and offline browser storage.

Use Baseline Widely available as the starting browser compatibility target. Follow the retrieved guide's fallback guidance for features with narrower support. Check the actual browser behavior when verifying the change. [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance/get-started)

## Code conventions and independent review

Use the [Essaynauts code conventions](docs/code-conventions.md) when writing code. Keep the design decisions and tests relevant to the current change in scope.

For behavior changes and bug fixes, follow the [test-driven development and regression procedure](docs/development.md#change-a-workflow). Check for an existing case first. When an automated reproduction is feasible, show the smallest useful check failing for the right reason before fixing the behavior. Record recurring or high-impact mistakes beside the relevant contract or failure matrix and link the check that prevents them.

For major features and significant changes, identify logical phases before implementation. At the close of each significant code-generation phase, spawn at least one new Codex subagent with fresh context to review that phase before proceeding. Give it the acceptance criteria, exact review baseline and candidate, and relevant contracts. Keep the review read-only and independent of the implementation discussion and earlier reviewer conclusions. Run focused reviewers in parallel when their scopes are independent. Resolve and verify blocking findings, and obtain a fresh final review of the cumulative change before calling it ready to merge or release.

Apply STRIDE to changed trust boundaries and data flows, including repudiation and audit evidence. Use the STRIDE skill for new or materially changed boundaries and link the affected threats and positive and negative tests in review.
