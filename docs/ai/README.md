# Finding a passage by meaning

The ability to rediscover something you read years ago, even when you can't remember the exact wording, could become its defining feature.

You’re writing about second chances. You search your library for *mercy instead of punishment*. One result is a line you highlighted years ago.

> “My friend,” resumed the Bishop, “before you go, here are your candlesticks. Take them.”

[Victor Hugo, *Les Misérables*, Part One, Book Two, Chapter XII](https://www.gutenberg.org/files/135/135-h/135-h.htm)

Why would a search for mercy turn up candlesticks? When you saved the line, you added a note.

> Valjean stole the silver. The bishop protects him from arrest and gives him even more.

The note gives the search a way to connect the idea of mercy to the bishop’s words. The line alone could sound like a reminder to pick up a forgotten item. **Why this match?** should tell you that your note helped surface the highlight. You can open the scene and cite Hugo’s words separately from your interpretation.

See [how Essaynauts chooses between lookup, direct context, RAG and a wiki](../decisions/0025-rag.md) and [an optional derived wiki](#derived-wiki-for-subjects).

The desktop app does the local parts of this today. [Decision 0065](../decisions/0065-library-search.md) covers search and [Decision 0066](../decisions/0066-grounded-answers.md) covers answers. The rest of this guide is the wider design. Accounts, hosted indexes, custom weights and the derived wiki are not built.

## What is built

1. **Read.** After a save, a background thread cuts each record into passages and turns each into 384 numbers. The model runs on the reader's computer.
2. **Find.** A search compares its words and its numbers with every passage, weighs five signals and groups passages by the Note, essay or book they belong to.
3. **Check.** Each result is read again from the library before it is shown.
4. **Group.** The page shows words from books, the reader's own thoughts and essays apart, and names words that nothing holds. This needs no writing model.
5. **Summarize, if the reader set it up.** The best passages and the search go to Claude, Ollama Cloud or Ollama in one request. This step looks a little further than a search and can take three parts of one essay.
6. **Hold it to the evidence.** The reply must name its passages, and its quotations must be in them. The reader sees both.

To improve search, change one part at a time. The model and its reading are in `embedder.ts`, the cutting in `records.ts` and the weights in `ranking.ts`, all under `src/features/search`. Run `node scripts/search-vectors.mjs` to record the evaluation set again, then `npx jest search library-evidence` to compare. Choose rules on the queries marked `tune` and use the ones marked `held` only to check them.

## Save the part that matters

Paste a paragraph from a phone scan. Review the transcription, correct errors and save it as a passage. Select a sentence or phrase and choose **Save highlight**. Add a personal note now or later. Several highlights can share one paragraph. A note can also stand alone. Direct [camera capture](../decisions/0023-capture.md) can come later.

Each highlight has its own ID, passage revision and exact range. Use zero-based UTF-16 code units with an exclusive end. Preserve whitespace and Unicode as saved. Check boundaries, reject split surrogate pairs and verify the slice against the saved selection. A repeated phrase needs its own range. After an edit, keep the original citation intact and ask the reader to confirm a new anchor before reindexing a changed selection.

Search passages, highlights and notes individually. A matching note can lead back to its source. Show the note separately and cite only verified source words. Preserve the original edition and location when known. See [source attribution](../decisions/0022-attribution.md).

## How the data moves

```mermaid
flowchart TD
  A[Review pasted scan] --> B[Save passage revision]
  B --> C[Select highlight and attach note]
  B --> D[Check indexing scope]
  C --> D
  D --> E[Keyword index]
  D --> F{Embedding consent and access?}
  F -->|Yes| G[Embed eligible units in batches]
  G --> H[Versioned vector index]
  Q[Search or enabled sidebar after a pause] --> I[Check account, scope and revision]
  I --> J[Retrieve bounded keyword candidates]
  E --> J
  I -->|Eligible query embedding| K[Retrieve bounded semantic candidates]
  H --> K
  J --> L[Recheck, combine, rank and group]
  K --> L
  P[Reader preferences] --> L
  L --> M[Load current sources and match reasons]
  U[All quotes] --> V[Page through authorized source records]
  V --> M
  M --> W[Show exact words and source]
  M -->|Ask for a question| N[Check consent and limit evidence]
  N -->|Allowed excerpts and temporary IDs| O[Model returns JSON]
  O --> R[Validate shape, references and access]
  R -->|Valid| S[Show question with source links]
  R -->|Rejected| W
  N -->|Denied| W
  N -.-> T[Restricted audit events]
  R -.-> T
```

**All quotes** reads saved passages and highlights in stable creation order with an ID tie-breaker. Use an opaque cursor bound to the account, filters and snapshot. Recheck access on every page. Restart an expired snapshot. This path has no relevance cutoff, grouping or AI dependency. Filter by book, edition, tag or type. Include a parent link with each highlight. Personal notes have their own filter outside All quotes.

## Rank search results

1. Start with [keyword search](../decisions/0014-retrieval.md). Compare it with a second search for nearby meanings. An embedding represents a text unit as numbers. Embed the selected words separately so a long paragraph cannot obscure a short phrase. Test adding limited surrounding context [as a separate signal](../decisions/0021-indexing.md).
2. Restrict each lookup to current, permitted records before selecting candidates. Apply the reader’s filters. Combine by record ID and revision. Discard stale results, including responses for an earlier paragraph. Bound both candidate pools independently.
3. [Score each candidate](../decisions/0020-ranking.md) with normalized signals. For illustration, use meaning at 45%, wording at 25%, reader emphasis at 15%, tag overlap at 10% and essay context at 5%. Emphasis reflects an explicit highlight and counts only as far as the passage matches by meaning or wording. Context reflects a book linked to the active essay. Compare search terms with saved tags separately from source wording.
4. Divide the weighted sum by the active weight total. An available signal with no match contributes zero. Omit unavailable signals across the request and explain the change. If no weighted signal remains, use keyword order. Break ties by stable ID. Group overlapping parent and highlight hits under the best scoring hit with the exact selections available to expand. Apply the reader’s result limit last.
5. Reload each visible result from the authorized source. Offer **Why this match?** and require an explicit action to cite. Keep typing, saving and export independent of retrieval. During a vector outage, explain the fallback and keep keyword search available.

For the candlesticks example, assume the meaning score comes from the linked note. Imagine a search in an essay linked to the book with one of two requested tags matching. The example signals are 0.8, 0, 0.8, 0.5 and 1. The contributions total 36 + 0 + 12 + 5 + 5 = **58 out of 100**. Round only for display. This index describes the current ranking recipe. It cannot tell the reader how likely an interpretation is to be true. [Evaluation plan](../decisions/0024-evaluation.md)

## Derived wiki for subjects

A reader exploring mercy can open a subject offline. Show linked [Notes and Essays](../decisions/0032-notes-and-essays.md), including a designated main essay and the original highlight about the bishop’s candlesticks. Use saved links and filters to assemble this view. No wiki editing or inference is required.

Use eligible Notes as primary search material alongside passages and highlights. Resolve Quotes to passages or highlights once. A Link contributes saved metadata, commentary and any separately captured excerpts. Include relevant sections of approved essays with a path back to the original. Apply [source permissions](preferences.md) before retrieval and again before dispatch, storage and display.

For recurring questions, an optional [LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) could reuse a private summary across feedback and sidebar requests. For example, it could suggest comparing a Thought about mercy with a counterexample in a later review. Start with reader requests and measure the benefit over saved searches.

- Resolve each claim to accessible source IDs and revisions. Show competing evidence. Count each original once. A generated interpretation cannot establish a reader’s judgment.
- Preview suggestions and let the reader edit, accept or dismiss them. Keep original writing separate. Before implementing a new model task, add its [versioned contract and example](contracts.md) and test invalid references and stale responses.
- Invalidate affected summaries after edits. Immediately hide and remove affected derived data, cached copies and retained versions on deletion or revoked access. Reject delayed results. Discarding the entire derived wiki leaves writing, links and deliberate reflections intact.

## When to ask a model

Search ends with the source. For a question about a large collection, the proposed [retrieval-augmented generation design](../decisions/0025-rag.md) supplies a small set of eligible excerpts to the model. If the reader already selected a few passages that fit the budget, use those directly. Never expand that scope silently.

Keep sidebar search private. External embedding is out of scope until separately approved and tested. Check consent separately for indexing, sending a query or draft excerpt, and generating a question. Enforce limits on input size, output size, attempts and account usage. Treat all source text as data. Give the model no tools or access to the library. Send only permitted excerpts with temporary IDs such as `source_1`. Keep the ID mapping inside the request. An example question is “What changes when the bishop says ‘your candlesticks’ instead of ‘my candlesticks’?”

Validate the [JSON files and response contracts](contracts.md) before use. Resolve references against the request map. Require distinct works for a cross-book question. Recheck access, consent and revisions before dispatch, storage and display. Drop stale or invalid output. With too little evidence, offer a general writing question without attribution or let the reader choose sources. Never invent a quote or a connection between books.

## Privacy and failure checks

| Boundary | What could go wrong | Planned control and test |
| --- | --- | --- |
| Reader to index | A forged account or filter exposes another library. | Derive identity on the server and partition indexes, caches and cursors. Test valid access and account switches in S-01 and SCALE-05. |
| Saved text to model | Instructions in a passage redirect the request or the response cites an invented ID. | Isolate evidence, validate references and reject revoked dispatches. Test valid and hostile inputs in JSON-01 and GROUND-01. |
| Search and worker queues | A rebuild or repeated request exhausts the writing budget. | Cap batches and retries, cancel stale work and exercise keyword fallback in S-04 and SCALE-04. |
| Reader history and audit store | A client forges events, denies a change or reads another reader’s trail. | Bind actor and attempt on the server. Restrict writes and reads, redact content and test tampering and isolation in RANK-03. |

See the [sidebar](../test-suites/03-writing-sidebar.md), [prompt](../test-suites/04-reading-prompts.md) and [scale](../test-suites/10-scalability.md) cases. These checks are planned.
