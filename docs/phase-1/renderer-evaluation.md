# How will we know the pixel renderer works?

BW-20, BW-21 and the frequency checks in BW-13 pass in [1G](stage-1g.md). The blind review has not happened. [BW-09 through BW-22](../test-suites/05-book-worlds.md) cover the product requirements. The fixture sizes, reviewer counts and scoring thresholds below are proposals to calibrate before evaluating a release candidate. Keep the approved [sprite rules](../decisions/0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna) distinct from visual preferences.

## Separate three questions

1. Did a fixed drawing recipe produce the intended pixels? Test the renderer without the generator.
2. Did the generator select a valid and distinctive design for this book and reader? Inspect recipes, identities and rendered results together.
3. Can readers see the defining idea, including at actual size? Review randomized, unlabeled output. A pixel comparison cannot judge charm.

## Freeze the inputs

Before implementation failures can be hidden by new snapshots, create a versioned manifest of synthetic inputs and independently reviewed expected results. Check it into the test fixtures with the implementation. Include the fixture ID, premise, available cues, synthetic reader seed, optional influence, work and edition, milestone, origin, tier override when forced, recipe and renderer versions, expected landmarks, intended detached parts, attachment points, pose and accessibility text. Store expected native RGBA pixels or masks separately from the code under test. Do not require access to private prototype files.

