# 0066. Answer from the reader's own passages

**Status** Proposed, in use on `feat/visual-updates`. On 2026-12-21 the maintainer asked for RAG over notes and questions and chose to offer Claude and Ollama. On 2026-12-22 the maintainer asked for the writing to be optional and for Ollama Cloud beside Claude. Codex would be welcome too and is [not built](#codex). Carries out [0025](0025-rag.md) and revises the "local only" rule of [0034](0034-local-desktop.md) for readers who turn this on.

## Context

"What do my books say about second chances?" needs several passages read together. Search finds them. A model can compare them, and it can also invent a quotation or repeat what it knows about a famous book.

## Decision

1. **Off until the reader chooses.** Claude and Ollama Cloud use the reader's own API key. Ollama runs a model on the same computer, and models it would pass on to its own servers are left out there, so a reader who picks this computer stays on it. Search [groups passages](0065-library-search.md#decision) with no writing model, and every other feature works without one.
2. **Retrieval first, then one request.** [Library search](0065-library-search.md) picks at most 10 passages and 9,000 characters, with at most 4 from one book and 3 from one essay or Note. A book named in the question comes first and may fill seven places. A Quote and the thoughts on it share one place. Retrieval for an answer accepts weaker matches than a search does, but only when an ordinary search finds something. Nothing is sent when nothing is found. A claim is never weighed against the Note it came from. The model has no tools and never sees the library.
3. **Every point must rest on a passage.** The reply is JSON in a [fixed shape](../ai/contracts.md). Each point names the passages it used by temporary names such as `source_1`. The app refuses a reply with an unknown name, an extra field or a quotation that is not in those passages. The sentence about what is missing is held to the same rule. The reader sees each passage beside the answer. Ollama's cloud models [cannot be held to a schema](https://docs.ollama.com/capabilities/structured-outputs), so they get the shape in words. Their reply may sit in one code fence. Any other text around it is refused.
4. **Three places use it.** **Summarize** on the search page, which adds one to three points above the passages and reads only where the reader was looking. The passages show at once and stay when a summary fails or is stopped. **Question from my Notes** in Challenge my thinking, which weighs a claim against a saved passage. **Research this world** in Change this world, which sends the medium, title and creator, with the year for anything but a book, and keeps names of places, objects and themes for the planet.
5. **Anecdotes stay out** until the reader allows them in Settings. A reflection that began from one or rests on one stays out too, even after the Note is deleted. A claim that repeats four words or more of an Anecdote in a row, or a whole sentence of one, is refused.
6. **Nothing is kept.** Answers last until the page closes. Only the names from book research are saved, and changing the title or author removes them.
7. **Settings and the keys live beside the library.** A backup never holds a key, and restoring a library never turns answers on.
8. **A summary shows its steps.** Since 2026-12-28 the page says when passages are found, when the model is reading them and when its quotations are being checked, and marks the passages in use. The maintainer asked to see RAG at work. Each step is sent when it happens and never on a timer. A step names passages by id and holds none of the model's words, because those are shown only after the check. The reply is lines of JSON, with the answer or its error last. A reply without that last line counts as unanswered.
9. **Points and passages show each other.** Pointing at a point, focusing it or tapping it outlines the passages it rests on, and a numbered passage outlines the points that use it. The numbers stay as links for anyone who does not use a pointer.

When Claude declines a request, Anthropic's service may try another Claude model once. The answer names the model that wrote it.

## Evidence

ASK-03 asks 14 questions of an [invented library](0065-library-search.md#evidence) and compares what is sent with the words an answer needs. Before these rules, 4 questions had all of their evidence. Now 10 do, 4 of the 7 used to choose the rules and 6 of the 7 set aside. The set-aside results were seen while the rules were being chosen, so they are not a blind test. Sending 14 passages would add about a third more text and complete one more question.

This measures what a model is given, not what it answers. It was measured with **Everything** and **Words and meaning** chosen.

## Trade-offs

Refusing a whole reply for one false quotation loses good points too. That is accepted, because a reader may cite what they read. The check covers quotations of three words or more. It cannot tell whether a paraphrase is fair, so the passages stay in view.

The key is kept in a file of the reader's own account and is not encrypted. Any program running as that reader could read it. A Windows credential store would need native code. The Settings page can remove the key, and the reader can cancel it in the Claude Console.

## Codex

Three ways were read about on 2026-12-22 and none is built.

- **The reader's ChatGPT plan.** OpenAI [describes this](https://developers.openai.com/siwc/token-sharing-open-source) for open-source and locally hosted apps. A paid or hosted app has to ask OpenAI first. Essaynauts may become one, so this waits for that answer.
- **Running the Codex program.** Its [documentation](https://learn.chatgpt.com/docs/non-interactive-mode) names no way to turn its command tools off. A passage that holds an order would then reach a program that can act on it, which breaks the rule that the model has no tools.
- **An OpenAI API key.** This would work like Claude and Ollama Cloud do now. It is not Codex and does not use a ChatGPT plan.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Spoofing. Something else answers as Claude or Ollama. | Fixed addresses and no redirects. HTTPS for Claude and Ollama Cloud. This computer only for Ollama. | ASK-01 in `answers.test.ts` |
| Tampering. A passage tells the model what to do. | Passages are data in one JSON value. The model has no tools. The reply is checked and shown as plain text. | ASK-01 in `answers.test.ts` |
| Repudiation. A reader cannot tell what was asked. | The audit log records each request and how it ended: failed, stopped, rejected or dropped. It never holds the text. | ASK-02 in `answers.test.ts` |
| Tampering. A reply is cut off and passes for a whole one. | Only the last line holds an answer, and a reply without it is an error | LOCAL-01 in `api-client.test.ts` |
| Repudiation. The status is sent before the outcome is known, so the log says a failed request went well. | The log line is written at the end, with the status and code it ended with | ASK-04 in `answers.test.ts` |
| Disclosure. Words the model made up appear before they are checked. | Steps have a fixed shape with no field for text | ASK-04 in `answers.test.ts` |
| Disclosure. The key or a passage reaches a log, a backup or the page. | The key is written once and never sent back. Errors carry no text. | ASK-02 in `answers.test.ts` and ASK-01 in `search.spec.ts` |
| Disclosure. One provider receives the key of another. | Each key is stored under its own name and sent only to its own address | ASK-01 and ASK-02 in `answers.test.ts` |
| Disclosure. Ollama passes a request on to another computer. | Models with a remote host are left out of the list and refused when a request is made | ASK-01 in `answers.test.ts` |
| Disclosure. An Anecdote leaves inside a reflection or a claim. | A mark on the reflection that outlives the Note, and a comparison with every Anecdote before a claim is sent | ASK-01 in `answers.test.ts` |
| Disclosure. A deleted passage or a withdrawn choice still produces an answer. | Passages and settings are checked just before sending and again after the reply | ASK-01 in `answers.test.ts` |
| Denial of service. A stuck button spends money. | One request at a time, a length limit, **Stop**, and a time limit that includes any wait the provider asks for | ASK-01 in `answers.test.ts` and `search.spec.ts` |
| Elevation. A web page sends requests with the reader's key. | The [local session](0049-local-session.md) covers every address | LOCAL-01 in `request-boundary.test.ts` |

## Limits

- Quitting or restoring a library during a request leaves only `sent` in the audit log.
- An Anecdote's words that were typed into an essay or another Note cannot be told apart from the rest of it.
- Whether Ollama marks every remote model this way was not checked against a running copy.
- Ollama does not document what its cloud replies when an account reaches its limit, or that a wrong key fails the balance request used to check one. Both follow common practice and were not tried with a real key.
- Tests use stand-ins for every service. No real model has answered a question in this app yet.
- Nobody has measured how often an answer is useful.

## Revisit

Revisit the keys' storage before a signed release. Revisit Codex when OpenAI's terms for a paid app are known. Revisit the number of passages once real questions have been judged. Four of the 14 questions still lack a passage, mostly when a line answers without sharing a word or a clear idea with the question.
