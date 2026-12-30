![Essaynauts. Make something of what you read. Pixel-art animals stand under a sky of small planets.](docs/images/hero.webp)

# Essaynauts

**The best thing you read this year deserves more than a highlight you never open again.** Essaynauts keeps your library, your notes and your essays together, so the right passage is there when you write. Every work becomes a small world, and every essay can bring a creature to it.

**[Download for Windows](https://github.com/symonr9/essaynauts/releases)** · [Run it on macOS or Linux](#run-it-from-the-command-line) · [Read the user guide](https://github.com/symonr9/essaynauts/wiki)

Free and open source. No account needed.

![The library as a map of pixel-art planets, each with its cover and rating.](docs/images/map.webp)

## From a good line to a finished essay

1. **Collect.** Add what you read, watch, play and hear.
2. **Keep.** Save the lines that stay with you, and what you think of them.
3. **Write.** Turn them into an essay with your sources beside the page.
4. **Discover.** Watch a world grow from the work you put in.

## One home for everything you love

Books, movies, TV shows, games, articles, podcasts and talks all live in one library.

![The Library page. Cards show a cover, a rating, reading progress and the planet of each work.](docs/images/library.webp)

- **Add a work in seconds.** Search for it to fill in the details and cover, or paste the link of an article or talk.
- **Bring your history.** Import from Goodreads, Letterboxd or IMDb, and review each change before it is saved.
- **Remember it your way.** Track progress, dates, rereads and half-star ratings. Group works with tags and series.

## Notes that keep their story

A Quote keeps the author's exact words and where they came from. Highlight the sentence that matters and write your thoughts beside it.

![A Quote from Jane Eyre open in a window over the Notes page, with one sentence highlighted and a thought about it.](docs/images/note.webp)

**Years of notes in another app? Paste them in.** Essaynauts sorts a page from Apple Notes or Google Docs into Quotes and Thoughts, matched to their book. You check each one, and you can stop and finish another day.

![Pasted notes about Middlemarch, sorted into Quotes and Thoughts and ready to review.](docs/images/import.webp)

- **Connect ideas.** Link notes and essays, and gather a topic with tags.
- **See your mind change.** Save a dated reflection, then compare it with what you believe months later.

## Write with your sources beside you

Your saved Quotes sit next to the page. Insert one and its reference comes with it.

![An essay with a cited quotation. The sidebar offers saved Quotes to insert.](docs/images/essay.webp)

- **Never misquote.** If quoted words stop matching their source, the sidebar tells you.
- **Beat the blank page.** Start from an outline or a prompt about something in your library.
- **Challenge my thinking.** Pick a claim, get a question about it and weigh it against passages you saved.
- **Write your way.** Switch between formatted text and Markdown, with a dictionary and thesaurus at hand.
- **Take it with you.** Download Markdown, a Word document or a web page to print.

## Find the line you half remember

Press <kbd>Ctrl</kbd>+<kbd>K</kbd> to search your notes, highlights, essays, reflections and library at once. Turn on smart search to find an idea even when you forgot the words.

![Search results for "maker", in one grid of Thoughts, reflections, works and essays.](docs/images/search.webp)

Want a summary? Connect Claude, Ollama Cloud or Ollama. Each point is numbered to the passages behind it, so you can check it. AI is optional, and the rest of the app works without it.

## Watch your library come alive

What a work is about shapes its planet. *Frankenstein* gets a frozen sea, and it changes as you start and finish the book.

![The world of Frankenstein, a frozen planet with icy peaks and two plants.](docs/images/world.webp)

Your essays decide who moves in. The words you use most shape your **Fauna**, so an essay about a detective in the fog can lead to a crow with a key.

![Six pixel-art creatures, each above the words that shaped it, such as a whale carrying a boat for "whale, ocean, obsession, captain".](docs/images/creatures.webp)

Everything comes from built-in designs, including about 500 creatures. Connect AI, and new planets, plants and creatures are made for your works and essays.

| You do this | You find this |
| --- | --- |
| Start or finish a work | **Flora**, a plant for its world |
| Write enough of an essay | **Fauna**, a creature shaped by its words |
| Save your first reflection that uses a Quote from a work | **An artifact** from that work |
| Complete an essay about two or more works | **A celestial event** between two of them |

The **Field Journal** keeps them all. Give a creature a nickname and write down what you notice.

![The Field Journal, open like a book with nicknamed Fauna on the left page and Flora on the right.](docs/images/field-journal.webp)

## Pick up where you left off

Home brings back your draft, the works you are in the middle of and your latest notes. Choose a night or day theme.

![Home in the day theme, with an essay to continue, works in progress and recent notes.](docs/images/home.webp)

**Your library is yours to keep.** It is stored on your computer and works offline. Essays save as you type, one file backs up everything, and you can export all your writing as Markdown. Looking up works and covers uses the internet. If you connect Claude or Ollama Cloud, some of your text and details of your works are sent there. [See what each feature sends](https://github.com/symonr9/essaynauts/wiki/Search-and-summaries#what-a-service-receives).

## Get Essaynauts

### Install on Windows

1. Open the [newest release](https://github.com/symonr9/essaynauts/releases) and download the file that ends in `.exe`.
2. Open it. If Windows says it protected your PC, choose **More info**, then **Run anyway**. The installer is not signed yet.
3. Open Essaynauts from the Start menu.

You need 64-bit Windows 10 or 11, and no administrator rights. To update, run a newer installer. Your library stays.

> **This is an early prototype.** Expect rough edges and keep backups. This page shows the newest version of the code, so a few things here may arrive in the next release.

### Run it from the command line

Use this on macOS or Linux, or to work on the code. The checks run on Windows and Linux, and nobody has recorded a run on macOS yet. You need Git and [Node.js](https://nodejs.org) 24.22.3 with npm 11.

```sh
git clone https://github.com/symonr9/essaynauts.git
cd essaynauts
npm ci
npm run dev:demo
```

The terminal prints a link that works once. Open it within a minute. `dev:demo` starts with a few made-up books, Quotes and essays, and `npm run dev` gives you a library of your own to experiment with.

## Under the hood

Essaynauts is a full-stack TypeScript application that ships as a Windows desktop app.

| Area | Technologies | What they do here |
| --- | --- | --- |
| Frontend | TypeScript, React 19, Next.js 16, CSS | Server-rendered pages, windows over lists, and night and day themes |
| Editor | Tiptap, ProseMirror, micromark | Switches one essay between formatted text and Markdown, with checked citations |
| Backend | Node.js 24, Next.js route handlers, Zod | One validated route table behind a signed local session |
| Data | SQLite, Drizzle ORM | Versioned migrations, crash-safe autosave, backup and restore |
| Search | SQLite FTS5, sqlite-vec, ONNX Runtime | Combines word search with embeddings that run on the reader's computer |
| AI | Claude API, Ollama, JSON schemas | Summaries with numbered sources, note sorting and designs for worlds, all checked before use |
| Graphics | Canvas, procedural generation | Draws planets, plants and creatures as pixel art from a seed and keywords |
| Desktop | C#, WebView2, Inno Setup | A native window, a tray icon and a per-user installer |
| Quality | Jest, Playwright, ESLint, Prettier | More than 1,400 unit and integration tests and about 300 browser tests |
| Delivery | GitHub Actions, npm | Checks in Chromium, Firefox and WebKit, then installs, upgrades and removes the Windows package |

**Engineering highlights**

- **A modular monolith.** Each feature owns its server, client and shared code, and lint rules enforce the boundaries.
- **Documented decisions.** [More than 80 decision records](docs/decisions/README.md) explain the options, trade-offs and reasons to revisit.
- **Tested at scale.** A repeatable run measures a library of [500 books and 10,000 essays](docs/test-suites/10-scalability.md#measure-a-large-library).
- **Security by design.** Local requests are signed and origin-checked, and the [session design](docs/decisions/0049-local-session.md) pairs each threat with a check.

| Read this | To learn about |
| --- | --- |
| [Architecture](docs/architecture.md) | How the parts fit together |
| [Development guide](docs/development.md) | Tests, profiles and the Windows installer |
| [Roadmap](docs/roadmap.md) and [current status](docs/phase-1/README.md#stage-handoff) | What works, what still needs checking and what comes next |
| [Project wiki](docs/wiki/README.md) | Research and answers to common questions |
| [Documentation guide](docs/README.md) | Everything else, including test plans |

Bug reports and suggestions are welcome. Please [discuss substantial changes](CONTRIBUTING.md) before you start, and report security problems [privately](SECURITY.md).

The screenshots show a sample library, not the one `dev:demo` opens. Its covers were drawn for this page.

## License

[MIT](LICENSE)
