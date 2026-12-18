# 0030. Publish reviewed research and share agent instructions

**Status** Accepted for repository documentation and project skills.

## Context

A contributor should be able to verify a research claim from a public checkout and use the same workflow across assistants. A private-only index hides the evidence. Copying a whole working directory risks disclosing private material.

## Decision

Publish reviewed summaries in the [project wiki](../wiki/README.md). Keep working notes separate and apply the publication checklist to each page. Readers' notebooks remain private under [Decision 0029](0029-copyright.md).

Maintain one [instruction file](../../AGENTS.md) and one workflow per shared skill. Use [thin provider entries](../development.md#shared-agent-instructions) where discovery paths differ. Direct file access remains available to other tools.

### Automatic upkeep

The initial workflow waited for a separate request to capture a lesson. That could leave a correct answer stale after its sources changed. The [shared instructions](../../AGENTS.md#automatic-project-wiki-maintenance) now authorize focused updates during relevant editing tasks. Check privacy before writing and again before publication. Report the result in one line. Keep read-only requests free of edits. Publication remains a separate action.

## Consequences

Contributors review public evidence and maintain a small entry per shared skill. This avoids divergent instructions and works on checkouts without symbolic links. Revisit if discovery conventions converge or a provider needs different permissions.

## Verification

Run the [repository checks](../development.md#run-the-repository-checks) for links, instruction imports and matching skill entries. Check publication safety by reading each page. Verify native discovery separately in each available client.
