# Records and wording

Every medium uses the existing book record. A new `medium` field says what it is. This page covers what is stored, how two works are told apart and which words each screen uses. [Decision 0067](../decisions/0067-other-media.md) gives the reasons.

## Stored fields

Columns in `src/server/db/schema.ts`, added by `drizzle/0015_other_media.sql`:

| Table | New column | Purpose |
| --- | --- | --- |
| `book` | `medium`, text, `book`, `film`, `show` or `game`, not null, default `book` | What the work is. Existing rows become books. |
| `book` | `facts`, text, nullable | JSON for details only one medium has. Checked by a schema for that medium. |
| `import_batch` | `source`, text, not null, default `goodreads` | Which service a file came from. A link needs no column, because its key starts with the service. See [imports](imports.md). |
| `book` | `cover_source`, text, nullable | `uploaded` or `openlibrary:` and a cover number, for credit and takedowns. Covers saved before this column have none. |
| `book` | `cover_crop`, text, nullable | The shape of the cover and the part of the picture that shows, as JSON. See [Decision 0075](../decisions/0075-cover-shapes.md). |
| `reader_settings` | `image_search`, text, not null, default `google` | The search engine for covers, or the reader's own address. |
| `reader_settings` | `quote_covers` and `note_covers`, integer, not null, default 1 | Whether Quotes, and other Notes, show the cover of their work. |

Use the name `medium`. The library list already has a filter called `kind`, for planets and systems, and Notes have a `kind` too.

Keep the names `book`, `bookId` and `/books` in code, routes and storage. Notes, essays, worlds, wonders, imports and backups all refer to them. Only the words a reader sees change.

### Fields that carry over

| Field | Book | Movie | TV show | Game |
| --- | --- | --- | --- | --- |
| `author` | Author | Director | Creator | Developer |
| `firstYear` | First published | Released | First aired | Released |
| `series`, `seriesPlace` | Series | Series | Series | Series |
| `readCount` | Times read | Times watched | Times watched | Times played |
| `genre`, `description`, tags, `rating`, dates, reflection, cover | Same | Same | Same | Same |
| `edition` | Edition | Version, such as a director's cut | Version | Version, such as PC |

`edition.isbn`, `pages` and `contents` stay for books. Hide them for other media.

### Details in facts

```text
film  { v: 1, runtime, countries, languages, cast }
show  { v: 1, network, seasons, episodes, endYear, state, runtime }
game  { v: 1, platforms, publisher, modes, hours, form, parent }
```

- `v` is the version of the shape. Keep reading old versions after a change.
- Lists such as `cast` are plain text with commas, so a reader can type them in one box.
- `state` is `running` or `ended`. Unknown is empty.
- `form` is `game`, `expansion`, `remake` or `remaster`. `parent` is the title of the game it belongs to, typed by the reader.
- `hours` is typed by the reader. No source fills it.
- Every field is optional. Text is at most 500 characters.
- A value that fails its schema must not stop the record from opening. Show the record without those details and keep the stored text.

## Status words

The stored values stay `unread`, `reading`, `finished` and `stopped`.

| Stored | Book | Movie | TV show | Game |
| --- | --- | --- | --- | --- |
| `unread` | Not started | Not started | Not started | Not started |
| `reading` | Reading | Watching | Watching | Playing |
| `finished` | Finished | Watched | Finished | Finished |
| `stopped` | Set aside | Set aside | Set aside | Set aside |

Put every label for a medium in one shared module, `src/features/library/shared/media.ts`. Screens ask it for words. No component should test the medium to choose text. `statusLabel` in `library.ts` then takes the medium as well.

Where a list mixes media, say **Library** and **Add to library**. A search of `src` found about 48 files with book wording a reader can see. The most lines are in `prompts/shared/catalog.ts`, `help/shared/topics.ts`, `library/client/book-page.tsx`, `prompts/client/prompts.tsx`, `notes/client/note-form.tsx` and `library/client/library-page.tsx`.

## Finishing a TV show

- **Finished** means caught up. The first finish earns its discovery, and `milestone_once` already keeps it when the show returns to Watching.
- `changeBook` adds one to `readCount` each time a record moves to finished. For a show, a new season would then look like a rewatch. Add one only on the first finish of a show, and let the reader change **Times watched**.
- A miniseries follows the same rules. A reader who wants seasons apart can add each by hand.

