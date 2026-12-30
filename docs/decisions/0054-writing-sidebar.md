# 0054. Look up words and Quotes without leaving the essay

**Status** Proposed. In use since stage 1E, awaiting maintainer review. Covers the tasks in [stage 1E](../phase-1/web-app.md#1e-sidebar). The word source needs its own approval before release.

## Context

A writer wants a softer word for "anger", the half of a Quote that matters and a warning about the word they used three times in one paragraph. None of this may send their draft anywhere, change it unasked or interrupt their typing.

## Decision

1. **Words come from WordNet 3.1.** A build step turns the pinned `wordnet-db` package into one sorted file of about 17 MB that ships with the application. The WordNet terms allow redistribution and travel beside the file and in the installer notices.
2. **The file is searched, not loaded.** A lookup makes short reads from the sorted file and keeps nothing in memory. It tries the exact word first, then its simpler forms, such as "gate" for "gates".
3. **Nothing changes until the writer chooses.** A lookup shows meanings and choices beside the essay. Choosing a word replaces the one looked up only if it is still there. Undo brings the old word back.
4. **Repetition is a question, not an error.** The check runs when asked and stays in the page. It finds doubled words and words that return soon in one paragraph. Common small words are ignored.
5. **Quotes are narrowed by explicit links.** The writer can search all Quotes, or only those from the essay's books or linked to the essay. Matching stays exact. A third scope, subjects, [was removed](0082-no-subjects.md).
6. **Part of a Quote stays exact.** A whole or partial Quote can be inserted by button, keyboard or drag. All of them cite the same saved range, checked again on the server. Nothing the writer had selected is replaced.
7. **A citation says when its Quote changed.** The essay keeps the words it cited. The sidebar shows when the saved Quote no longer matches or is gone.

**Revised on 2026-12-21.** The tabs are **Properties**, **Sources**, **Dictionary** and **Challenge**, each with an icon and a word, in one row that scrolls sideways when it does not fit. Properties was **This essay** and Dictionary was **Words**. Properties opens first. It starts with the essay type and **Mark complete**, then the Fauna and Flora, the books and the linked writing.

**Revised on 2026-12-22.** The maintainer asked for search in the sidebar. **Find a source** now searches the whole library by words and meaning, in the same groups as the [search page](0065-library-search.md#decision), and leaves out the essay being written. This changes item 5: matching stays exact only when **Look in** names Quotes. A Quote found by the thoughts on it can be inserted. A Thought or another essay opens and is not inserted, because a citation needs a Quote behind it. One box with a wider first choice was kept over a fifth tab, which the narrow row has no room for. Summaries stay on the search page.

**Revised on 2026-12-28.** The maintainer asked for sources that appear while writing, with a choice to see them only when asked. The choice is the setting `autoSources`, stored with the other settings and on at first. It has an effect only when the [search model](0065-library-search.md) is there, so downloading the model is the one step a writer takes. Turning it off lasts, even if the model is removed and downloaded again.

While the Sources tab is open, a pause of 1.5 seconds in a paragraph of eight words or more starts one search. No service receives the paragraph. It compares meaning only, because a whole paragraph shares single words with much that is unrelated. A result has to be close, at 0.55, where a search the writer asks for starts at 0.46. In the recorded test library, the median passage scored 0.41 against an ordinary other passage and 0.60 against its closest. These are saved passages and not paragraphs from real essays, so the limit may need to change. Anecdotes and reflections on them stay out, because nobody asked for them. Quotes the essay already cites stay out too.

Results never move under the pointer or keyboard focus, and screen readers are not told about them. There is one exception. After a window over the essay changes something that was saved, the list updates as soon as it can, because an old card could offer words that are gone. A failure is quiet and the next pause tries again. After three in a row, a line below the list says so.

The maintainer then found the tab cluttered. It has one row for search, with **Look in** as a menu behind an icon, and one row for the paragraph, with a switch that keeps its place. Only one list shows: what fits the paragraph, a search or a chosen place. Every saved Quote was listed below the results before, so the same card could show twice, and results that arrived pushed it down. Cards have one row of icons with tooltips. A touch screen shows no tooltips, which is the cost. Results also appear when the tab opens, and the list drops a Quote as soon as the essay cites it.

## Threats and checks

Scope covers the word lookup, the Quote scopes and dragging. Sessions and requests are covered in [0049](0049-local-session.md) and citations in [0051](0051-essay-content.md). Scores use DREAD out of 50 and describe the risk before the control.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| S1 | Disclosure. A looked-up word or draft text leaves the device or enters a log. | 26 | The lookup reads a local file. The word travels in the request body and is never recorded. | Every browser test refuses outside requests from the page. No check watches the server itself yet. |
| S2 | Disclosure. A scope names another reader's essay or Note. | 22 | Scopes join through records the reader owns | E01 and LIB-04 in `library.test.ts` |
| S3 | Tampering. Something dropped from another page poses as a cited Quote. | 20 | The dragged Quote is kept in the page and must match the dropped words. The server compares them with the saved range. | SIDE-01 in `sidebar.spec.ts` |
| S4 | Tampering. A replacement lands on the wrong words. | 24 | The words at that place are compared first, and must not have become part of a longer word | SIDE-02 in `sidebar.spec.ts` |
| S5 | Denial of service. A lookup or check stalls typing. | 14 | Short reads, limited senses and a check that runs only when asked. Sources look after a pause of 1.5 seconds, one request at a time, while their tab is open. Each look first reads what changed since the last one, in short turns. Typing with this on in a large library has not been measured. | S-04 in `sidebar.spec.ts`, SIDE-09 in `sources.spec.ts` |

## Limits

- WordNet is English only and has no notes on tone. It sometimes offers choices that do not fit the sentence.
- Replacements keep the dictionary form. "Gates" looked up as "gate" offers "entrance", and the writer fixes the ending.
- Searching by meaning needs the [search model](0065-library-search.md). Without it, words are compared and the sidebar says so.

## Alternatives

The Moby Thesaurus is in the public domain and larger, but mixes unrelated meanings in one list. Loading the words into SQLite would mix reference data with the reader's library. An online dictionary would send private words away.

Revisit if readers write in other languages or find the choices unhelpful.
