# Import notes

Paste notes from another app, check what they became and add them. **Import notes** is on Home and on the Notes page. A guide on the page explains the steps and what a model adds. It stays folded once the reader folds it. [Decision 0071](decisions/0071-paste-and-sort-notes.md) gives the reasons.

## What happens

1. **Paste.** Up to 100,000 characters go in one box. Nothing reads a file or a folder. The reader can first choose the book from their library or add a new one with the usual window, which includes library search. A movie, show, game or article works the same way.
2. **Sort.** The model chosen under **Search and summaries** in Settings proposes Quotes, Thoughts, works, chapters, speakers and tags. Without a model, the app splits the text itself. While a model reads, the page shows a spinner, the time so far and **Stop**. Leaving the page also stops it.
3. **Review.** Every line that says something is on the page, in its order. The reader can edit, divide, leave out or put back a Note, change many at once and choose the work. The review stays in the open tab and is lost when the tab closes, after a warning.
4. **Add.** All approved Notes and the works they need are saved together or not at all. **Undo this import** moves the Notes to Trash. It leaves a Note the reader has changed, highlighted, linked or used in an essay since, and keeps new works. New tags alone do not keep a Note out of Trash. If the answer to **Add** is lost, the page stays as it was sent until **Try again** finds out what happened.

A Note that is already in the library starts left out, with the reason. Notes in Trash do not count.

## A book chosen first

Every Note comes from the chosen work unless the notes name another. The app decides this itself, so the choice is not part of what the model receives.

- A title in the notes is the chosen work when the two match and no other author is named. One of them may lack a subtitle, but two different subtitles are two works. An author may be written with fewer names or initials.
- The only work in the notes also counts when its author matches, even under another title. A work that the library already has keeps its own Notes.
- The review shows the title from the notes beside the one in the library.
- A Note that holds only the title or author of the chosen work starts left out.
- A new book is saved when the reader adds it, before any Note is. It stays when the import is dropped or undone.
- **Import more** keeps the choice for the next part.

## Without a model

An empty line starts a new Note. A line that starts with `>` is a Quote, and so is a single line in quotation marks. A line that starts with `#` is a chapter, and a heading below another one is a tag. Everything else is a Thought. A Thought has no field for a chapter, page or speaker, so these go at the start of its text. **Change all** can turn them into Quotes or give them a work.

## With a model

The app sends the numbered lines, the reader’s rules, the names of up to 200 tags and the works whose title appears in the text. The model replies in the [NoteSorting](ai/contracts.md) shape. A reply names lines and never holds the text of a Note, so the app copies each word from what was pasted. See an [example of both](ai/examples/note-sorting.v1.json).

Lines are data. A line that reads like an order to the model is sorted as a line of notes.

### Checks

`faultsOf` refuses a reply unless all of these hold:

- Each line with words has one use: a Note, a comment, a name, a heading or left out.
- Each title, author and speaker stands on the line it points to, as whole words. The rest of a line used for a name is only a known label such as “by” or “Notes on”, or a page or chapter number, which the Note keeps. A year in brackets is dropped.
- Each chapter, tag and work is used by a Note. A heading can be ignored only when it is short.
- Headings stand above the Notes that use them, and Notes are in the order of the text. A work can also stand at the end of its Quote or in a credit up to two lines below.
- A comment stands beside its Quote, and several comments keep their order.
- When a line is left out as repeated, its twin stays.
- A repair matches its line once and only mends a few letters. No word may come or go, and no number, sign or currency may change. A footnote number may go when it follows punctuation.
- The reply keeps to the reader’s rules, such as how many tags to suggest.

The app sends a refused reply’s faults back once. They name lines and repeat nothing from the reply, because words in the notes could have shaped it. After a second refused reply nothing is used, and the reader can split the text at empty lines instead. A reply that passes can still be a bad reading, which is why the review shows each repair and starts with it turned off.

### Limits

Claude and Ollama Cloud get up to ten minutes for one reply. A model on this computer reads up to 10,000 characters at once, because it holds less. Longer text is refused with advice to paste it in parts. So is a paste that makes more than 1,000 Notes.

## Settings

**Importing notes** in Settings keeps these for the next import. The first two also work without a model.

| Setting | Choices | First |
| --- | --- | --- |
| A heading below another heading | A tag, or part of the chapter | A tag |
| A Quote with several paragraphs | One Quote, or one for each paragraph | One Quote |
| Suggested tags | None, up to 1, 2, 3 or 5 for each Note | Up to 2 |
| Which tags | Any that fit, or only tags I already have | Any that fit |
| A short line above a Quote | A comment on it, or a Thought | A comment |
| Scanning mistakes | Suggest repairs, or leave the text alone | Suggest |
| Lines that belong to nothing | Suggest leaving them out, or keep them as Thoughts | Suggest |
| Anything else about how you write | Up to 500 characters for the model | Empty |

## Threats

Pasted notes are the only new thing that reaches a provider. They use the existing consent, key and address rules of [Decision 0066](decisions/0066-grounded-answers.md).

| STRIDE | Threat | What stops it | Check |
| --- | --- | --- | --- |
| Spoofing | Another page sorts or adds notes | The routes need the open tab’s session, like every other route | `tests/unit/request-boundary.test.ts` |
| Tampering | A reply or an order inside the notes changes a quotation | Replies hold line numbers. The app copies the words and refuses anything else | SORT-02, SORT-03 |
| Tampering | The reader’s own text in Settings, such as one copied from elsewhere, tells the model to break a rule | It is one value of up to 500 characters in the data, apart from the app’s instructions. The checks do not read it, so an invented word or name, a missing line or a tag against the settings is refused. A line taken out of the middle of a Note is named in the review. It can still make the model sort badly, such as a wrong kind or tag, which the review shows before anything is saved | NF-05 |
| Repudiation | Nobody can tell that notes were sent or added | Audit rows record each request, how it ended and how many Notes came in | NF-02, NF-03 |
| Information disclosure | More than the pasted text is sent, or text reaches a log | Only fitting works and the names of tags go along. Audit rows hold counts | NF-02 |
| Denial of service | A huge paste or a slow reply holds the app | Limits on size, time and tries. **Stop** ends a request | NF-01, NF-02, NF-07 |
| Elevation of privilege | A Note is linked to a work the reader does not own | Adding checks each work like any other Note does | NF-03 |

A tag name can be private, and up to 200 of them go to the provider when notes are sorted. Settings says that the names of tags are sent.

## Open

- **No real model has been scored.** [The roadmap](roadmap.md#bringing-in-existing-notes) has the eval suite.
- A review ends with its tab. Keeping it would need a table in the library.
