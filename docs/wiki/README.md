# Essaynauts project wiki

Explore the evidence behind design choices. Each brief answers one question and points back to the sources you can check. The [decision catalog](../decisions/README.md) records policy. For reader content, see [Notes and Essays](../decisions/0032-notes-and-essays.md).

## Research

- [What does Google Books tell us about searching saved passages?](copyright.md) covers fair use, repeated searches and the limits of the comparison.

## Can I challenge a claim without AI?

Yes. [Challenge my thinking](../decisions/0027-challenge-my-thinking.md) starts from selected essay text, a highlight, a Note or a subject. It asks a question, then shows your linked passages. You choose whether to look further. Decide for yourself whether a passage changes your view. You can keep a dated reflection without changing the essay. If no passage fits, the question stays open. [CHAL-01, CHAL-02 and WIKI-03](../test-suites/04-reading-prompts.md) cover these outcomes.

## Can I edit raw Markdown?

Yes. [The Phase 1 editor](../decisions/0045-tiptap.md) switches between formatted text and Markdown, and inserts all or part of a saved Quote in either. A footnote carries a readable citation outside the app. If you change quoted words, the sidebar says they no longer match. [ED-08](../test-suites/01-private-writing.md) covers unfinished Markdown and round trips.

## Does looking up a word send my draft anywhere?

No. The words come from a WordNet file on your device, and a lookup is never recorded. Nothing in the essay changes until you choose a replacement. [Decision 0054](../decisions/0054-writing-sidebar.md) explains the source, and SIDE-02 in `tests/browser/sidebar.spec.ts` checks it.

## Book Worlds and prompts

### What happens when I import books I already finished?

Review the [Goodreads CSV](../decisions/0005-library-imports.md) first. Choose which rating and reading status to keep when they disagree. If you change a book while the preview is open, approving the preview leaves your change alone and asks again. Essaynauts never updates Goodreads. A newly imported finished work earns its planet and both Flora immediately. Reveal them together or individually. Reimporting adds no duplicates. The records and choices work on synthetic files, and the artwork is still planned. [Decision 0052](../decisions/0052-library-records.md) explains the rules. [BW-04](../test-suites/05-book-worlds.md) and `tests/unit/imports.test.ts` check them.

### Do two readers get the same planet?

Each reader gets a [personal interpretation](../decisions/0042-personal-worlds.md) shaped by the same book. For example, one reader might see the tree holding up an ocean as a tall crown, another as a low arch. Each keeps their own landscape on reopen. The [generator study](../phase-1/generation.md) proposes using a relationship from the book to shape both views. A tidal route might appear as a chain of stepping stones or two ramps meeting at low tide. The [gallery checks](../test-suites/05-book-worlds.md) are planned.

### Can I influence a world or discover the same species twice?

