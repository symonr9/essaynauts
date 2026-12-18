# JSON contracts

Use one JSON document per response or example file. These v1 drafts use [JSON Schema 2020-12](https://json-schema.org/draft/2020-12). Only GroundedQuestion comes from a generative model. The application owns the other four documents.

| Document | Shape | Example data |
| --- | --- | --- |
| Passage | [Schema](schemas/passage.v1.schema.json) | [Example](examples/passage.v1.json) |
| Search preferences | [Schema](schemas/preferences.v1.schema.json) | [Example](examples/preferences.v1.json) |
| Source results | [Schema](schemas/results.v1.schema.json) | [Example](examples/results.v1.json) |
| Match explanation | [Schema](schemas/explanation.v1.schema.json) | [Example](examples/explanation.v1.json) |
| GroundedQuestion | [Schema](schemas/grounded-question.v1.schema.json) | [Example](examples/grounded-question.v1.json) |

## Read the example

The example uses a short excerpt from [Victor Hugo, *Les Misérables*, Part One, Book Two, Chapter XII](https://www.gutenberg.org/files/135/135-h/135-h.htm). The IDs, reader note and scores are synthetic. The highlight occupies [0, 88) in UTF-16 code units and contains the phrase “your candlesticks”. The reader’s note links the highlight to an act of mercy. The ranked page shows the sentence once. The explanation joins by result ID and revision and illustrates the reader turning scores on after a search. The request maps `source_1` to the bishop’s words in revision 2. The model can refer to that ID only within this request. The note helped find the highlight, but the reader selected only the quotation for generation. A question about the word “your” fits that scope. A claim about the theft would require additional evidence. Reject unsupported claims even when the reference resolves.

## Check meaning after shape

Select a known schema before parsing. Reject oversized responses, duplicate keys, unknown versions, extra fields and surrounding Markdown. Validate before using any value. Check these rules in application code as well.

- **Passage** — Require unique IDs, valid parent links and exact ranges. Resolve the edition against the book. A missing location stays absent. A note without a highlight in this document belongs to the passage.
- **Preferences** — Require weights totaling 100. Apply them to Balanced and Custom. Exact ignores weights. Explore uses a separately versioned preset. Validate presets against the versioned local configuration offline. A hosted service independently validates them against its own configuration. Permissions live separately.
- **Results** — Verify identity, type, revision, source text and access for every item. All quotes excludes notes and uses pagination. Ranked results use array order and a null cursor. A standalone note needs no passage ID.
- **Explanation** — Compute points locally for offline ranking and on the server for hosted ranking. Round their sum once. Omit score and points together when hidden and suppress both for a pure keyword ordering without a calibrated scale. Invalidate on a change of account, source revision or search configuration.
- **GroundedQuestion** — Select v1 outside the payload. Reject blank strings and unmapped references. Check the requested scope, including distinct books where required. Render fields as plain text and label the connection as a model interpretation. Load quotations from saved records only. Schema validity alone cannot establish that a question fits the evidence.

For incompatible changes, add a new version alongside the old one. Update the [decision](../decisions/0019-json-output.md), fixtures and [planned validation tests](../test-suites/04-reading-prompts.md) together. Use synthetic reader data throughout.
