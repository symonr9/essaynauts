# Import notes

Paste notes from another app, check what they became and add them. **Import notes** is under **New** on Home and on the Notes page. The question mark on the page explains the steps and what a model adds. [Decision 0071](decisions/0071-paste-and-sort-notes.md) gives the reasons, [Decision 0074](decisions/0074-saved-reviews.md) those for saved reviews, [Decision 0083](decisions/0083-imports-that-go-on.md) those for drafts and for sorting that goes on, and [Decision 0084](decisions/0084-questions-about-imported-notes.md) those for the questions.

## What happens

1. **Paste.** Up to 100,000 characters go in one box. Nothing reads a file or a folder. [Bullets and headings](#lists-and-headings) of a formatted copy are kept. The reader can first choose the book from their library or add a new one with the usual window, which includes library search. A movie, show, game, article or talk works the same way.
2. **Sort.** The model chosen under **Search and AI** in Settings proposes Quotes, Thoughts, works, chapters, speakers and tags. Without a model, the app splits the text itself. While a model reads, the page shows a spinner, the time so far and **Stop**. Sorting [goes on](#leave-and-come-back) when the page is left. The page names the model below the box and links to the settings for importing.
3. **Questions.** When something is unclear, the page [asks](#questions) before the review.
4. **Review.** Every line that says something is on the page, in its order. The reader can edit, divide, leave out or put back a Note and choose the work. **Change all** acts on every Note that is coming in, or on the ones left out when nothing is. **Put back** then brings back what the reader left out, before anything the app did. Holding Shift selects a range. A new work starts as not started, and a box beside it marks it as finished, which also counts for its [discoveries](decisions/0067-other-media.md). The box never starts ticked.
5. **Add.** All approved Notes and the works they need are saved together or not at all. The reader can add [a part first](#review-in-parts). **Undo this import** moves the Notes to Trash. It leaves a Note the reader has changed, highlighted, linked or used in an essay, a reflection or a saved prompt since, and keeps new works. New tags alone do not keep a Note out of Trash. If the answer to **Add** is lost, the page stays as it was sent until **Try again** finds out what happened.

A Note that is already in the library starts left out, with the reason. Notes in Trash do not count.

## Leave and come back

The box is a draft. Its text, the chosen book and the sources it was divided into are saved a moment after each change. When another tab changed the box since, the page asks which one to keep.

Sorting goes on when the page is left or closed. **Continue your import** shows what is being sorted. A paste that could not be sorted waits there with the reason, and can be sorted again, split without a model or put back into the box. When sorting fails while the reader watches, the text is still in the box and nothing is added to the list.

Quitting the app cuts sorting short. It goes on when Import notes is next open, with the model it began with. If AI is off or another model was chosen since, the page says so and waits for the reader.

Home shows the same list as links while something waits, up to three rows.

## Questions

A few questions come one at a time, and each can cover many Notes. The app asks only about what it is unsure of.

| Question | When |
| --- | --- |
| Which work is this from? | Nothing marks the title as one |
| A Quote or a Thought? | A few slanted words, or a model was unsure |
| Did this person say it? | The name was only guessed |
| Is this heading a chapter, a tag or a source? | It reads like a title with a name |
| Should longer bullets be their own Notes? | They are more or longer than the settings keep together |
| Join split words? Leave out copied Bible text? | The app found some |
| Is this one podcast, one person, one source with parts? Whose words is the plain text? | Before the sources of a long paste are checked |

The best guess is already chosen. The reader can untick a Note the answer does not fit, which gives it the other answer or leaves it as it was. At most five questions come for one paste or source. **Use best guesses** goes to the end, where each answer can be changed. The answers and the place are saved, so **Finish later** loses nothing. In a long import, the app remembers the answers about how the reader writes and does not ask them again for the next source.

## Review in parts

A review is saved as soon as it is sorted, and each change a moment after it is made. **Finish later** goes back to Import notes, where **Continue your import** lists every review that is not done. A long import is one row in that list. Up to 50 short pastes can wait.

- **Keep** and **Leave out** record a decision about one Note. **Show** then lists all Notes or only those not reviewed, kept or left out.
- **Add the 12 put in** adds those and keeps the others in the review. **Add all** also takes the ones not reviewed. Without any decision, **Add** takes everything that is not left out.
- **Tag all** or **Tag selected** adds tags to many Notes and takes others off. **Change all** does the rest. Under a filter, both reach only what is shown.
- Nothing can be changed from the press on **Add** until the answer. If the answer is lost, opening the review again shows what is really left.
- When a review opens again, the app looks up its works and words once more. A Note that the library got meanwhile is left out, unless the reader had put it in.
- **Back to the text** deletes the review and returns the paste to the box. It is there until a Note was added or while other text waits in the box.
- Only the tab that opened a review last can change it. An older one says so and can open it again. Changes it could not save are dropped, and it says that too.

## A book chosen first

Every Note comes from the chosen work unless the notes name another. The app decides this itself, so the choice is not part of what the model receives.

- A title in the notes is the chosen work when the two match and no other author is named. One of them may lack a subtitle, but two different subtitles are two works. An author may be written with fewer names or initials.
- The only work in the notes also counts when its author matches, even under another title. A work that the library already has keeps its own Notes.
- The review shows the title from the notes beside the one in the library.
- A Note that holds only the title or author of the chosen work starts left out.
- A new book is saved when the reader adds it, before any Note is. It stays when the import is dropped or undone.
- **Import more** keeps the choice for the next part.

## A work the library lacks

A work that is not in the library shows **Will be added to your library** in the review. **Choose from your library** beside it also offers to look for its title online, as a book, movie, TV show, podcast or game. Choosing a result adds it with its details, and the Notes use it. Every other picker offers the same when a search finds nothing. Nothing is sent until the reader presses one of the five, and nothing is offered while online search is off. [Decision 0068](decisions/0068-media-sources.md) names the sources.

## Many sources at once

A page can hold notes from many books and talks. The page divides a paste when most of its parts begin with a short name after an empty line or a heading. A line such as “Title - Person” may also stand alone above its notes. A chapter, part or page number is no name. A paste that is too long for one review is divided too, unless the reader chose a book or said it is from one work. **Divide it by source** does the same for any other text with several parts. Up to 500,000 characters and 300 sources go in one import. [Decision 0073](decisions/0073-many-sources.md) gives the reasons.

1. **Check your sources.** Each has a title, a person, a type and, for a talk, its podcast or series. The type matters, because a work with a Quote can no longer change from a book to a talk. A model suggests them from the first three lines of each source, and one reply that cannot be used costs only the names it was about. A limit or a lost connection also leaves out the parts after it. The list marks the sources without a name. Without one, “Title - Person” on the first line is read. The reader can edit, join, divide or leave out a source. **They are all from one work** goes back to the short way.
2. **Sort.** Small sources share a request and long ones go alone. The page can be left. When the account reaches a limit, the app waits a minute and tries again, and stops if that changed nothing. The page shows how many are done. The reader can stop, close the app and go on another day. A source that could not be sorted says why and can be split without the model instead. Where it has no marks or empty lines, each line is then a Note.
3. **Review one source at a time** and add its Notes. The next one opens right after, with a way to undo the last. An undo moves the Notes to Trash, where they can be restored. The source itself cannot be reviewed again. This can start while others are still being sorted. An episode is the chapter of its Quotes, and it stands at the start of its Thoughts with the guest’s name.
4. **Finish** clears the list. **End this import** also drops what was not added. Neither changes the library.

The app leaves a source’s name out of the lines it sends to be sorted, because it knows it already. Tags suggested for earlier sources go along with later ones, so that one subject keeps one name.

## Lists and headings

A plain copy loses the bullets of a list. When the clipboard also holds the formatted copy, the page writes `- ` or a number before each bullet, two spaces for each level, `#` before a heading and `>` before a quotation outside a list. A short line that is bold as a whole counts as a heading. The reader sees the marks in the box, can change them and can undo the paste. When the letters would differ from the plain copy in any way, the browser pastes the plain one. The formatted copy is parsed without running or loading anything in it, and only text goes on.

Each bullet is a Note and keeps the more indented ones below it. A list right below a line that ends in a colon stays with that line. A single dash below a text is no list. A Note loses the mark of its own bullet and keeps a number, which could be part of the words. Where everything is bold, nothing counts as a heading. Settings can keep each list as one Note.

## Without a model

An empty line starts a new Note. A line that starts with `>` is a Quote, and so is a single line in quotation marks. A line that starts with `#` is a chapter, each bullet is a Note, and a heading below another one is a tag. [Labels](#labels) say more. These habits count too:

- A slanted line is a Quote. So is a line whose passage is slanted or in quotation marks beside a name, as in “*Salt keeps.* - Ada Example”. The name becomes the speaker.
- A place in the Bible beside a Quote goes with it as context.
- A bullet keeps up to three smaller ones below it, of about 60 words together. More or longer ones become Notes of their own that name the line above. Another person’s words are always a Quote of their own. Settings can change both numbers.
- Numbered thoughts with a day, such as “Thought 12” above “4/5/2023”, “2023-04-05” or “April 5, 2023”, stay whole. A weekday or a time can stand beside the day. A heading ends the last one before it. They come from no work, also when you chose a book for the paste, and get the day they were written. A day after the twelfth settles for the whole file which number is the month. Numbers without any day, or only with days before 1980, are ordinary notes, because those are mostly about history. In a paste with several sources, all of these thoughts are one source.
- A title with a web address below it is an article.
- Marks of bold letters that a copy left behind go away.

Everything else is a Thought. A Thought has no field for a chapter, page or speaker, so these go at the start of its text. **Change all** can turn them into Quotes or give them a work.

## Labels

A reader can say what a line is. Small and capital letters are the same. Bold labels and labels in a list count too.

| Label | What it does |
| --- | --- |
| `Quote:` | Begins a Quote, which goes on until an empty line or another label. It can stand alone above its passage. The label is taken out of the text. |
| `Context:` | Stays with one passage. A Quote keeps it in its thoughts, with the label. A Thought keeps it in its text. Context with nothing beside it becomes a Thought. |
| `Book:`, `Movie:`, `TV show:`, `Game:`, `Article:`, `Podcast:` | Names the work for the Notes below. Right below a Quote it is the credit of that Quote alone. “Title - Person” also names the author. |
| `Author:` | Names the author, below or above the title. Without a title, it names who said the Quote right above. “by” and a name on the line below the title does the same. |

Context between two passages, with empty lines around it, belongs to the one below when the first context in the paste stands above a passage. Otherwise it belongs to the one above.

`##` is a subheading even when no `#` stands above it. It stays a chapter when it says so, as in “Chapter 2”, or when the heading above it names the work. The setting **Subheadings** makes it a tag, a part of the chapter or context.

A model is told the same rules. The app takes out `Quote:`, makes that Note a Quote and moves a `Context:` line out of its words, whatever the reply says.

## With a model

The app sends the numbered lines, the reader’s rules, the names of up to 200 tags and the works whose title appears in the text. For many sources, their titles, people and shows and the tags suggested so far go along too. The model replies in the [NoteSorting](ai/contracts.md) shape. A reply names lines and never holds the text of a Note, so the app copies each word from what was pasted. See an [example of both](ai/examples/note-sorting.v2.json).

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

**Sorting imported notes**, in Settings under **Your data** and **Advanced**, keeps these for the next import. The first three also work without a model.

| Setting | Choices | First |
| --- | --- | --- |
| Bulleted lists | One Note per bullet, or one for the whole list | Per bullet |
| Long quotes | Keep in one piece, or split into paragraphs | One piece |
| Subheadings | Use as a tag, as part of the chapter, or as context | Tag |
| Smaller bullets kept together | How many, and how many words | 3 and 60 |
| Suggest tags | No, or up to 1, 2, 3, 5 or 10 per Note | Up to 5 |
| Tags to choose from | Any that fit, or only tags already in use | Any that fit |
| When it’s unclear who wrote something | A best guess, a Quote, or a Thought. The review marks them | Best guess |
| A short line above a Quote | Keep it with the Quote, or save it as a Thought | With the Quote |
| Scanning mistakes | Suggest fixes, or leave them | Suggest |
| Leftover lines | Suggest leaving them out, or save them as Thoughts | Suggest |
| Anything else to know about your notes | Up to 500 characters for the model | Empty |

## Threats

Pasted notes are the only new thing that reaches a provider. They use the existing consent, key and address rules of [Decision 0066](decisions/0066-grounded-answers.md).

| STRIDE | Threat | What stops it | Check |
| --- | --- | --- | --- |
| Spoofing | Another page sorts or adds notes | The routes need the open tab’s session, like every other route | `tests/unit/request-boundary.test.ts` |
| Tampering | A reply or an order inside the notes changes a quotation | Replies hold line numbers. The app copies the words and refuses anything else | SORT-02, SORT-03 |
| Tampering | The reader’s own text in Settings, such as one copied from elsewhere, tells the model to break a rule | It is one value of up to 500 characters in the data, apart from the app’s instructions. The checks do not read it, so an invented word or name, a missing line or a tag against the settings is refused. A line taken out of the middle of a Note is named in the review. It can still make the model sort badly, such as a wrong kind or tag, which the review shows before anything is saved | NF-05 |
| Tampering | A formatted copy hides a script, a picture or other words than the reader sees | It is parsed in a document that runs and loads nothing. Only text is taken, and its letters have to match the plain copy | NF-10 |
| Tampering | A line in one source changes how another is sorted, or a name is made up | No Note may use a line of another source. A suggested name has to stand in the first lines. A hostile line could still give its neighbors a wrong kind or tag, which only the review can catch | SRC-02, SRC-03 |
| Information disclosure | Pasted words stay behind after an import | They leave the library file and its log when a source or review is added in full or deleted, or the import ends. After a part is added, only the Notes that are left stay there. The names of added sources stay until **Finish**. A backup made meanwhile keeps what it holds | SRC-03, SRC-04 |
| Tampering | Two tabs take back each other's changes, or an old tab adds what the other left out | A review belongs to the tab that opened it last. Saving and adding check that | NF-12 |
| Denial of service | Reviews pile up or one grows without end | At most 50 short pastes, 2,000 Notes in a review and 4 MB in a save | NF-12 |
| Denial of service | A long import runs without end or spends more than the reader wants | One run at a time, at most three requests, two tries for each part and one wait at a limit that does not lift. It ends with **Stop** or when the app quits. See the [threats of sorting in the background](decisions/0083-imports-that-go-on.md#threats-and-checks) | SRC-03, SRC-06 |
| Repudiation | Nobody can tell that notes were sent or added | Audit rows record each request, how it ended and how many Notes came in | NF-02, NF-03 |
| Information disclosure | More than the pasted text is sent, or text reaches a log | Only fitting works and the names of tags go along. Audit rows hold counts | NF-02 |
| Denial of service | A huge paste or a slow reply holds the app | Limits on size, time and tries. **Stop** ends a request | NF-01, NF-02, NF-07 |
| Elevation of privilege | A Note is linked to a work the reader does not own | Adding checks each work like any other Note does | NF-03 |

A tag name can be private, and up to 200 of them go to the provider when notes are sorted. Settings says that the names of tags are sent.

## Open

- **No real model has been scored.** [The roadmap](roadmap.md#bringing-in-existing-notes) has the eval suite.
- The paste was tried with made-up copies in the shape of Google Docs and web pages, not with a real one from Google Docs or iCloud.
- The rules for names and speakers know Latin letters with capitals and English words only.
- Only Chromium was tried. One part can still take two replies of up to ten minutes each. Naming the sources is a single request, which can also take long with a model on this computer.
- A change made less than a second before a tab closes can be lost, after a warning. Saving a review of many hundred Notes was not timed.
