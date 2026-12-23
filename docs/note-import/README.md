# Import notes

A reader with years of notes in iPhone Notes, Google Docs or a folder of text files should be able to bring them in together, with each one attached to the right book. Nothing here is built. The maintainer asked for the plan on 2026-12-23, including frontmatter and headings that map to books and other fields. The details below are proposed.

[Decision 0071](../decisions/0071-note-files.md) gives the reasons and the threat model. [NF-01 to NF-12](../test-suites/02-library-and-imports.md#note-files) are the planned cases.

## An example

```markdown
---
book: Dune
author: Frank Herbert
tags: [power, ecology]
---

## Chapter 3

> Fear is the mind-killer.
page: 12
note: Compare with the ending.

Paul is tested before he knows what the test is for.

## Book: Emma

She is wrong about everyone, and happily so.
```

This file becomes three Notes:

| Note | Kind | Work | Other details |
| --- | --- | --- | --- |
| Fear is the mind-killer. | Quote | Dune | Chapter 3, page 12, a comment, two tags |
| Paul is tested before… | Thought | Dune | Chapter 3, two tags |
| She is wrong about everyone… | Thought | Emma | Two tags |

A file with no fields still imports as one Thought. The reader can choose its work in the preview.

## Fields

| Field | Also accepted | Sets |
| --- | --- | --- |
| `book`, `movie`, `show`, `game`, `article` | `source` for any medium | The work the Note comes from |
| `author` | `by`, `director`, `creator`, `developer`, `writer` | Helps find the work, and fills it in if the work is new |
| `isbn`, `year` | | Helps find the work |
| `also` | `related` | Other works the Note is about, up to 50 |
| `type` | `kind` | `thought`, `quote`, `anecdote`, `link` or `essay` |
| `tags` | `tag` | Tags, up to 50 |
| `chapter`, `page` | | The place in the work |
| `speaker` | `attribution` | Who said a Quote |
| `note` | `commentary` | The reader’s comment, kept apart from the source words |
| `url` | `link` | The address of a Link |
| `date` | `happened` | When an Anecdote happened, as `2026-12-23` |
| `title` | | The title of an essay. Other Notes have no title, so it becomes their first line unless the text already starts with it. |
| `essay type` | | `review`, `character`, `analysis`, `exploratory` or `personal` |

Field names ignore case, spaces, hyphens and underscores. An unknown field never stops an import. The preview lists it so the reader can match it to a field or leave it out.

A file cannot change a work’s rating, status or dates. Notes only attach to works.

### Writing the fields

- **Between two `---` lines**, as in Obsidian and similar apps.
- **Without the lines.** iPhone Notes can turn `---` into a dash, and its first line is the title. Fields can therefore begin on the first line, or directly after a title. They end at the first empty line. At least the first one must be a known field, or everything stays as text. A line of long dashes also counts as `---`.
- **Lists** can be `[power, ecology]` or one `- item` on each line. `tags` also accepts commas. Works do not, because titles contain commas.
- **Works** can be `Dune`, `Dune by Frank Herbert` or `[[Dune]]`. The whole value is tried as a title first, so *Stand by Me* stays whole.

Values are plain text. `page: 012` stays `012`, and `no` stays a word.

## Headings

Every heading starts a new Note, at any level. The maintainer asked for this on 2026-12-23. A file without headings or Quotes stays one Note. The reader can turn splitting off for one file or all of them.

```markdown
---
book: Dune
---

## Fear as a test

Paul is tested before he knows what the test is for.

## Water

> A line copied from the book.

Every custom in the desert comes back to water.
```

This makes a Thought that begins “Fear as a test”, a Quote, and a Thought that begins “Water”. All three belong to Dune.

Notes have no title, so the heading becomes the first line of the first Thought below it. If there are only Quotes below, it goes in the first Quote’s comment, because a Quote holds only source words. A heading with nothing below it makes no Note, and the preview lists it.

### Headings that set a field

A heading with a field name sets that field for what follows and does not appear in the Note: `## Book: Dune`, `### Page: 42`, `### Tags: power`. `Chapter 3` needs no colon.

For headings that hold only a name, the reader chooses once in the preview what each level means:

| Setting | `# Dune` and `## Arrakis` |
| --- | --- |
| **Start of a Note**, the default | Each begins its Note |
| **Level 1 is a work, level 2 is a chapter** | Dune is the work and Arrakis the chapter |

If most level 1 headings match titles in the library, the preview suggests that setting. It never turns it on by itself.

### Quotes

Each `>` block becomes a Quote, whether or not its work is known. The maintainer asked for this on 2026-12-23.

- The `>` marks are removed and the words stay exact.
- An empty line that also starts with `>` keeps two paragraphs in one Quote. An empty line without it ends the Quote.
- Fields on the lines directly below, such as `page: 12`, belong to that Quote.
- Other text around it becomes a Thought. The reader can turn Quotes off in the preview.

### Order of the rules

1. The closest value wins. A heading replaces the frontmatter, and a field under a quote replaces both.
2. Tags add up.
3. A new work clears the author, ISBN, year, chapter and page above it, so *Emma* in the example does not inherit Frank Herbert.
4. An `essay` file is never split. Its headings and `>` blocks stay in the essay.

## Finding the right work

| What the file says | What happens |
| --- | --- |
| An ISBN, or a title and author, that match one work | Attached |
| A title that matches one work, with no author given | Attached, and marked **Matched by title** |
| A title that matches several works | The reader chooses |
| A title that matches none | The reader chooses **Add to library**, another work or no work |
| A work the reader hid | The Note attaches and the work stays hidden |

Capital letters, accents and extra spaces do not matter. Near spellings are offered as choices and never attached without asking. Each question is asked once for every Note that names the same work.

A work added here is unread. It earns what any [unread work](../decisions/0044-living-worlds.md) earns, and only after the reader approves.

## The screen

**Notes** gets an **Import** button that opens `/notes/import`.

1. **Choose.** Drop files, a folder or a ZIP, or press **Choose files**. Short instructions for iPhone Notes, Google Docs and Obsidian sit below in closed sections.
2. **Match.** Shown only when something needs an answer. Unknown works come first, then unknown fields, then headings.
3. **Review.** One row for each Note, with its first words, kind, work and tags. Filters show **Ready**, **Needs a choice**, **Already imported** and **Cannot be read**. The reader can untick rows, or select several to set their kind, work or tags.
4. **Import.** A progress count, then a summary with links to the new Notes and a list of anything left out. **Move these to Trash** undoes the import for Notes that have not changed since.

```text
Import notes
42 Notes from 18 files

  Works to match                                       2 left
  "The Dispossesed"   9 Notes   [ The Dispossessed         v ]
  "Solaris"           4 Notes   [ Add to library           v ]

  Headings     [ Level 1 is a work, level 2 is a chapter   v ]
  Split        [x] New Note at each heading
               [x] Turn > blocks into Quotes

  [x] Fear is the mind-killer.     Quote    Dune   ch. 3, p. 12
  [x] Paul is tested before he...  Thought  Dune   ch. 3
  [ ] Shopping                     Thought  No work

                                     [ Import 41 Notes ]
```

Text boxes and menus stay narrower than the page. The layout becomes one column on a phone width. Follow the [accessibility guide](../accessibility.md) for the drop area, which must also work as a button, and for announcing progress.

**Remember these choices** keeps field names, heading levels and both split settings for next time. **Settings** can clear them.

## Importing again

The app remembers a fingerprint of each imported Note.

| The file’s Note | Result |
| --- | --- |
| Same as before | **Already imported**, skipped, even if the reader has since edited or deleted the Note |
| Changed or new | Offered as a new Note. A changed one names the earlier Note and starts unticked. |

An import never edits or removes a Note.

## Files

| Kind | Read |
| --- | --- |
| `.md`, `.markdown`, `.txt` | As UTF-8 text |
| `.docx`, which Google Docs can download | Headings, paragraphs, bold, italic, lists, quotes, links and tables, converted to Markdown. Comments and deleted text are left out. |
| `.zip` | The files above, including those in folders. A ZIP inside a ZIP is refused. |

Pictures and attachments are left out of the first version. The summary names each file that had some. Proposed limits are 50 MB for one upload, 200 MB unpacked, 2,000 files and 10,000 Notes. Check them against the [scale plan](../scalability.md) in stage 1.

## Getting notes out

Try each route with real notes before the instructions reach the app. None has been tested here.

| From | Route |
| --- | --- |
| Google Docs | Select documents or a folder in Drive and choose **Download**. Drive makes a ZIP. Check that it holds Word files. |
| iPhone Notes, a few | Share a note and export it as Markdown, on iOS 26 |
| iPhone Notes, many, with a Mac | Select all and export as Markdown |
| iPhone Notes, many, without a Mac | A Shortcut that saves each note as a text file, or a copy of the data from Apple |

## Build stages

Each stage is one pull request. Write its failing cases first.

| Stage | Reader gets | Cases |
| --- | --- | --- |
| 1. Files with fields | Markdown and text files, frontmatter, Notes split by heading, `>` Quotes, matching to works, preview, import, repeat protection and undo | NF-01 to NF-07 |
| 2. Your own patterns | Plain headings as works or chapters, unknown fields and remembered choices | NF-08, NF-09 |
| 3. Word and ZIP | Google Docs in bulk | NF-10, NF-11 |
| 4. Essays | `type: essay`, and choosing **Essay** in the preview. Essays arrive as drafts. | NF-12 |

Stage 1 is useful alone. Stage 3 matters most for Google Docs and does not depend on stage 2, so the two can swap.

### Where the code goes

- `src/features/note-import/shared/` for the field list and the file reader. Keep them free of server code so Jest can test them directly.
- `src/features/note-import/server/` for matching, the preview and applying it. Move the title and ISBN keys in `imports/server/matching.ts` to a shared place instead of copying them.
- Three new tables for the batch, its rows and the fingerprints. The CSV tables cannot hold these, because every `import_link` needs a book and an edition.
- `createNote` checks and writes a Note. Give it a form that runs inside a transaction the import already holds, so both paths keep the same rules.
- `htmlparser2` is installed and can read the XML inside a Word file. `src/server/zip.ts` only writes, so reading needs a small addition using Node’s `zlib`. No new dependency is expected.

A migration also needs its entry in `SHIPPED` in `tests/unit/library-storage.test.ts` and `UNDO` in `tests/unit/backup.test.ts`.

## Still open

| Question | Proposed answer |
| --- | --- |
| Should an old note keep the date it was written? | Yes, through a `created` field, so old notes sort into their own year. It changes what “created” means, so the maintainer decides. |
| Should imported Notes get a tag such as `imported`? | Offer it in the preview, off by default |
| Which folder names matter? | Offer the folder’s name as a tag or a work in a later version |
| Should the app watch a folder for new files? | Later. It can reuse this reader. |
