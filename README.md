# Essaynauts

![Pixel art planets around the name Essaynauts and the line Make something of what you read](docs/images/banner.webp)

Essaynauts is an open-source app that helps you turn what you read, watch and play into essays. Keep your library, quotes and notes beside your draft, test your arguments against them, and watch each work grow into a small pixel art world.

[Get started](#get-started) · [What you can do](#what-you-can-do) · [Roadmap](#roadmap) · [Documentation](docs/README.md)

![The library as a star map, with a different planet for each book and movie](docs/images/library-map.webp)

> **In development.** The app works from start to finish, but nothing has been released yet. You build it from source, and saved formats may still change. The [current handoff](docs/phase-1/stage-1h.md) lists what is left to check.

## Who it is for

- **Readers who want to do more than rate a book.** Work out what you think and keep the passages that led you there.
- **Essayists, reviewers and bloggers.** Draft with your sources beside you, then take the essay with you as Markdown, a Word document or a web page.
- **Students and book clubs.** Collect quotes with their chapter and page, compare works and find a question worth answering.
- **People who write about more than books.** Movies, TV shows, games and articles sit in the same library.
- **Anyone who finds a blank page hard.** Start from a prompt or an outline, and unlock a creature at 500 words or a minimum you choose.

It is made for one person writing on one computer. It has no shared editing, sync or mobile app, and it does not write essays for you.

## What you can do

### Write with your sources beside you

Write visually or in Markdown. The sidebar finds your quotes and notes, adds a quote with its source, looks up words and shows the works an essay is about. Drafts save as you type.

![An essay about Frankenstein and The Secret Garden, with a new creature and a star shower in the sidebar](docs/images/essay-editor.webp)

### Challenge your own thinking

Select a claim and Essaynauts asks a question about it. Here it notices the word “always”. Answer it, look at what you saved on the subject, or keep a dated reflection to compare with later. These questions use no AI.

![A selected claim in an essay, and a question about the word always](docs/images/challenge.webp)

### Find a place to start

Get a question or a short exercise about something in your library. Search looks through your quotes, notes and essays together, and can explain each match.

| A prompt about one book | A search across everything |
| --- | --- |
| ![A prompt asking for a book in exactly fifty words](docs/images/prompts.webp) | ![Search results for the word care from notes, quotes and essays](docs/images/search.webp) |

### Build a library

Add works by hand, search for their details, or import files from Goodreads, Letterboxd and IMDb. Add an article from its link. Browse everything as a map, a grid, cards or a list.

![Library cards with a planet, rating and residents for each work](docs/images/library-cards.webp)

### Explore the worlds you make

Each work becomes a planet shaped by its details. An article gets one when you start or finish it. Starting and finishing a work grows Flora, and a long enough essay unlocks its Fauna. Your first reflection on a quote from a work turns up an artifact, and completing an essay about two or more works brings a celestial event.

![Twelve discoveries, including a snail, a lizard, a star shower, a lantern and several plants](docs/images/discoveries.webp)

| A world | The Field Journal | A closer look |
| --- | --- | --- |
| ![The world of The Secret Garden, covered in flowers](docs/images/world.webp) | ![Fauna and Flora on facing journal pages](docs/images/field-journal.webp) | ![The natural history of a Ticket Snail](docs/images/specimen.webp) |

### Choose night or day

| Night | Day |
| --- | --- |
| ![Home in the night theme](docs/images/home-night.webp) | ![Home in the day theme](docs/images/home-day.webp) |

### Optional extras

- **Search by meaning.** Download a 34 MB model in Settings to find a passage when you only remember the idea.
- **Summarize what you saved.** Connect Claude, Ollama Cloud or Ollama to sum up the passages a search finds, with their sources, or to get a question based on your notes. This has been tested only with stand-ins for those services.
- **Back up.** Save the whole library to one file, restore it, or turn on daily backups.

Only Claude and Ollama Cloud need an account. Looking up a work, reading an article’s details and finding covers need a connection. Writing, your library, word search and backups work offline.

## Get started

| System | How it runs | Status |
| --- | --- | --- |
| Windows, 64-bit | An installed app with its own window, or from source | Built and tested automatically. Not yet tried on a clean computer. |
| Linux | From source, in your browser | Tested automatically on Ubuntu |
| macOS | From source, in your browser | Expected to work, but not tested |

First install [Git](https://git-scm.com/downloads) and [Node.js 24.22.3](https://nodejs.org/en/download/archive/v24), which includes npm. You need no database or Docker.

### Windows

To install the app, run these commands in Command Prompt. The installer builds only with the exact Node.js version above, from nodejs.org.

```bat
git clone https://github.com/symonr9/essaynauts.git
cd essaynauts
npm ci
npm run package:windows
```

Then open the installer from the `dist` folder. It is not signed, so Windows may show a warning. Essaynauts uses WebView2, which Windows 11 includes. Without it, the app opens in your browser.

To try it without installing, replace the last command with `npm run dev`.

### macOS

Run these commands in Terminal:

```sh
git clone https://github.com/symonr9/essaynauts.git
cd essaynauts
npm ci
npm run dev
```

### Linux

Run these commands in a terminal:

```sh
git clone https://github.com/symonr9/essaynauts.git
cd essaynauts
npm ci
npm run dev
```

### Open it in your browser

`npm run dev` prints a link. Open it within a minute. It works once. Press Enter in the terminal for a new link and Ctrl+C to stop.

Your library stays between runs. To look around with sample data first, use `npm run dev:demo`. A library made from source is separate from the one in the installed Windows app. Make a backup in Settings before you update.

The [development guide](docs/development.md) covers tests, other profiles and building the installer.

## Roadmap

| Stage | What it brings | State |
| --- | --- | --- |
| Write | Editor, citations, outlines, and export to Markdown, Word and web pages | Built |
| Library | Books, movies, TV shows, games and articles, with imports, notes and subjects | Built |
| Think | Prompts, Challenge my thinking, search and optional summaries | Built |
| Explore | Planets, Flora, Fauna, artifacts, celestial events and the Field Journal | Built |
| First release | Checks on a clean Windows computer and with a screen reader, a signed installer and settled file formats | Next |
| Sync and private pilot | Continue on another device and keep both versions when edits overlap | Planned |
| Ideas | More discoveries, public sharing, mobile capture and self-hosting | Under consideration |
| Further off | Podcasts and reading articles in the app | No plan yet |

The [full roadmap](docs/roadmap.md) links each milestone to its test plan.

## How it is built

Essaynauts is a [Next.js](https://nextjs.org) and React app in TypeScript. It runs on your computer and keeps your library in SQLite through Drizzle. The editor uses Tiptap. Jest and Playwright test it. See the [architecture](docs/architecture.md), the [decision records](docs/decisions/README.md) and the [project wiki](docs/wiki/README.md).

## Feedback

Essaynauts is independently maintained. Bug reports and suggestions are welcome. Please [discuss substantial changes](CONTRIBUTING.md) before starting work. For security concerns, follow the [private reporting guidance](SECURITY.md).

## License

[MIT](LICENSE)
