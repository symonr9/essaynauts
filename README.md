# Essaynauts

Essaynauts is an open-source writing application for readers who want to turn their notes and saved passages into essays. Its goal is to help readers think critically, test their arguments against what they’ve read and develop their own judgment over time.

**In development.** [Phase 1](docs/phase-1/README.md) is an offline desktop product starting on Windows. [Next.js runs locally with SQLite and Drizzle](docs/decisions/0037-local-nextjs-sqlite.md). The first editor milestone is a private editor that saves drafts on the device, reopens them offline, and exports Markdown. The main reader journey runs from a checkout and from a test installation on a development computer. The [stage status](docs/phase-1/README.md#stage-handoff) lists what people still need to check before a release. Follow the [development guide](docs/development.md#start-the-application) to try it.

In v1, connect [Notes and Essays](docs/decisions/0032-notes-and-essays.md) around a subject, follow backlinks and compare dated reflections. In [Book Worlds](docs/decisions/0033-flora-and-fauna.md), reading adds Flora and each essay starts with a silhouette. [Unlock its Fauna](docs/decisions/0042-personal-worlds.md) at your writing minimum, even before marking the essay complete.

## From reading to writing

Suppose you’re comparing loyalty in two novels. You remember a character breaking a promise to protect a friend, but you can’t recall the exact words. The writing sidebar finds the passage by any words you remember or through the subjects you linked to it. You can then check the wording, confirm the edition and page, and cite it in your draft.

1. **Build a library.** Add books individually or import a Goodreads CSV. Save quotations, [highlight a sentence in a scanned paragraph](docs/ai/README.md), and keep your own observations alongside the source.
2. **Find a starting point.** Start with a blank page or try an [offline question or writing exercise](docs/decisions/0043-writing-invitations.md). Inspect the selected titles or saved passages behind the invitation.
3. **Write with your sources in view.** Search your notes, compare passages, and add citations as you draft. These writing tools work with models turned off.
4. **[Challenge my thinking](docs/decisions/0027-challenge-my-thinking.md).** Does breaking a promise always show disloyalty? Revisit the scene, consider whose trust the character protected and decide whether your argument still holds. This is a core v1 feature, usable offline without AI.
5. **Keep a copy.** Continue writing offline and export a readable Markdown file. Later, optional sync will let you move between devices and recover conflicting edits.

## Book Worlds and the Field Journal

Book Worlds lets you explore your library as a map, a grid, cards or a list. On the map, each book appears as a planet. Books in a series orbit the same star in volume order.

Each reader discovers a different planet shaped by the book. Its [landscape changes as you read](docs/decisions/0044-living-worlds.md). A flower you discovered earlier might become a shelter for a creature you meet while writing. The Field Journal gives you a private place to record observations. A collapsible header above each draft shows the planets for the books you’re writing about.

## Project documentation

The [roadmap](docs/roadmap.md) outlines six milestones leading to a private pilot. The [decision records](docs/decisions/README.md) explain choices such as how to preserve conflicting edits. The [documentation guide](docs/README.md) connects those choices to the test plans and the checks you can run today.

Read the [project wiki](docs/wiki/README.md) for research and worked examples behind these decisions.

## Feedback

Essaynauts is independently maintained. Bug reports and suggestions are welcome. Please [discuss substantial changes](CONTRIBUTING.md) before starting work. For security concerns, follow the [private reporting guidance](SECURITY.md).

## License

[MIT](LICENSE)
