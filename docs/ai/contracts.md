# JSON contracts

Use one JSON document per response or example file. They use [JSON Schema 2020-12](https://json-schema.org/draft/2020-12). GroundedAnswer, GroundedQuestion, BookResearch, FaunaDesign, FloraDesign, WorldDesign, FriendLine, NoteSorting and SourceNames come from a generative model and are in use. So is Search reply, which the application writes. Passage, Search preferences, Source results and Match explanation are drafts for a hosted edition.

| Document | Shape | Example data |
| --- | --- | --- |
| Passage | [Schema](schemas/passage.v1.schema.json) | [Example](examples/passage.v1.json) |
| Search preferences | [Schema](schemas/preferences.v1.schema.json) | [Example](examples/preferences.v1.json) |
| Source results | [Schema](schemas/results.v1.schema.json) | [Example](examples/results.v1.json) |
| Match explanation | [Schema](schemas/explanation.v1.schema.json) | [Example](examples/explanation.v1.json) |
| GroundedQuestion | [Schema](schemas/grounded-question.v1.schema.json) | [Example](examples/grounded-question.v1.json) |
| GroundedAnswer | [Schema](schemas/grounded-answer.v1.schema.json) | [Example](examples/grounded-answer.v1.json) |
| BookResearch | [Schema](schemas/book-research.v1.schema.json) | [Example](examples/book-research.v1.json) |
| FaunaDesign | [Schema](schemas/fauna-design.v1.schema.json) | [Example](examples/fauna-design.v1.json) |
| FriendLine | [Schema](schemas/friend-line.v1.schema.json) | [Example](examples/friend-line.v1.json) |
| FloraDesign | [Schema](schemas/flora-design.v1.schema.json) | [Example](examples/flora-design.v1.json) |
| WorldDesign | [Schema](schemas/world-design.v1.schema.json) | [Example](examples/world-design.v1.json) |
| NoteSorting | [Schema](schemas/note-sorting.v2.schema.json) | [Example](examples/note-sorting.v2.json) |
| SourceNames | [Schema](schemas/source-names.v1.schema.json) | [Example](examples/source-names.v1.json) |
| Search reply | [Schema](schemas/search-reply.v1.schema.json) | [Example](examples/search-reply.v1.json) |

## Read the example

The example uses a short excerpt from [Victor Hugo, *Les Misérables*, Part One, Book Two, Chapter XII](https://www.gutenberg.org/files/135/135-h/135-h.htm). The IDs, reader note and scores are synthetic. The highlight occupies [0, 88) in UTF-16 code units and contains the phrase “your candlesticks”. The reader’s note links the highlight to an act of mercy. The ranked page shows the sentence once. The explanation joins by result ID and revision and illustrates the reader turning scores on after a search. The request maps `source_1` to the bishop’s words in revision 2. The model can refer to that ID only within this request. The note helped find the highlight, but the reader selected only the quotation for generation. A question about the word “your” fits that scope. A claim about the theft would require additional evidence. Reject unsupported claims even when the reference resolves.

## Check meaning after shape

Select a known schema before parsing. Reject oversized responses, duplicate keys, unknown versions, extra fields and surrounding Markdown. Validate before using any value. Check these rules in application code as well.

- **Passage** — Require unique IDs, valid parent links and exact ranges. Resolve the edition against the book. A missing location stays absent. A note without a highlight in this document belongs to the passage.
- **Preferences** — Require weights totaling 100. Apply them to Balanced and Custom. Exact ignores weights. Explore uses a separately versioned preset. Validate presets against the versioned local configuration offline. A hosted service independently validates them against its own configuration. Permissions live separately.
- **Results** — Verify identity, type, revision, source text and access for every item. All quotes excludes notes and uses pagination. Ranked results use array order and a null cursor. A standalone note needs no passage ID.
- **Explanation** — Compute points locally for offline ranking and on the server for hosted ranking. Round their sum once. Omit score and points together when hidden and suppress both for a pure keyword ordering without a calibrated scale. Invalidate on a change of account, source revision or search configuration.
- **GroundedQuestion** — Select v1 outside the payload. Reject blank strings and unmapped references. Check the requested scope, including distinct books where required. Render fields as plain text and label the connection as a model interpretation. Load quotations from saved records only. Schema validity alone cannot establish that a question fits the evidence.

- **GroundedAnswer** — Each point names one to four passages. Refuse the reply when a name is unknown or when a quotation of three words or more is not in those passages. No points and a sentence in `missing` means the passages do not answer.
- **BookResearch** — Keep nothing when `known` is false. The names shape planets and Flora, and single words from them can go into a Dynamic request. They are never shown as facts from the work. The request names the medium, and the year for anything but a book, so a film is not mistaken for its novel.
- **FaunaDesign** — Refuse text with a link, markup or a hidden character. Each `color` is a place in `colors`. Each shape takes a set number of values. Refuse a picture that is a speck, a block or one color, and one whose name or shape is already in the collection. `power` is required for a Rare or Mythical creature and dropped for a Common one.
- **Evolution** — A reply has the shape of FaunaDesign and follows its rules. Refuse one whose outline is too close to the form before, that loses the body color or more than one of its first three colors, or that gains or loses its eyes. After two refusals the form is drawn on the device.
- **FriendLine** — One line of at most 180 characters. It has to use `{a}` and `{b}`, which stand for names the model is never told. Refuse other braces, links, markup and hidden characters. After two refusals the built-in line stays.
- **FloraDesign** — The rules for FaunaDesign apply. It has no eyes.
- **WorldDesign** — Refuse the same kinds of text. Each `color` is a place in `colors`. Refuse land and sea that look alike, a thing that is a speck, markings that hide the land and a name another planet has.
- **NoteSorting** — The reply names lines and holds no text of a Note. [The checks](../note-import.md#checks) come after the shape. Its example file holds a request and a reply. The app sends a refused reply’s faults back once.
- **SourceNames** — Each name must stand in the first lines of its source. One that does not is dropped, and the reader checks the rest. A long list goes in parts, and a part without a usable reply leaves only its own names to the reader. Its example file holds a request and a reply.
- **Search reply** — Results are already in order. `score` orders them and says nothing about truth. `byMeaning` is false when only words were compared.

In NoteSorting, a flag such as `check_kind` marks a Note as unclear, and `under` names the line a smaller bullet stands below. The app turns flags into [questions with fixed words](../decisions/0084-questions-about-imported-notes.md). A reply cannot hold a question.

A malformed model reply is dropped. Only NoteSorting, the three designs and FriendLine are asked for again, once. `tests/unit/answers.test.ts` checks that GroundedAnswer, GroundedQuestion and BookResearch match the code. `tests/unit/note-sorting.test.ts` and `tests/unit/note-sources.test.ts` do so for NoteSorting and SourceNames, `tests/unit/designs.test.ts` for FaunaDesign and FriendLine, and `tests/unit/world-designs.test.ts` for FloraDesign and WorldDesign.

For incompatible changes, add a new version alongside the old one. Update the [decision](../decisions/0019-json-output.md), fixtures and [planned validation tests](../test-suites/04-reading-prompts.md) together. Use synthetic reader data throughout.
