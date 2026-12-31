# 0070. Make worlds take after their source

**Status** Proposed, in use on `claude/exciting-brown-efu35r`. The maintainer asked on 2026-12-22 for planets, Flora and Fauna that are much more related to their work and essay by default, for landmarks only on some Rare and Mythical worlds, for more variety and for sticky page headers. Revises [0064](0064-world-tuning.md).

## Context

The source chose a world's landmark, but most of what surrounded it was drawn at random from shared lists. Every planet had a large building or artifact, so a Common world looked as grand as a Mythical one. Flora and Fauna took a theme from their essay, but their parts, colors and habits rarely did.

## Decision

1. **The source leads by default.** A new **Follow the source** control in Settings starts at 85. At that setting about 85 in a hundred choices come from what suits the work's places and the essay's themes. The rest come from the full lists, so two worlds from one book still differ. At 0 the source picks only the landmark and themes.
2. **Each theme has its own life.** For each of the 18 themes there are plants, blooms, colors, crests, tails, markings, habits and diets. A planet's features, weather, land and changes have the same kind of preference.
3. **Common worlds have no landmark.** They show a natural rim that fits the theme, such as pines, dunes or reeds. About 35 in a hundred Rare worlds and 60 in a hundred Mythical worlds have a landmark. A world drawn again with a landmark picked by the reader keeps it.
4. **More can be made.** There are four new climates, eight new planet features, five new plant shapes and six new animal bodies, two of them strange.
5. **Each discovery has a natural history.** Flora and Fauna list measurements and habits, such as height or wingspan, weight, lifespan and when they are active. Each size class has its own range. They are worked out from the saved recipe each time, so nothing new is stored and they never change. Since [0089](0089-life-on-planets.md) a creature that evolves gets new ones with its new name, within the same size. On a work's page, a planet, Flora or Fauna opens in a modal instead of a page of its own.
6. **Pages keep their header in view.** The title, back link, actions, tabs and search, filter and sort controls stay at the top while a page scrolls. On a short or narrow screen they scroll with the page.

## Trade-offs

Saved recipes still decide what a creature or plant is, but a planet is drawn from its recipe each time it is shown. Common worlds that already exist lose their landmark, because the drawing changed. That is accepted, because the maintainer asked that Common worlds never have one. A recipe saved before this change has no landmark flag, so a Rare or Mythical one keeps its landmark. Flora and Fauna already found look the same as before.

The measurements are invented, like the creatures. A change to how they are worked out would change what readers already saw, so it needs the same care as a change to drawing.

A stronger source makes two essays on one theme more alike. The control lets a reader trade that back for variety.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Tampering. A crafted setting saves a value the app cannot use. | The setting is checked against the same schema as the other controls | `worlds-art.test.ts` |
| Tampering. A changed recipe gives a creature new measurements. | Measurements come only from the saved recipe, which is checked against its schema | BW-31 in `natural-history.test.ts` |
| Disclosure. A sticky header covers content or focus. | The header is sticky only when the window is tall and wide enough, and scroll padding keeps a focused item below it | Browser check on 2026-12-22 |

## Limits

- Nobody has judged the new worlds without labels.
- The sticky header uses `position: sticky`. The shadow when it is stuck needs scroll-state container queries and is missing in browsers without them.

## Revisit

Revisit if readers find worlds from one theme too alike, or if the header takes too much of a small screen.
