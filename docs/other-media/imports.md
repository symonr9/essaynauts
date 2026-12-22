# Imports

Bring in Letterboxd, IMDb and Grouvee files with the preview, choices and safeguards the Goodreads import has. Goodreads results must not change. See [Decision 0005](../decisions/0005-library-imports.md) for the rules that carry over.

## Fix these first

The current import assumes one service. These results came from running film rows through it.

| Input | What happens now | What should happen |
| --- | --- | --- |
| Apply a Goodreads file with 3 books. Preview a film file. | `missing` is 3 | Count only entries from the same source |
| Apply Goodreads dated 1 February, then films dated 1 March. Preview Goodreads dated 15 February. | `careful` is true, so every change asks | Compare dates within one source |
| Two rows named *Funny Games* by Michael Haneke, from 1997 and 2007 | The second row asks whether it is another edition | Two new works |
| Two rows named *Dune* with no creator | They share the key `title:dune\|`, so the second is dropped as a repeat | Tell them apart by link or year |

Write each as a failing test before fixing it.

### Changes

- Add `source` to `import_batch` and `import_link`, with `goodreads` as the default.
- Filter by source in `previewImport`, where `newest` and `missing` are worked out.
- Start each new source key with its service, such as `letterboxd:` or `imdb:tt0111161`. Old Goodreads keys (`id:`, `isbn:`, `title:`) stay as they are, so the unique index on `import_link` needs no change.
- Add the medium and year to `Incoming`. Use them in `LibraryIndex` and `workKey` for other media, following [the matching rules](records.md#telling-works-apart).
- Move Goodreads wording and its default shelf, `read`, into the Goodreads reader. The import page asks the source for its name and defaults.
- Keep one open import at a time.

## A reader for each source

Each source turns rows into `ParsedRow`. Limits, preview, choices, batches and audit rows stay shared. Work out the source from the header row and let the reader correct it.

### Letterboxd

The export is a ZIP. Ask the reader to unzip it and choose the ratings and diary files together. Opening ZIP files would add a new kind of untrusted input. Reconsider only if readers struggle.

| File | Columns reported by [other](https://github.com/malenitaa/synopsia/issues/3) users | Maps to |
| --- | --- | --- |
| `ratings.csv` | Date, Name, Year, Letterboxd URI, Rating | Title, year, key, rating |
| `diary.csv` | The same with Rewatch, Tags and Watched Date | Watched date, times watched, tags |

- Ratings run from 0.5 to 5 and match ours exactly.
- There is no director. Leave it empty. Do not look up each row.
- The diary has one row for each viewing. Combine them: the latest watched date, a count of viewings and all tags.
- The link in a diary row may name the viewing and not the film. Match the two files on title and year unless the links agree.
- Letterboxd says [exported dates follow New Zealand time](https://st.letterboxd.com/about/faq/), so some may be a day late. Say so in the preview. Do not shift them.

### IMDb

[Reported columns](https://github.com/dresa/imdb-list-analyzer) are Const, Your Rating, Date Rated, Title, URL, Title Type, IMDb Rating, Runtime (mins), Year, Genres, Num Votes, Release Date and Directors.

- The key is Const, such as `imdb:tt0111161`.
- Halve the rating. A 7 becomes 3.5.
- Title Type separates movies from shows. Skip single episodes and video games it does not name clearly, and say how many rows were skipped.
- Date Rated is not a watched date. Do not store it as one.
- Leave out IMDb Rating and Num Votes.

### Grouvee

Reported to arrive by email as a CSV with ratings from 1 to 5, statuses, playtime and dates. Several cells hold JSON. [Another importer](https://docs.ryot.io/importing/grouvee) reads it. Get a real file before writing this reader. Parse JSON cells with a schema and the usual size limits, and treat a bad cell as empty.

### Not planned

No official export file was found for Steam, Backloggd or HowLongToBeat. Do not scrape them or ask for passwords.

## Rules that stay the same

- Nothing is written before the reader approves the preview.
- A blank cell never erases anything.
- A value the reader changed is a question, not an update.
- Importing the same file twice changes nothing.
- An imported finished work earns its discoveries as [Decision 0005](../decisions/0005-library-imports.md) says.
- Audit rows name the action and counts, never titles.
- A preview never calls a provider.
