# 0055. Offer one prompt at a time and keep challenges in the reader's hands

**Status** Proposed. In use since stage 1F, awaiting maintainer review. Covers the tasks in [stage 1F](../phase-1/web-app.md#1f-prompts-and-challenges) and builds on [0043](0043-writing-invitations.md) and [0027](0027-challenge-my-thinking.md).

## Context

A reader with four books and one saved Quote wants somewhere to begin. Another has written "Breaking a promise always shows disloyalty" and wants to know whether they still believe it. Both work offline, with no model.

## Decision

### Prompts

1. **The catalog is 48 short prompts written by hand.** Each names the kind of thinking it asks for, such as noticing or defending, its form and what it needs. A prompt about two books never appears for one.
2. **The next prompt differs from the last few.** New prompts come first. Among those, the kind of thinking asked for least recently wins. When every prompt has been seen, the reader can go through them again, choose other books or start with a blank page.
3. **The reader chooses the scope.** It can be anything they have begun, chosen books or a reading period. A book belongs to a period by its finish date, or its start date if it has no finish date. Both ends count. Books without dates are left out, and the page says how many.
4. **A prompt never claims to know a book.** It may show one saved Quote of up to 1,200 characters from the selection, exactly as saved. The page says how many books and Quotes it had to work with.
5. **Starting makes an empty draft.** The prompt sits beside the essay and is never part of it. Its words stay if its Quote is deleted.

### Challenges

1. **The reader starts every challenge.** They can begin from selected essay text, a highlight, a Note, a subject or an empty form. Selected text becomes the claim. A Quote or highlight becomes the first evidence.
2. **Questions ask about reasoning.** They come from a list of 12, and the reader can ask for another or leave the question out. None assumes the claim is wrong.
3. **The search starts narrow.** It shows Quotes linked to the record first. Looking through all Quotes is the reader's choice.
4. **The conclusion is the reader's.** They can keep, qualify, change or leave open the claim. The result is a dated reflection, as in [0053](0053-linked-writing.md). The essay never changes.

## Threats and checks

Scope covers choosing and saving prompts, the prompt kept with an essay and the Quotes offered to a challenge. Sessions and requests are covered in [0049](0049-local-session.md). Scores use DREAD out of 50 and describe the risk before the control.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| P1 | Disclosure. A prompt shows words from outside the selection or from another reader. | 24 | Every read joins through the owner and the selection | PRM-01 in `prompts.test.ts` |
| P2 | Disclosure. A prompt still shows a Quote that was moved to Trash or deleted. | 20 | The Quote is read again each time, never copied | PRM-02 in `prompts.test.ts` |
| P3 | Tampering. A challenge changes the draft. | 22 | A reflection is a separate record with no way to write to an essay | CHAL-01 in `prompts.spec.ts` |
| P4 | Repudiation. A reader cannot tell what a past judgment rested on. | 18 | The claim, question, date and exact words are kept together | CHAL-01 in `prompts.spec.ts` and WIKI-03 in `connections.test.ts` |
| P5 | Denial of service. A large library makes each prompt slow. | 10 | At most 12 Quotes and a bounded number of books are read for one prompt | None yet. 1H measures the populated library. |

## Limits

- One sitting can still bring two prompts that feel alike. The [editorial review](../phase-1/variety.md) needs human readers.
- The prompts and questions are in English.
- The application does not know whether a passage supports or weakens a claim, and never guesses.

## Alternatives

A plain shuffle repeated the same kind of thinking. Showing a list of prompts turned choosing one into the task. Searching every Quote at once would widen the material without asking.

Revisit if readers skip most prompts or rarely look beyond the linked Quotes.
