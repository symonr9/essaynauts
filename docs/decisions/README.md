# Essaynauts decision records

This catalog tracks product, architecture, and engineering decisions. Each record explains the problem, the choice, its costs, and how to check the outcome. See the [architecture overview](../architecture.md) for the editor design.

| Record | Status | Question |
| --- | --- | --- |
| [0001. Local saves](0001-local-saves.md) | Accepted | When can the editor confirm a save? |
| [0002. Conflict recovery](0002-conflict-recovery.md) | Accepted | What happens when two devices edit the same block? |
| [0003. Optional services](0003-optional-services.md) | Proposed | What can leave the editor when a reader asks for suggestions? |
| [0004. Published revisions](0004-published-revisions.md) | Accepted | How can a writer keep editing privately after sharing an essay? |
| [0005. Library imports](0005-library-imports.md) | Accepted | How do Goodreads conflicts and historical discoveries work? |
| [0006. Authorship](0006-authorship.md) | Accepted | Where does writing assistance end? |
| [0007. Public repository](0007-public-repository.md) | Accepted | How can reviewers follow the project without access to private notes? |
| [0008. Test plans](0008-test-plans.md) | Accepted | What does a passing repository check prove? |
| [0009. npm](0009-npm.md) | Accepted | Which package manager will the application use locally and in CI? |
| [0010. Jest](0010-jest.md) | Accepted | Which application tests belong in Jest and which need a browser? |
| [0011. Optional Docker](0011-optional-docker.md) | Accepted | Can developers run the application locally without Docker? |
| [0012. Application and workers](0012-application-workers.md) | Modular monolith accepted, workers proposed | How can saves continue during a large import? |
| [0013. Large collections](0013-large-collections.md) | Proposed | How much of a library should the browser fetch and render? |
| [0014. Retrieval](0014-retrieval.md) | Proposed | When do semantic matches improve on keyword search? |
| [0015. Revision storage](0015-revision-storage.md) | Local recovery accepted, encoding proposed | When do drafts save and which recovery points survive? |
| [0016. Performance budgets](0016-performance-budgets.md) | Planning targets accepted | How will the team measure responsiveness? |
| [0017. World generation](0017-world-generation.md) | Partly superseded by 0033 and 0042 | How can a reader’s discoveries survive a cache rebuild? |
| [0018. First-class highlights](0018-highlights.md) | Accepted | How can a reader save one phrase inside a paragraph? |
| [0019. Structured JSON output](0019-json-output.md) | Accepted | How can software reliably find each quote and its source? |
| [0020. Hybrid ranking](0020-ranking.md) | Proposed | How should exact phrases compete with remembered ideas? |
| [0021. Indexing short selections](0021-indexing.md) | Proposed | How much context does a short phrase need? |
| [0022. Quote attribution](0022-attribution.md) | Proposed | Where do the words on a result card come from? |
| [0023. Capture from a scan](0023-capture.md) | Proposed | When should a scan enter the quote bank? |
| [0024. Retrieval evaluation](0024-evaluation.md) | Proposed | What would justify semantic search? |
| [0025. Choosing when to use AI](0025-rag.md) | Accepted | When do search, RAG or a maintained wiki justify their cost? |
| [0026. Reader control and traceability](0026-preferences.md) | Proposed | How can a reader understand and adjust a match? |
| [0027. Challenge my thinking](0027-challenge-my-thinking.md) | Accepted for Phase 1F | How can readers test an argument and revisit their reasoning? |
| [0028. Personal wiki](0028-personal-wiki.md) | Superseded by 0032 | How can readers follow backlinks and revisit their intellectual history? |
| [0029. Copyright](0029-copyright.md) | Accepted for private notebooks and hosting plans | What stays private and what must happen before publishing excerpts? |
| [0030. Project wiki](0030-project-wiki.md) | Accepted | How do agents maintain reviewed public evidence across tools? |
| [0031. Main branch protection](0031-main-protection.md) | Accepted | Who can push directly and when does CI gate a change? |
| [0032. Notes and Essays](0032-notes-and-essays.md) | Accepted | How do readers connect writing without maintaining a separate wiki? |
| [0033. Flora and Fauna](0033-flora-and-fauna.md) | Amended by 0042 and 0088 | How do readers discover Flora and Fauna, and [what should the sprites look like](0033-flora-and-fauna.md#pixel-art-for-flora-and-fauna)? |
| [0034. Local desktop product](0034-local-desktop.md) | Accepted scope | What must work without a network or account? |
| [0035. Essay completion](0035-essay-completion.md) | Accepted eligibility and transitions | When can a writer mark an essay complete? |
| [0036. Agent crew](0036-agent-crew.md) | Accepted | How do assistants share review roles while keeping preferences local? |
| [0037. Local Next.js, SQLite and Drizzle](0037-local-nextjs-sqlite.md) | Accepted for Phase 1 | How can a local install support a later hosted edition? |
| [0038. Browser launcher and tray](0038-browser-launcher.md) | Accepted for Windows | How do readers install, open and quit Essaynauts? |
| [0039. Development profiles](0039-development-profiles.md) | Accepted for Phase 1 | How can development use a private copy without changing the installed library? |
| [0040. Archive and Trash](0040-trash.md) | Accepted for Phase 1 | How can readers restore deleted writing without losing related work? |
| [0041. Prototype and reusable components](0041-prototype-and-components.md) | Accepted visual direction | How should writing and varied Book Worlds look and feel? |
| [0042. Personal worlds and early Fauna](0042-personal-worlds.md) | Amended by 0088 | How do books and optional reader cues shape worlds, unique species and early unlocks? |
| [0043. Writing invitations](0043-writing-invitations.md) | Accepted for Phase 1 | How can prompts stay fresh offline? |
| [0044. Living worlds](0044-living-worlds.md) | Amended by 0088 and 0089 | How do reading, imports, odds and interactions change a world? |
| [0045. Tiptap and Markdown](0045-tiptap.md) | Accepted for Phase 1 | How do switching modes and pasting preserve text and evidence? |
| [0046. Essay outlines](0046-essay-templates.md) | In progress | How can writers reuse an outline without copying private evidence? |
| [0047. Shared skills and hooks](0047-agent-hooks.md) | Accepted | How does a fresh checkout get the same guidance and checks in each assistant? |
| [0048. SQLite driver](0048-sqlite-driver.md) | Proposed, in use | Which driver keeps a confirmed save and works offline on Windows? |
| [0049. Local session](0049-local-session.md) | Proposed, in use | How does one browser tab reach the library while other pages cannot? |
| [0050. Windows package](0050-windows-package.md) | Proposed, in use | How are the launcher, tray and installer built? |
| [0051. Essay content](0051-essay-content.md) | Proposed, in use | How does essay text stay safe from paste to deletion? |
| [0052. Library records](0052-library-records.md) | Proposed, in use | How do a reader's words survive imports and corrections? |
| [0053. Linked writing](0053-linked-writing.md) | Proposed, in use | How do links and dated judgments survive renames and removals? |
| [0054. Writing sidebar](0054-writing-sidebar.md) | Proposed, in use | How can word and Quote lookup stay private and leave the draft alone? |
| [0055. Prompts and challenges](0055-prompts-and-challenges.md) | Proposed, in use | How can the app help someone begin or test a claim without claiming to know their books? |
| [0056. Drawn worlds](0056-drawn-worlds.md) | Proposed, in use, amended by 0089 | How can every reader find worlds and creatures of their own, offline and unchanged by updates? |
| [0057. Desktop window](0057-desktop-window.md) | Accepted for Windows | Why does the installed app open in its own window, and what happens when it closes? |
| [0058. Focused layout](0058-focused-layout.md) | Proposed, in progress | How does the essay keep its room, and which controls do all pages share? |
| [0059. Open Library search](0059-open-library-search.md) | Proposed, in progress | How can a reader find a book and its cover without making the core workflow depend on a service? |
| [0060. Backup and restore](0060-backup-and-restore.md) | Proposed, in progress | How can a reader keep a copy elsewhere and bring it back without losing what they have? |
| [0061. Essay files](0061-essay-files.md) | In progress | How does an essay reach Word, print or PDF without a new dependency? |
| [0062. More discoveries](0062-more-discoveries.md) | In progress, amended by 0088 and 0089 | What earns an artifact, a celestial event or a later category? |
| [0063. Fewer pages](0063-fewer-pages.md) | In use, amended by 0088 | Where do worlds, prompts and reflections belong? |
| [0064. World tuning](0064-world-tuning.md) | Proposed, in use | How much of a world can a reader shape? |
| [0065. Library search](0065-library-search.md) | Proposed, in use | How can a reader find a passage when they only remember the idea? |
| [0066. Grounded answers](0066-grounded-answers.md) | Proposed, in use | How can a model help without inventing evidence? |
| [0067. Other media](0067-other-media.md) | Proposed | How do movies, TV shows and games fit in a library built for books? |
| [0068. Media sources and covers](0068-media-sources.md) | Proposed | Where can a paid product get details and covers for free? |
| [0069. Articles](0069-articles.md) | Proposed | How can a link become part of the library without letting it reach a private network? |
| [0070. Make worlds take after their source](0070-source-led-worlds.md) | Proposed | How closely should a world follow its work and essay, and which worlds have a landmark? |
| [0071. Paste and sort notes](0071-paste-and-sort-notes.md) | Accepted as a direction, details proposed | How can years of notes from other apps come in without changing a word of them? |
| [0072. Talks](0072-talks.md) | Accepted as a direction, details proposed | Where do notes from podcasts, sermons and lectures belong? |
| [0073. Many sources](0073-many-sources.md) | Accepted as a direction, details proposed | How can a whole notebook come in without one long, fragile request? |
| [0074. Saved reviews](0074-saved-reviews.md) | Accepted as a direction, details proposed | How can a reader add some notes now and review the others later? |
| [0075. Cover shapes](0075-cover-shapes.md) | Accepted as a direction, details proposed | How can one card suit a book cover and the wide picture of an article? |
| [0076. Item windows](0076-item-windows.md) | Accepted as a direction, details proposed | Which things open over the list they came from? |
| [0077. sqlite-vec](0077-sqlite-vec.md) | Accepted as a direction, details proposed | What compares a search with the meaning of every passage? |
| [0078. Simple settings](0078-simple-settings.md) | Accepted as a direction, details proposed | How can Settings and its words stay easy for a new reader? |
| [0079. Theme grounds](0079-theme-grounds.md) | Proposed | What follows Day and Night? |
| [0080. Keyword Fauna](0080-keyword-fauna.md) | Accepted as a direction, details proposed | How does a creature match its essay, and which words are kept? |
| [0081. Dynamic designs](0081-dynamic-designs.md) | Accepted as a direction, details proposed. Amended by 0088 and 0089 | When does a model design planets, Flora and Fauna, what does it get and what limits it? |
| [0082. No subjects](0082-no-subjects.md) | Accepted | Why do tags and links do the work of subjects? |
| [0083. Imports that go on](0083-imports-that-go-on.md) | Accepted, details proposed | What happens to pasted notes when I leave the page? |
| [0084. Questions about imported notes](0084-questions-about-imported-notes.md) | Accepted, details proposed | How does the app sort notes that could mean two things? |
| [0085. Podcast search](0085-podcast-search.md) | Accepted, details proposed | Where do podcast details and covers come from? |
| [0086. Episodes in Notes](0086-episodes-in-notes.md) | Accepted, details proposed | How does a Note say which episode it is about? |
| [0087. Journal spreads](0087-journal-spreads.md) | Accepted | How does the Field Journal turn pages and keep its place? |
| [0088. Planets](0088-planets.md) | Accepted | What brings a planet, a plant or a creature, and where does each one live? |
| [0089. Life on planets](0089-life-on-planets.md) | Accepted | What happens on a planet, and how do finds become friends and evolve? |

Accepted means the choice is settled for its stated scope. The first six records cover planned application behavior. Records 0007 and 0008 describe repository practices you can [verify locally](../development.md#run-the-repository-checks). Records 0009–0011 apply to application development.

## Adding a record

Use the next four-digit number and a short kebab-case filename. Add a row here and link the record from the relevant guide. Include the status, context, decision, consequences, and verification. Capture the alternatives considered, the constraint that mattered most, and what would make the decision worth revisiting.

Record the decision date when known. For earlier decisions with uncertain dates, use Git history to identify when the record was added. Link applicable test cases and, when available, implementation commits and observed results. Keep planned checks distinct from measurements.

Start with **Proposed**. Mark a decision **Accepted** when the maintainer approves it. If the decision changes, keep the original record, mark it **Superseded**, and link its replacement in both directions. Use **Deprecated** when retiring a decision without a replacement.
