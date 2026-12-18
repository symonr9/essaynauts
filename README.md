# Essaynauts

Essaynauts is an open-source writing application for readers who want to turn their notes and saved passages into essays. Its goal is to help readers think critically, test their arguments against what they’ve read and develop their own judgment over time.

**In development.** The first milestone is a private editor that saves drafts on the device, reopens them offline, and exports Markdown. There is no runnable application yet.

In v1, connect [Notes and Essays](docs/decisions/0032-notes-and-essays.md) around a subject, follow backlinks and compare dated reflections. In [Book Worlds](docs/decisions/0033-flora-and-fauna.md), reading adds Flora and each completed essay adds one Fauna entry to your Field Journal.

## From reading to writing

Suppose you’re comparing loyalty in two novels. You remember a character breaking a promise to protect a friend, but you can’t recall the exact words. The writing sidebar is designed to find the passage you saved, even if it never mentions loyalty. You could then check the wording, confirm the edition and page, and cite it in your draft.

1. **Build a library.** Add books individually or import a Goodreads CSV. Save quotations, [highlight a sentence in a scanned paragraph](docs/ai/README.md), and keep your own observations alongside the source.
2. **Find a question.** Start with a blank page or explore prompts based on a few books or a period of reading. Each source-based prompt lets you inspect the passages behind it.
3. **Write with your sources in view.** Search your notes, compare passages, and add citations as you draft. Optional AI features suggest questions and related sources. You write the essay.
4. **[Challenge my thinking](docs/decisions/0027-challenge-my-thinking.md).** Does breaking a promise always show disloyalty? Revisit the scene, consider whose trust the character protected and decide whether your argument still holds. This is a core v1 feature, usable offline without AI.
5. **Keep a copy.** Continue writing offline and export a readable Markdown file. Later, optional sync will let you move between devices and recover conflicting edits.

## Book Worlds and the Field Journal

Book Worlds is a planned way to explore your library as a map, a grid, or a set of cards. On the map, each book appears as a planet. Books in a series orbit the same star in volume order.

Each planet has a plant and a creature to discover. The Field Journal gives you a private place to record observations. A collapsible header above each draft shows the planets for the books you’re writing about.

## Project documentation

The [roadmap](docs/roadmap.md) outlines six milestones leading to a private pilot. The [decision records](docs/decisions/README.md) explain choices such as how to preserve conflicting edits. The [documentation guide](docs/README.md) connects those choices to the test plans and the checks you can run today.

Read the [project wiki](docs/wiki/README.md) for research and worked examples behind these decisions.

## Feedback

Essaynauts is independently maintained. Bug reports and suggestions are welcome. Please [discuss substantial changes](CONTRIBUTING.md) before starting work. For security concerns, follow the [private reporting guidance](SECURITY.md).

## License

[MIT](LICENSE)
