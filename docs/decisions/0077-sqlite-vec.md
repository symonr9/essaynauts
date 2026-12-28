# 0077. Compare passages with sqlite-vec

**Status** Accepted as a direction, details proposed. On 2026-12-28 the maintainer asked for a vector database in Essaynauts and approved this plan. Revises the comparison step of [0065](0065-library-search.md).

## Context

The maintainer wants to learn retrieval-augmented generation (RAG) and vector databases by building with them here. That is the first reason for this change. Speed is the second. Until now a loop in JavaScript compared each search with every passage, and nothing else could run on the server meanwhile.

## Decision

1. **SQLite compares the numbers.** The [sqlite-vec](https://github.com/asg017/sqlite-vec) extension, version 0.1.9, adds the function `vec_distance_cosine` to the search index. One query reads the numbers where they are already stored. It checks every passage, so the result is exact.
2. **Results stay the same.** The model, the passages, the thresholds and the five signals do not change. No index is made again.
3. **Only the index loads the extension.** The library itself never does, and no SQL text can load more code.
4. **Without the extension, words still work.** Settings and Search say that search by meaning is not available in this copy. The slower loop is not kept as a second way, because two ways would need the same care.

## Alternatives

| Option | Result |
| --- | --- |
| Keep the loop | Nothing to ship. About 2.3 times slower in the [measurement](../scalability.md#measured-passage-comparison). It stays in the tests as the reference. |
| A `vec0` table of sqlite-vec | Fastest, at 60 ms against 92 ms for 100,000 passages. It holds a second copy of every number, which has to follow each edit and removal. |
| An approximate index | Skips most passages and can miss close ones. Useful for millions. |
| PostgreSQL with pgvector | Fits a [hosted edition](0014-retrieval.md). A desktop app has no PostgreSQL. |

## Evidence

The [measurement](../scalability.md#measured-passage-comparison) takes 10 ms instead of 25 ms for 12,000 passages. A reader with a small library will not notice.

Before and after the change, 6,097 searches of the invented library in `tests/fixtures/search` covered each way of matching, each place, two books and one essay. The passages and the reasons were the same in all of them. In 31, a score differed by 0.001 out of 100 from rounding. This comparison was run once and is not kept. SEARCH-04 compares the extension with the loop in every test run.

## Trade-offs

The package carries one more native file of about 160 KB, and each new platform needs its own. The extension is younger than version 1.0, so its version is pinned.

## Threats and checks

Scores use DREAD out of 50 and describe the risk before the control.

| Threat | Score | Control | Check |
| --- | --- | --- | --- |
| Elevation. A changed extension file runs its own code in the server. | 24 | The npm lock file pins the hash of its package, and the build copies that one file. The installed launcher drops inherited settings, so the app loads only the file beside it. In a checkout, `ESSAYNAUTS_SEARCH` can name another folder. Someone who can change either can already run code there. | The installer check shows that the file loads. No check compares its hash after `npm ci`. |
| Elevation. A query loads other native code. | 18 | SQLite refuses `load_extension` in SQL | SEARCH-04 in `search.test.ts` |
| Tampering. A fault in native code harms the library. | 20 | The extension is loaded for the index alone, which can be made again. It shares the process with the server, so a memory fault could reach the library and a crash stops the app. The version is pinned and the function reads only numbers the app stored. | [Recovery checks](../test-suites/01-private-writing.md) cover a stopped server |
| Denial of service. Numbers from another model make each search fail. | 14 | Numbers of another length are left out. An index that cannot open is made again. Damage found later can still make a search fail. | SEARCH-04 in `search.test.ts` |
| Disclosure. An error names a folder of the reader. | 10 | The log gets a fixed code | The code passes no text to the log |
| Repudiation. Nobody can tell why search by meaning stopped. | 6 | A failed load writes one line with the code `vectors`, and Settings says so. The version is the one in the package. | SEARCH-04 in `search.test.ts` |

Spoofing does not apply. The extension answers to no one and opens no connection.

## Limits

- The Windows file has not been run yet. The installer check does that.
- Whole searches were not timed again on the maintainer's computer.

## Verification

SEARCH-04 in `tests/unit/search.test.ts` and `tests/browser/journey.spec.ts`. SEARCH-02 and ASK-03 hold the recorded search quality.

## Revisit

Consider the `vec0` table when a real library takes longer than the [target](../scalability.md#candidate-performance-budgets), and pgvector when a hosted edition begins.