## Telling works apart

Compare in this order and stop at the first match:

1. The same source key, such as `tvmaze:82`.
2. The same medium, folded title and year, when both have a year.
3. The same medium, folded title and creator. For movies and games, a different year means a different work. For shows a year apart may be the same show, because sources disagree, so the reader is asked when no creator settles it.

A title alone never proves a match. A match without a creator or year is a question for the reader. *Dune* the novel and *Dune* the film are never duplicates, and two films of one title are two entries.

Keep the current rules for books, including ISBN matching. Correct `matchLibrary` in `open-library.ts`, which accepts a title alone when a result has no author.

### Keys

`book.lookupKey` keeps bare Open Library keys such as `/works/OL59800W`. New sources add their name, such as `tvmaze:82` or `wikidata:Q42`. Give each source its own strict pattern, and keep `WORK_KEY` as it is.

## Places in a work

`note.chapter` and `note.page` already accept free text, so quotes need no new storage. Labels change with the medium.

| Medium | First field | Second field | Example |
| --- | --- | --- | --- |
| Book | Chapter | Page | Chapter 3, p. 17 |
| Movie | Scene | Time | The Citadel, 0:14 |
| TV show | Season and episode | Time | S2E5, 12:40 |
| Game | Quest, level or area | Time or checkpoint | Brittle Hollow |

`describePlace` turns a bare `2` and `5` into `Chapter 2, p. 5`, and a bare `V` into `Chapter V`. Pass it the medium, and add the book wording only for books. It is called from `notes.ts`, `records.ts`, `essays.ts`, `links.ts` and `prompts.ts`.

## Changing the medium

A reader who picked the wrong medium can change it while the record has no extra version, quote, import link or source match. After that, explain what depends on it. Changing it clears `facts` and `research`, and keeps every shared field.

## Worlds, search and Ask

| Area | Change |
| --- | --- |
| Planets | `detailsOf` already reads title, genre, description, research, series, contents, tags and quotes. A movie with a one-line description has few cues, so check that sparse records still give varied worlds. |
| Moons | `moonsFor` counts pages, so other media have none. Leave movies and games without moons. Proposed: one for each season of a show, up to the current limit of six. |
| Discoveries | An essay on a novel and its film already finds a celestial event, because the rule counts linked records. Keep it. |
| Library search | Records carry the label `Book`. Use the medium's name, and add a filter. |
| Ask | The prompts in `ask.ts` say "book" and "author". Name the medium of each passage, and say "work" in the rules. |
| World research | `researchBook` sends a title and author. Send the medium and year too, or a film receives details of the novel. Clear `research` when the medium or year changes. |
| Model contracts | A changed request or reply needs a [new schema version and example](../ai/contracts.md). |
| Export | Name the medium in the data file and in source lines. |

## Prompts

The catalog has 48 prompts: 8 need nothing, 18 need a book, 10 need two books, 10 need a Quote and 2 need sentences.

- Never reuse or rename a prompt key. Saved prompts and essays hold them.
- Most book prompts need only another noun. Give the text a placeholder that the shared wording fills.
- Keep prompts about pages and rereading for books. Four depend on a page: "Return to a page", "Reread the first page", "Find a page" and "Give them one page of their own".
- "If you reread", "a reading list" and "the teller" also need another wording for other media.
- Add prompts for other media under new keys. Two media make good pairs, such as a novel and its film.

## What was tried

These ran in a throwaway copy of the code at `b90a04b`, on Node 22, with the two `book` columns added under the name `kind`. The import, lookup and library code did not change between there and `2f52abb`.

| Tried | Result |
| --- | --- |
| Generate the migration | Two `ALTER TABLE book ADD` statements. No table was rebuilt. |
| Type check | Passed |
| 623 Jest tests | 620 passed and 3 failed |
| The two failures in `backup.test.ts` | They rely on `UNDO`, a list that needs one entry for each migration. All 61 backup tests passed after adding it, including restoring an older backup. |
| The failure in `library-storage.test.ts` | It compares migrations with the `SHIPPED` checksums. Expected to pass once the new file is listed. Not rerun. |

The `source` columns, browser tests, lint and build were not tried.
