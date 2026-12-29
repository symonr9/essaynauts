# 0071. Paste notes and sort them with a model

**Status** Accepted as a direction, proposed for the details. On 2026-12-24 the maintainer asked for a model to sort notes inside the app, with a review, JSON output, suggested tags and settings. Later that day they chose pasting as the only way in, asked for a lean feature that is easy to find on Home and the Notes page, and moved the evals to the roadmap.

## Context

Years of notes sit in phone and document apps. They have few marks to go by. Two larger designs were built on branches first and not merged. Fixed rules grew with each new kind of note and still put text in the wrong place. An import folder with stored reviews, file fields and an undo history was several times the size of this one.

## Decision

1. **Pasting is the only way in.** It works on any device that can copy text, and needs no file formats, folder or instructions for each app.
2. **The model decides and the app copies.** A reply holds line numbers, names that stand in the text, suggested tags and small repairs. It never holds the text of a Note.
3. **Check before use.** [Every line has one use](../note-import.md#checks), and every name is on the line it points to. The app returns the faults once. This differs from [Decision 0066](0066-grounded-answers.md), where a malformed reply is not asked for again. A long text with one missed line is worth a second try.
4. **Review everything.** Nothing is saved before the reader adds it. Repairs start turned off and suggested tags are marked.
5. **Keep the review in the page.** An import is one transaction. For a paste of many sources, [Decision 0073](0073-many-sources.md) keeps what is sorted in a table. [Decision 0074](0074-saved-reviews.md) replaces this point and saves every review.
6. **Let the reader name the book first.** Later on 2026-12-24 the maintainer asked for this, with a new book added on the spot. It reuses the library’s picker and add window, takes any medium and wins over a guess. The window saves the book at once, because it also fetches a cover and details.
7. **Show the marks of a formatted copy.** The maintainer’s lists from Google Docs came in as bare lines. They also asked for up to five suggested tags, ten as a choice, and a setting for passages that could be the book’s words or their own. Bullets and headings become text marks in the box, so the reader can change them and the sorter needs no second format.
8. **Work without a model.** A small split at empty lines keeps importing possible with models off, as [Decision 0025](0025-rag.md) requires.

9. **Ask whether a new work is finished.** Finishing a work unlocks discoveries, so the review never assumes it. A new work comes in as not started unless the reader ticks it.

10. **Let labels say what a line is.** On 2026-12-29 the maintainer asked for `##` as a subheading that can be a tag or context, and for the labels `Quote:`, `Context:`, `Book:` and `Author:`. They [work the same](../note-import.md#labels) with and without a model. Context has no field of its own. It stays in a Quote’s thoughts with its label, so the library needs no change.

## Alternatives

| Option | Why not |
| --- | --- |
| An import folder or file upload | It adds formats, a watched folder, file limits and a memory of what came in |
| More fixed rules | They cannot tell who is speaking or that a line is a stray reminder |
| Let the model write the Notes | It could change a quotation without a sign |
| A skill for a coding assistant | It needs a second program, and the app could not check or repeat it |
| Add Notes without a review | A wrong speaker or work is hard to notice later |

## Consequences

A model takes time and can cost money, and two runs can differ. The same notes pasted again start left out only when their words match a saved Note.

## Verification

[NF-01 to NF-11 and SORT-01 to SORT-04](../test-suites/02-library-and-imports.md#importing-notes). No real model has been scored.

## Revisit when

Readers paste so many notes that a file would be easier, reviews are lost often, or [the evals](../roadmap.md#bringing-in-existing-notes) show that no model sorts well.
