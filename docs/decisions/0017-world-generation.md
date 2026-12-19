# 0017. Keep planets and specimens stable as libraries grow

**Status** Versioned recipes remain proposed. The previous discovery rule is superseded. See [Decision 0033](0033-flora-and-fauna.md).

## Context

A map with thousands of books cannot assume every world is visible. Generating new art on every visit risks changing a reader’s discoveries. Storing only rendered images makes it harder to reproduce earlier designs.

## Decision

The original shared planet proposal is superseded by [0042](0042-personal-worlds.md). Consider a versioned recipe per reader and work. Keep the reader’s specimen seed and discovered traits private to that account and planet. Reuse the saved version after a reimport. Cache derived artwork with the appropriate ownership scope and generate visible detail on demand. Keep titles available without images.

## Consequences

Supporting older recipes adds maintenance. Compare regeneration cost with stored images on slower devices. Preserve existing discoveries if the renderer changes. Revisit the cache strategy when measured memory, rendering time, or storage use exceeds the agreed budget.

## Verification

Use [SCALE-03 and SCALE-05](../test-suites/10-scalability.md) and the [measurement procedure](../scalability.md#how-to-test-a-change).
