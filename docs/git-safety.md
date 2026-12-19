# Keep secrets and private conversations out of Git

Keep live credentials in your local environment or approved secret store. Add only empty values, environment-variable references, or named placeholders in `.env.example`. Keep the entire local planning and prototype directories private. The guard rejects forced additions under both paths. Publish reviewed summaries in the documentation.

## Enable the guard in each checkout

Check the author and committer identities locally before the first commit. Git records both email addresses in history. If you prefer to keep your address private, configure your GitHub noreply address for this repository before committing.

Use Git and Python 3.10 or later. From the repository root, check the existing hook setting first. If the checkout already uses another hook directory, preserve its checks and have the maintainer integrate the Essaynauts guard before committing.

```sh
git config --get core.hooksPath
git config --local core.hooksPath .githooks
```

Before committing, confirm the effective value is `.githooks`, then check and run the executable hook. The command uses Git's shell and also works on the project's older Git for Windows.

```sh
git config --get core.hooksPath
git -c 'alias.essaynauts-check=!hook=$(git rev-parse --git-path hooks/pre-commit) && test "$hook" = .githooks/pre-commit && test -x "$hook" && exec "$hook"' essaynauts-check
```

When first staging the hook from Windows, record its executable bit for other platforms with `git add --chmod=+x -- .githooks/pre-commit`. The Git attribute keeps the shell hook's line endings portable. The scanner runs locally with the standard library and sends no staged content to outside services. It checks the staged Git objects, so files edited again after staging are checked on the next stage. It blocks protected paths even when they are force-added.

## If a commit is blocked

Stop and tell the maintainer immediately if the guard reports a finding, cannot inspect the index, or is missing. Share only the safe file location, reason, and whether staging, committing, or pushing already occurred. Keep the guard enabled. Remove the affected file from the index or stage a redacted replacement, preserve the local original, and rerun the check before retrying. If a real credential was already committed or shared, tell the maintainer so they can revoke or rotate it and handle the exposure.

Run `python -B -m unittest discover -s .githooks -p 'test_*.py'` for the hook's disposable-repository checks. The [assistant hooks](development.md#assistant-hooks) also stop an assistant's commit while the guard is inactive. CI tests the guard with synthetic data. It does not scan incoming commit history for secrets.

The local guard detects common credential patterns and conversation exports. Review existing history, images, archives, and commits made in clients that skip hooks separately. A clean scan cannot rule out every credential or private detail.

## Trust boundary and verification

The local Git index supplies paths and staged blobs. The hook reads them as data using the contributor's identity and permissions, returns a decision to Git, and sends redacted diagnostics to the contributor. Check integrity and availability when reading the index. Keep diagnostics confidential and attributable to the rejected commit without retaining the sensitive input.

| ID | Risk and control | How to verify |
| --- | --- | --- |
| GIT-01 | A forced add or a change after staging could put protected content in a commit. Check protected paths and exact staged bytes. | A clean staged blob passes despite a newer local edit. A secret staged blob and forced private paths are blocked. |
| GIT-02 | A diagnostic could expose the value it found. Report a rule and safe path or line without contents. Keep evidence in the local commit result. | A synthetic token or private link blocks a commit and its original value is absent from captured output. |
| GIT-03 | A missing runner or unreadable data could be misreported as a clean scan. Use a failing exit status for an inspection error and tell the maintainer. | A clean staged example passes. An unreadable environment example fails with only the safe inspection error. |
