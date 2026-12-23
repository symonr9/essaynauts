# Does a 500-word essay automatically earn Fauna?

No. The essay begins with an empty place, and the creature takes shape at unlock from the essay and its books. At the default minimum of 500 words the writer can choose **Unlock Fauna** and keep writing a draft. **Mark complete** also unlocks the creature if needed. Doing both yields one journal entry. The mini-essay target is separate. With a minimum of 300, a 350-word draft qualifies.

The lowest effective threshold is 100 words, including when set to zero. Quotations, headings, code and table cells count in both views. [Pasting](../decisions/0045-tiptap.md) the same words earns the same count as typing them. A paste alone cannot verify a quotation. A completed essay stays complete when edited. The writer can return it to Draft. Archiving keeps the essay and its creature. At [permanent deletion](../decisions/0040-trash.md), choose whether to keep the creature without its essay link.

Early unlock is required. The earlier plan to show an outline from the start was dropped in [Decision 0064](../decisions/0064-world-tuning.md).

## Evidence and status

[0035](../decisions/0035-essay-completion.md) sets eligibility. [0042](../decisions/0042-personal-worlds.md) revises the former completion-only rule. [ED-07](../test-suites/01-private-writing.md) passes on synthetic essays, including repeated unlocks and the 100-word floor. [BW-14](../test-suites/05-book-worlds.md) passes in `tests/browser/worlds.spec.ts`. Recheck if thresholds or discovery timing change.
