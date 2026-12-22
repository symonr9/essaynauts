# 0066. Answer from the reader's own passages

**Status** Proposed, in use on `feat/visual-updates`. On 2026-12-21 the maintainer asked for RAG over notes and questions and chose to offer Claude and Ollama. Carries out [0025](0025-rag.md) and revises the "local only" rule of [0034](0034-local-desktop.md) for readers who turn this on.

## Context

"What do my books say about second chances?" needs several passages read together. Search finds them. A model can compare them, and it can also invent a quotation or repeat what it knows about a famous book.

## Decision

1. **Off until the reader chooses.** Claude uses the reader's own API key. Ollama runs a model on the same computer. Models that Ollama passes on to its own servers are left out. Search and every other feature work without either.
2. **Retrieval first, then one request.** [Library search](0065-library-search.md) picks at most 10 passages and 9,000 characters, with at most 4 from one book and 3 from one essay or Note. A book named in the question comes first and may fill seven places. A Quote and the thoughts on it share one place. Retrieval for an answer accepts weaker matches than a search does, but only when an ordinary search finds something. Nothing is sent when nothing is found. A claim is never weighed against the Note it came from. The model has no tools and never sees the library.
3. **Every point must rest on a passage.** The reply is JSON in a [fixed shape](../ai/contracts.md). Each point names the passages it used by temporary names such as `source_1`. The app refuses a reply with an unknown name, an extra field or a quotation that is not in those passages. The sentence about what is missing is held to the same rule. The reader sees each passage beside the answer.
4. **Three places use it.** **Ask** on the search page. **Question from my Notes** in Challenge my thinking, which weighs a claim against a saved passage. **Research this book** in Change this world, which sends a title and author and keeps names of places, objects and themes for the planet.
5. **Anecdotes stay out** until the reader allows them in Settings. A reflection that began from one or rests on one stays out too, even after the Note is deleted. A claim that repeats four words or more of an Anecdote in a row, or a whole sentence of one, is refused.
6. **Nothing is kept.** Answers last until the page closes. Only the names from book research are saved, and changing the title or author removes them.
7. **Settings and the key live beside the library.** A backup never holds the key, and restoring a library never turns answers on.

When Claude declines a request, Anthropic's service may try another Claude model once. The answer names the model that wrote it.

## Evidence

ASK-03 asks 14 questions of an [invented library](0065-library-search.md#evidence) and compares what is sent with the words an answer needs. Before these rules, 4 questions had all of their evidence. Now 10 do, 4 of the 7 used to choose the rules and 6 of the 7 set aside. The set-aside results were seen while the rules were being chosen, so they are not a blind test. Sending 14 passages would add about a third more text and complete one more question.

This measures what a model is given, not what it answers.

## Trade-offs

Refusing a whole reply for one false quotation loses good points too. That is accepted, because a reader may cite what they read. The check covers quotations of three words or more. It cannot tell whether a paraphrase is fair, so the passages stay in view.

The key is kept in a file of the reader's own account and is not encrypted. Any program running as that reader could read it. A Windows credential store would need native code. The Settings page can remove the key, and the reader can cancel it in the Claude Console.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Spoofing. Something else answers as Claude or Ollama. | Fixed addresses and no redirects. HTTPS for Claude. This computer only for Ollama. | ASK-01 in `answers.test.ts` |
| Tampering. A passage tells the model what to do. | Passages are data in one JSON value. The model has no tools. The reply is checked and shown as plain text. | ASK-01 in `answers.test.ts` |
| Repudiation. A reader cannot tell what was asked. | The audit log records each request and how it ended: failed, stopped, rejected or dropped. It never holds the text. | ASK-02 in `answers.test.ts` |
| Disclosure. The key or a passage reaches a log, a backup or the page. | The key is written once and never sent back. Errors carry no text. | ASK-02 in `answers.test.ts` and ASK-01 in `search.spec.ts` |
| Disclosure. Ollama passes a request on to another computer. | Models with a remote host are left out of the list and refused when a request is made | ASK-01 in `answers.test.ts` |
| Disclosure. An Anecdote leaves inside a reflection or a claim. | A mark on the reflection that outlives the Note, and a comparison with every Anecdote before a claim is sent | ASK-01 in `answers.test.ts` |
| Disclosure. A deleted passage or a withdrawn choice still produces an answer. | Passages and settings are checked just before sending and again after the reply | ASK-01 in `answers.test.ts` |
| Denial of service. A stuck button spends money. | One request at a time, a time limit, a length limit and **Stop** | ASK-01 in `answers.test.ts` and `search.spec.ts` |
| Elevation. A web page sends requests with the reader's key. | The [local session](0049-local-session.md) covers every address | LOCAL-01 in `request-boundary.test.ts` |

## Limits

- An Anecdote's words that were typed into an essay or another Note cannot be told apart from the rest of it.
- Whether Ollama marks every remote model this way was not checked against a running copy.
- Tests use stand-ins for both services. No real model has answered a question in this app yet.
- Nobody has measured how often an answer is useful.

## Revisit

Revisit the key's storage before a signed release. Revisit the number of passages once real questions have been judged. Four of the 14 questions still lack a passage, mostly when a line answers without sharing a word or a clear idea with the question.