You can [choose an influence or skip it](../decisions/0042-personal-worlds.md#optional-influence-and-unique-species). A reader might focus on the tide in a story about a postal crossing. Another might focus on a letter. Both should still see how the islands connect. Each plant and creature is its own species in your collection. Different species can share features. A walking house, an opinionated chair or a flock that moves as one animal can all be Fauna.

### Will my creature evolve?

[Phase 1 Fauna keep their form](../decisions/0044-living-worlds.md#what-changes-after-discovery). They can move and interact as the planet changes. [Evolution is a later idea](../roadmap.md#later-possibilities). [Phase 2](../roadmap.md#phase-2-discoveries) will explore additional discoveries such as ruins and celestial events.

### How will we check the artwork?

The [planned renderer evaluation](../phase-1/renderer-evaluation.md) compares fixed pixel grids, checks saved individuals after upgrades and asks reviewers to match unlabeled worlds to books. [BW-20 through BW-22](../test-suites/05-book-worlds.md) describe the checks. No renderer has passed them yet.

### Can my planet change without losing my discoveries?

Yes. [Reading milestones](../decisions/0044-living-worlds.md) change the scenery of the same planet. Starting and finishing each reveal a change and one Flora. Rereading keeps the landscape and both discoveries. In the [fictional frozen sea example](../phase-1/variety.md#a-landscape-that-learns-to-ring), the ice meets in the middle when you finish. An unlocked creature can open a second crossing for a neighbor. The first bridge needs no creature.

### How can I tell whether a discovery is unusual?

After discovery, the Field Journal and detail view show **Common**, **Rare** or **Mythical** in text. The locked silhouette keeps the surprise. [Decision 0044](../decisions/0044-living-worlds.md#rarity-after-discovery) gives each eligible draw 78%, 20% and 2% respectively. One hundred discoveries need not include a Mythical discovery. Reopening an entry never redraws it. [BW-13 and BW-18](../test-suites/05-book-worlds.md) are planned checks.

### Will the map move while I write?

The [Phase 1 plan](../phase-1/motion.md) keeps drafting still. In a focused world a planet can bob, a flower can nod or a creature can shift its weight. Reduced motion keeps the resting picture and the same discovery text. [Decision 0044](../decisions/0044-living-worlds.md#art-and-persistence) sets the direction. [BW-19](../test-suites/05-book-worlds.md) is planned. Recheck this answer when the motion controls ship.

### Can two Mythical creatures interact?

Compatible discovered creatures can interact. The [design study](../phase-1/variety.md#how-many-interactions-should-we-build) explores special Mythical encounters and interactions across all tiers. The precise pairing system is still open. Each specimen must make sense alone.

### Must a writing prompt be a question?

No. [Writing invitations](../decisions/0043-writing-invitations.md) include offline exercises such as “Rewrite the last line as a promise.” The next prompt asks for a different kind of thinking from the last few. [Decision 0055](../decisions/0055-prompts-and-challenges.md) explains the choice and [PRM-04](../test-suites/04-reading-prompts.md) checks it.

## Engineering

### Where should an implementation start?

Start at [P1A-001](../phase-1/stage-1a.md#a-project-and-checks). Choose the matching [web task](../phase-1/web-app.md) and use the [crew](../phase-1/stage-1a.md#when-to-use-the-agent-crew) for focused independent questions. A route calls a feature operation in the [modular monolith](../architecture.md#module-boundaries). Shared controls follow the [approved prototype style](../decisions/0041-prototype-and-components.md). The [definition of done](../phase-1/stage-1a.md#definition-of-done) explains what evidence to keep. All foundation work is planned.

### Does an essay need artwork before it can be saved?

No. In 1B the essay reserves a preview and can record an unlock before completion. In 1G Book Worlds displays the [silhouette and unlocked creature](essay-completion.md) even after a restart. Restoring the same essay from [Trash](../decisions/0040-trash.md) preserves its identity. Book Worlds, Flora, Fauna and the Field Journal are [Phase 1 requirements](../phase-1/README.md). Check [ED-07](../test-suites/01-private-writing.md), [TRASH-01](../test-suites/07-files-and-privacy.md) and [BW-07 through BW-19](../test-suites/05-book-worlds.md) when the workflows exist.

### Can I switch between the installed app and my development build?

The [planned Windows launcher](../decisions/0038-browser-launcher.md) opens Essaynauts in your default browser. Closing the tab leaves the installed server running. Use **Open Essaynauts** to return or **Quit Essaynauts** to stop it from the tray.

Yes. The [Phase 1 profile decision](../decisions/0039-development-profiles.md) gives the checkout a separate database and session. Two tabs using the same installed server still show one build. To compare different builds, check the development profile label.

### Can I try a change on a copy of my library?

The [planned clone workflow](../development.md#reproduce-an-issue-with-your-library) gives you a private snapshot alongside your ordinary development library. For example, rename a book in the snapshot and reopen the installed app. The original title should remain. New personal edits reach development only when you explicitly clone again. Keep snapshots private and use synthetic profiles for tests and demos. [LOCAL-03 through LOCAL-05](../test-suites/01-private-writing.md) are planned checks. Revisit this answer if profile ownership or refresh behavior changes.

### Can I personalize a reviewer without sharing the name?

Yes. Follow [local setup](../../.agents/crew/setup.md) in private chat. Keep the profile out of Git and write shared reports from the neutral evidence. [Decision 0036](../decisions/0036-agent-crew.md) explains the limits. The [crew tests](../../tests/test_crew.py) check the ignore rule and provider entries. They cannot check what a model sends or repeats. Recheck before sharing and when provider settings change.

- [Does a 500-word essay automatically earn Fauna?](essay-completion.md) explains the difference between a target and completion.

- [When is a draft saved on this device?](local-saves.md) explains where SQLite stores writing, what survives a failed save and what a hosted edition would need.

### What does an assistant load from a fresh clone?

Claude Code and Codex find the shared instructions, skills, review roles and [hooks](../development.md#assistant-hooks) in the repository. Codex asks you to trust the hooks first. Crew names stay on the device where you set them. The commit guard also needs [one command per checkout](../git-safety.md#enable-the-guard-in-each-checkout). Until then the hook reports it and stops commits made through the assistant. [Decision 0047](../decisions/0047-agent-hooks.md) explains the limits. The [hook tests](../../.agents/hooks/test_agent_hooks.py) run the configured commands. Check loading in your own client. Revisit if either client changes its hook format.

### Can an assistant finish a stage alone?

It can build and run the automated checks. A stage stays open while any required check is marked [**Needs human**](../phase-1/stage-1a.md#evidence-and-handoff), such as a screen reader walkthrough or a clean Windows install. The [plan test](../../tests/test_phase_plan.py) also fails if a stage's exit list omits a case its tasks cite. It cannot tell whether the application passes that case.

### Can I push straight to main?

For routine work, admins can push after local checks and then check Actions. Other contributors need a passing `verify` result on the commit first. Use a branch and pull request for a major feature. [Decision 0031](../decisions/0031-main-protection.md) records the safeguards and how to verify them.

## When pages change

During relevant editing tasks, assistants [check affected answers](../../AGENTS.md#automatic-project-wiki-maintenance) and update verified changes without a separate request. Lookup and lint stay read-only. There is no background job. The response ends with a short wiki summary, even when a check finds no change.

## Publication checklist

1. Before writing to this public directory, start with a reader question. Verify the answer against public sources and identify the decision, revision or test cases that support it. Separate observations, proposals and planned checks.
2. Write a fresh summary with synthetic examples. Exclude private planning, conversations, personal data, credentials, raw logs, machine paths, unpublished security details and links requiring private access. Leave uncertain material local.
3. Read the entire proposed page and inspect every link destination. Confirm that a clean checkout supplies all local evidence. Add the page here and run the [repository checks](../development.md#run-the-repository-checks). Automated checks cannot judge whether prose is safe to publish.
4. Before publication, inspect the final diff, index entries, link destinations and response summary again. Withhold uncertain content. If the answer depends on private evidence, skip it and report the omission without disclosing the material.
