# 0078. Keep Settings short and write as people talk

**Status** Accepted as a direction, details proposed. On 2026-12-29 the maintainer asked for a simpler Settings page and for copy that sounds human, chose the options below and approved the plan. Revises the search modes in [0065](0065-library-search.md) and the folding sections in Settings.

## Context

Settings had nine sections on one page. Rare choices, such as seven sliders and nine import rules, stood beside the theme. The search modes named vectors and RAG, which few readers know. Much of the copy explained how the app works inside or defended an edge case, because it was written to answer a requirement.

## Decision

1. **Five categories, one at a time.** General, Writing, Search and AI, Worlds, and Your data. Each has its own address, so Back and links work. In a narrow window the categories stand above the panel.
2. **Rare choices sit under Advanced.** It starts closed and says **Changed** when something in it differs from the first setting. No setting was removed and nothing stored changed.
3. **Two plain choices for search.** Smart search and AI summaries each say whether they are on. What goes to a provider and who pays stays beside the provider. The terms vector search and RAG stay in the [wiki](../wiki/README.md) and these records.
4. **Every category stays on the page while hidden.** A half-typed key or a running backup is still there on the way back.
5. **Older links still work.** An address from before opens its category, then Advanced when needed.
6. **One voice.** [tone.md](../../tone.md) holds the rules for words in the app.

## Alternatives

| Option | Result |
| --- | --- |
| One short page with folded groups | The smallest change. The reader still scrolls past everything. |
| Remove the rare settings | The shortest page. Readers who changed one would lose it. |
| Keep the three mode tabs | They taught how each mode works. They asked every reader to learn terms before choosing. |

## Trade-offs

A rare setting takes one more press. Find in page reaches only the category that shows. Browsers without the Navigation API keep the open category when the menu link to Settings is pressed again.

## Verification

UI-06, UI-09 and SEARCH-05 in `tests/browser/settings.spec.ts` cover the categories, older links, typed words, narrow windows and each state of search. Revisit if readers cannot find a setting that moved under Advanced.
