# Run on macOS or Linux

There is no installer for macOS or Linux yet. You can run Essaynauts from its source and use it in your browser. The project's checks run on Linux. Nobody has recorded a run on macOS yet.

You need Git and [Node.js](https://nodejs.org) 24.22.3 with npm 11.

```sh
git clone https://github.com/symonr9/essaynauts.git
cd essaynauts
npm ci
npm run dev:demo
```

The terminal prints a link that works once. Open it within a minute, or press Enter for a new one. Press Ctrl+C to stop.

| Command | What you get |
| --- | --- |
| `npm run dev:demo` | A few made-up books, Quotes and essays to look around in |
| `npm run dev` | A library of your own that stays between runs |

This runs a development version, so [keep backups](Backups-and-export.md) of anything that matters. The [development guide](https://github.com/symonr9/essaynauts/blob/main/docs/development.md) has more.
