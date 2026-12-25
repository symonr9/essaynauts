# 0052. Keep a reader's words through imports and corrections

**Status** Proposed. In use since stage 1C, awaiting maintainer review. Implements [0005](0005-library-imports.md), [0018](0018-highlights.md), [0032](0032-notes-and-essays.md), [0040](0040-trash.md) and [0042](0042-personal-worlds.md). The stored records need their own approval before use with a real library.

## Context

A reader rates a book, saves a passage and highlights one sentence in it. Later they import a Goodreads export from before that rating, correct the passage and change the preferred edition. Each step could replace their words or point a highlight at the wrong ones.

## Decision

1. **The preview is the approval.** An import shows every change first. Any choice makes a new version of the preview, and an approval of an earlier one applies nothing.
2. **A question needs an answer.** If the reader and the file both changed a value, the row asks. An open question changes nothing and returns with the next import. A value the reader declined is not offered again until the file changes. A year or month that the file agrees with takes the file's exact day without a question, unless a file has already given that book a date. A Goodreads row asks before it adds a book that is nearly here: the title without its series or subtitle, or the author without a middle name or missing on one side. Two different subtitles or two parts of a series do not match. Joining keeps the reader's own spelling and fills in a missing author.
3. **Absence means nothing.** A blank cell or a missing row never erases a value or a book. An old or undated file asks before every change. So does the first file after an undated one.
4. **Rows are saved in groups of 50.** An interruption keeps the finished groups and continues from the next one. A book edited after the preview returns to the reader as a conflict.
5. **Highlights follow their words or ask.** Each highlight names the revision it was made on. When a correction makes its place unclear, it leaves search and citation until the reader confirms it.
6. **Discoveries are earned once.** A book has one planet. The first start and first finish are recorded separately from the current status and never repeat.
7. **Books can be hidden, not deleted.** Hiding keeps Notes, essays and discoveries, and a later import does not bring the book back. The rules for putting a book in Trash are still open. Item 13 joins two copies.
8. **Goodreads shelves become tags.** The reading shelves (`read`, `currently-reading`, `to-read`) set the status and are left out. Other shelves are added as the reader wrote them. A book gets tags from a file until it has 20, and a file brings its 200 most used shelves. The original publication year fills an empty **First published**. For a book that is already there, the preview names each tag and the year before anything is added. A tag or year that an applied import brought or matched, and the reader then removed, is not put back by a later one, whichever row of the file has it. A file that is older than the last one, or has no date, adds neither. So does a row with a question the reader left for later.
9. **Unsaved form text stays in the tab.** It survives moving between pages, warns before the tab closes and makes Quit wait. If the same field changed elsewhere, the form says so before replacing it.

10. **Ratings go in half steps.** A reader can give 3.5 of 5 stars by clicking, dragging or using the arrow keys. The value is stored as the number itself, so whole ratings from before and from Goodreads stay as they are.
11. **Adding a book takes everything at once.** The form covers the rating, status, dates, times read, reflection, tags, edition and cover. Only the title is required.
12. **A reading date is as exact as the reader's memory.** A start or finish is a year, a year and month, or a day, stored as `2026`, `2026-02` or `2026-02-18`. Older dates need no change. The form has three small fields, and only the year is needed. A choice of precision was the alternative, but it adds a step before every date. The browser's own calendar needs a full day, and its month field is missing from Firefox and Safari. **Today** fills in the usual exact date. A prompt for a period counts a work when any day its date can mean falls in it. Later that day the maintainer asked for the same choice for when an Anecdote happened. LIB-28 covers this.
13. **Two entries for one work can be merged.** The reader opens the entry to keep, picks the other and sees what will move before anything does. The kept entry's own values win and its blanks are filled in. Both reflections stay, one after the other. Start and finish dates move as a pair, or join when both entries are finished and each has the half the other lacks. A date that might belong to another reading stays out, and so does a description that would get the wrong credit. The question names both. Notes, citations, essays, tags and editions follow, and no Note's words, revision or date changes. Each work has one world, so the other planet goes, its residents move, and a milestone, artifact or celestial event that both have is kept once. An event between the two goes with the second world. The question counts what goes, including Flora nobody has seen yet. A merge cannot be undone. An undo would need a copy of everything that moved, and [a backup](0060-backup-and-restore.md) already covers that. LIB-32 covers this.
14. **Changes to several items at once are small and complete.** A request covers up to 100 items of one reader, and one that cannot be changed stops them all. Selecting works on one page at a time, so the reader sees everything that will change. Library has tags only. Hiding or merging in bulk was left out until someone needs it. LIB-31 covers this.

