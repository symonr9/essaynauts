# Essaynauts agent instructions

Read and follow [tone.md](tone.md) before any work in `brainstorming/` and before writing or editing documentation anywhere in this repository.

Start with the [development guide](docs/development.md), [roadmap](docs/roadmap.md), and [test suites](docs/test-suites/README.md).

In the maintainer checkout, also follow `brainstorming/sdlc/repository-profile/README.md` and its local contracts when present. Use the detailed code conventions, review and STRIDE procedures in `brainstorming/sdlc/` and the regression procedure in `brainstorming/ai-sdlc/testing-and-regressions.md`. Keep this directory private. Public checkouts use the tracked guidance below.

## Shared context and skills

For delegated work use the [crew contract](.agents/crew/README.md) and [role catalog](.agents/crew/roles.json). Offer [optional local setup](.agents/crew/setup.md) on request. Use neutral roles in shared output. Return a brief from each actual participant. Keep the independent review rules below.

Use this file as the common entry point for all assistants. Discover project skills from Git-tracked `.agents/skills/*/SKILL.md` files. Read the relevant file directly if native discovery is unavailable. Resolve resources from its directory. Shared copies of third-party skills are listed with their sources in [THIRD_PARTY.md](.agents/skills/THIRD_PARTY.md). Treat other locally installed skills as optional and report any required skill that is missing. Keep provider entry points thin and follow the [skill maintenance guide](docs/development.md#shared-agent-instructions). [Shared hooks](docs/development.md#assistant-hooks) report the guard and run checks. Follow these instructions even when a client does not load them.

## Git and private material

Follow the [Git conventions](docs/git-conventions.md) for all commits, new branches, and pull requests. Use Conventional Commits and the repository branch naming rules unless the user specifies otherwise. Keep unrelated changes separate. Use the [pull request template](.github/pull_request_template.md) and report checks and unresolved risks.

Before committing, verify the [pre-commit guard](docs/git-safety.md) is active and review the staged filenames. Keep credentials, real environment files, and original conversations local. Publish only reviewed summaries and placeholder-only environment examples.

If the guard blocks a commit, fails to run, or is missing, stop the commit or push and alert the user immediately. Give the safe path and line if available, the reason, and whether anything was staged, committed, or pushed. Keep matching values, private content, and conversation URLs out of tool output and user messages. Keep the guard enabled and resume only after the issue is resolved and the check passes.

## Client-side work

Before implementing or changing HTML, CSS, or client-side JavaScript or TypeScript, use Google's `modern-web-guidance` skill. Run its search and retrieve the relevant guides before writing code or choosing browser APIs. Apply the same workflow to client-side changes in React components, the essay editor, and offline browser storage.

Use Baseline Widely available as the starting browser compatibility target. Follow the retrieved guide's fallback guidance for features with narrower support. Check the actual browser behavior when verifying the change. [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance/get-started)

## Automatic project wiki maintenance

During editing tasks, use the [SDLC wiki skill](.agents/skills/sdlc-wiki/SKILL.md) before finishing a significant decision, feature, workflow change, regression fix or research finding, and whenever a change affects a cited source. This is standing permission to run Context and Learn and update affected pages in [the project wiki](docs/wiki/README.md) in the same task. Add and index a new brief only for a verified, reusable answer. Skip unchanged answers. Respect narrower user instructions and read-only tasks.

Apply the [publication checklist](docs/wiki/README.md#publication-checklist) before writing public content and recheck the final diff before publication. Withhold anything uncertain. This permission covers local wiki edits only. Follow separate instructions for commits and publication.

Whenever the skill runs or the wiki changes, end the response with one short line naming the public page and what changed, or give a brief reason the wiki stayed unchanged. Keep sensitive details out of that line.

## Code conventions and independent review

Use the [SDLC wiki skill](.agents/skills/sdlc-wiki/SKILL.md) for recurring engineering questions, lessons and stale brief checks. Start with [the local save example](docs/development.md#check-a-development-brief). Use the [public project wiki](docs/wiki/README.md) for reviewed research and reusable engineering lessons. Keep lookup, lint and independent reviews read-only. Keep private drafts local. Preserve independent review and verify claims against the current checkout.

Use npm for application scaffolding, dependency changes, scripts, and CI. Commit `package-lock.json` with the application and keep it as the only JavaScript package manager lockfile. See [Decision 0009](docs/decisions/0009-npm.md).

Use [Jest](docs/decisions/0010-jest.md) for application unit and integration tests and Playwright for real browser behavior. Keep [Docker optional for local development](docs/decisions/0011-optional-docker.md). Document and verify the native setup whenever introducing a local service.

Follow the [code conventions](docs/code-conventions.md), [.editorconfig](.editorconfig), and [.gitattributes](.gitattributes). Use the [product terminology](docs/terminology.md) across code, tests, and documentation. For interface changes, apply the [accessibility guide](docs/accessibility.md) and record the browser checks and any gaps.

Update the [documentation index](docs/README.md) and relevant test cases when their scope changes.

Run all [repository checks](docs/development.md#run-the-repository-checks) before committing. Include new public files in the index before checking links. Follow the [Markdown conventions](docs/development.md#writing-markdown). Review dependency changes, including automated proposals, for permissions, compatibility, and data access.

### Search and model output

Follow the [search design](docs/ai/README.md) and distinguish accepted requirements from proposed algorithms. Follow [Decision 0025](docs/decisions/0025-rag.md). Prefer deterministic lookup and saved views. Justify each model call against a simpler alternative. Keep selected evidence scoped, verify wiki claims against original records and test operation with models disabled. Phase 1 must work locally without a cloud account.

Treat highlights as independently searchable and citable. Keep exact source words, notes and generated interpretations separate. Preserve source revisions and verify ranges before citation. Keep All quotes available without ranking or generation.

For each model task and quote result, maintain a [versioned JSON schema and synthetic example](docs/ai/contracts.md). Validate examples, malformed responses, reference resolution and permissions. Reject ungrounded output. Never parse free-form replies for citations. Recheck access and consent at dispatch, persistence and display. Keep sidebar content private and sensitive text out of logs.

Review [reader preferences](docs/ai/preferences.md) when ranking changes. Verify score visibility leaves order unchanged, explain source selection, and test fallback, revoked access, audit integrity and account isolation. Update the decision records, data flow and relevant cases together.

### Scale and resource use

For changes to storage, rendering, editing, retrieval, imports, or background jobs, use the [scalability plan](docs/scalability.md) during design and review. Identify what grows with document size, collection size, or concurrent work. Bound the work per user action and explain how typing, saves, export, and account isolation survive delays or resource exhaustion.

Select the relevant [scale cases](docs/test-suites/10-scalability.md). Add a small deterministic regression check when feasible. For performance claims, compare equivalent workloads and report the build, fixture, environment, results, and untested limits. Keep proposed budgets separate from enforced checks. Justify added infrastructure with measured evidence.

### Decision history

When a significant product, architecture, privacy, or engineering decision is made or revised, update the [decision catalog](docs/decisions/README.md) and the relevant record in the same change. Check for an existing record first. Capture the constraints, alternatives, rationale, trade-offs, and reasons to revisit. Link tests and implementation evidence as they become available. Preserve superseded decisions. Mark unsettled choices as proposals. Never invent approval, dates, metrics, or results.

In the maintainer checkout, also update `brainstorming/decisions/README.md` when present. Use the same ID and capture a concrete example, the maintainer’s role when known, and what can be demonstrated in a blog post or interview. Keep private notes ignored and out of public links. Revisit both records when evidence changes.

### Verification and review

For behavior changes and bug fixes, follow the [test-driven development and regression procedure](docs/development.md#change-a-workflow). Check for an existing case first. When an automated reproduction is feasible, show the smallest useful check failing for the right reason before fixing the behavior. Record recurring or high-impact mistakes beside the relevant contract or failure matrix and link the check that prevents them.

For major features and significant changes, identify logical phases before implementation. At the close of each significant code-generation phase, use at least one new independent reviewer with fresh context (a subagent or a separate review session) to review that phase before proceeding. Give it the acceptance criteria, exact review baseline and candidate, and relevant contracts. Keep the review read-only and independent of the implementation discussion and earlier reviewer conclusions. Run focused reviewers in parallel when their scopes are independent. Resolve and verify blocking findings, and obtain a fresh final review of the cumulative change before calling it ready to merge or release.

Apply STRIDE to changed trust boundaries and data flows, including repudiation and audit evidence. Use the STRIDE skill for new or materially changed boundaries and link the affected threats and positive and negative tests in review.
