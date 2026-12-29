# 0079. Let every ground follow the theme

**Status** Proposed. On 2026-12-29 the maintainer asked for every background to follow Day and Night. The colors await review.

## Context

Some places kept a black sky in Day: the art in the essay header, the empty place for Fauna, the Library map and a system of worlds. The button that leaves focus was black by day and white by night.

## Decision

The sky, its stars, the sun of a system and the empty place for Fauna have colors for each theme in `globals.css`. No part of a page asks for Night by itself. The button that leaves focus uses the colors of a selected control. The scene of a world is a drawing with a sky of its own, so it looks the same in both themes.

## Alternatives

Keeping a night sky behind art in both themes made its colors read the same everywhere, but it left black patches on a pale page.

## Tried and left out

The same day, Essays, Notes and the page of a work had their tabs in a column at the left, like Settings, and Essays had a small prompt card under them. The maintainer tried both and preferred the row of tabs, which leaves more room for the cards. The prompt card is set aside for now. Prompts stay under **New prompt**.

## Consequences

A new ground for art needs a color in both themes. Revisit if a planet or creature is hard to see on the pale sky.

## Verification

UI-17 in [private writing](../test-suites/01-private-writing.md), in `tests/browser/day-and-night.spec.ts`. It failed in both themes on the build before this change. Pages were looked at in Chromium in both themes at 1440, 820 and 390 pixels.
