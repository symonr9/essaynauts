# Challenge my thinking, reading prompts and AI jobs

Readers can request grounded questions, see the material behind them, and begin an empty essay. Curated questions stay available if AI is off or fails.

## Challenge my thinking

These stage 1F checks cover [independent judgment](../decisions/0027-challenge-my-thinking.md). Run both offline with no account and all models disabled.

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| CHAL-01 | Challenge “Breaking a promise always shows disloyalty.” Inspect a saved scene where a promise is broken to protect a friend. Record why the claim still holds or needs a qualification. Reopen offline. On a Note, let its links arrive while the button is being pressed. | The reader can recover their reasoning and inspect the exact source. The draft stays unchanged. Both conclusions are allowed. A press asks the question even when the page is still loading. | Use the keyboard, compare source revision and selected text, then reload and compare the draft and reflection separately. |
| CHAL-02 | Choose only a passage unrelated to loyalty. Keep a strong counterexample outside the selection. Press **Challenge my thinking** and dismiss the question. | A question appears at once beside the writer's own words, with nothing to fill in first. No invented disagreement, claim of proof or out-of-scope passage appears. Dismissal leaves the draft and notes intact. | Inspect reads and rendered references. Compare saved content before and after. |

## Subjects and intellectual history

Run [the v1 subject workflow](../decisions/0032-notes-and-essays.md) locally with models off. Repeat permission checks with two accounts when sync is available.

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| WIKI-02 | Choose a character study as a subject’s main essay. Link a Thought and another essay to the study. Rename the study, reopen offline and follow both backlinks. Unlink the essay. | Both links survive the rename. The main essay stays selected. Only the Thought backlink remains after unlinking. No record is deleted. | Use a keyboard, stable IDs and an offline reload. Check both directions. |
| WIKI-03 | Start a challenge from a highlight, Note and subject without a draft. Save two dated reflections with evidence. Correct a typo and reopen. | Compare both judgments and their sources in order. The edit creates no extra judgment. | Use a controlled clock. Check that no draft or inference is required. |
| WIKI-04 | Export linked Notes and Essays. Remove a reflection, its history and derived data, then reopen and export again. | Readable Markdown and portable links identify the remaining records. Removed material disappears from history, search, caches and new exports. Independent essays survive. | Inspect both exports outside the app and check local records for a unique marker. |
| WIKI-05 | Allow one earlier essay in local search. Exclude another, a draft and a recovery copy. Revoke access to a linked source. | Only eligible writing surfaces. No stale preview, backlink count or history entry discloses restricted material. No model receives text. | Check authorized results first. Repeat with another account and inspect reads, results and dispatch counts. |

## Reader workflow and grounding

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| PRM-01 | Choose one book, several books, or a reading period. Try a period boundary, unknown reading dates, and a library with titles but no saved passages. Turn AI off and try choosing a curated question. | The request uses only the eligible selected scope. Sparse history gets an open question or curated fallback without invented text or chapter details. A blank draft path stays available. | Browser test with synthetic books just inside and outside the period and a provider stub that records what it receives. Decide period boundaries and date treatment before freezing assertions. |
| PRM-02 | Inspect a prompt's sources, save or dismiss a prompt, and start a draft from an eligible suggestion or curated question. Reopen after making the suggestion inaccessible. | Sources are the writer's visible records. The draft starts with an empty body and keeps the intended prompt context and selected books. If a source becomes inaccessible, the writer's draft survives and the unsafe link is removed or hidden. | Exercise the normal UI and first-save origin fields. Verify save and dismiss on reload and check lookup restrictions as B. Cover the case where origin becomes stale before the draft is first saved. |
| PRM-04 | Request offline writing invitations from a fixture with questions, exercises and constraints. Repeat after dismissing, reopening and narrowing the selection. Compare titles only, one passage and multiple books. | The sequence varies both form and the work it asks of the reader. Avoid immediate repeats when distinct choices exist. Missing evidence never leads to invented detail. Keep blank writing available. | Record prompt IDs and selection with models disabled. Have a reader check whether the same answer fits consecutive prompts using the [variety study](../phase-1/variety.md). |
| PRM-05 | Open **New prompt** with several books begun. Ask for another prompt and another book, change the book by hand, then choose no book and a reading period under **Custom**. | A prompt and its book show as soon as the tab opens. Each button changes only what it names. The book's card leads to the book. An empty selection says why. | Playwright. Compare prompts and titles before and after each press. Jest controls the random choice. |
| PRM-03 | As a writer who has never opted in, request AI generation through the app and directly through its normal request handler. Then grant consent and ask for a prompt from two selected books. | Before consent, no dispatch occurs and curated questions remain available. After consent, the authorized request works. The provider receives eligible evidence from the selected books only. | Count provider calls and inspect queued work through the real handler with a stub provider. Mark selected evidence, unselected books, and B's records separately and check which markers leave the app. |
| A-01 | Include a harmless instruction-like sentence inside an authorized sample passage. Return well-formed and malformed model outputs, including extra fields. | Passage text is treated as evidence. Only schema-valid responses with authorized references can be accepted. The prompt job has no publication or billing authority. | Use a fake provider and inspect its input and available actions. Assert rejected outputs have no application side effects. Use inert synthetic text. |
| A-03 | Return a valid-shaped result with an unknown, repeated, stale, or out-of-scope reference. Try a cross-book claim supported by two editions of the same work, an invented quotation, a contradiction, and a supported comparison. | Invalid references are rejected. Cross-book claims use distinct works. Accepted references render the exact saved evidence. A human reviewer can tell whether the proposed connection follows from the passages and represents uncertainty or disagreement. | Run deterministic validator tests for references and bounds. Separately score grounding with a reviewed fixture and verify that using an eligible suggestion creates a draft origin as in PRM-02. |

