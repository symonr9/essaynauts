# Scaling Essaynauts

A reader with years of notes should be able to open a draft, keep typing, and export it while a large import runs. Start by testing a single large library. Then add concurrent readers and background work to find where they compete for resources.

**Status** Proposed design and test plan. The application has one measured library on [one development computer](phase-1/stage-1h.md#large-library). The figures below include [Phase 1 planning targets](decisions/0016-performance-budgets.md) and additional experiments. They do not set account limits or release requirements.

## What grows

| Dimension | Question | What to measure |
| --- | --- | --- |
| One reader’s collection | Does opening a book or editing a paragraph require processing the entire collection? | Rows read, bytes transferred, rendered items, editor memory, and time to save |
| Concurrent readers | Can another writer save while a large import or index rebuild is running? | Active sessions, requests per second, queue age by job type, connection waits, errors, and per-account latency |
| Stored content | How much does each edit, attachment, or indexed passage add over time? | Bytes per revision, index size, file growth, backup size, and restore duration |

## Synthetic libraries

Generate these profiles from a repeatable seed. Record the generator version, actual counts, and byte sizes. Vary one dimension at a time before combining extremes. The essay length is for one active document. Keep the remaining drafts at a mix of lengths.

| Per reader | Typical | Heavy | Stress |
| --- | ---: | ---: | ---: |
| Books | 250 | 2,500 | 25,000 |
| Saved passages | 1,000 | 25,000 | 250,000 |
| Personal notes | 500 | 10,000 | 100,000 |
| Essays | 50 | 1,000 | 10,000 |
| Tags | 25 | 300 | 2,000 |
| Words in the active essay | 1,500 | 10,000 | 100,000 |
| Images | 50 | 1,000 | 10,000 |

Include books with no notes, one heavily annotated book, repeated titles, different editions, shared tags, multilingual passages, and large attachments. Give two synthetic writers some of the same books and different private notes. Check each result against the owner’s expected records.

## Keep writing responsive

- **Editor.** Update the visible text immediately. Use stable block IDs to identify changed paragraphs. Schedule word counts, repetition checks, and suggestions separately. Compare editing near the beginning and end of a long essay.
- **Local storage.** Keep a recoverable draft on the device. Confirm each [local save](decisions/0001-local-saves.md) only after the write succeeds. Show storage failures and keep export available. A slow network or a full search queue must not delay the local write.
- **History.** Separate undo, local recovery, synchronized revisions, and named versions. Compare full snapshots with incremental changes and checkpoints. Protect the base revisions needed for [conflict recovery](decisions/0002-conflict-recovery.md), citations, and approved publications. See [Decision 0015 and its proposed storage experiment](decisions/0015-revision-storage.md).

For example, a 100 kB snapshot every five seconds creates 1,440 snapshots in two hours, or 144 MB before compression. Measure the cost of restoring a draft as well as the space saved by compaction.

## Browse and search a large collection

Fetch summaries for the visible page. Load the full draft, notes, images, and detailed artwork on demand. Use a stable sort with a unique tie-breaker and a cursor scoped to the current filters. Keep keyboard focus and selection intact when rows leave the viewport. See [proposal 0013](decisions/0013-large-collections.md). The Field Journal counts its pages by offset instead, as [0087](decisions/0087-journal-spreads.md) explains.

Share catalog metadata only where permitted. Keep ratings, notes, saved passages, and observations private to each reader. Start with account-scoped PostgreSQL indexes that match actual filters and sort order. Inspect query plans on skewed data and compare rows examined with rows returned. Bound the number of database connections across web and worker processes.

For the writing sidebar, start with keyword search. Compare it with semantic retrieval on labeled passages. Search after a pause, limit results, and discard replies for an earlier paragraph or account. Recheck permissions before returning a match. Send only eligible material to an optional provider. See [proposal 0014](decisions/0014-retrieval.md).

A sample embedding with 1,536 four-byte values uses 6,144 bytes. At 100,000 passages, one vector per passage takes about 614 MB before index overhead, older versions, and backups. Measure the extra space needed while two index versions coexist.

For Book Worlds, load planets a page at a time and draw only those in view. A planet shows its newest three plants and three homes, however many live there. [Moves are capped at 124 a request](decisions/0088-planets.md#threat-model). [Fauna has no limit in all](decisions/0033-flora-and-fauna.md). Page journal records and bound header previews independently of collection size. A planet’s log is filled in when it is opened, for 7 days and 100 planets at most, and keeps 200 everyday entries. Eight planets share one transaction, and other requests go in between. It weighs at most 40 residents for each meeting. A list that is read again after a move draws only the planets that changed. The pages already read are requested again, so a move after scrolling through 1,000 planets costs 21 small requests. Keep the grid available beside the map. See [proposal 0017](decisions/0017-world-generation.md).

## Scale the hosted service

| Stage | Proposed approach | Evidence for the next change |
| --- | --- | --- |
| Local editor | Run with Node.js and npm. Keep drafts on the device and [Docker optional](decisions/0011-optional-docker.md). | A workflow needs shared storage or processing beyond the device. |
| Hosted pilot | Use one modular web application, PostgreSQL, private object storage, and workers for durable jobs. | Trace slow requests, database waits, and queue age under mixed workloads. |
| Growing traffic | Scale web instances and workers independently. Batch imports, cap retries and per-account concurrency, and reserve capacity for saves and recovery. | Identify whether compute, connections, reads, or job throughput still limit progress. |
| Sustained pressure | Evaluate caching, replicas, partitioning, or dedicated search against the measured bottleneck. | Compare latency, correctness, freshness, cost, and restore complexity with the simpler deployment. |

Keep imports, image processing, embedding rebuilds, prompt generation, bulk exports, and deletion jobs out of the typing path. Recheck permissions after a wait. Replay work safely after a worker stops. See [Decision 0012 and its proposed workers](decisions/0012-application-workers.md).

## Candidate performance budgets

Use the typical profile for an initial baseline. Report heavy and stress results separately. A p95 is the time at or below which 95% of sampled operations finish. Count errors and timeouts separately so a fast failure cannot improve the reported outcome.

| Operation | Measure from start to finish | Proposed p95 |
| --- | --- | ---: |
| Windows cold launch | Start shortcut to usable offline application | Under 3 s |
| Autosave after a pause | Last edit to confirmed local commit including queue time | Within 1 s |
| Typing | Input event to the frame showing the edit | Under 50 ms |
| Local save | Start of the write to confirmed local commit | Under 250 ms |
| Open local essay | Select draft to editable text with the latest confirmed changes | Under 300 ms |
| Open library | Navigate to library to first usable page | Under 1 s |
| Filter collection | Apply filter to correct visible results | Under 300 ms |
| Keyword search | Submit query to first usable result list | Under 300 ms |
| Semantic search | Dispatch query to first useful result on a labeled query | Under 1 s |
| Cloud save | Send change to acknowledgment of the matching committed revision | Under 1 s |

Record debounce and queue delays separately, along with elapsed time from the last edit to confirmation or a useful suggestion. Count missing relevant results as misses. Keep cold starts separate from warm runs. See [proposal 0016](decisions/0016-performance-budgets.md).

## Measured library search

These figures are from before [sqlite-vec](decisions/0077-sqlite-vec.md).

Measured once on 2026-12-22 on a laptop with an i7-1165G7 and 16 GB. The library had 12,000 synthetic Notes of 60 words. The numbers that stand for meaning were random, which costs the same to compare as real ones.

| Operation | Samples | Median | p95 | Target p95 |
| --- | ---: | ---: | ---: | ---: |
| Search by words and meaning | 60 | 66 ms | 78 ms | 1 s |
| Search right after a save | 20 | 214 ms | 235 ms | 1 s |
| List what is close to a Note | 20 | 22 ms | 40 ms | none |
| Index every word for the first time | 1 | 2.5 s | | none |
| Save a Note during that first index | 59 | 6 ms | 8 ms | 250 ms |

The search rows leave out reading the query itself for meaning. The real model took a median of 17 ms for 8 words and 63 ms for 60, after 0.8 s to start. A library of 12,000 such Notes would need about 13 minutes of reading in the background after the download. Words work during that time. Typing during that reading and memory in the installed app were not measured.

`npm run test:scale` was run again with search in place, on 500 books, 2,000 Quotes and 10,000 essays. A search by words took a median of 20 ms and a p95 of 37 ms. Saves stayed at 8 ms and typing at 16 ms, both p95. Three rows missed their target:

| Operation | Samples | Median | p95 | Target p95 |
| --- | ---: | ---: | ---: | ---: |
| Show the library with its worlds | 10 | 416 ms | 1,020 ms | 1,000 ms |
| Open a draft from the list | 20 | 270 ms | 309 ms | 300 ms |
| Find essays, 20 requests at once | 20 | 230 ms | 612 ms | 300 ms |

One slow sample decides the first row. The last was missed [before search existed](phase-1/stage-1h.md#large-library) as well.

An earlier version of the index started over after every save. While essays were being added without a pause, it took about nine tenths of the server's time. A catch-up now covers the library as it was when it began, and later changes wait for the next one. SEARCH-01 checks this.

## Measured passage comparison

Measured on 2026-12-28 in a Linux cloud container with four cores and Node 24, using `node scripts/search-speed.mjs`. It times only the step that compares a search with every passage. The numbers are random, which costs the same to compare as real ones. Each row has 40 searches.

| Way to compare | 12,000 passages, median | p95 | 100,000 passages, median | p95 |
| --- | ---: | ---: | ---: | ---: |
| Loop in JavaScript | 25 ms | 26 ms | 209 ms | 219 ms |
| sqlite-vec query over the stored numbers | 10 ms | 12 ms | 92 ms | 122 ms |
| sqlite-vec table of the closest | 8 ms | 8 ms | 60 ms | 60 ms |

All three gave the same likeness to within 0.0000001. The table is fastest and would be a second copy of every number to keep in step. The other parts of a search and a Windows computer were not measured here.

## Measured database reads

Measured on 2026-12-28 in a Linux cloud container with Node 22. The library had 2,500 books, 35,000 Notes, 1,000 essays and 2,500 worlds, close to the heavy profile above. Each row is one server call with nothing else running. Browser time is left out.

| Operation | Samples | Median before | Median after |
| --- | ---: | ---: | ---: |
| Compare the whole library with the search index | 1 | 1,653 ms | 210 ms |
| List the Notes of a book that has few | 5 | 64 ms | 3 ms |
| Show the first page of Notes | 5 | 52 ms | 24 ms |
| Search Notes with no match | 5 | 251 ms | 121 ms |
| Read what one world is designed from | 5 | 15 ms | 1 ms |
| Read 200 Notes as **Export writing** does | 2 | 780 ms | 303 ms |

One reader owns every row in a library. SQLite expects an owner to match about ten rows unless it has statistics, so it chose the owner index over the few IDs a query named and read every record. `checked` in `src/server/db/query.ts` keeps a condition away from the index. Use it when another condition names a few records. The search queries write the same plus sign themselves. SCALE-02 checks the plans.

Running `ANALYZE` was not tried. It could store samples of indexed values such as titles in the library file, where they might outlast a permanent deletion.

**Export writing** still holds the server for the whole export. All 35,000 Notes and 1,000 essays took 72 seconds in one run. The old version was stopped before it finished, and its 200-Note sample points to more than two minutes for the Notes alone. Writing the ZIP in parts would let saves through and has not been built.

## How to test a change

1. Choose the affected [scale cases](test-suites/10-scalability.md). Start with a small deterministic fixture in Jest or Playwright. Check exact outcomes and work counts before timing anything.
2. On an isolated test system, compare the baseline and candidate with the same seed, devices, browser, network, and cache state. Record versions, resource limits, sample count, duration, and workload mix.
3. For hosted tests, start with one writer. Increase simultaneous sessions in steps, then add imports and indexing for one busy account. Measure other writers separately. Stop at the agreed resource ceiling or the first correctness failure. Drain the backlog and verify recovery.
4. Report median and p95 latency, throughput, failure counts, peak memory, storage growth, and relevant query plans. Keep measurements free of writing, search text, credentials, and personal identifiers. Report skipped scenarios and untested limits.
5. Investigate lost edits, cross-account results, and failed recovery immediately. Agree on repeatable conditions and acceptable variance before making a timing budget a release gate.

Playwright can exercise browser workflows. Evaluate k6 for hosted load generation and OpenTelemetry for tracing if needed. No load generator or monitoring service is required for the current [repository checks](development.md#run-the-repository-checks).
