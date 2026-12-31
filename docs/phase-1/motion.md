# Motion in Phase 1

A reader should notice a world coming to life when exploring it and have a quiet page when writing. [Decision 0044](../decisions/0044-living-worlds.md) sets that direction. The gestures, timing and controls below are proposals to try in [the web app](web-app.md).

## Where movement helps

| Surface | Suggested movement | Keep still |
| --- | --- | --- |
| Welcome and tutorial | Let a sample planet settle once. Fade between steps on request. | Keep Skip, Back and Next available throughout. Reserve the reader’s first planet for their first book. |
| Book import and search | Show progress for long work. Let the first new planet settle into its slot once. | Keep counts, errors, results and keyboard selection stable. Summarize bulk imports once. |
| Map of planets | Float the selected planet up and down by about two display pixels over six seconds. Ease at each turn. | Anchor the label, focus ring and click area. Leave the rest of the map and list still. |
| Open planet | Drift a cloud behind a landmark. When its scenery fills in, show one change such as a bridge freezing across the channel. | Keep the final landscape visible. Reopening never replays the reward automatically. |
| Flora and Fauna | Let a bell reed nod, a crab tap one claw or a crane unfold a wing. Pause between gestures. | Preserve the outline of the resting pose. Keep locked previews still and tier-neutral. |
| Discovery and encounters | On successful unlock, replace the silhouette with the portrait. Let the elk’s antlers meet and a mouse cross the ice. | Show the path, tracks and journal observation without waiting. A failed save never plays a reveal. |
| Field Journal | Animate the selected portrait in details. An evolution, a friendship and a log entry appear without motion. | Keep rows, filters and page positions steady. Keep the name and tier readable. |
| Editor, notes, prompts and Challenge My Thinking | A short fade can help orient a reader who opens a panel. | Keep the caret, text, formatting controls, essay header, word count and save status still. Avoid unsolicited movement as suggestions arrive. |
| Settings, dialogs, Trash and export | Try a brief transition on deliberate open or close. Show actual progress for long operations. | Apply focus and state immediately. Keep recovery, confirmation and error messages steady. |

## Reuse and limits

- **1A.** Share a motion preference and a pause control for ongoing decoration. Follow system reduced motion from first paint and when it changes. Either reduced motion or app pause wins. Show final states immediately, including on interruption. Avoid flashing, forced camera movement and repeated announcements.
- **1B through 1F.** Try 120–180 ms for deliberate panel changes. Cancel on a new action. No queue, layout jumps, input delays or navigation waits. Describe progress in text.
- **1G.** Start with a resting frame and one or two alternate poses per moving part. Draw on the same transparent 32 × 32 grid. Use crisp whole-pixel steps for sprites and smooth easing for planet movement. Try one gesture every 6–12 seconds in detail views. Bind motion to a trait such as a flexible stem or hinged claw. Fall back to the resting pose if no gesture fits. No per-frame generation, model calls, writes or new draws.
- **1H.** Begin with one active focal scene. Stop decorative work while hidden, offscreen or drafting. A crowded collection should cost no more animation work than a single selected scene. Measure this with [SCALE-03](../test-suites/10-scalability.md). Record frame times, active loops, typing and save delays with motion on and off. Reduce the moving parts if input suffers.

Use [BW-09 and BW-19](../test-suites/05-book-worlds.md) and the [accessibility guide](../accessibility.md). Compare both themes at native and enlarged sizes. A reader who skips every transition must still understand what changed, why and how to continue. [Decision 0056](../decisions/0056-drawn-worlds.md#motion) describes the motion in use.
