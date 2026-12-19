# 0041. Carry the prototype style through reusable components

**Status** Accepted for the Phase 1 visual direction, shared components and varied pixel art. Exact design tokens and generation techniques remain open.

## Context

The prototype establishes the desired look. Implementing each screen independently would make focus, themes and navigation inconsistent. A fresh checkout also needs guidance when the design studies are unavailable.

## Decision

Use the following visual baseline. Prototype examples of cloud controls or sample content do not expand the [release scope](../phase-1/README.md).

- **Shell.** Use a compact left navigation rail with icon and text, a slim top bar, restrained dividers and a clear active destination. Night uses near-black surfaces, charcoal panels and lavender accents. Day uses pale cool backgrounds, white panels and deep violet actions.
- **Writing.** Give the page most of the width. Pair a quiet persistent toolbar and spacious text with a narrower contextual sidebar. Keep title, save status and primary actions easy to find.
- **Library.** Pair a searchable list with a larger detail view. Distinguish source words from private Notes. Carry selection and focus across map, list, grid and card views.
- **Book Worlds.** Make the collection feel alive. Vary planetary terrain, bands, atmosphere, rings and palettes. Vary plant growth forms, leaf clusters and flowers, and creature silhouettes, tails, markings and poses. Distinct shapes should remain legible without color. Preserve saved discoveries across redraws. Follow the [32 × 32 specimen guide](0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna) for Flora and Fauna.
- **Field Journal.** Pair a filterable list with a warm paper spread, serif specimen headings, crisp art and readable text. Let content reflow at narrow widths and zoom. Show actual discoveries even when their counts differ from a sample spread.

## Reuse and trade-offs

Define shared tokens for color, spacing, type, radii, focus and motion. Reuse navigation, buttons, fields, panels, selection rows, status messages and dialogs. Keep specialized toolbar, source card and specimen views in their owning modules. Promote shared behavior when another feature needs it. Avoid copying page styles or building a universal component with unrelated options.

Reusable art parts and local procedural generation are candidates. A hand-authored catalog is also possible. Review a representative gallery before committing to an algorithm. Aim for [unexpected discoveries](../phase-1/variety.md) even for several essays about one book. Preserve each result on return. Use the [living world rules](0044-living-worlds.md) for relative scale, interactions and motion alternatives. Book Worlds, Flora, Fauna and the Field Journal must ship in Phase 1 regardless of renderer choice.

## Verification

Start with [UI-01](../test-suites/01-private-writing.md) and the [accessibility guide](../accessibility.md). Compare representative screenshots in both themes and document intentional differences. Review [BW-09 and BW-10](../test-suites/05-book-worlds.md) at native size, enlarged and in a populated library. Revisit if subjects look interchangeable or styling impairs reading.
