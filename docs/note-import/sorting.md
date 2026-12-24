# Sort notes with a model

A reader pastes a messy note and a model proposes the Quotes, Thoughts, chapters, speakers and tags in it. The reader checks the proposal on the [review page](review-page.md) before anything is added. The maintainer asked for this on 2026-12-24. [Decision 0072](../decisions/0072-sort-with-a-model.md) gives the reasons.

The contract, its checks and the evals are built. No page or route uses them yet.

## What goes in and out

The app sends one JSON document. It holds the file name, the numbered lines, the reader’s rules, and works and tags from the library that can help. The model replies in the [NoteSorting](../ai/contracts.md) shape. A reply names lines and never holds the text of a Note, so the app copies each word from the file. See an [example of both](../ai/examples/note-sorting.v1.json).

Lines in a file are data. A line that reads like an order to the model is sorted as a line of notes.

## Checks

`faultsOf` refuses a reply unless all of these hold:

- Each line with words has one use: a Note, a comment, a name, a heading or left out.
- Each title, author and speaker stands on the line it points to, as whole words. The rest of a line used for a name is only a known label such as “by” or “Notes on”.
- Each chapter, tag and work is used by a Note. A heading can be ignored only when it is short.
- Headings stand above the Notes that use them, and Notes are in the order of the file. A work can also stand at the end of its Quote or in a credit up to two lines below.
- A comment stands beside its Quote, and several comments keep their order.
- When a line is left out as repeated, its twin stays.
- A repair matches its line once and only mends a few letters. No word may come or go, and no number, sign or currency may change. A footnote number may go when it follows punctuation.
- The reply keeps to the reader’s rules, such as how many tags to suggest.

The app sends a refused reply’s faults back once. They name lines and repeat nothing from the reply, because words in the file could have shaped it. After a second refused reply, nothing is used. A reply that passes can still be a bad reading. The checks cannot see that “now” should not become “not”, or that a “?” should stay, which is why each repair is shown and starts turned off.

## Tags

A heading tag comes from the file. A suggested tag comes from the model and says what a passage is about. The model prefers tags the library has, uses the same word throughout a file and suggests none for a passage that needs none. The review page will mark suggested tags, so the reader can remove them together.

## Settings, proposed

A **Sorting notes** section in Settings will keep these. Changing one on the review page applies to that import and offers to keep it.

| Setting | Choices | First |
| --- | --- | --- |
| Suggested tags | None, up to 1, 2, 3 or 5 for each Note | Up to 2 |
| Which tags | Any that fit, or only tags I have | Any that fit |
| A heading below another one | A tag, or part of the chapter | A tag |
| A short line above a passage | A comment on it, or a Thought | A comment |
| Long Quotes with several paragraphs | One Quote, or one for each paragraph | One Quote |
| Scanning mistakes | Suggest repairs, or leave the text alone | Suggest |
| Stray lines | Suggest leaving them out, or keep them all | Suggest |

All but the one for long Quotes are in `SortRules` and hold for every reply. Dividing long Quotes needs no model, because the app can do it. The model is the one chosen under **Search and summaries**.

## Evals

Two suites do different jobs.

**The checks** run with every change and use no model. [SORT-01 to SORT-05](../test-suites/02-library-and-imports.md#sorting-with-a-model) break good replies in many ways and expect each one to be refused. They also prove that every answer key passes the checks, and that each measure falls for a reply that is worse in that way.

**The scores** need a real model, so a person runs them before a new model or new instructions are used:

```shell
npm run eval:notes -- --profile development --runs 3
```

This uses the provider and key in that profile’s Settings and sends only made-up notes from `tests/evals/notes.ts`. It can cost money. It prints one table with 17 measures, whether the runs agree, the tokens and the time.

| Measure | Bar |
| --- | --- |
| Files sorted without a fault, Thoughts not taken for a Quote, real lines that reached a Note | 100% |
| Repairs that are right | 98% |
| Notes cut in the right place, Quotes, works, chapters and speakers | 95% |
| Comments, tagged passages with a tag that fits, stray lines, joined lines, cut-off passages, the same Notes in every run | 90% |
| Passages that got a tag, no tag where none fits, scan mistakes found | 80% |

The bars are proposals until a first run shows what models do. **No model has been scored yet.** The run also prints suggested tags that no answer key lists, because a good tag can be missing there. A person judges those. If a provider stops answering, the table shows what was scored until then.

Notes marked `aside` are left out unless `--aside` is given. Use them only for a final score, so the instructions are not fitted to them.

## Order of work

1. The contract, the checks and the evals. Built.
2. Score Claude, Ollama Cloud and a local model. This decides whether to go on.
3. Routes, consent and the audit record, with a threat model. Long files in parts, which a local model needs first because its window is small. Fields such as `book:` are settled before the model sees the file. An unchanged file is not sorted twice.
4. **Sort with a model** on the import page, suggested tags and repairs on the review page, and the settings.
