# Product terminology

Use these terms in the interface, documentation, code, and tests. Keep existing import fields and stored identifiers compatible when wording changes.

In the app, ordinary things take lowercase: notes, quotes, thoughts, anecdotes, essays and works. Flora, Fauna and Field Journal keep their capitals. Records from before 2026-12-29 may still capitalize the others.

## Reading

| Term | Meaning |
| --- | --- |
| Work | Anything in the reader’s library. Its medium is a book, movie, TV show, game, article or talk. Code and storage call every work a `book`. See [Decision 0067](decisions/0067-other-media.md). |
| Article | A work of the article medium, kept with the address of its page. A Link Note is only a reference and has no rating and never counts toward a planet. See [Decision 0069](decisions/0069-articles.md). |
| Talk | A work that is heard: a podcast, sermon, lecture, interview or video. A podcast is one work, and an episode is a place in it. See [Decision 0072](decisions/0072-talks.md). |
| Book | A work of the book medium. A book can have several editions. |
| Edition | A particular publication of a book. Page numbers and ISBNs belong to the edition. Other media say Version, such as a director’s cut. |
| Planet | A place found by adding works to the library, shaped by the works that led to it. Flora and Fauna live there. Code, storage and older records also say world. See [Decision 0088](decisions/0088-planets.md). |
| Flora | Plants that grow from the Notes on a work. The first Note plants a seed and the last one completes the plant. Each represents a unique species in that collection. |
| Fauna | Creatures previewed as silhouettes and unlocked once per eligible essay, even while drafting. Each represents a unique species in that collection, with a species name that changes only when it evolves, and an optional nickname. |
| Find | A plant, creature, artifact or celestial event the reader has. A plant or creature without a planet is not placed yet. |
| Artifact | An object found with the first saved reflection that rests on a Quote from a work. |
| Celestial event | A sight found by completing an essay about two or more works. |
| Log | What has happened on a planet, newest first. A big moment is an evolution, a new friendship or an arrival. See [Decision 0089](decisions/0089-life-on-planets.md). |
| Form | One of up to three looks of a creature. It evolves into the next, and every form is kept. |
| Friends | Two finds with five good meetings on a planet. They stay friends when one moves away. |
| Field Journal | The reader’s private collection of discoveries and observations. Two facing pages are a spread. |
| Backlink | An incoming link from another record the reader can access. |
| Intellectual history | Dated reflections the reader deliberately saves to revisit how their thinking developed. |
| Passage | The exact words saved from a source. The quote bank collects these passages. |
| Highlight | A sentence or phrase selected within a saved passage. It keeps a link to the surrounding text. |
| Note | A Thought, Quote, Anecdote or Link. A Note can belong to several works while retaining its original source. |
| Smart search | Finding ideas by meaning with a model on the computer. The app never says vector or semantic search. |
| AI summaries | Short answers from the reader’s own notes, written by the AI provider they chose. |
| Prompt | A writing invitation, such as a question or a short exercise. A prompt can refer to several works. |
| Citation | A reference from an essay to a source, including the original edition and location when known. |

Changing the preferred edition of a book leaves existing citations tied to the edition used by the writer. See [LIB-02](test-suites/02-library-and-imports.md#books-quotes-and-tags).

## Writing

| Term | Meaning |
| --- | --- |
| Essay | A piece of writing, optionally a Review, Character study, Literary analysis, Exploratory essay or Personal essay. |
| Mini-essay | An essay with a removable 500-word target. Writing can continue past the target. |
| Outline | A set of headings an essay can begin from. Hints stay beside the text. |
| Source | In [Import notes](note-import.md), one part of a long paste and the work or talk it is from. |
| Draft | The initial progress state of an essay. A completed essay also stays editable. See [essay completion](decisions/0035-essay-completion.md). |
| Trash | Private holding area for removed writing that the reader can restore or permanently delete. |
| Revision | A recorded state of a draft that can be identified later. |
| Backup | One file that holds the whole library. The reader keeps it and can restore from it. |
| Recovery copy | A private copy that preserves work the application could not merge safely. |
| Saved | The device has committed the current draft to local storage. |
| Synced | The service has acknowledged all saved changes, including any changes preserved in a recovery copy disclosed to the writer. |
| Published | The writer has approved a particular revision and that version is publicly available. Later edits remain private. |

See the [architecture decisions](decisions/README.md) and [public sharing cases](test-suites/08-public-sharing.md).
