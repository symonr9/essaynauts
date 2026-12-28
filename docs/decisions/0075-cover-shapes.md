# 0075. Give a cover its shape and crop

**Status** Accepted as a direction, details proposed. On 2026-12-25 the maintainer asked for a popup to crop a cover, a choice between the upright shape and a long horizontal one, and cards that use the horizontal shape well. They left the usual shape of each medium open.

## Context

Every cover was cut to the shape of a book. That suits a book or a poster. An article or a video brings a horizontal picture, which lost both sides and left its Library card half empty.

## Decision

1. **There are two shapes.** Tall is 2:3 and wide is 2:1. Everything that draws a cover handles both.
2. **Each medium has a usual shape.** Books, movies, TV shows and games are tall, because their covers and posters are upright. Articles and talks are wide, because the picture a page names is usually about twice as wide as it is high. Podcast art is square, so a reader may prefer tall for it.
3. **A crop overrides the usual shape.** The popup sets the shape, the zoom and the part that shows. It opens by itself for a picture the reader uploads, pastes or drops. For a picture from a search or a page, the reader opens it with **Crop**.
4. **The picture stays whole.** The work stores the shape and four fractions in `cover_crop`. Changing the crop later starts from the whole picture. A new picture starts without a crop.
5. **A wide cover spans the top of its Library card.** The title takes the full width below it. In rows with both shapes, tall covers are larger so that the cards come close in height.
6. **Sliders do everything a drag does.** Keyboard, switch and screen reader users never need the drag.
7. **A Quote or Note shows the cover of the work its line names.** The cover is small and stands with that line on a card, and beside the words on the Note's page. A work without a cover leaves no gap. On a work's own page the cards do not repeat its cover. The maintainer asked for this and for small pictures. **Appearance** in Settings has one choice for Quotes and one for other Notes, and both start on. A button beside the view switch changes the same choices for the kinds that the list holds.

## Alternatives

| Option | Why not |
| --- | --- |
| Save the cut picture | A reader could not widen a crop later without finding the picture again. |
| Keep the original and a cut copy | Two files for each cover need their own clean-up, backup and undo. |
| Take the shape from the size of the picture | One landscape photo of a book would change its card without the reader choosing it. |
| Let the reader draw any rectangle | Cards could not line up. |
| A cropping library | Two fixed shapes need about 100 lines of arithmetic and one form. |

## Consequences

Each list sends a small crop with each work, Notes and Quotes included. Cards of the same work share one picture, and it loads when it comes near the visible part of the page. The browser still loads the whole picture, which is at most 1200 pixels on its longest side when the page could redraw it. A crop is refused when its picture was replaced in another tab. The new request reaches only the reader's own work and carries five checked values, so no trust boundary changes.

## Verification

LIB-37 and LIB-38 in [the library suite](../test-suites/02-library-and-imports.md#book-search-and-covers), in `tests/unit/cover-crop.test.ts`, `tests/browser/cover-crop.spec.ts` and `tests/browser/note-covers.spec.ts`. In the compact grid, rows shared through `subgrid` crashed the Firefox that Playwright uses, so its pictures have a fixed least height. The layouts were looked at in Chromium at 1280 and 320 pixels. The popup has not been tried on a real phone or with a screen reader.

## Revisit

Revisit when a third shape is asked for, such as a square for podcasts, or if loading whole pictures for small covers becomes slow.
