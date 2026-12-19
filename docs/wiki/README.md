# Essaynauts project wiki

Explore the evidence behind design choices. Each brief answers one question and points back to the sources you can check. The [decision catalog](../decisions/README.md) records policy. For reader content, see [Notes and Essays](../decisions/0032-notes-and-essays.md).

## Research

- [What does Google Books tell us about searching saved passages?](copyright.md) covers fair use, repeated searches and the limits of the comparison.

## Engineering

### Can I personalize a reviewer without sharing the name?

Yes. Follow [local setup](../../.agents/crew/setup.md) in private chat. Keep the profile out of Git and write shared reports from the neutral evidence. [Decision 0036](../decisions/0036-agent-crew.md) explains the limits. The [crew tests](../../tests/test_crew.py) check the ignore rule and provider entries. They cannot check what a model sends or repeats. Recheck before sharing and when provider settings change.

- [When is a draft saved on this device?](local-saves.md) explains why export and reopen can differ after a failed save.

### Can I push straight to main?

For routine work, admins can push after local checks and then check Actions. Other contributors need a passing `verify` result on the commit first. Use a branch and pull request for a major feature. [Decision 0031](../decisions/0031-main-protection.md) records the safeguards and how to verify them.

## When pages change

During relevant editing tasks, assistants [check affected answers](../../AGENTS.md#automatic-project-wiki-maintenance) and update verified changes without a separate request. Lookup and lint stay read-only. There is no background job. The response ends with a short wiki summary, even when a check finds no change.

## Publication checklist

1. Before writing to this public directory, start with a reader question. Verify the answer against public sources and identify the decision, revision or test cases that support it. Separate observations, proposals and planned checks.
2. Write a fresh summary with synthetic examples. Exclude private planning, conversations, personal data, credentials, raw logs, machine paths, unpublished security details and links requiring private access. Leave uncertain material local.
3. Read the entire proposed page and inspect every link destination. Confirm that a clean checkout supplies all local evidence. Add the page here and run the [repository checks](../development.md#run-the-repository-checks). Automated checks cannot judge whether prose is safe to publish.
4. Before publication, inspect the final diff, index entries, link destinations and response summary again. Withhold uncertain content. If the answer depends on private evidence, skip it and report the omission without disclosing the material.