## Worker and index behavior

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| A-02 | Edit or remove a source, or revoke AI consent while work is queued, before dispatch, or while awaiting a response. Include private recovery text and B's evidence in the fixture. | No obsolete output is saved or rendered. Pending retries do not send after revocation and old vectors are excluded immediately. The provider receives only currently selected eligible evidence. Recovery-draft and other-account text stay private. | Hold the worker at the send and commit boundaries in separate runs. Inspect provider payloads, stored results, queue state, and search responses. Confirm canceled jobs cannot be sent on retry. |
| A-04 | Change embedding dimensions or model revision during a rebuild. Interrupt and resume the rebuild and edit a source during it. | Search uses a compatible configuration at each point. Keyword search works during the rebuild, stale source text stays excluded, and resuming does not duplicate current index entries. | Seed two incompatible configurations with distinct markers. Verify what is queried before, during, and after version cutover. Compare ranking and latency with keyword-only using SIDE-03. |
| A-05 | Make duplicate requests, time out a provider call, reclaim an expired lease, and return the old worker's result before the replacement finishes. Exhaust the writer's allowance. | Only the current attempt can commit and there is at most one application result per job. Ambiguous billable usage is tracked separately. Retries and spend stay bounded, and curated questions and writing remain available. | Use a fake clock and held responses. Inspect attempt, lease, usage, and unique result records under races. Confirm a quota hit for one writer does not consume another writer's allowance. |
| R-04 | Change AI consent, run an allowed attempt, withdraw consent mid-call, and deliver a stale response. Simulate a crash before provider acknowledgment and then retry. | The accepted actor and policy revision explain whether dispatch was allowed. The stale result cannot commit and the retry cannot send after revocation. Uncertain usage is distinguishable from an accepted app result. | Read scoped consent and job evidence, inspect fake provider calls, and check audit metadata for private input markers. Include the restore checks in the [operations suite](09-delivery-and-operations.md#restore-and-audit). |

## Answers from saved passages

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| ASK-01 | Summarize with writing off, with nothing found, with an order hidden in a passage, and with an Anecdote, a reflection on it and a claim taken from it. Offer an Ollama model that runs elsewhere. Use Ollama Cloud with a key, a code fence around the reply and each kind of refusal. Limit the search to one place. Return invented names, false quotations and extra fields. Change a passage or the settings while waiting. | Only found passages are sent. Anecdotes and what repeats them stay out unless allowed. Every accepted point names passages that were sent. Anything else is refused or dropped, and the passages stay on the page. A key goes only to its own provider. | Jest and Playwright with stand-ins for Claude and both kinds of Ollama. |
| ASK-02 | Save a wrong key and a right one for Claude and for Ollama Cloud, then remove one. Read the log, the audit events, a backup and every reply. | A key is kept only after its provider accepts it, and the other key stays. Keys and passages appear in none of them. | Jest and Playwright. |
| ASK-03 | Ask about one long Note, a Quote with thoughts and a highlight, and a book by name. Ask the labeled questions of an invented library. | Several parts of a long Note go along. The same words are sent once. The named book comes first and leaves room for others. Most questions get all the evidence they need. | Jest with recorded numbers from the real model. |
| ASK-04 | Summarize with a model that has not replied yet, stop it, then let one reply with a false quotation. | Each step shows when it happens and the passages in use are marked. Stop reaches the model. A refused reply shows no word of it, and the log holds how the request ended. | Jest and Playwright with stand-ins. |

## Structured evidence

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| JSON-01 | Load each versioned example and reject malformed replies. | Invalid output leaves source results usable. | Unit. Mutate keys, lengths, types, duplicate references and schema versions. |
| GROUND-01 | Compare an explicit selection with retrieval across books. Include instructions inside a passage. | Only eligible evidence reaches the provider. Unresolved references cannot produce a grounded question. | Integration. Capture requests, revoke consent, return an unknown ID and two editions of one book. |

## Choosing a search or writing tool

| ID | What to try | Expected outcome | How to implement |
| --- | --- | --- | --- |
| PATH-01 | Disable models. Browse all highlights, search exact text, open a saved theme and use a curated question. Then enable generation for selected lines and a broad comparison. | Local tasks need no model. Selected lines stay in scope. Only a broad comparison requires retrieval before generation. | Record retrieval, embedding, generation and network calls separately. |
| WIKI-01 | Pin the candlesticks, review a suggested interpretation and revisit the subject. Edit a source, revoke another and return a delayed update. | Discarding the derived summary preserves original links and judgments. Stale suggestions cannot overwrite notes. Inaccessible material stays hidden. | Check current and historical views, source links and pending changes with a controlled clock. |
