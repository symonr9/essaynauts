# Essaynauts

**Make something of what you read.** Essaynauts is an open-source app that keeps your library, your notes and your essays in one place, so the passages you saved are there when you write. Each work becomes a small world that grows as you read and write about it.

![The Library page. Cards show a cover, a rating, reading progress and the planet of each work.](docs/images/library.webp)

## Install on Windows

**[Download Essaynauts for Windows](https://github.com/symonr9/essaynauts/releases)**

1. Open the newest release and download the file that ends in `.exe`.
2. Open it. If Windows says it protected your PC, choose **More info**, then **Run anyway**. The installer is not signed yet.
3. Open Essaynauts from the Start menu.

You need 64-bit Windows 10 or 11. You don't need an account or administrator rights. To update, run a newer installer. Updating or removing Essaynauts keeps your library.

On macOS or Linux, [run it from the command line](#run-it-from-the-command-line).

> **This is a prototype.** Expect rough edges, and [make a backup](#your-library-is-yours-to-keep) of anything you would hate to lose.

[Library](#keep-everything-you-read-watch-and-hear) · [Notes](#save-what-stays-with-you) · [Essays](#write-with-your-sources-beside-you) · [Search](#find-it-again) · [Worlds](#watch-your-library-come-alive)

## Keep everything you read, watch and hear

- **Six kinds of works.** Add books, movies, TV shows, games, articles and talks, including podcasts.
- **Less typing.** Search for a work to fill in its details, or paste the link of an article or talk. Add a cover from a search, a file or the clipboard, then crop it tall or wide.
- **Your own record.** Track progress, dates, rereads and half-star ratings. Group works with tags and series.
- **Bring your history.** Import an export from Goodreads, Letterboxd or IMDb. You review each change before anything is saved.
- **Tidy up quickly.** Change status, rating or date from a card, tag several works at once, and merge two entries for the same one.

## Save what stays with you

A Note is a Quote, a Thought, an Anecdote or a Link. A Quote keeps the author's exact words and where they came from. Your own thoughts stay beside it, and you can highlight just the sentence that matters.

![A Quote from Jane Eyre open in a window over the Notes page, with one sentence highlighted and a thought about it.](docs/images/note.webp)

- **Stay in your place.** Notes, subjects and discoveries open in a window over the list. Close it and you are where you left off.
- **Paste years of notes.** Copy a page from Apple Notes or Google Docs and turn it into Quotes and Thoughts. Review them a few at a time and finish another day.
- **Connect ideas.** Link Notes and essays to each other, or gather them under a subject such as "What makers owe".
- **See how your thinking changes.** Save a dated reflection, then compare it with what you believe months later.

## Write with your sources beside you

![An essay with a cited quotation. The sidebar offers saved Quotes to insert.](docs/images/essay.webp)

- **Cite without copying.** Insert a saved Quote with its reference. If you change the quoted words later, the sidebar tells you they no longer match.
- **Two ways to write.** Switch between formatted text and Markdown at any time. Add images, tables and footnotes.
- **Start your way.** Begin with a blank page, an outline, or a prompt about something in your library.
- **Challenge my thinking.** Pick a claim and get a question about it. Weigh it against passages you saved, and decide whether it still holds.
- **Dictionary.** Look up definitions and synonyms without leaving the essay.
- **Take it with you.** Download an essay as Markdown, a Word document or a web page to print.

## Find it again

One search covers your Notes, highlights, essays, reflections and library. Press <kbd>Ctrl</kbd>+<kbd>K</kbd> on any page to open it. Results come in one grid or list, best match first. Each names its type and can tell you why it matched.

![Search results for "responsibility", in one grid of essays, Thoughts and thoughts on Quotes.](docs/images/search.webp)

- **Search by idea.** Download the optional search model to find a passage when you remember the thought but not the words.
- **Summaries you can check.** Connect Claude, Ollama Cloud or Ollama to sum up what you saved. Each point is numbered to its passages.

Models are optional. Reading, writing, word search, prompts and challenges all work without one.

## Watch your library come alive

Every work has a planet, shaped by what it is about and different for each reader. An article gets its planet when you start it. Browse them as a map, a grid, cards or a list. Books in a series share a star.

![The library as a map of pixel-art planets, with covers and any ratings.](docs/images/map.webp)

| You do this | You find this |
| --- | --- |
| Start or finish a work | **Flora**, a new plant for its world |
| Reach the word minimum in an essay and unlock its Fauna | **Fauna**, a creature that lives on the world of a work in the essay |
| Save your first reflection that rests on a Quote from a work | **An artifact** from that work |
| Complete an essay about two or more works | **A celestial event** between two of them, once for each pair |

A world changes when you start and finish the work. This one took its ice and peaks from the description of *Frankenstein*.

![The world of Frankenstein. Frozen peaks, two plants and the residents listed below.](docs/images/world.webp)

The **Field Journal** collects everything you find. Give a creature a nickname and write down what you notice.

![The Field Journal, open like a book with Fauna on the left page and Flora on the right.](docs/images/field-journal.webp)

## Make it yours

Choose a night or day theme, reduce or pause movement, and set how many words an essay needs before you can complete it or unlock its Fauna. Home picks up where you left off.

![Home in the day theme, with an essay to continue, works in progress, recent Notes and worlds.](docs/images/home.webp)

## Your library is yours to keep

- **Works offline.** Your library is stored on your computer. Looking up works and covers and downloading the search model use the internet. If you connect Claude or Ollama Cloud, the passages and notes you ask it to read are sent there.
- **Saved as you type.** Essays save on their own and keep recent recovery points. Trash holds the Notes and essays you remove until you empty it.
- **One-file backups.** Back up by hand or let Essaynauts make a daily copy, and restore the whole library from it.
- **Open export.** Take all your writing with you as Markdown files.

## Run it from the command line

Use this on macOS or Linux, or to work on the code. The checks run on Windows and Linux, and nobody has recorded a run on macOS yet. You need Git and [Node.js](https://nodejs.org) 24.22.3 with npm 11. There is no account to make and no database to set up.

```sh
git clone https://github.com/symonr9/essaynauts.git
cd essaynauts
npm ci
npm run dev:demo
```

The terminal prints a link that works once. Open it within a minute. `dev:demo` starts with a few made-up books, Quotes and essays, and `npm run dev` gives you a library of your own to experiment with. The [development guide](docs/development.md) covers tests, profiles and the Windows installer.

## Project

| Read this | To learn about |
| --- | --- |
| [User guide](https://github.com/symonr9/essaynauts/wiki) | How to use each part of the app |
| [Roadmap](docs/roadmap.md) and [current status](docs/phase-1/README.md#stage-handoff) | What works, what people still need to check, and what comes next |
| [Architecture](docs/architecture.md) | How Next.js, SQLite and Drizzle run on one computer |
| [Decision records](docs/decisions/README.md) | Why the app works the way it does |
| [Project wiki](docs/wiki/README.md) | Research and answers to common questions |
| [Documentation guide](docs/README.md) | Everything else, including test plans |

The [code signing policy](docs/code-signing.md) explains how releases will be signed and lists every service the app can contact.

Bug reports and suggestions are welcome. Please [discuss substantial changes](CONTRIBUTING.md) before you start, and report security problems [privately](SECURITY.md).

The screenshots show a sample library, not the one `dev:demo` opens. Its covers were drawn for this page.

## License

[MIT](LICENSE)
