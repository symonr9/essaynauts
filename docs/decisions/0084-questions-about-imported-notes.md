# 0084. Ask about what imported notes leave open

**Status** Accepted as a direction on 2026-12-29. The maintainer asked for questions about ambiguous notes, one at a time, each about many notes, with answers kept when the reader leaves. The maintainer also decided that slanted text is a Quote, that small nested bullets stay together and that dated, numbered thoughts keep their day. Details proposed. Adds to [0071](0071-paste-and-sort-notes.md), [0073](0073-many-sources.md) and [0083](0083-imports-that-go-on.md).

## Context

Real notes follow habits that no format explains. A slanted line is a Quote for one reader and stress for another. A heading can name a book, a chapter or a subject. The review marked such lines one by one, so a reader with 200 notes had to correct the same guess many times.

## Decision

1. **The app reads the usual habits itself.** It recognizes slanted passages, credits, places in the Bible, article links, podcast names, smaller bullets, and numbered thoughts with a day. This works without a model.
2. **It asks about the rest, at most five questions for each paste or source.** The ones about the most notes come first. Each shows the best guess and the notes it covers, and the reader can take some of them out.
3. **The questions and their words are fixed.** A model can only flag a line as unclear. It cannot write a question, a choice or anything else the reader sees there.
4. **Answers and the place are saved** with the review or the draft. **Use best guesses** skips to the end.
5. **An answer about how the reader writes counts for the rest of a long import.** It is forgotten when that import ends.
6. **Nothing a guess touches gets lost.** Every line stays in the review, and a guess that was not answered keeps its hint.

## Alternatives

- Letting the model write questions would cover more cases. Pasted text could then put words into the app’s mouth, and each question would need its own handling.
- Asking in the review, beside each note, keeps the context. It repeats one question for every note.
- Settings alone would avoid questions. They fit a reader whose notes all look the same, and few readers would find them first.

## Trade-offs

A paste with nothing unclear shows no questions. One with several sources often asks at least one, which adds a step before the list.

The rules follow English and the marks of Western texts. A name in small letters or in a script without capitals is not read as a speaker.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Tampering. Pasted text or a model’s reply words a question or a choice. | Questions have a fixed type and answers from a closed list. Text from the notes appears only as the quoted notes and names | NF-22 |
| Tampering. A rule drops or changes words. | Generated lists and named cases compare every line with what became of it | NF-24 |
| Tampering. A day in the notes gives a note a false date. | Days to come are refused when notes are read and when they are saved | NF-19, NF-24 |
| Disclosure. Numbered private thoughts are sent to name their source. | The app knows them by their numbers and days and gathers them into one source and leaves them out of that request. With AI on, no model sorts them either | NF-19 |
| Denial of service. A long line makes a rule run without end. | Rules for headings and days read short lines only | NF-17, NF-19 |
| Tampering. An unsafe link is saved with an article. | The address goes through the same check as one typed by hand | NF-20 |

## Limits

- No real model has flagged notes yet. The checks use made-up replies.
- Only Chromium was tried.

## Revisit

Revisit the limit of five and the best guesses once readers have imported real notes, and the rules for names when notes in other languages come up.
