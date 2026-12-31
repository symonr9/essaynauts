# 0081. Let a model design new planets, Flora and Fauna

**Status** Accepted as a direction on 2026-12-29, details proposed. The maintainer asked for a model to be the default when one is set up, for it to get only the title and selected keywords, for the art to stay in the pixel style, for every word on the page to be new, and for a shared limit. Built for Fauna first. On the same day the maintainer asked for planets and Flora with the same strategies, and both are built. Builds on [0066](0066-grounded-answers.md) and [0080](0080-keyword-fauna.md).

**Amended on 2026-12-30.** [0089](0089-life-on-planets.md) adds two requests to the same line: the next form of a creature, and the line for a new friendship. [0088](0088-planets.md) lets a planet come from several works and a plant from Notes. A planet's request lists up to five of its works, with at most 16 words for each when there are several. A plant's request adds up to three theme names from the app's own list and no longer says whether the work was started or finished. The words of a Note are never sent. A plant waits for its design only once it is full grown.

## Context

The [presets](0080-keyword-fauna.md) match an essay by its keywords, but their names and habits come from fixed lists. A model can design a creature that could belong to no other essay. It also costs money, takes time and sends something elsewhere.

## Decision

1. **Two modes, named for what they do.** Dynamic makes a new design. Preset picks from the built-in set. Dynamic is the default once an AI provider is set up. Without one, everything is a preset. Settings, under Planets, says what Dynamic sends and to which model.
2. **The model gets a title and single words.** It is sent the essay's title, up to 40 keywords, the rarity, the size and up to 12 names it gave earlier creatures. It never gets a sentence. Words that look like names of people or places are left out.
3. **The model describes and the app draws.** The reply is JSON in a [fixed shape](../ai/contracts.md): a name, the text of the entry, up to 8 colors and up to 48 simple shapes. The app paints them on the same 48 pixel grid with the same outline and three tones as every preset. It never accepts an image.
4. **The rules still decide the rest.** Rarity, size and what a creature offers its neighbors come from its seed, as before. A model cannot make a creature rare.
5. **One line, one at a time.** The newest creature goes first. A design that cannot be used, or a reply that breaks off, is asked for once more, and then the creature takes a preset. It is not asked for again while the line is paused. When the model declines, the creature takes a preset at once. A name or picture that is already in the collection counts as one that cannot be used.
6. **A limit for each hour.** It is 20 unless the reader changes it, from 5 to 100, or turns it off in Settings. Retries and failures count. The count comes from the activity log, so restarting the app or opening another tab changes nothing. Past the limit, creatures wait.
7. **A problem with the account holds the whole line.** Nothing switches to a preset unless the reader says so. The page says why, and offers **Try again** and **Use a preset**. A paused line and one at its hourly limit offer **Use a preset** too. For something that has a Dynamic design already, that button is **Keep the old design**.
8. **Nothing waits for a design.** At unlock the creature gets an entry with a built-in creature behind a silhouette. The reader can open it, give it a nickname and write about it. The design takes its place when it is ready, and what the reader wrote stays. Nothing on the page offers to interrupt a design that is on its way. The silhouette is only a stand-in, so the design can have another shape. A design has its own lane, so it never blocks a question to AI. The maintainer asked for this on 2026-12-29, after an earlier version left the place empty.
9. **A finished design can change.** The entry of a plant or creature offers **New design** and **Use a preset**, and so does the essay's page for its creature. When it has a preset, **Shuffle** picks another one from a new seed, with or without AI. The rarity, what it offers its neighbors, the nickname and the observations stay. The app does not keep a Dynamic design it replaces, so it asks first. Leaving a Dynamic design makes a preset from the same seed with today's settings. If a new design fails, the old one stays.
10. **A restore pauses the line,** so an old library cannot spend anything by itself. The pause is saved before anything is replaced. It is paused with AI off or in Preset mode too, because the reader may turn a model on before the waiting creatures have taken presets. A restore stops when the AI settings cannot be read, so it never writes over a key.
11. **A creature that is kept keeps its name and story.** When an essay is deleted for good, its keywords go. A Dynamic creature the reader chose to keep stays whole, and the dialog says it may mention the essay. Its name is no longer sent to a model.

## Planets and Flora

The rules above hold for all three. These are the differences.

1. **They grow from a work.** The model gets the work's kind, title and creator and up to 40 single words from its description, genre and research. It never gets a quote, a note, a tag or a rating. For Flora it also gets the themes of its Notes, as names from the app's own list, and for a planet the app's own line for what makes it remarkable.
2. **A planet is drawn on the same globe.** The model picks one of the six outlines, one of the six kinds of land, colors, two to four small things on 16 pixel squares and flat markings. The app adds the outline, the dark side, the moons and what makes the planet Rare or Mythical. Land and sea that look alike are refused.
3. **A planet still changes in three steps.** Time and residents bring them. The model picks which of the five changes suits the work and writes a sentence for each step. The app draws the steps.
4. **One line and one limit for all three.** The newest goes first, so an import of many works never holds up what the reader just found.
5. **What was there stays.** Planets and Flora found before a model was set up keep their look. **New design**, under **Change this planet**, asks for one. The old planet stays if that fails. The app does not ask first, because **Undo the last change** brings the last look back until the app is loaded again. A planet the reader changes by hand drops the design that was on its way.
6. **A hidden work is never sent.** Hiding one, or merging into a hidden one, gives what waits its built-in look, also when it is shown again later.

