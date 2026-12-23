# Import notes

A reader with years of notes in iPhone Notes, Google Docs or a folder of text files should be able to bring them in together, with each one attached to the right book. Nothing here is built. The maintainer asked for the plan on 2026-12-23, including frontmatter and headings that map to books and other fields. The details below are proposed.

[Decision 0071](../decisions/0071-note-files.md) gives the reasons and the threat model. [NF-01 to NF-15](../test-suites/02-library-and-imports.md#note-files) are the planned cases.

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

A file with no fields still imports as one Thought. The reader can choose its work on the review page.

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

Field names ignore case, spaces, hyphens and underscores. An unknown field never stops an import. The review page lists it so the reader can match it to a field or leave it out.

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

Notes have no title, so the heading becomes the first line of the first Thought below it. If there are only Quotes below, it goes in the first Quote’s comment, because a Quote holds only source words. A heading with nothing below it makes no Note, and the review page lists it.

### Headings that set a field

A heading with a field name sets that field for what follows and does not appear in the Note: `## Book: Dune`, `### Page: 42`, `### Tags: power`. `Chapter 3` needs no colon.

For headings that hold only a name, the reader chooses once on the review page what each level means:

| Setting | `# Dune` and `## Arrakis` |
| --- | --- |
| **Start of a Note**, the default | Each begins its Note |
| **Level 1 is a work, level 2 is a chapter** | Dune is the work and Arrakis the chapter |

If most level 1 headings match titles in the library, the review page suggests that setting. It never turns it on by itself.

### Quotes

Each `>` block becomes a Quote, whether or not its work is known. The maintainer asked for this on 2026-12-23.

- The `>` marks are removed and the words stay exact.
- An empty line that also starts with `>` keeps two paragraphs in one Quote. An empty line without it ends the Quote.
- Fields on the lines directly below, such as `page: 12`, belong to that Quote.
- Other text around it becomes a Thought. The reader can turn Quotes off on the review page.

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

## Review before adding

The [review page](review-page.md) lists every Note before anything is added. The reader can fix one Note or many at once, leave some out, undo a change and return later.

**Remember these choices** keeps field names, heading levels and both split settings for next time. **Settings** can clear them.

## Importing again

The app remembers a fingerprint of each imported Note.

| The file’s Note | Result |
| --- | --- |
| Same as before | **Already imported**, skipped, even if the reader has since edited or deleted the Note |
| Changed or new | Offered as a new Note. A changed one names the earlier Note and starts in **Left out**. |

An import never edits or removes a Note.

## Files

| Kind | Read |
| --- | --- |
| `.md`, `.markdown`, `.txt` | As UTF-8 text |
| `.docx`, which Google Docs can download | Headings, paragraphs, bold, italic, lists, quotes, links and tables, converted to Markdown. Comments and deleted text are left out. |
| `.zip` | The files above, including those in folders. A ZIP inside a ZIP is refused. |

Pictures and attachments are left out of the first version. The summary names each file that had some. Proposed limits are 50 MB for one upload, 200 MB unpacked, 2,000 files and 10,000 Notes. Check them against the [scale plan](../scalability.md) in stage 1.

## Getting notes out

The app explains each route on the import page and in Help. The [draft instructions](instructions.md) cover pasted text, iPhone Notes, Google Docs and Obsidian. Each route needs a trial with real notes first.

## Build stages

Each stage is one pull request. Write its failing cases first.

| Stage | Reader gets | Cases |
| --- | --- | --- |
| 1. Files with fields | Markdown and text files, frontmatter, the import folder, Notes split by heading, `>` Quotes, pasted text, matching to works, import, repeat protection and undo. The review page with single and bulk changes, except splitting and joining. Instructions for pasted text and Markdown. | NF-01 to NF-07, NF-13 to NF-15 |
| 2. Your own patterns | Plain headings as works or chapters, unknown fields and remembered choices. Splitting and joining on the review page. | NF-08, NF-09, NF-13 |
| 3. Word and ZIP | Google Docs in bulk, with its instructions | NF-10, NF-11, NF-14 |
| 4. Essays | `type: essay`, and choosing **Essay** on the review page. Essays arrive as drafts. | NF-12 |

Stage 1 is useful alone. It is large, so review the file reader before starting the page. Stage 3 matters most for Google Docs and does not depend on stage 2, so the two can swap.

### Where the code goes

- `src/features/note-import/shared/` for the field list and the file reader. Keep them free of server code so Jest can test them directly.
- `src/features/note-import/server/` for matching, the stored review and applying it. Move the title and ISBN keys in `imports/server/matching.ts` to a shared place instead of copying them.
- Three new tables for the batch, its rows and the fingerprints. The CSV tables cannot hold these, because every `import_link` needs a book and an edition.
- `createNote` checks and writes a Note. Give it a form that runs inside a transaction the import already holds, so both paths keep the same rules.
- `htmlparser2` is installed and can read the XML inside a Word file. `src/server/zip.ts` only writes, so reading needs a small addition using Node’s `zlib`. No new dependency is expected.

A migration also needs its entry in `SHIPPED` in `tests/unit/library-storage.test.ts` and `UNDO` in `tests/unit/backup.test.ts`.

## Still open

| Question | Proposed answer |
| --- | --- |
| Should an old note keep the date it was written? | Yes, through a `created` field, so old notes sort into their own year. It changes what “created” means, so the maintainer decides. |
| Should imported Notes get a tag such as `imported`? | Offer it on the review page, off by default |
| Which folder names matter? | Offer the folder’s name as a tag or a work in a later version |
| Should new files in the import folder be imported without a press? | No. The page lists them and the reader reviews them. |
