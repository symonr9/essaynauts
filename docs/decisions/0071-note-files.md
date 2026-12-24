# 0071. Import notes from files

**Status** Accepted for stage 1, proposed for the rest. On 2026-12-23 the maintainer said they have many notes in iPhone Notes and Google Docs and want to bring them in easily. They asked for frontmatter and headings that map to books and other fields. They turned down an approach that needs Tailscale. The same day they approved pictures of both pages, asked that imported notes be skipped and asked for stage 1. Stage 1 is built. On 2026-12-24 they said that blank lines separate their passages, that `#` marks a category, and that they want an optional clean-up for scanned text. That is built too. Word files, ZIPs and essays are not.

## Context

Essaynauts imports lists of works from CSV files. It cannot import Notes. Copying hundreds of notes by hand is the alternative today.

The notes sit in apps that share no format, and most were written before the reader knew about Essaynauts. A file may name its book in frontmatter, in a heading or nowhere. Matching a note to the wrong book is worse than asking, because the mistake is hard to notice later. That is the constraint that matters most here.

## Decision

1. **Import files.** Read Markdown, plain text, Word files and ZIPs on the reader’s computer. Connect to no outside account.
2. **Fields and headings fill in details.** The [field list](../note-import/README.md#fields) and [heading rules](../note-import/README.md#headings) are the contract. Files without them still import.
3. **Read fields loosely, as plain text.** Accept them without `---`, since iPhone Notes can change it. Guess no types.
4. **Headings separate Notes, and `>` marks a Quote.** The maintainer asked for both. The reader can turn either off on the review page.
5. **Ask when unsure.** Attach a Note only on an exact match. Offer near matches as choices.
6. **Preview everything.** Nothing is added until the reader approves, as in [Decision 0005](0005-library-imports.md). The maintainer asked for a [review page](../note-import/review-page.md) with bulk changes, and for [instructions](../note-import/instructions.md) for each way to import. They also asked for an [import folder](../note-import/review-page.md#import-folder) that the app can open.
7. **Only add.** An import never edits or removes a Note or changes a work. Repeating it skips what came before.
8. **Guess the shape of a file, and show the guess.** The maintainer first had [passages](../note-import/README.md#passages) as settings to turn on. After seeing one of their notes read, they asked for the app to decide by itself and keep the settings as controls. Fixed rules tell copied passages from everything else, and the reader sees the result before anything is added. What the text cannot tell, such as who is speaking, is a [question with an answer already in it](../note-import/README.md#worth-a-look). They chose to keep long Quotes whole unless the reader divides them.
9. **Mend scanned text only on request.** [Clean-up](../note-import/README.md#clean-up) uses fixed rules and the word list on the device, and shows each repair first. A model could mend more, but it can change an author’s words without anyone noticing.

## Alternatives

| Option | Why not |
| --- | --- |
| A phone app or a page on the home network | It helps with new notes and leaves the existing ones where they are. [Decision 0023](0023-capture.md) still covers capture. |
| Tailscale | The maintainer does not want it |
| Connect to a Google account | It needs Google’s approval process and stored access to a reader’s Drive. Files give the same text. Revisit for a hosted edition. |
| Read the iPhone Notes database | Apple does not document it, and it is out of reach on Windows |
| A full YAML library | It adds a dependency and turns values such as `no` or `012` into other types. It also rejects fields without `---`. |
| Require one strict format | Existing notes would need editing first |
| Let a model sort the notes | Fixed rules can be explained and repeated, and work with models off |

## Consequences

The reader has to export notes first, and again for new ones. Pictures stay behind in the first version. Loose reading can mistake ordinary text such as “Page: 4” for a field, so the preview shows what was read. Our own field reader needs careful tests, because it accepts only part of YAML.

## Threat model

New boundary: files written by other apps, or by other people, reach the local server through the reader’s browser or the import folder. The server also starts File Explorer. The elements checked against all six STRIDE categories are the upload, the folder, the request to open it, the readers, the preview rows and the stored Notes. Scores are DREAD totals out of 50 before the control. Controls for ZIP and Word files (NF-T3, NF-T5, NF-T6 and the unpacking part of NF-T1) are planned. The others are built.

| ID | Type | Threat | Score | Control | Check |
| --- | --- | --- | ---: | --- | --- |
| NF-T1 | Denial of service | A small ZIP or Word file unpacks to a huge size, or nests deeply, and freezes the app | 33 | Count bytes while unpacking and trust no declared size. Limit files, Notes and nesting. Refuse a ZIP in a ZIP. | NF-11 |
| NF-T13 | Denial of service | A crafted text file makes the reader’s patterns slow, or holds millions of tiny Notes or works | 28 | Patterns that take time in step with the length, limits on lines, Notes and works checked while reading, and a limit on all Notes in the folder. Clean-up looks at 5 million characters and 2,000 different words at most | NF-01, NF-17 |
| NF-T2 | Tampering | A note lands on the wrong work without anyone noticing | 30 | Exact matches only, a mark on title-only matches, a preview and undo | NF-03, NF-05 |
| NF-T3 | Elevation of privilege | A name in a ZIP such as `../library.db` writes outside the app | 27 | Read entries in memory. Never use their names as paths. | NF-11 |
| NF-T4 | Tampering | A note carries markup or a script address | 25 | Store plain text or Markdown, accept only web addresses and keep the content security policy | NF-02, NF-10 |
| NF-T5 | Information disclosure | A Word file refers to a remote picture or template, and opening it tells someone | 24 | Follow no reference in a file and make no request | NF-10 |
| NF-T6 | Information disclosure | Comments or deleted text in a Word file appear in a Note | 22 | Leave them out | NF-10 |
| NF-T7 | Spoofing | A field tries to set an owner, an ID or another record | 20 | Accept only the listed fields. The server supplies the owner and IDs. | NF-02 |
| NF-T8 | Information disclosure | Logs repeat file names or text | 18 | Use the existing log function, which has no field for text | NF-06 |
| NF-T9 | Repudiation | Nobody can tell where many Notes came from | 14 | One audit row for each import with counts, and a link from each Note to its import | NF-06 |
| NF-T10 | Denial of service | One bulk change over thousands of Notes blocks saving in another tab | 20 | One bounded request, a limit on rows, and short write batches that also end after about 200 new works | NF-13 |
| NF-T11 | Elevation of privilege | A request makes the server open another folder or start a program | 30 | Take no path or name from the request. Start one fixed program with one fixed folder and no command shell. Pass it only the environment it needs, without the server’s secret. | NF-15 |
| NF-T12 | Information disclosure | A link in the folder leads to private files elsewhere | 22 | Open without following links, then check that the open file is an ordinary one inside the folder | NF-15 |
| NF-T14 | Information disclosure | Text and file names of a finished import stay in the library file | 16 | Clear the text and names when an import ends, and end one that is left open too long | NF-06 |

Accepted risks:

- A hard link inside the folder looks like any other file, so its text is read. Only someone who can already write to the reader’s Documents can make one.
- A backup made during a review holds the words under review, like the rest of the library.
- If the reader makes `Documents\Essaynauts` itself a link, the app follows it. Links inside the import folder are not followed.

The existing session and origin checks cover who can call the new routes. Word files can hold macros. The app never runs them.

## Verification

[NF-01 to NF-19](../test-suites/02-library-and-imports.md#note-files) cover this. The stage 1 cases run in `tests/unit/note-import-reader.test.ts`, `tests/unit/note-import.test.ts` and `tests/browser/note-import.spec.ts`. NF-08 to NF-12 are planned.

Two checks need a person. Try notes copied from the iCloud website, and press **Open folder** in the installed Windows app. Neither has been done. Before stage 3 ends, a real download from Google Drive. Keep those files out of the repository.

## Revisit

Revisit if readers mostly need new notes instead of old ones, if exports lose too much, or when a hosted edition could connect to an account directly.
