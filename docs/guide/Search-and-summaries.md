# Search and summaries

Search looks through your Notes, highlights, essays, reflections and library at once. Press Ctrl+K on any page.

![Search results in a grid, each with its type.](https://raw.githubusercontent.com/symonr9/essaynauts/main/docs/images/search.webp)

## Choose how to match

| Match by | What you get |
| --- | --- |
| Words and meaning | Your words, and ideas close to them |
| Exact words | Only results with every word |
| Themes | Ideas that match, whatever the wording |

Until you [download the search model](#search-by-meaning), **Words and meaning** and **Themes** compare words only.

Results come in one collection, best match first, and each card names its type. **All types** can show one type alone. **Why this match?** explains each one. **View** shows them as a grid or a list.

## See which mode you use

Open **Settings**, then **Search and summaries**. Each tab is a mode and builds on the one before. The one you use now is marked **Active**.

| Mode | What it adds | What it needs |
| --- | --- | --- |
| Words | Finds the words you type | Nothing |
| Meaning | The same idea in other words, and [sources as you write](Essays.md#see-sources-as-you-write) | The search model |
| Meaning and answers | Summaries, and questions from your Notes | Claude, Ollama Cloud or Ollama |

## Search by meaning

Meaning needs a search model, a download of about 34 MB. Choose **Meaning** in the tabs above and download it. Essaynauts then goes through your library in the background. The model runs on your computer and uses about 250 MB of memory while it works.

## Summarize what you saved

Summaries are optional. Choose Claude, Ollama Cloud or Ollama under **Meaning and answers**. Search then has a **Summarize** button.

While it works, the page shows each step: finding passages, reading them, then checking quotations against them. The passages in use are marked in your results.

A summary uses at most ten passages and numbers them, so you can check each point. Point at a point, or tap it, to see its passages outlined. Point at a numbered passage to see which points use it. The summary can still misread them, so open a source before you rely on it.

## What a service receives

With Claude or Ollama Cloud, these go to that service when you use them:

| You choose | It receives |
| --- | --- |
| Summarize | Your search and up to ten passages |
| Question from my Notes | Your claim and up to six passages |
| Research this world | A work's title, creator and year |
| Sorting imported notes | [The notes and a few names](Import-notes.md#use-a-model) |

Saved Anecdotes are left out of passages unless you choose **Use my Anecdotes too**.

You use your own account with it, which may cost money. Ollama can run on your own computer.