A planet waits only after the reader opened it.

## Alternatives

- Asking for an image would leave the style, cost more and could not be checked.
- An empty place until the design is ready is simpler. It kept the creature out of the Field Journal and left nothing to open.
- Asking for one design with the planet, its Flora and its Fauna would cost less. One bad part would spoil all three, and they are not found at the same time.
- Making designs only when an entry is opened would spend less, but the wait would come at the moment of the reveal.
- A limit in money would be clearer. Providers do not all report a cost, so the limit counts requests.

## Trade-offs

A reader who turned AI on for summaries now also sends titles and keywords when they unlock Fauna. This follows the maintainer's request that AI be preferred. Settings says so, and Preset turns it off. Adding a work now sends its title and creator too. There is no choice for one work before it is sent, other than hiding it. There is none for one essay either.

An earlier version had a **Use a preset** checkbox beside **Unlock Fauna**, which kept one essay from being sent, and a button to stop a design that was forming. The maintainer asked on 2026-12-30 to remove both because they cluttered the page and interrupted the wait. That also takes away the choice for one essay. A reader now chooses **Preset** in Settings first. An essay that was opted out before keeps that choice until the reader asks for a new design.

An import of a hundred works takes many hours at the usual limit. Their silhouettes stay until then.

Twenty an hour is a guess. No real model has made a design in the app yet, so its cost and time are not measured.

## Threats and checks

New flows: an essay's title and keywords, or a work's title, creator and keywords, out to the chosen provider, and a design from it into the library. The two flows, the line and the stored recipe were checked against all six STRIDE categories. Scores are DREAD totals out of 50 before the control. The provider, its address and the key are covered by [0066](0066-grounded-answers.md#threats-and-checks).

| Threat | Score | Control | Check |
| --- | --- | --- | --- |
| Disclosure. More of an essay is sent than the reader expects. | 31 | A title and single words only, from a function with a fixed set of fields | BW-36 in `designs.test.ts` |
| Disclosure. A private essay is sent because AI is on. | 30 | Preset in Settings, for all essays. It is checked before each request and again before a design is kept. The choice for one essay was removed on 2026-12-30, so this risk is higher than before. | BW-36 |
| Disclosure. A quote, note or tag goes out with a work. | 29 | A function with a fixed set of columns that never reads them | BW-38 in `world-designs.test.ts` |
| Disclosure. The title of a work the reader hid is sent. | 28 | Hidden works are left out when the line looks for work, before a second request and before a design is kept | BW-38 in `world-designs.test.ts` |
| Denial of service. An import of many works spends money. | 34 | The same line and hourly limit for all three kinds | BW-38 in `world-designs.test.ts` |
| Tampering. A late planet replaces a look the reader chose. | 20 | Choosing a look takes the planet out of the line in the same transaction. A reply counts only for the request it answers. | BW-38 in `world-designs.test.ts` |
| Disclosure. A keyword names a person. | 27 | Words that look like names, or were never checked for them, stay on the device | BW-35 in `designs.test.ts` |
| Denial of service. Many creatures or a loop spend money. | 32 | One at a time, an hourly limit counted from what was sent, one retry, and a hold after an account problem | BW-36 in `designs.test.ts` |
| Tampering. A title tells the model what to do. | 22 | The title is data in one JSON value. The model has no tools, and only the fixed shape is accepted. | BW-36 in `designs.test.ts` |
| Tampering. A reply holds a link, markup, a hidden character or a huge shape. | 24 | Bounded text without them, bounded numbers and a fixed grid. React shows it as text. | BW-35 in `designs.test.ts` |
| Tampering. A reply arrives after the essay is deleted or the choice changed. | 21 | The creature is read again in the same transaction that keeps the design | BW-36 in `designs.test.ts` |
| Repudiation. A reader cannot tell what was sent or why it stopped. | 17 | The activity log holds each request, how it ended and each choice of a preset or pause, without the title or words | BW-36 in `designs.test.ts` |
| Disclosure. An old library sends its essays after a restore. | 23 | The line is paused before the restore is committed, and a restore stops when the pause cannot be saved | BW-36 in `designs.test.ts` |
| Disclosure. Text from a deleted essay stays in a creature. | 20 | Accepted. The reader chooses to keep it, and the dialog says what stays. | Manual |
| Spoofing, elevation. | | Nothing new. The routes sit behind the [local session](0049-local-session.md). | LOCAL-01 |

## Limits

- A description the reader typed gives single words too.
- The model is told not to give away an ending or name a character. Nothing checks that it kept to it.
- Leaving out names is a guess. A name that is also a common word, such as Grace, can be sent when it only ever starts a sentence or a line. A rare word can be held back.
- A restore also replaces the activity log, so the count for the hour starts again from what the backup held.
- A title is sent whole, with any name in it.
- The model is asked to be gentle about grief, illness and violence. Nothing checks that it was.
- An essay in a language without spaces, or one other than English, gives few or no keywords. The design then rests on its title.
- A new design for an older plant or creature waits behind newer discoveries, because their order is when they were found.
- A design that was already sent can still arrive after the reader took a preset on a paused line and then asked for a new design. It is kept as that new design.
- Designs continue only while a page of the app is open. One that was already sent is kept if the page closes.
- The name of the built-in creature is hidden, but its recipe reaches the page to draw the silhouette.

## Revisit

Revisit the limit once real designs have been timed and paid for. Revisit the wording of the request once people have judged real ones.
