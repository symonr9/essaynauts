# 0065. Search the library by words and meaning

**Status** Proposed, in use on `feat/visual-updates`. The maintainer asked for semantic search in Phase 2 on 2026-12-21 and chose a model that the app downloads when asked. Settles the local parts of [0014](0014-retrieval.md), [0020](0020-ranking.md), [0021](0021-indexing.md) and [0024](0024-evaluation.md).

**Revised on 2026-12-29.** The search page shows one collection with the best match first, as a grid or a list, and each card names its type. The maintainer preferred that to groups. A filter shows one type alone, and Thoughts, Anecdotes and Links are now separate choices in it. The writing sidebar keeps its groups.

**Revised on 2026-12-28.** SQLite compares the numbers through an extension. See [0077](0077-sqlite-vec.md). Settings shows three modes in tabs: Words, Meaning, and Meaning and answers. The active one follows from what is set up, so no stored choice can disagree with it. Opening a tab changes nothing. [0078](0078-simple-settings.md) replaced the tabs on 2026-12-29.

## Context

A reader remembers that the bishop chose mercy and not the word "candlesticks". Notes could be searched by their words, one list at a time. PostgreSQL and pgvector, the first plan, do not exist in a desktop app.

## Decision

1. **One search covers everything.** Quotes, highlights, Notes, essays, reflections and books. It is in the rail and opens with Ctrl+K. A Note's page lists what is close to it, and the writing sidebar finds Quotes for the current paragraph when asked.
2. **Words always work.** A local SQLite full-text index needs no download. Meaning is added by [bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5), 34 MB, which the reader downloads from Settings. The installer carries the runtime and not the model.
3. **The index is a copy that can be thrown away.** It sits beside the library in its own folder. Backups and exports leave it out. A damaged or older index is made again. Removing the model removes its numbers.
4. **Each passage is read on its own.** Long writing is cut at sentences. Thoughts on a Quote are a passage that leads back to the Quote, so an idea in the reader's words finds the author's.
5. **Five signals order the results.** Meaning 45, wording 25, highlighting 15, tags 10 and the essay's books 5. **Exact words** and **Themes** weigh them differently. A signal that is not available is left out for every result. A highlight counts as far as its passage matches, so highlighting alone never lifts it. In a question, words such as "say", "think" and "notes" are not searched for. **Why this match?** names the signals in words.
6. **Every result is read again from the library before it is shown.** A passage that was edited, moved to Trash or deleted cannot appear. Going back to a search looks again, and a kept summary goes when one of its passages has changed.
7. **The writing sidebar groups results by whose words they are.** The search page did too until 2026-12-29. Books, the reader's own thoughts and essays stand apart. This follows from the kind of record and is never guessed. The group with the best match comes first. A word of the search that no passage or source contains is named, because the results then rest on the other words. One plain list was the alternative. It keeps the exact order across groups, but leaves the reader to tell an author's words from their own.

## Evidence

The recorded set in `tests/fixtures/search` has 80 short texts with their numbers. All 8 exact queries come first. Of 22 paraphrases, 14 have a right answer in the first five. Four queries about things the library does not hold bring one stray result between them. The thresholds were chosen on this same set, so these figures are hopeful. Averaging all of the model's outputs found more than the first output alone, which its authors suggest, on this set.

A second set, `library.json`, is an invented library of 10 books and 49 Quotes, Notes and essays with 48 labeled queries. Half of the queries were set aside before anything was measured. A right record comes first for 8 of 10 ideas in the half used for choosing rules and 7 of 10 in the other. It is in the first five for 19 of 20. Six queries about nothing in the library still bring ten results between them.

Reading each passage together with its book's title was tried and left out. A right record came first for 3 of the 10 ideas set aside, down from 7.

## Trade-offs

A larger model would find more and take longer to download and run. A vector extension adds native code to the package. [0077](0077-sqlite-vec.md) accepts that.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Tampering. The downloaded file is not the one that was tested. | A fixed revision, a size limit and a SHA-256 for each file. Only huggingface.co and its file servers are asked. A file that differs is deleted. | NET-SEARCH in `search.test.ts` |
| Disclosure. Deleted words stay in the index. | Rows are overwritten when they go, and the log is emptied | SEARCH-01 in `search.test.ts` |
| Disclosure. A search or passage reaches a log. | Neither is logged. The worker's output is dropped. | The code passes no text to the log. ASK-01 in `search.spec.ts` reads the log after a question. |
| Denial of service. Reading a long library slows typing. | Meaning is read in a separate thread. Words are indexed on the main one in turns of about 15 ms, three seconds after the last save, at least every 20 seconds and before each search or look for sources. A catch-up ends even while saves go on. | [Measured once](../scalability.md#measured-library-search). SEARCH-01 and SCALE-04 in `search.test.ts`. |
| Spoofing. Another page on the computer searches the library. | The [local session](0049-local-session.md) covers every address | LOCAL-01 in `request-boundary.test.ts` |

## Limits

- The model knows English. Words in other languages match as words where spaces part them. Chinese and most Japanese match only a whole run of characters.
- A Quote from a hidden book is still found, as in the list of Quotes. Its source reads "A hidden book".
- A passage that the model fails to read three times is found by its words only, until the app starts again.
- No reader has judged results on a real library.

## Revisit

Revisit the model when a labeled set from real libraries exists. Changing it means a new index version. Nothing in the library changes.
