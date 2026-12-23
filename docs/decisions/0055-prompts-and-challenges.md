# 0055. Offer one prompt at a time and keep challenges in the reader's hands

**Status** Proposed. In use since stage 1F, awaiting maintainer review. Covers the tasks in [stage 1F](../phase-1/web-app.md#1f-prompts-and-challenges) and builds on [0043](0043-writing-invitations.md) and [0027](0027-challenge-my-thinking.md).

## Context

A reader with four books and one saved Quote wants somewhere to begin. Another has written "Breaking a promise always shows disloyalty" and wants to know whether they still believe it. Both work offline, with no model.

## Decision

### Prompts

1. **The catalog is 48 short prompts written by hand.** Each names the kind of thinking it asks for, such as noticing or defending, its form and what it needs. A prompt about two books never appears for one.
2. **The next prompt differs from the last few.** New prompts come first. Among those, the kind of thinking asked for least recently wins. When every prompt has been seen, earlier ones come back. Prompts the reader set aside do not.
3. **A prompt is there when the page opens.** The app picks a book the reader has begun, then a prompt about it, and shows the book's cover, planet and details beside it. **New prompt** and **Random book** change one or the other, and **Change book** keeps the question when it suits the new book. **Custom** holds the choice of books, a reading period or no book. A book belongs to a period by its finish date, or its start date if it has no finish date. Both ends count. Books without dates are left out, and the page says how many.
4. **A prompt never claims to know a book.** It may show one saved Quote of up to 1,200 characters from the selection, exactly as saved. If the Quote is later made longer, the prompt shows its beginning and an ellipsis.
5. **Starting makes an empty draft.** The prompt sits beside the essay and is never part of it. Its words stay if its Quote is deleted, and the writing export includes them. Saved prompts are not exported.
6. **Hiding a book hides it from prompts.** Its Quotes stay in Notes, so a prompt already saved about one still shows it.

### Challenges

1. **One press shows a question.** The reader can press **Challenge my thinking** from an essay, a highlight, a Note or a subject. The app shows some of their own words and asks about them. There is nothing to fill in first. In an essay it uses the selected text, or else the sentence most likely to hold a claim. It never picks a heading, code, a quoted passage or a source by itself. Words the reader selects are labeled **You selected**, because they may be somebody else's.
2. **Questions ask about reasoning.** Some answer a word in the sentence. After "always" the app asks whether it is true in every circumstance. Others come from a general list. The reader can ask for another question or another passage. None assumes the claim is wrong, and one asks for the best reason to keep it.
3. **Writing it down is a second step.** **Write down what you think** opens the reflection with the words and the question already in it. A Quote or highlight becomes the first evidence.
4. **The search starts narrow.** It shows Quotes linked to the record first. Looking through all Quotes is the reader's choice.
5. **The conclusion is the reader's.** They can keep, qualify, change or leave open the claim. The result is a dated reflection, as in [0053](0053-linked-writing.md). The essay never changes.

## Threats and checks

Scope covers choosing and saving prompts, the prompt kept with an essay and the Quotes offered to a challenge. Sessions and requests are covered in [0049](0049-local-session.md). Scores use DREAD out of 50 and describe the risk before the control.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| P1 | Disclosure. A prompt shows words from outside the selection or from another reader. | 24 | Every read checks the owner, and offers stay in the selection | PRM-01 in `prompts.test.ts`, with another reader's prompts, choices and records |
| P2 | Disclosure. A prompt still shows a Quote that was moved to Trash or deleted. | 20 | The Quote is read again each time. The page forgets it when the reader leaves. | PRM-02 in `prompts.test.ts` and `prompts.spec.ts` |
| P3 | Tampering. A challenge changes the draft. | 22 | A reflection is a separate record with no way to write to an essay | CHAL-01 in `prompts.spec.ts` |
| P4 | Repudiation. A reader cannot tell what a past judgment rested on. | 18 | The claim, question, date and exact words are kept together | CHAL-01 in `prompts.spec.ts` and WIKI-03 in `connections.test.ts` |
| P5 | Denial of service. A large library makes each prompt slow or holds up a save. | 10 | Quotes are counted and drawn without reading their words, then at most 12 are read. Only the last step writes. | [1H](../phase-1/stage-1h.md#large-library) measures this with 2,000 Quotes. |

**Revised on 2026-12-21.** Prompts and saved prompts are tabs of the essays page. See [0063](0063-fewer-pages.md). Before this, the reader chose a scope before seeing a prompt, and a challenge opened the reflection form first. Exercises that ask the reader to invent something no longer carry a label.

## Limits

- Matching a word such as "always" does not mean the app understands the sentence. It reads English only and can ask about a word used in another sense.

- One sitting can still bring two prompts that feel alike. The [editorial review](../phase-1/variety.md) needs human readers.
- The prompts and questions are in English.
- The application does not know whether a passage supports or weakens a claim, and never guesses.

## Alternatives

A plain shuffle repeated the same kind of thinking. Showing a list of prompts turned choosing one into the task. Searching every Quote at once would widen the material without asking.

Revisit if readers skip most prompts or rarely look beyond the linked Quotes.
