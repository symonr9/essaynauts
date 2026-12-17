# 0007. Separate public documentation from private planning

**Status** Accepted

## Context

Reviewers need a self-contained account of the product and its design. The maintainer also needs a place for early ideas, private source material, and local design studies.

## Decision

Publish reviewed decisions, test plans, and development guidance. Keep local planning and prototypes outside Git. Pair ignore rules with a [pre-commit guard](../git-safety.md) that checks staged paths and contents, including forced additions.

## Consequences

Public documentation needs its own links and maintenance. The guard must be enabled in each checkout. A local hook cannot protect against every bypass or remove material from earlier history. Ignored files need a separate private backup.

## Verification

The [hook tests](../../.githooks/test_pre_commit.py) exercise forced additions, staged content, and redacted errors in temporary repositories. The [repository checks](../../tests/test_repository.py) verify that private directories remain untracked and that public Markdown links resolve. Revisit the boundary if the planning workflow moves to shared storage.
