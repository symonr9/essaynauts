# Import notes

A reader with years of notes in iPhone Notes, Google Docs or a folder of text files should be able to bring them in together, with each one attached to the right book. The maintainer asked for this on 2026-12-23, including frontmatter and headings that map to books and other fields. [Stage 1](#build-stages) is built. So are [passages](#passages) and [clean-up](#clean-up), which came from two scanned notes the maintainer shared on 2026-12-24. Word files, ZIPs, essays, matching unknown fields and splitting a Note by hand are still proposed.

[Decision 0071](../decisions/0071-note-files.md) gives the reasons and the threat model. [NF-01 to NF-19](../test-suites/02-library-and-imports.md#note-files) are the cases.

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

Field names ignore case, spaces, hyphens and underscores. An unknown field never stops an import. The review page lists it. Matching it to a field comes in stage 2.

A `date` is kept only with an Anecdote and a `speaker` only with a Quote or a Link. The review page says so on any other Note.

A file cannot change a work’s rating, status or dates. Notes only attach to works.

### Writing the fields

- **Between two `---` lines**, as in Obsidian and similar apps.
- **Without the lines.** iPhone Notes can turn `---` into a dash, and its first line is the title. Fields can therefore begin on the first line, or directly after a title. They end at the first empty line, or after the last known field if other text follows. At least the first one must be a known field with a usable value, or everything stays as text. A line of long dashes also counts as `---`.
- **Lists** can be `[power, ecology]` or one `- item` on each line. `tags` also accepts commas. Works do not, because titles contain commas.
- **Works** can be `Dune`, `Dune by Frank Herbert` or `[[Dune]]`. The whole value is tried as a title first, so *Stand by Me* stays whole.

Bold names such as `**Book:** Dune` and the bullet `•` are read too.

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

A heading with a field name sets that field for what follows and does not appear in the Note: `## Book: Dune`, `### Page: 42`, `### Tags: power`. `Chapter 3`, `Chapter Three` and `Chapter 2 The Water` need no colon. Headings such as `Note: buy milk`, `Title: ideas` and `By: the river` stay the name of a Note.

Fields can also stand directly below a heading. They last until the next heading of the same or a higher level. What a heading itself sets, such as `## Book: Emma`, lasts until another heading or field changes it.

In stage 2, for headings that hold only a name, the reader chooses once on the review page what each level means:

| Setting | `# Dune` and `## Arrakis` |
| --- | --- |
| **Start of a Note**, the default | Each begins its Note |
| **Level 1 is a work, level 2 is a chapter** | Dune is the work and Arrakis the chapter |

If most level 1 headings match titles in the library, the review page suggests that setting. It never turns it on by itself.

### Quotes

Each `>` block becomes a Quote, whether or not its work is known. The maintainer asked for this on 2026-12-23.

- The `>` marks are removed and the words stay exact.
- An empty line that also starts with `>` keeps two paragraphs in one Quote. An empty line without it ends the Quote.
- Fields on the lines directly below, such as `page: 12`, belong to that Quote. One empty line may stand between for `page`, `speaker`, `note` and `url`.
- Other text around it becomes a Thought. The reader can turn Quotes off on the review page.

### Passages

The maintainer scans book pages with a phone, pastes the text into a note and leaves a blank line between passages. The app recognizes such a note, and settings on the review page change how it is read.

**Decide from what each file looks like** is on for the first import. It tells only two shapes apart. A file is read as passages when it starts with a title and a name and has two or more passages, or when two or more quoted paragraphs have a name below them. Every other file is read the usual way. So is a file with fields, `>` Quotes or code, because its writer has said how to read it. A passage here has at least 80 characters. A name has up to four words, apart from words such as “von”, and no date or part of a sentence. Without capitals, it counts only when the file has a heading or a credit too. Two lines such as “Team Meeting” and “Project Planning” still pass for a title and a name, which is why the page shows what was found. The settings show what was found. Changing one turns the automatic choice off, and the next import starts with the same choices.

| Setting | Effect |
| --- | --- |
| **The first line is a title** | The first line names the work, and a line right below it names who made it. The title can be a heading, but not a part such as “Chapter 1”. This holds only when nothing else stands in that paragraph and the file has no fields. |
| **Each blank line starts a Note** | Each paragraph is a Note. A heading becomes the chapter of every Note below it, with the headings above it, as in “storms, Boats”. `#1 Rest` counts as a heading too. |
| **The text is copied from the source** | Each Note is a Quote unless a `type` field says otherwise. A line such as `-Ada Example` below words in quotation marks names the speaker of that paragraph. The list shows who is named. |
| **A short line above a passage is a comment on it** | “To her” alone above a long Quote becomes its comment. A short line has up to 40 characters and no mark that ends a sentence. Three or more in a row are a list, and stay. |
| **A heading below another one is a tag** | `# Letters` stays the chapter and `## regret` below it becomes a tag. “Chapter 3” and a heading that names a person, such as “from Ada Example”, stay a place. Without this, both are the chapter. |

Headings that are longer than 200 characters together do not fit a chapter, so only the nearest one is used. If that alone is too long, it stays in its first Note. If some Notes are longer than 1,500 characters and hold blank lines, the review page points to these settings.

### Worth a look

Some things the text does not tell. The review page names an answer for each, and the reader can change it.

- **Whose words are these?** Quotes below a heading such as “from Ada Example” may be that person’s words. They count as the author’s until the reader says otherwise.
- **Long Quotes with several paragraphs** stay one Quote. The reader can make a Quote of each paragraph instead, for one Quote here or for many through the bulk actions. The page asks about Quotes of 1,000 characters or more. The first Quote keeps the comment, and all of them keep the work, place, speaker and tags. An import still adds at most 10,000 Notes, and each write adds about 50 besides the last Quote it divides. [Search](../decisions/0065-library-search.md) reads a long Quote in parts either way.

### Order of the rules

1. The closest value wins. A heading replaces the frontmatter, and a field under a quote replaces both.
2. Tags add up.
3. A new work clears the author, ISBN, year, chapter and page above it, so *Emma* in the example does not inherit Frank Herbert.
4. A new chapter clears the page above it.
5. A comment, an address or a title above the text belongs to the next Note only. Several comments join.
6. Words with an address and no kind become a Link. An address in `source` counts as an address.
7. An author with no work becomes the speaker of a Quote. Elsewhere the review page reports it.
8. An `essay` file is listed as unreadable until stage 4.

## Finding the right work

| What the file says | What happens |
| --- | --- |
| An ISBN, or a title and author, that match one work | Attached |
| A title that matches one work, with no author given | Attached, and marked as the same title |
| A title and year that match no work of that year | The reader chooses, because it may be a remake |
| A title that matches several works | The reader chooses |
| A title that matches none | The reader chooses **Add to library**, another work or no work |
| A work the reader hid | The Note attaches and the work stays hidden |

Capital letters, accents and extra spaces do not matter. Near spellings are offered as choices and never attached without asking. Each question is asked once for every Note that names the same work.

A work added here is unread. It earns what any [unread work](../decisions/0044-living-worlds.md) earns, and only after the reader approves.

## Review before adding

The [review page](review-page.md) lists every Note before anything is added. The reader can fix one Note or many at once, leave some out, undo a change and return later.

In stage 2, **Remember these choices** keeps field names, heading levels and both split settings for next time. **Settings** can clear them.

## Clean-up

**Clean up scanned text** mends the selected Notes. Every rule starts off. The reader sees each kind of repair, can clear the wrong ones and can undo the change. Only what was shown and kept is made. One pass shows 300 kinds, and the rest wait for another.

| Rule | Repairs |
| --- | --- |
| Join lines | A line that goes on in small letters, or leads up to a quotation |
| Split words | `com-munity`, when the word list on the device knows the whole word but not its parts. `self-awareness` and `co-worker` stay. |
| Footnote numbers | Digits and marks after a closing quotation mark or the end of a sentence. `p.12`, `fig.3` and `Rom.8` stay. |
| Misread letters | A short fixed list, such as `I's` for `It's` |

No model is used and nothing leaves the device. Other mistakes, such as `trom` for `from`, are not guessed at. The browser’s spelling check marks many of them in the editor. The file never changes, and a cleaned Note is still recognized when the file is imported again.

## Importing again

The app remembers a fingerprint of each imported Note, and how each file was read. Notes of a few words with no work, such as “Loved it.”, count only in the same file. All pasted text counts as one file.

| The file’s Note | Result |
| --- | --- |
| Same as before | **Already imported**, skipped, even if the reader has since edited or deleted the Note |
| Changed | Starts in **Left out** and names the earlier Note |
| New | Offered |
| Split differently, because its file was read another way before | Starts in **Left out**, because the same words may be here already in other pieces |

An import never edits or removes a Note.

## Files

| Kind | Read |
| --- | --- |
| `.md`, `.markdown`, `.txt` | As UTF-8 text |
| `.docx` (stage 3), which Google Docs can download | Headings, paragraphs, bold, italic, lists, quotes, links and tables, converted to Markdown. Comments and deleted text are left out. |
| `.zip` (stage 3) | The files above, including those in folders. A ZIP inside a ZIP is refused. |

Pictures and attachments are left out of the first version. In stage 3 the summary names each file that had some. One import holds up to 50 MB, 2,000 files, 10,000 Notes and 2,000 different works. The proposed limit for unpacked ZIPs is 200 MB.

On 2026-12-23, in Jest on a cloud Linux container, 10,000 synthetic Notes took 1.7 seconds to read, 0.31 seconds for one change to all of them and 0.13 seconds for each batch of 50 added. These are single runs of small Notes, not a measurement of the installed app.

## Getting notes out

The app explains each route on the import page and in Help. Stage 1 covers pasted text and Markdown. The [draft instructions](instructions.md) also cover pasted text, iPhone Notes and Google Docs. Each of those needs a trial with real notes first.

## Build stages

Each stage is one pull request. Write its failing cases first.

| Stage | Reader gets | Cases |
| --- | --- | --- |
| 1. Files with fields | Markdown and text files, frontmatter, the import folder, Notes split by heading, `>` Quotes, pasted text, matching to works, import, repeat protection and undo. The review page with single and bulk changes, except splitting and joining. Instructions for pasted text and Markdown. | NF-01 to NF-07, NF-13 to NF-15 |
| 2. Your own patterns | Plain headings as works or chapters, unknown fields and remembered choices. Splitting on the review page. | NF-08, NF-09, NF-13 |
| Passages, built after stage 1 | Notes split at blank lines, a title and author on the first lines, copied text as Quotes, joining and clean-up | NF-13, NF-16 to NF-19 |
| 3. Word and ZIP | Google Docs in bulk, with its instructions | NF-10, NF-11, NF-14 |
| 4. Essays | `type: essay`, and choosing **Essay** on the review page. Essays arrive as drafts. | NF-12 |

Stage 1 is built. Stage 3 matters most for Google Docs and does not depend on stage 2, so the two can swap.

### Where the code goes

- `src/features/note-import/shared/` holds the field list, the file reader and the instructions. Keep them free of server code so Jest can test them directly.
- `src/features/note-import/server/` holds matching, the stored review, the import folder and applying it.
- `src/features/note-import/client/` holds the page. The review lives on the server, so a reload loses nothing.
- An imported Note is written by `insertNote`, which `createNote` also uses.
- `htmlparser2` is installed and can read the XML inside a Word file. `src/server/zip.ts` only writes, so reading needs a small addition using Node’s `zlib`. No new dependency is expected.

## Still open

| Question | Proposed answer |
| --- | --- |
| Should an old note keep the date it was written? | Yes, through a `created` field, so old notes sort into their own year. It changes what “created” means, so the maintainer decides. |
| Should imported Notes get a tag such as `imported`? | Offer it on the review page, off by default |
| Which folder names matter? | Offer the folder’s name as a tag or a work in a later version |
| Should new files in the import folder be imported without a press? | No. The page lists them and the reader reviews them. |
