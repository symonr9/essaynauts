# Search and summaries

Search looks through your Notes, highlights, essays, reflections and library at once. Press Ctrl+K on any page.

![Search results in a grid, each with its type.](https://raw.githubusercontent.com/symonr9/essaynauts/main/docs/images/search.webp)

## Choose how to match

| Match by | What you get |
| --- | --- |
| Best match | Your words, plus similar ideas |
| Exact words | Only results with every word |
| Similar ideas | Notes about the same thing, in any words |

Until you [turn on smart search](#smart-search), all three compare words only.

Results come in one collection, best match first, and each card names its type. **All types** can show one type alone. **Why this match?** explains each one. **View** shows them as a grid or a list.

## Smart search

Smart search finds ideas close to yours, even when the words are different. It also gives you [suggestions as you write](Essays.md#suggestions-as-you-write).

Open **Settings**, then **Search and AI**, and choose **Turn on smart search**. Essaynauts downloads about 34 MB once and goes through your library in the background. It runs on your computer and uses about 250 MB of memory while it works. It works best in English.

## Summarize what you saved

AI summaries are optional. In **Settings**, under **Search and AI**, choose Claude, Ollama Cloud or Ollama as your AI provider. Search then has a **Summarize** button.

While it works, the page shows each step: finding passages, reading them, then checking quotations against them. The passages in use are marked in your results.

A summary uses at most ten passages and numbers them, so you can check each point. Point at a point, or tap it, to see its passages outlined. Point at a numbered passage to see which points use it. The summary can still misread them, so open a source before you rely on it.

## What a service receives

With Claude or Ollama Cloud, these go to that service when you use them:

| You choose | It receives |
| --- | --- |
| Summarize | Your search and up to ten passages |
| Question from my notes | Your claim and up to six passages |
| Research this work | A work's title, creator and year |
| [Dynamic Fauna](Planets.md#dynamic-and-preset) | An essay's title, up to 40 single words from it and names of earlier Dynamic Fauna |
| [Dynamic planets and Flora](Planets.md#dynamic-and-preset) | The kind, title and creator of the work, or of up to five works for a planet. Up to 40 single words from its description, genre and research, or up to 16 for each work when a planet has several. Names of earlier designs. For Flora, also up to three themes from the app's own list that match your notes. Your notes are never sent |
| [Evolutions and new friendships](Planets.md#friends-and-evolutions) in Dynamic | The designs of the creatures and plants, a creature's rarity and size, the kind of planet and what happened. Lines about earlier friendships. Never a nickname, a title or anything you wrote |
| Sorting imported notes | [The notes and a few names](Import-notes.md#use-ai) |

Saved Anecdotes are left out of passages unless you turn on **Include anecdotes**.

You use your own account with it, which may cost money. Ollama can run on your own computer.
