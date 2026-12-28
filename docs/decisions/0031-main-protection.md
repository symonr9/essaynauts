# 0031. Protect main while allowing routine admin pushes

**Status** Accepted for the Essaynauts repository.

## Context

A new local commit has no GitHub Actions result. Requiring a passing check for every update would mean sending it to another ref first. The maintainer wants ordinary direct pushes for routine changes and pull requests for major features.

## Decision

Protect `main` against deletion and force pushes for everyone. In a separate ruleset, require the GitHub Actions `verify` check and an up-to-date branch for contributors without bypass. Repository admins may bypass the check. No pull request is mandatory in GitHub. Follow the [branch conventions](../git-conventions.md#branches) for major features.

The `verify` job passes only when the jobs before it pass. `checks` covers the repository, the application and Chromium. `browsers` covers Firefox and WebKit in a job each. One job ran all three until 2026-12-22, when it met its 30 minute limit on several runs and hid a failing check. `windows-package` installs and checks the Windows build. `verify` has required it since 2026-12-28, because the installer is now the main way to get Essaynauts.

## When the checks run

The maintainer wants the full checks to run once, just before a merge. A full run uses four machines and took 16 minutes on 2026-12-28, and most pushes to a pull request are followed by another.

1. Open a pull request into `main` and push as often as you like. Nothing runs.
2. Choose **Enable auto-merge** when it is ready. The full checks start.
3. If they pass, GitHub merges. If they fail, push a fix, then turn auto-merge off and on again.

A push after step 2 leaves the new commit without a `verify` result, so it cannot merge unchecked. To check a branch without merging it, run the [workflow](https://github.com/symonr9/essaynauts/actions/workflows/checks.yml) by hand. It can also check only the Windows package. That run fails `verify` on purpose.

The repository setting **Allow auto-merge** must be on. A merge queue would do the same job, but GitHub offers it only to repositories owned by an organization. Starting on every push and skipping jobs would be unsafe, because GitHub counts a skipped `verify` as passed.

## Consequences

An admin commit pushed straight to `main` gets no CI run, and neither does a pull request that is still in progress. A problem in Firefox, WebKit or Windows shows up only at the end. Run the [local checks](../development.md#run-the-repository-checks) first. They cover Chromium. Run the workflow by hand when a change needs an early look at Firefox, WebKit or the Windows package. Fix a failing commit promptly or revert it with a new commit. Revisit the bypass if more admins join or a failed build can trigger a release.

## Verification

Check the [active rules](https://github.com/symonr9/essaynauts/rules) and compare the required name and app with the [workflow](../../.github/workflows/checks.yml) and latest check run. GitHub reported protection active and a successful `verify` at `f878fd6`. No bypass or destructive push was tested.
