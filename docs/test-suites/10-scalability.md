# Scalability and resource limits

Verify that a growing library and a busy service preserve writing, retrieval, and recovery. Use the [synthetic profiles and measurement procedure](../scalability.md). Start with small fixtures and explicit work limits. Collect timing evidence separately on a named build and environment.

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| SCALE-01 | **Long drafts.** Open a long draft offline, edit its first and last blocks, then export and reopen. | Both edits survive. Typing and confirmed saves continue while analysis is paused. Record memory and typing latency by document size. | Browser. See [SCALE-01](automation.md#scalability-and-resource-limits). |
| SCALE-02 | **Collection traversal.** Page through repeated titles and equal timestamps. Change filters and try a previous cursor from another account. | A stable collection has no duplicates or omissions. Old cursors cannot reveal records outside the active account and filter. | Service. See [SCALE-02](automation.md#scalability-and-resource-limits). |
| SCALE-03 | **Rendering and artwork.** Browse a large list, 1,000 planets with 5,000 finds, a Field Journal with thousands of Fauna and the map, switch views, remove cached art, and return by keyboard. Repeat with a second account. | Work tracks the visible window and its configured buffer. Focus follows the selected book. Rebuilding art preserves the correct reader’s specimens. Open the picker and search it. Add a compatible find to a full planet. Check that interaction lookup avoids enumerating all pairs and skips unrelated habitats. | Browser. See [SCALE-03](automation.md#scalability-and-resource-limits). |
| SCALE-04 | **Retrieval growth.** Add distractors to exact and paraphrased queries. Compare keyword and semantic modes while replacing one passage and rebuilding its index. | Report useful rank and misses by mode. A changed passage cannot return its stale version. Keyword lookup still works during the rebuild. | Integration. See [SCALE-04](automation.md#scalability-and-resource-limits). |
| SCALE-05 | **Access under load.** Warm result and artwork caches, revoke access during delayed work, and immediately repeat the query as another reader. | No cached response, late result, or new provider request exposes revoked material. Diagnostics omit private contents. | Integration. See [SCALE-05](automation.md#scalability-and-resource-limits). |
| SCALE-06 | **Worker saturation.** Fill an import queue, interrupt a batch, and retry during a second writer’s save. Compare committed changes after the queue drains. | The second writer can save. Retries respect configured limits and each accepted row has one effect. No eligible job is stranded. | Worker integration. See [SCALE-06](automation.md#scalability-and-resource-limits). |
| SCALE-07 | **Concurrent writers.** Increase active writers in steps. Mix saves, searches, and exports with a single account’s bulk import. Drain work after each step. | Measure latency and failure rates separately for busy and unaffected readers. Verify acknowledged work and export ownership at every step. | Service. See [SCALE-07](automation.md#scalability-and-resource-limits). |
| SCALE-08 | **Revision compaction.** Compact a long history with pending edits, named versions, a merge base, a citation, a recovery copy, and an approved public revision. Stop midway and resume. | Every required revision remains recoverable. Measure bytes retained and the time to reconstruct a draft. | Storage integration. See [SCALE-08](automation.md#scalability-and-resource-limits). |
| SCALE-09 | **Storage exhaustion.** Fill a device’s remaining write allowance during a large save. Retry after making space, then reopen and export. | A failed write leaves the last confirmed version intact. The writer can export current text and retry without losing pending changes. | Browser. See [SCALE-09](automation.md#scalability-and-resource-limits). |
| SCALE-10 | **Measurement integrity.** Repeat the same scenario with cold and warm caches. Inject a timeout, a failed operation, and a search with no useful result. | A report distinguishes successful measurements from errors and misses. It never combines profiles or hides failed operations in a fast percentile. | Jest. See [SCALE-10](automation.md#scalability-and-resource-limits). |

## Measure a large library

Run `npm run build`, then `npm run test:scale`. It fills a disposable library with 500 books and 10,000 essays through the application and prints each measurement beside its [target](../scalability.md#candidate-performance-budgets). Set `SCALE_BOOKS` and `SCALE_ESSAYS` for a shorter trial. It never opens your own library.

## When to run

- **First editor.** Start with SCALE-01 and SCALE-09 alongside [ED-01 and W-02](01-private-writing.md#first-milestone-smoke-test). Use SCALE-10 before comparing benchmark reports.
- **Library and Book Worlds.** Add SCALE-02 and SCALE-03 as each view lands. Reuse the [specimen fixtures](05-book-worlds.md) for account switches and cache eviction.
- **Search and workers.** Add SCALE-04 through SCALE-06 to [sidebar relevance](03-writing-sidebar.md), [index rebuilds](04-reading-prompts.md#worker-and-index-behavior), and [worker fairness](09-delivery-and-operations.md#build-deploy-and-run-jobs).
- **Sync and recovery.** Run SCALE-07 and SCALE-08 with [reconnect and recovery](06-accounts-and-sync.md#acknowledgments-merge-and-recovery). Use isolated storage and synthetic revisions for all compaction experiments.

Record the fixture seed, workload mix, limits, peak resource use, throughput, failures, and recovery outcome. A passing small fixture establishes correctness for those inputs. It does not establish production capacity.
