# 0053. Link writing without changing it

**Status** Proposed. In use since stage 1D, awaiting maintainer review. Implements [0032](0032-notes-and-essays.md) and [0040](0040-trash.md). The stored records and the export format need their own approval before use with real writing.

## Context

A reader links a Thought to a character study, makes the study the main essay on Trust and writes down what they believe about it today. Next month they rename the study, correct the Quote they relied on and change their mind. The links must still work and both judgments must still make sense.

## Decision

1. **A link has no direction.** One link joins two records and shows on both. Linking the same pair again changes nothing. Notes, essays and subjects can be linked. Books keep their own links.
2. **Links follow records, not titles.** Renaming changes nothing. Trash hides a link and restoring brings it back. Removing a record for good removes its links and nothing else.
3. **The main essay is one of a subject's links.** Choosing it adds the link. Unlinking it leaves the subject without a main essay.
4. **A reflection is saved only on purpose.** It keeps its date, the claim, the reader's conclusion and an exact copy of the Quotes it rests on. Keeping the claim, qualifying it, changing it and leaving it open are all allowed.
5. **A correction is not a new judgment.** Fixing the wording keeps the original date and shows when it was corrected. A change of mind is a new reflection beside the old one.
6. **Reflections outlive what they came from.** Deleting the subject or Quote keeps the reflection with its copied words. It says when the Quote has changed or is gone.
7. **The export is for reading.** It holds one Markdown file for each Note, essay, subject and reflection, the images, and `relationships.json` with the IDs that connect them. The Markdown says dates in words. `relationships.json` keeps the exact time each Note was recorded and the date it is about. The words follow the language and time zone of the computer that runs Essaynauts, which is the reader’s own in Phase 1. A hosted server would need them from the browser. Trash is left out, including links to it. Essaynauts cannot read the export back in.

**Revised on 2026-12-21.** Subjects and reflections are tabs of the Notes page. See [0063](0063-fewer-pages.md).

**Revised on 2026-12-29.** Subjects are gone, so links join Notes and essays, point 3 no longer applies and the export format is version 2. See [0079](0079-no-subjects.md).

## Threats and checks

Scope covers the new records and the export. Sessions and requests are covered in [0049](0049-local-session.md). Scores use DREAD out of 50 and describe the risk before the control.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| C1 | Tampering. A request links, reads or reflects on another reader's record. | 26 | Both ends and every Quote are checked for their owner | WIKI-02 refusals in `connections.test.ts` |
| C2 | Tampering. Evidence says something the Quote never said. | 24 | The server compares the words the reader saw with the saved Quote, then copies its own | WIKI-03 in `connections.test.ts` |
| C3 | Repudiation. Nobody can tell that a subject or reflection was deleted. | 10 | The deletion is recorded without its words or ID | "records a removal without its words" in `connections.test.ts` |
| C4 | Disclosure. A removed reflection stays in an export or the library file. | 27 | Its evidence goes with it, freed pages are overwritten and the log is truncated | WIKI-04 for exports. The same test searches the library file for the removed words. |
| C5 | Disclosure. The export holds private Anecdotes or material from Trash. | 25 | The page says Anecdotes are included. Trash and removed citations are filtered before any file is written. | WIKI-04 and the 1D review tests |
| C6 | Denial of service. An export uses all memory. | 18 | The ZIP stops at 200 MB with a message | Exercised with a small limit in `connections.test.ts` |
| C7 | Tampering. A title creates a file outside the export folder. | 22 | File names use only letters, numbers and dashes, plus part of the ID | Hostile titles in `connections.test.ts` |

## Limits

- An export is made in memory and read record by record, so a very large library takes noticeable time.
- Words copied into an essay or reflection stay there, and in the export, after their Quote is deleted. The deletion message says so.
- Reflections are listed by date. There is no search across them.

## Alternatives

Links typed inside the text, such as `[[Trust]]`, break when a title changes and alter the essay. Links with named directions ask the reader to classify each one. Treating every edit as a new judgment would fill the history with typing.

Revisit when the sidebar needs to rank linked writing, or when an export must be read back in.
