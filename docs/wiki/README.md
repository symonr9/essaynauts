# Essaynauts project wiki

Explore the evidence behind design choices. Each brief answers one question and points back to the sources you can check. The [decision catalog](../decisions/README.md) records policy. For reader content, see [Notes and Essays](../decisions/0032-notes-and-essays.md).

## Research

- [What does Google Books tell us about searching saved passages?](copyright.md) covers fair use, repeated searches and the limits of the comparison.

## Can I challenge a claim without AI?

Yes. [Challenge my thinking](../decisions/0027-challenge-my-thinking.md) starts from an essay, a highlight or a Note. One press shows some of the words there and a question about them, with nothing to fill in. If you decide to write an answer, you can add passages you saved. Decide for yourself whether a passage changes your view. You can keep a dated reflection without changing the essay. If no passage fits, the question stays open. [CHAL-01, CHAL-02 and WIKI-03](../test-suites/04-reading-prompts.md) cover these outcomes.

## Can I edit raw Markdown?

Yes. [The Phase 1 editor](../decisions/0045-tiptap.md) switches between formatted text and Markdown from the end of the toolbar, at any time after a save, without a question. Every formatting button works in both, a preview shows in place, and going back without a change to the text returns it exactly while the essay stays open. All or part of a saved Quote can be inserted in either. A footnote carries a readable citation outside the app. If you change quoted words, the sidebar says they no longer match. [ED-08](../test-suites/01-private-writing.md) covers unfinished Markdown and round trips.

## How can a model sort notes without changing a quotation?

It never sends the words back. The model names line numbers, and the app copies those lines from what the reader pasted. Each line must have one use, and each name must stand on the line it points to, or the reply is refused. Small repairs of scanning mistakes are listed apart for the reader to accept. The checks cannot tell a good reading from a bad one, so [a review](../note-import.md) comes before anything is saved. No real model has been scored. SORT-02 and SORT-03 in `tests/unit/note-sorting.test.ts` check the refusals and the copying.

## Does looking up a word send my draft anywhere?

No. The words come from a WordNet file on your device, and a lookup is never recorded. Nothing in the essay changes until you choose a replacement. [Decision 0054](../decisions/0054-writing-sidebar.md) explains the source, and SIDE-02 in `tests/browser/sidebar.spec.ts` checks it.

## How does the app sum up what my library says?

It finds first and writes second. [Library search](../decisions/0065-library-search.md) compares your words and their meaning with every passage you saved, on your computer. The page shows what it found in one collection, best match first, with the type on each card and no writing model. If you set up Claude, Ollama Cloud or Ollama, **Summarize** sends your search with at most ten of those passages. It can take several parts of one essay and puts a book you name first. The reply must name the passages behind each point, and a quotation that is not in them makes the app refuse the whole reply. The page shows each step as the server reports it, and none of the model's words before that check. The writing sidebar uses the same search in groups by whose words they are, without **Summarize**. [Decision 0066](../decisions/0066-grounded-answers.md) lists what is sent and what is not checked. ASK-01, ASK-03 and ASK-04 in `tests/unit/answers.test.ts` check it, and SEARCH-03 checks the collection, its filter and the groups.

## How does a window keep words when Escape is pressed twice?

A dialog can refuse to close, but Chrome lets a page refuse only so often. After that, a second Escape can close the question and the form under it together, with no chance to refuse. The shared `Dialog` in `src/ui/controls.tsx` checks again once it has closed. If something is unsaved, it opens again as it was. Its form is removed only after a closing that was allowed. UI-10 in `tests/browser/forms.spec.ts` presses Escape six times in Chromium. [Decision 0058](../decisions/0058-focused-layout.md) says when a window asks.

## How can a Note open over its list and still have an address?

