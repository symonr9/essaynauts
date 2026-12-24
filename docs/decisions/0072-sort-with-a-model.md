# 0072. Sort messy notes with a model

**Status** Accepted as a direction, proposed for the details. On 2026-12-24 the maintainer asked for a model to sort notes inside the app, with a review stage, JSON output, metadata as input, suggested tags, settings and a strong set of evals. The contract, checks and evals are built. No model has been scored.

## Context

[Decision 0071](0071-note-files.md) reads files with fixed rules. Notes copied from a phone have few marks to go by. Rules for them were tried on a separate branch. They grew with each new kind of note, and reviews kept finding text that was put in the wrong place. The maintainer asked whether a model would be less work to maintain.

## Decision

1. **The model decides and the app copies.** A reply holds line numbers, names that stand in the file, suggested tags and small repairs. It never holds the text of a Note.
2. **Check before use.** [Every line has one use](../note-import/sorting.md#checks), and every name is on the line it points to. The app returns the faults once. This differs from [Decision 0066](0066-grounded-answers.md), where a malformed reply is not asked for again. A long file with one missed line is worth a second try.
3. **Review everything.** The reader sees the proposal on the same page as any other import. Repairs start turned off.
4. **Tags are suggestions.** They come from the passage, prefer the reader’s own tags and are marked. The reader sets how many.
5. **Score models before offering them.** Made-up notes with answer keys give each model a score.
6. **Keep the fixed rules for tidy files.** Fields, headings and `>` Quotes work with models off, as [Decision 0025](0025-rag.md) requires.

## Alternatives

| Option | Why not |
| --- | --- |
| More fixed rules | They cannot tell who is speaking or that a line is a stray reminder |
| Let the model write the Notes | It could change a quotation without a sign |
| A skill for a coding assistant | It needs a second program, and the app could not check or repeat it |
| Add Notes without a review | A wrong speaker or work is hard to notice later |

## Consequences

Sorting needs a model, takes time and can cost money. With Claude or Ollama Cloud, the file leaves the computer, so the page must say so before it is sent. Two runs can differ, so the app will keep the result for an unchanged file.

## Verification

[SORT-01 to SORT-05](../test-suites/02-library-and-imports.md#sorting-with-a-model) cover the contract, refusals, copying, asking and the evals. A threat model comes with the routes, because nothing reaches a model yet.

## Revisit when

No model reaches the bars, a local model does as well as a hosted one, or readers undo most suggested tags.
