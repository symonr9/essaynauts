# 0036. Shared agent roles and local presentation

**Accepted** for development tooling.

## Decision

Use the same [ten roles](../../.agents/crew/roles.json) in Codex and Claude. A coordinator assigns read-only reviews, applies edits and returns one brief per participant. Keep stable role IDs and evidence separate from optional local presentation. [Setup](../../.agents/crew/setup.md) is a guided conversation. No profile is required.

## Why

Separate provider prompts drift. Checked-in personal profiles would share preferences with everyone who clones the project. Thin adapters keep one contract while allowing individual choices. Git ignores protect against ordinary staging only. The coordinator and model service may see preferences. Use neutral sessions for shared work.

## Verification and limits

[Contract tests](../../tests/test_crew.py) compare both adapters and check the private path. In a trusted session compare a synthetic assignment in private and neutral modes. Check for identical findings and no personal wording in the shared report. Review is still needed because instructions cannot enforce output filtering. Revisit if provider permissions, role discovery or reporting boundaries change.