The router shows it as a second page beside the first. The folder `src/app/@window` holds a copy of each address that may open this way, named with `(.)` in front. A link inside the app uses that copy, so the list stays where it is under the window. A reload or a new tab has no page to show it over and uses the normal one. Three things were easy to miss. An address such as `/notes/import` also matches the pattern for a Note's ID, so the import moved to `/import/notes`. Next.js 16.5.3 reports an empty query for an address shown this way and then reloads, so `src/proxy.ts` sends the query itself. The page underneath must keep reading its own address, and `src/ui/page-address.tsx` holds it still while the window is open. UI-15 in `tests/browser/item-windows.spec.ts` checks all three. The router also names a new tab a moment after the press, so `src/ui/use-tab.ts` keeps the choice until then. Without that, a slow computer showed the earlier tab under a window. [Decision 0076](../decisions/0076-item-windows.md) lists what opens this way.

## Why is averaging better than the model's own advice here?

The authors of bge-small suggest reading only its first output, with a prefix for queries. On our [22 paraphrased queries](../decisions/0065-library-search.md#evidence), averaging all outputs without a prefix found a right answer in the first five for 64% and the suggested way for 61%. Without the prefix, the first output alone reached 54%. The set is small and synthetic. Compare again before changing the model.

## What do vector search, sqlite-vec and RAG each do here?

A model turns every passage into 384 numbers, so that passages about the same idea get similar numbers. **Vector search** finds the passages whose numbers are closest to those of a search. [sqlite-vec](../decisions/0077-sqlite-vec.md) is the part of the index that compares them, and it checks every passage. Search then adds four other signals, such as shared words. **RAG** begins after that. **Summarize** hands the best passages to a writing model and [checks its reply against them](../decisions/0066-grounded-answers.md). [Sources as you write](../decisions/0054-writing-sidebar.md) is vector search alone. It looks for passages close to a paragraph, and no model writes anything. SEARCH-04 and SIDE-09 in `tests/unit/search.test.ts` check the comparison and what may appear.

## Book Worlds and prompts

### What happens when I import books I already finished?

Review the [Goodreads CSV](../decisions/0005-library-imports.md) first. Choose which rating and reading status to keep when they disagree. If you change a book while the preview is open, approving the preview leaves your change alone and asks again. Essaynauts never updates Goodreads. The import brings at most five planets, and its result says how many. Finished books bring no plants, because those grow from Notes. A book you already have gets its missing read date, and a date you gave as a year or month becomes the exact day when the two agree. If a title or author is only nearly the same, you choose whether it is the same book. Importing the same file again changes nothing that is settled and adds no duplicates. [Decision 0052](../decisions/0052-library-records.md) explains the rules. [PLANET-04](../test-suites/05-book-worlds.md#planets-and-homes) and `tests/unit/imports.test.ts` check them.

### What if the same book is in my library twice?

Open the entry you want to keep and choose **Merge with another entry** from its menu. You see how many Notes, essays, tags and editions will move, and what goes, before anything changes. Your Notes and the words your essays cite stay exactly as they were. The planets and plants of both stay where they are, and link to the entry you keep. A merge cannot be undone. [Decision 0052](../decisions/0052-library-records.md) lists the rules, and LIB-32 in `tests/unit/library-changes.test.ts` checks them.

### What brings a planet, a plant or a creature?

Your first work brings a planet, and so does every fifth after that. The first Note on a work plants a seed and the fifth completes it. An essay with enough words unlocks one creature. Each work and Note counts once, and deleting one never takes a find back. Settings can change the numbers. [Decision 0088](../decisions/0088-planets.md) gives the reasons, and PLANET-02 and PLANET-03 in `tests/unit/planets.test.ts` check them.

### Can I choose who lives on a planet?

Yes. A find starts without a planet. Place it when you unlock it or whenever you like, move several at once, or let **Place them** suggest a planet for each. Every move can be undone. A planet holds 12 unless you change that, and a lower number moves nobody out. PLANET-06 in `tests/unit/planets.test.ts` and `tests/browser/planets.spec.ts` checks this.

### Do two readers get the same planet?

No. The works that led to a planet choose its theme and each reader gets a different one. Two people whose first book is “The Orchard Below High Water” both get orchard planets with different shapes, colors and terrain. A Common planet has groves along its edge. Only some Rare and Mythical planets have a landmark, such as a great fruit tree. Each keeps its look when they return, while its scenery fills in. [Decision 0056](../decisions/0056-drawn-worlds.md) explains what the app reads, and [Decision 0070](../decisions/0070-source-led-worlds.md) explains which planets have a landmark.

### Can I influence a world or discover the same species twice?

You can [add one thing that stayed with you](../decisions/0056-drawn-worlds.md#worlds), or skip it. It appears in the distance, and **Place them** may suggest that planet for finds that match it. Each plant and creature is its own species in your collection. Different species can share features. A walking house or a school of fish that moves as one animal can both be Fauna.

### Can I change a planet I do not like?

Yes. Open the planet and choose **Change this planet**. Randomize it, let chance surprise you or pick each part. Nothing changes until you keep a look, and Flora and Fauna stay as they are. Settings also has controls for how natural or strange new finds are, how closely they follow their work and essay, and how often rare ones appear. [Decision 0064](../decisions/0064-world-tuning.md) explains the choices, and BW-28 and BW-29 in `tests/unit/worlds.test.ts` check them.

### Can I change a plant or creature I do not like?

Yes, once it has formed. Its entry offers **New design** when AI is on, and **Use a preset** when it has a Dynamic design. With a preset, **Shuffle** picks another one without AI. A creature can be changed on its essay's page too. Its rarity, nickname and observations stay. The app does not keep the Dynamic design it replaces, so it asks first. [Decision 0081](../decisions/0081-dynamic-designs.md) explains the choices. BW-36 and BW-38 in `tests/unit` and BW-40 in `tests/browser/designs.spec.ts` check them.

### Why did my essay get this creature?

Its nouns and verbs chose it. An essay about wolves gets a wolf, and other words can choose what it carries, where it lives and its pattern. The creature's entry lists them under **From your words**. Longer essays give more keywords. They stay with the creature until you permanently delete the essay. [Decision 0080](../decisions/0080-keyword-fauna.md) explains the choices, and BW-34 in `tests/unit/keyword-fauna.test.ts` checks them.

### What does Dynamic send to my AI?

For Fauna, the essay's title and up to 40 single words from it. For a planet, the kind, title and creator of up to five works that led to it, and up to 40 single words from the description, genre and research of one work, or up to 16 for each when there are several. For Flora, the same for its one work, if it has one, and up to three theme names from the app's own list that match your Notes. The matching happens on your computer. Each of these also holds the names of up to 12 earlier designs, so none repeats. When a Dynamic creature evolves, its current design, its rarity and size, the kind of planet and what happened are sent. For a new friendship between two Dynamic finds, it sends what the two are like, the kind of planet and up to six earlier friendship lines. It never sends a nickname, a sentence you wrote, a quote or a note, or anything about a work you hid. Words that look like names are left out. The model replies with shapes, colors and the text of the entry, and the app draws the picture itself. Until it is ready you see a silhouette, and its entry already works. Choose **Preset** in Settings, under Planets, to send nothing at all. There is no such choice for one essay. New designs stop at an hourly limit you can change. [Decision 0081](../decisions/0081-dynamic-designs.md) explains the choices. BW-36 and LIFE-06 in `tests/unit/designs.test.ts` and BW-38 in `tests/unit/world-designs.test.ts` check them.

### Will my creature evolve?

Yes, up to three forms. It needs 7 days on its planet and a first friendship. Then weather or time with a friend can set it off. The next form takes at least 14 more days, and moving starts the 7 days again. It gets a new species name and keeps its nickname, observations, rarity and home. Every form stays in its entry, and **Hold evolution** keeps one for good. [Decision 0089](../decisions/0089-life-on-planets.md) gives the rules, and LIFE-03 in `tests/unit/planet-life.test.ts` checks them.

### What happens on a planet while I'm away?

At most the last 7 days are filled in when you come back. Nothing runs in the background. The planet's seed and the date decide each moment, so opening it twice tells the same story. An empty planet has weather and changes to its land. **Pace** in Settings makes it livelier or turns it off. LIFE-01 in `tests/unit/planet-life.test.ts` checks this.

### Can I find anything besides plants and creatures?

Yes. A reflection that rests on a book's Quote finds that book's artifact. Completing an essay about two books finds a celestial event. Each is found once, and it stays if you delete the writing it came from. [Decision 0062](../decisions/0062-more-discoveries.md) gives the rules and proposes others that are not built. DISC-01 and DISC-02 in `tests/unit/wonders.test.ts` check them.

### How will we check the artwork?

Automated checks compare exact pixels and prove that they catch a shifted, blurred or incomplete drawing. They also check that saved discoveries keep their drawing. Run `tests/unit/worlds-art.test.ts` to see them. People still have to judge the art. [The 1G handoff](../phase-1/stage-1g.md#run-the-blind-review) explains how to make unlabeled sheets for [BW-22](../test-suites/05-book-worlds.md). Nobody has done that review yet.

### Can my planet change without losing my discoveries?

Yes. Its scenery fills in as finds move in or as time passes, and never goes back. The newest plants stand on it and the newest creatures build homes there. Moving one away takes its plant or home along and leaves the scenery. [Decision 0088](../decisions/0088-planets.md) gives the steps, and PLANET-05 in `tests/unit/planets.test.ts` checks them.

### How do I find one discovery again?

The Field Journal opens on your Fauna. **Show** switches to Flora, artifacts and events, or everything at once. Mark a find with a heart, or filter by rarity, date, work and what you have not written about. The address keeps the page and filters, but never the words you searched for. [Decision 0087](../decisions/0087-journal-spreads.md) explains the choices. BW-23 and BW-41 to BW-43 in `tests/unit/journal.test.ts` and `tests/browser/journal.spec.ts` check them.

### How can I tell whether a discovery is unusual?

After discovery, the Field Journal and detail view show **Common**, **Rare** or **Mythical** in text. A locked essay shows only a plain shaded square. [Decision 0044](../decisions/0044-living-worlds.md#rarity-after-discovery) gives each eligible draw 78%, 20% and 2% respectively, unless you change the luck in Settings. One hundred discoveries need not include a Mythical discovery. Reopening an entry never redraws it. BW-13 in `tests/unit/worlds-art.test.ts` and BW-18 in `tests/browser/worlds.spec.ts` check this.

### Will the map move while I write?

No. Only the planet under your pointer or keyboard focus drifts, and a creature in the Field Journal makes its gesture three times. The writing page stays still apart from one short reveal when you unlock Fauna. Reduced motion stops all of it and keeps the same text. BW-19 in `tests/browser/worlds.spec.ts` checks this.

### Can two Mythical creatures interact?

Yes, if they live on the same planet. Any two finds can meet there, and five good meetings make them friends. Pairs that need each other or share a theme meet more often. The tier makes no difference. [Decision 0089](../decisions/0089-life-on-planets.md) describes the rule.

### Can I add movies, TV shows and games?

Yes. [Other media](../other-media/README.md) get the same ratings, Notes, essays and discoveries as books, with one entry for each TV show. Add one by hand, search TVmaze for shows or Wikidata for movies and games, or import a Letterboxd or IMDb file. No key or account is needed. Covers come from a web search in your own browser, because most posters have no free source. [Decision 0067](../decisions/0067-other-media.md) and [Decision 0068](../decisions/0068-media-sources.md) give the reasons. [MED-01 to MED-16](../test-suites/02-library-and-imports.md#other-media) hold the checks and what is still open.

### Can I import a whole notebook at once?

Yes. Paste up to 500,000 characters in Import notes. When most parts begin with a short name after an empty line or a heading, the app lists them as sources for you to check. It then sorts them a few at a time and saves each one. Sorting goes on when you leave the page, and the text in the box is saved too ([Decision 0083](../decisions/0083-imports-that-go-on.md)). Review and add one source at a time. The next one opens by itself. You can also add the Notes you have looked at and leave the others under **Continue your import**. When something is unclear, such as whether slanted lines are Quotes, the app asks a few questions that each cover many Notes ([Decision 0084](../decisions/0084-questions-about-imported-notes.md)). [Import notes](../note-import.md#many-sources-at-once) has the steps and [Decision 0073](../decisions/0073-many-sources.md) and [Decision 0074](../decisions/0074-saved-reviews.md) the reasons. No real model has sorted a long paste yet.

### Can the app suggest a work that my library lacks?

Yes. When a search in a picker finds nothing, press **Book**, **Movie**, **TV show**, **Podcast** or **Game** to look online, then choose a result to add it. A review of imported Notes offers this for each new title. Nothing is sent before you press one. [Decision 0068](../decisions/0068-media-sources.md) gives the reasons and [MED-17](../test-suites/02-library-and-imports.md#other-media) the checks.

### Where do podcast details and covers come from?

Search for a show under **Talk** when you add to the library. The search uses Podcast Index, which needs no key. When you choose a show, the app opens that show’s own feed once and takes its description, hosts and cover. A common title such as a single word can hide the right show, so add the host’s name. Episodes stay places in your Notes. [Decision 0085](../decisions/0085-podcast-search.md) gives the reasons and [MED-18 and MED-19](../test-suites/02-library-and-imports.md#other-media) the checks.

### Can I change or turn off the hourly limit on designs?

Yes. **Settings**, under **Planets**, has **Limit designs per hour**, from 5 to 100. It is 20 at first. The limit covers new planets, Flora, Fauna, evolutions and friendship lines together. Choose **Preset** to make no designs with a model at all ([Decision 0081](../decisions/0081-dynamic-designs.md), [BW-37](../test-suites/05-book-worlds.md)).

### Can I hide covers on Quotes and Notes?

Yes. Settings has one choice for Quotes under **General** and one for other Notes under **Advanced**. The **Show covers** button on the Notes page changes the same choices for the kinds in its list. [Decision 0075](../decisions/0075-cover-shapes.md) describes where covers show, and [LIB-38](../test-suites/02-library-and-imports.md#book-search-and-covers) holds the checks.

### Can I change how a cover is cropped?

Yes. Uploading, pasting or dropping a cover opens a popup, and **Crop** under a cover opens it again. Choose tall or wide, then zoom and move the picture. The whole picture is kept, so the crop can change later. [Decision 0075](../decisions/0075-cover-shapes.md) gives the reasons, and [LIB-37](../test-suites/02-library-and-imports.md#book-search-and-covers) holds the checks.

### How do I say which episode a Note is about?

Link the Note to the podcast, then press the list button beside **Episode**. Search the titles or show notes and choose one. You can also type it, which is the only way with online search off or for an older episode the show no longer lists. [Decision 0086](../decisions/0086-episodes-in-notes.md)

### Can I add podcasts and sermons?

Yes. Choose **Talk** in Add to library, then its kind. Search for a podcast, paste a link and choose **Get details**, or type the details. Add a podcast once, and pick or type the episode in each Note. In the library, **Show** under Filters lists one kind, such as **Sermons**. [Decision 0072](../decisions/0072-talks.md) gives the reasons, and [TALK-01 to TALK-04](../test-suites/02-library-and-imports.md#talks) hold the checks.

### Can I add an article from its link?

Yes. Choose **Article** in Add to library, paste the link and choose **Get details**. The title, writer, date, description and picture come from the page. The article's text is not saved. If a site does not share its details, the link stays and you can type them. **Open article** opens it in a new window. An article counts toward your next planet once you start it. [Decision 0069](../decisions/0069-articles.md) gives the reasons, and [ART-01 to ART-08](../test-suites/02-library-and-imports.md#articles) hold the checks.

### How do I save a Note quickly?

Press Alt+N outside a text field to start one, and Ctrl+Enter to save it. A new Note offers up to four works you have in progress, so the source takes one press. [Decision 0058](../decisions/0058-focused-layout.md) gives the reasons, and [LIB-34](../test-suites/02-library-and-imports.md) holds the check.

### Must a writing prompt be a question?

No. [Writing invitations](../decisions/0043-writing-invitations.md) include offline exercises such as “Rewrite the last line as a promise.” The next prompt asks for a different kind of thinking from the last few. [Decision 0055](../decisions/0055-prompts-and-challenges.md) explains the choice and [PRM-04](../test-suites/04-reading-prompts.md) checks it.

## Engineering

### Where should an implementation start?

Open the [stage status](../phase-1/README.md#stage-handoff) and take the first open item. Choose the matching [web task](../phase-1/web-app.md) and use the [crew](../phase-1/stage-1a.md#when-to-use-the-agent-crew) for focused independent questions. A route calls a feature operation in the [modular monolith](../architecture.md#module-boundaries). Shared controls follow the [approved prototype style](../decisions/0041-prototype-and-components.md). The [definition of done](../phase-1/stage-1a.md#definition-of-done) explains what evidence to keep.

### Does an essay need artwork before it can be saved?

No. The essay is saved first and its picture is made afterward. If the picture fails, the words and the unlock are safe, and the creature appears on a later visit. BW-06 in `tests/browser/worlds.spec.ts` holds the picture back and keeps typing. Restoring an essay from [Trash](../decisions/0040-trash.md) brings back the same creature.

### Can a client component check for a browser feature while it renders?

Not if the answer changes the markup. The server renders without the feature, so hydration keeps the server's attributes while the browser's answer says otherwise. During the [focused layout](../decisions/0058-focused-layout.md) work the tooltip took the popover path, called `showPopover` on an element without a `popover` attribute and crashed every page. Read the answer with `useSyncExternalStore` and a server snapshot of `false`, as `src/ui/tooltip.tsx` and `src/ui/menu.tsx` do, so hydration matches and the browser's value follows. The full browser suite caught the crash, because every page showed the error screen.

### Can cards in a grid share rows through subgrid?

Not in the Library's compact grid. Each card spanned three rows and took them with `grid-template-rows: subgrid`, and Playwright's Firefox crashed on opening that view in three tests, twice in a row. The commit before it passed. The pictures have a fixed least height instead, in `src/app/styles/lists.css`. Subgrid columns are in use elsewhere and work. Only the pull request's Firefox job can show this from a computer without Firefox.

### How should a feature call a service outside the app?

From the server, never the page, and only when the reader asks. [Open Library search](../decisions/0059-open-library-search.md) is the pattern. `app.network` names the addresses, so a test profile reaches nothing unless a test points it at a 127.0.0.1 stand-in. Each request follows redirects by hand against an exact host list, counts decoded bytes against a limit and parses the reply with a schema before anything reaches the page. Pictures go through `cleanImage` and reach the page as `blob:` addresses, so the content security policy stays the same. Check the setting again after any wait for a turn, because the reader can turn the feature off meanwhile. A review found that gap. Count how often the feature was turned off too, so a reply that started before is dropped even when it is on again. See LIB-21 to LIB-27 in `tests/unit/book-search.test.ts`.

### How can the server open an address a reader typed?

Through `openPublicPage` in `src/server/platform/public-web.ts`, never through `fetch`. Checking a name and then calling `fetch` looks the name up twice, and it can answer with a private address the second time. This function checks every answer and connects to the ones it checked. Follow redirects one at a time through the same function. Limit parsing too. `htmlparser2` slows with the square of the nesting, and 160,000 nested elements held it for over nine seconds, so `article-page.ts` stops at a depth and a time. ART-03 and ART-05 in `tests/unit/articles.test.ts` check both. Use this only when the reader's own link is the point. A known service keeps an exact host list.

### Can I switch between the installed app and my development build?

Yes. The installed app opens in [its own window](../decisions/0057-desktop-window.md), and the checkout opens in your browser. The [Phase 1 profile decision](../decisions/0039-development-profiles.md) gives the checkout a separate database and session. Two windows using the same installed server still show one build. To compare different builds, check the development profile label.

### Can I get my library back after losing a device?

Only from a backup you kept somewhere else. Settings can download the whole library as one file or save one each day to a folder you choose. A restore replaces the library on the device and keeps the replaced one beside it. The file is not encrypted, so anyone who has it can read it. [Decision 0060](../decisions/0060-backup-and-restore.md) explains the limits, and `tests/unit/backup.test.ts` interrupts a restore at each step. The writing export is for reading elsewhere and cannot be restored.

### Can I run Essaynauts on macOS or Linux?

Only from the source, in your browser. Follow the [development guide](../development.md#start-the-application). It uses a development library, because only the installed Windows app opens the personal one. CI runs the application checks on Linux. Nobody has recorded a run on macOS. [Decision 0057](../decisions/0057-desktop-window.md) explains why only Windows has an installer.

### Can I try a change on a copy of my library?

The [clone workflow](../development.md#reproduce-an-issue-with-your-library) gives you a private snapshot alongside your ordinary development library. For example, rename a book in the snapshot and reopen the installed app. The original title should remain. New personal edits reach development only when you explicitly clone again. Keep snapshots private and use synthetic profiles for tests and demos. `tests/unit/profiles.test.ts` and `tests/unit/snapshot.test.ts` check this with synthetic libraries. Revisit this answer if profile ownership or refresh behavior changes.

### Can I personalize a reviewer without sharing the name?

Yes. Follow [local setup](../../.agents/crew/setup.md) in private chat. Keep the profile out of Git and write shared reports from the neutral evidence. [Decision 0036](../decisions/0036-agent-crew.md) explains the limits. The [crew tests](../../tests/test_crew.py) check the ignore rule and provider entries. They cannot check what a model sends or repeats. Recheck before sharing and when provider settings change.

- [Does a 500-word essay automatically earn Fauna?](essay-completion.md) explains the difference between a target and completion.

- [When is a draft saved on this device?](local-saves.md) explains where SQLite stores writing, what survives a failed save and what a hosted edition would need.

### What does an assistant load from a fresh clone?

Claude Code and Codex find the shared instructions, skills, review roles and [hooks](../development.md#assistant-hooks) in the repository. Codex asks you to trust the hooks first. Crew names stay on the device where you set them. The commit guard also needs [one command per checkout](../git-safety.md#enable-the-guard-in-each-checkout). Until then the hook reports it and stops commits made through the assistant. [Decision 0047](../decisions/0047-agent-hooks.md) explains the limits. The [hook tests](../../.agents/hooks/test_agent_hooks.py) run the configured commands. Check loading in your own client. Revisit if either client changes its hook format.

### Can an assistant finish a stage alone?

It can build and run the automated checks. A stage stays open while any required check is marked [**Needs human**](../phase-1/stage-1a.md#evidence-and-handoff), such as a screen reader walkthrough or a clean Windows install. The [plan test](../../tests/test_phase_plan.py) also fails if a stage's exit list omits a case its tasks cite. It cannot tell whether the application passes that case.

### Can I push straight to main?

For routine work, admins can push after the local checks. Actions runs only when a pull request is about to merge, so a direct push gets no result there. Other contributors need a passing `verify` result on the commit first. Use a branch and pull request for a major feature. [Decision 0031](../decisions/0031-main-protection.md) records the safeguards and how to verify them.

## When pages change

During relevant editing tasks, assistants [check affected answers](../../AGENTS.md#automatic-project-wiki-maintenance) and update verified changes without a separate request. Lookup and lint stay read-only. There is no background job. The response ends with a short wiki summary, even when a check finds no change.

## Publication checklist

1. Before writing to this public directory, start with a reader question. Verify the answer against public sources and identify the decision, revision or test cases that support it. Separate observations, proposals and planned checks.
2. Write a fresh summary with synthetic examples. Exclude private planning, conversations, personal data, credentials, raw logs, machine paths, unpublished security details and links requiring private access. Leave uncertain material local.
3. Read the entire proposed page and inspect every link destination. Confirm that a clean checkout supplies all local evidence. Add the page here and run the [repository checks](../development.md#run-the-repository-checks). Automated checks cannot judge whether prose is safe to publish.
4. Before publication, inspect the final diff, index entries, link destinations and response summary again. Withhold uncertain content. If the answer depends on private evidence, skip it and report the omission without disclosing the material.