## Threats and checks

Scope covers the CSV file, the preview, the new records and the unsaved form report. Sessions and requests are covered in [0049](0049-local-session.md) and essay text in [0051](0051-essay-content.md). Scores use DREAD out of 50 and describe the risk before the control.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| L1 | Spoofing. Another website sends a file or an approval. | 20 | Host, origin, cookie and key checks from 0049 | LOCAL-01 |
| L2 | Tampering. An approval covers an older preview or a book edited since. | 32 | Preview version and the book revision the reader saw | I-03 and the 1C review cases in `imports.test.ts` |
| L3 | Tampering. A request links a row, Note or tag to a record it does not own. | 24 | Only listed matches are accepted and every record is checked for its owner | I-02, LIB-03 |
| L4 | Tampering. A Quote corrected in another tab is cited with the wrong words. | 26 | The request carries the words the reader saw | The 1C review cases in `library.test.ts` |
| L5 | Repudiation. Nobody can tell what an import did. | 12 | Recorded outcomes and counts, without titles or text | IMP-01 |
| L6 | Disclosure. The file's contents outlast the import. | 27 | Rows cleared at the end or after seven days, overwritten pages and a truncated log | IMP-01 |
| L7 | Disclosure. An error or address repeats private text. | 20 | Errors name a line or column. Filters stay out of page addresses. | I-01 |
| L8 | Denial of service. A crafted file stops the application. | 24 | Limits on size, rows, shelves and repeated titles. Rows are saved in small groups. | I-01, SCALE in `imports.test.ts` |
| L10 | Tampering. A file fills the tag list or puts back tags the reader removed. | 14 | Imports stop at 20 tags for a book, 200 shelves for a file and 60 characters for a tag. The preview names every addition, and each row is compared with everything earlier files brought to that book | IMP-01 in `imports.test.ts` |
| L11 | Tampering. A merge loses a Note or a citation, or leaves something pointing at the entry that is gone. | 28 | One transaction moves every reference. A merge is refused while an import waits, or if either entry changed since the reader looked | LIB-32 |
| L12 | Tampering or disclosure. A request names another reader's item among the reader's own. | 24 | Every item is checked for its owner before the first change, and the answer does not say which one failed | LIB-31, LIB-32 |
| L13 | Repudiation. Nobody can tell what became of an entry. | 10 | An audit row records the merge, without titles or text | LIB-32 |
| L9 | Elevation. A cell or Link runs code. | 30 | Text is never treated as HTML, only web addresses open and the content policy applies | LIB-05 |

## Limits

- Goodreads reviews are not imported. The import page says so.
- Correcting a wrongly imported finish does not take back its discoveries.
- The file's rows stay in the library for up to seven days while an import waits. They are removed when it ends.
- Values used or turned down in an import are kept with the book, so the next file can be compared with them.
- More than 20 rows for one book, or more than 200 shelves in one file, are refused.
- A form keeps its text only in the open tab. Reloading or closing it loses the text after a warning.

## Alternatives

Applying safe rows without a preview is faster but hides what changed. Merging highlights by similarity could quote the wrong words. Saving every keystroke of a form would create revisions nobody asked for.

Revisit when another source, such as a catalog or a second import format, needs the same review.
