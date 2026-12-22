# Search and AI settings

A reader who remembers a phrase may want exact wording first. Someone exploring a theme may prefer connections across books. All three layouts below support the same [proposed preferences](../decisions/0026-preferences.md). The app has the three presets on its search page and none of these layouts yet.

## Option A. Presets first

```text
Settings / Search and AI
Search style          [ Balanced          v ]
Show relevance score  [ Off ]
Results per search    [ 5                 v ]
[ Customize ranking ]   [ Review activity ]
[ Manage permissions ]
```

This keeps setup short. Custom weights live on a second screen, which makes the effect of a change harder to see.

## Option B. Expandable controls

```text
Settings / Search and AI
Search style   ( ) Exact words  (•) Balanced  ( ) Explore themes
Include        [x] Passages   [x] Highlights   [x] Notes
Show relevance score   [ Off ]        Results   [ 5 v ]

v Fine-tune ranking                         Custom
  Meaning            45%       Wording           25%
  Reader emphasis    15%       Matching tags     10%
  Essay context       5%       Total            100%
  [ Preview on this search ]    [ Restore balanced ]

> Permissions and data use
> Activity and history
[ Cancel ]                                  [ Save preferences ]
```

**Recommended.** Keep the advanced section collapsed initially. Show a number input beside each slider, support keyboard editing and announce the total. Preview the order on the same candidate set without another provider request. Explain any unavailable inputs. Keep the current results until the reader applies the preview.

## Option C. Compare two rankings

```text
Settings / Search and AI / Compare
Current • Balanced             Preview • Exact words
1  The candlesticks            1  A plea for mercy
2  A plea for mercy            2  The candlesticks
[ Why did these move? ]        [ Apply to this search ]
[ Discard ]                    [ Save as my default ]
```

This helps readers investigate a surprising match. It takes more space and needs a stacked view on small screens. Compare only authorized candidates from the same search. Explain changes in words even when scores are hidden.

## Reusing earlier writing

Let the reader choose which previous essays local search may use. Give unfinished drafts a separate control. Exclude recovery copies. A backlink, local search permission or an earlier model request never authorizes sending text for a new purpose. Anecdotes are private and available to local lookup. Require separate opt-ins for sidebar suggestions and external processing. Selecting Notes in a ranking preset grants neither. Preview suggested edits and require explicit acceptance before saving. Keep [history and removal controls](../decisions/0032-notes-and-essays.md) available without a model.

## Defaults and overrides

Start with Balanced, all three types, five results and hidden scores. Offer three, five or ten results. Exact words uses keyword order. Explore themes gives meaning more weight. Editing a weight switches to Custom. Require five nonnegative percentages totaling 100 and at least one type. **Restore balanced** resets only the ranking. A one-search override expires with that search. Store saved defaults per account.

**Show relevance score** changes only the label. Keep **Why this match?** available either way. With scores hidden, omit numbers from the card and explanation. Enabling scores must preserve the order, focus and selected result. Search filters and weights never grant permission to process a source.

## Why this match?

```text
“My friend,” resumed the Bishop, “before you go, here are your candlesticks. Take them.”
Les Misérables · Victor Hugo · Project Gutenberg · I, II, XII
Saved from pasted text → highlighted sentence → matched through your note
You highlighted this line and linked the book to this essay.
[ Open paragraph ]   [ See ranking details ]   [ Cite sentence ]
```

With scores enabled, show the [61-point breakdown](README.md#rank-search-results), active preset, omitted signals, index version and any fallback. Let the reader follow the passage revision back to its saved location. Keep the detailed explanation in the current session by default.

Under **Permissions and data use**, explain what leaves the device and who processes it before asking separately for semantic indexing, query or draft processing, and question generation. Start external processing off. Revocation stops new dispatches and invalidates pending results. Remove affected derived data and exclude it from lookup immediately.

Under **Activity and history**, show when a setting changed, the old and new values and whether a search used keywords, embeddings or generation. Propose optional private search history for seven days with **Clear history**. Store references and configuration only. Recheck access on open and remove unavailable links. Never promise to reproduce an expired result.

Keep a separate restricted audit record for permission changes and provider attempts. Record server time, authenticated actor, attempt ID, purpose, consent revision, configuration version and outcome. Distinguish denied, sent, uncertain and accepted attempts. Prevent client edits and duplicate acceptance. Exclude text, vectors, prompts and model output from diagnostics and audit events. Define and disclose audit retention and deletion rules before launch. Clearing reader history must explain which audit events remain.
