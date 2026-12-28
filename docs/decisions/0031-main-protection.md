# 0031. Protect main while allowing routine admin pushes

**Status** Accepted for the Essaynauts repository.

## Context

A new local commit has no GitHub Actions result. Requiring a passing check for every update would mean sending it to another ref first. The maintainer wants ordinary direct pushes for routine changes and pull requests for major features.

## Decision

Protect `main` against deletion and force pushes for everyone. In a separate ruleset, require the GitHub Actions `verify` check and an up-to-date branch for contributors without bypass. Repository admins may bypass the check. No pull request is mandatory in GitHub. Follow the [branch conventions](../git-conventions.md#branches) for major features.

The `verify` job passes only when the jobs before it pass. `checks` covers the repository, the application and Chromium. `browsers` covers Firefox and WebKit in a job each. One job ran all three until 2026-12-22, when it met its 30 minute limit on several runs and hid a failing check. The Windows package has its own job, which `main` does not require.

The workflow runs on pull requests only. Until 2026-12-28 it ran on pushes too, so each commit of a pull request ran every job at least twice.

## Consequences

An admin commit pushed straight to `main` gets no CI run, and neither does a branch without a pull request. Run the [local checks](../development.md#run-the-repository-checks) first. They cover Chromium. Open a pull request when a change needs Firefox, WebKit or the Windows package. Fix a failing commit promptly or revert it with a new commit. Revisit the bypass if more admins join or a failed build can trigger a release.

## Verification

Check the [active rules](https://github.com/symonr9/essaynauts/rules) and compare the required name and app with the [workflow](../../.github/workflows/checks.yml) and latest check run. GitHub reported protection active and a successful `verify` at `f878fd6`. No bypass or destructive push was tested.