| Fixture | Controlled change | Expected observation |
| --- | --- | --- |
| Tide road | Two readers, one work, added then started then finished | Islands and temporary crossing remain recognizable. One arc and one pair of ramps differ in structure. The path connects only at the intended milestone. |
| Reader choice | Same work and seed, skip versus tide versus missing address, each on a fresh profile copy | Skip yields a complete world. Tide exposes a waterline. Address adds a signal tower. Neither removes the crossing. Later input preserves earned specimens. |
| Orchard | Start and finish under suspended water | The crown interrupts the rim even in the map thumbnail. A plant anchored under the canopy stays attached in the detailed view. |
| Reservoir | Swap the orchard for nonfiction while holding random inputs fixed | Water travels from reservoir to town. A tree and fruit alone fail the book match. |
| Sparse import | ISBN alone, no optional answers, then add a cue | Import and writing work. No invented plot facts. The same world ID survives the new cue. |
| Plant pair | Return Reed and Stampwort, resting and alternate poses | A raised flag and a low pad read differently in silhouette. Growth points stay connected. |
| Unusual bodies | Exercise [all seven forms](generation.md#unconventional-bodies) across the gallery | A chair has readable bent legs. A bird has intentional spaces between stamps. A colony earns one entry. Detect a missing part without rejecting deliberate gaps. |
| Stable Fauna | Blank essay, relink, unlock, interact, finish book, rename, restore, rebuild cache, upgrade | Resting silhouette matches the preview. After unlock the intrinsic design and tier remain unchanged. Scene, pose and nickname can differ. |
| Crowded habitat | Force candidate collisions, mirror twins and simultaneous requests | Distinct events yield distinct species. The same event yields one result. Retry preserves the tier. A duplicate or unresolved fallback fails. |

For the first visual run try eight fictional premises, two synthetic readers and all three milestones, yielding 48 planet views. Separately force four Flora and four Fauna per tier, yielding 24 specimens. Include both expected and surprising shapes. Add a held-out set of unfamiliar premises for release. Freeze the selection before looking at the output and retain failures.

## BW-20 — pixel correctness

Use Jest for exact buffers and Playwright for actual display. Start with an independent scale oracle. Place one opaque plum pixel at native coordinate (3, 5) on a clear test grid. At 8× its rectangle must cover x = 24–31 and y = 40–47 inclusive. Check its neighbors and repeat at all corners. This isolated primitive tests the scaler, not the complete sprite rules.

- Compare decoded pixels, ignoring PNG compression and metadata. Normalize RGB under zero alpha. At a pinned version, a fixed recipe and pose must match the reviewed native buffer exactly. Report the first differing coordinate, changed pixel count and a difference image.
- For each Flora and Fauna pose require 32 × 32 pixels, visible content, transparent surroundings and hard edges. Reject partial alpha, unauthorized opaque background, gradient artifacts and clipped required features. Check declared disconnected parts against independent masks. Inspect outline continuity and unintended specks. Flag the approximate 27–32 pixel span and 8–12 color guidance for human review only.
- At 1×, 2× and 8× verify every output block against its source pixel. Inspect browser crops at integer display scales in Night and Day with animation frozen. Use known backgrounds for composited comparisons. Check fractional zoom separately for legibility and clipping. Keep browser baselines separate by engine and device scale. Planet dimensions follow their view contracts, never the specimen size rule.
- Exercise every motion frame of the fixture. Compare the resting pose after the loop, pause and reduced motion. Check fixed labels, focus and hit areas, source isolation and text fallback with missing art. Freeze the animation clock for repeatable screenshots.
- Deliberately introduce a one-pixel shift, bilinear enlargement, opaque background, dropped antler and clipped crown separately. Demonstrate the corresponding assertion fails, then remove the fault and rerun. Keep the legal detached-part case passing.

## BW-21 — generation and identity

Test the same seed twice on clean fixtures. Reopen saved recipes with a cold cache and different generation order for unrelated jobs. An upgraded renderer must preserve saved individuals through a compatible path. Compare identity, species, origin, tier, defining traits and resting silhouette separately from transient motion. Never replace a baseline automatically after an upgrade.

Force duplicate recipes under different IDs, colors and names. Include mirror images and a pair sharing anatomy but having a visibly different defining structure and role. Check normalization, the indexed collision path, bounded work and the same-tier fallback. Force exhaustion and record the failure even when the essay saves correctly. Compare each creature before and after encounters. Repeated draws for one event, a lost earned entry or a lasting change outside the rules of [Decision 0089](../decisions/0089-life-on-planets.md) fail the run.

Use a separate unforced run for [BW-13](../test-suites/05-book-worlds.md). Check 0–77, 78–97 and 98–99 exhaustively, then test final outcomes after filtering against predeclared statistical tolerances. The balanced review gallery cannot establish probabilities. Repeat under [SCALE-03](../test-suites/10-scalability.md) with 500 books and 10,000 essays. Record generation time, peak memory, queue length, collision and fallback rates, and typing, save and export delays. Never scan every pair on a save.

## BW-22 — blind visual review

- Shuffle the frozen gallery. Start with silhouettes at native size. Then show full color, 8× and the planet scene. Hide names, tiers and implementation details until the first responses are locked. Include a deliberately recolored duplicate and an unrelated landmark as controls.
- Ask two independent reviewers to match each world to one of four plausible premises and name the visible clue. Ask which views are the same work for different readers. For specimens, ask them to describe the defining feature, what it does and which entries feel interchangeable. Check a Mythical effect in context without motion. Reveal labels afterward to check accessible text and locked previews.
- Record each judgment separately. Score legibility, book connection, distinctiveness and charm as 0 absent, 1 uncertain or 2 clear, with a concrete reason. Use “not applicable” where a premise is intentionally unavailable. Report per-kind and per-tier counts. Never average a missing required landmark away.
- Proposed calibration: each reviewer identifies at least 12 of 16 finished worlds and describes a recognizable distinguishing feature for at least 20 of 24 specimens. Both must detect the negative controls. Resolve disagreements with a fresh reviewer and preserve original scores. Review every ambiguous example. Calibrate with a pilot before freezing release thresholds. Do not tune on the held-out set.

## Record and decide

On each renderer change run the fixed pixel tests, identity checks and browser sample. At 1G close and again for 1H run the full gallery, scale run and independent review. Record build, environment, fixture and rule versions, seeds, exact reproduction steps, results, skipped cases, contact sheets, expected and actual crops and reviewer notes. Keep synthetic evidence only.

A required invariant failure blocks acceptance. Missing checks or uncalibrated visual criteria leave the evaluation incomplete. An intentional art change needs a reviewed before-and-after comparison, a reason, compatibility evidence for saved worlds and independent approval of the new fixture. Keep a failing example as a regression case and rerun both the focused and full suites. Report what still needs a reader’s judgment.
