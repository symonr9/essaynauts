# Stage 1G handoff

A reader can visit a world for each book, watch it change as they read, find plants and creatures and keep observations about them in the Field Journal.

## Continue from here

1. Check out `feat/phase-1` and run `npm ci`. Verify the [commit guard](../git-safety.md).
2. Run `npx playwright install chromium` on a new machine, then `npm run verify`.
3. Take the first open row below, then continue with [1H](README.md#release-checklist). Commit and push after each logical piece.

## State of each task

| Task | Status | Evidence and remaining work |
| --- | --- | --- |
| G01, G02 | Verified | BW-01, BW-02 and BW-03 in `worlds.test.ts` and `worlds.spec.ts` |
| G03, G03a, G03c, G03d | Verified | BW-04, BW-11, BW-12 and BW-15 in `worlds-art.test.ts` and `worlds.test.ts` |
| G03b | Verified | BW-13 in both unit files, before and after choosing for variety |
| G03e, G03f, G03g | Verified | BW-20 and its deliberate faults in `worlds-art.test.ts`. `scripts/gallery.ts` draws the review sheets. |
| G03h | Verified | BW-21 in `worlds.test.ts` and `worlds.spec.ts` |
| G03i | Needs human | BW-22 needs two people who have not seen the art. Follow the [steps](#run-the-blind-review). |
| G04, G05, G05a | Verified | BW-04, BW-07, BW-08 and BW-14 in `worlds.test.ts` and `worlds.spec.ts` |
| G06, G06a, G06b, G06c | Verified | BW-09, BW-16 and BW-17 in the three files |
| G07, G07a, G07b, G07c, G07d | Needs human | BW-05, BW-18 and BW-19 pass in `worlds.spec.ts`. Try the pages with a screen reader. |
| G08 | Verified | BW-06 in `worlds.spec.ts` and TRASH-02 in `worlds.test.ts` |

Separate code, security, interface and test reviews found no way to reach another reader's records, and nothing that loses a discovery. Their main findings are fixed, and each has a check:

- A world took its shape before the reader could say what the book was about.
- Ice hid a feature that the words described.
- A creature could open an imported world that the reader had not seen.
- A normal unlock first said that the picture was not ready.
- A new arrival could replace an encounter already shown.
- The journal could not be narrowed by book or day.

Also open for the stage:

- **Maintainer:** approve the saved recipes and the new tables before using them with a real library. Review [Decision 0056](../decisions/0056-drawn-worlds.md).
- **1H:** measure the map and typing with 500 books and 10,000 essays.

## Run the blind review

Make the sheets in an empty folder:

```powershell
npx tsx scripts/gallery.ts C:\Temp\gallery
```

Give each reviewer the files that start with `blind`. Keep `key.md` until they have written their answers. The [renderer evaluation](renderer-evaluation.md#bw-22--blind-visual-review) says what to record.

## Where the code lives

| Part | Location |
| --- | --- |
| Drawing, recipes and words | `src/features/worlds/shared` |
| Saved designs, journal and systems | `src/features/worlds/server` |
| Pages and pictures | `src/features/worlds/client` |
| Review sheets | `scripts/gallery.ts` |
