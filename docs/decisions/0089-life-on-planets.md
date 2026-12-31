# 0089. Give planets a log, friendships and evolution

**Status** Accepted on 2026-12-30. The maintainer asked for a log on every planet, finds that meet more often and evolutions that are real transformations. They chose how a creature evolves, what drives the log and what a model may do, saw mockups and approved the plan. Amends [0044](0044-living-worlds.md), [0056](0056-drawn-worlds.md), [0062](0062-more-discoveries.md) and [0081](0081-dynamic-designs.md).

## Context

[Planets](0088-planets.md) gave finds a home, but nothing happened there. Two finds that suited each other told one fixed story, and unlocked Fauna never changed. An empty planet gave no reason to come back.

## Decision

1. **Every planet has a log.** It is newest first and grouped by day. An empty planet has weather, tides, comets and small changes to its land. With finds on it, the log is mostly about them.
2. **Nothing runs in the background.** The missing time is filled in when Planets, a planet or Home is opened. Each planet's days have fixed moments drawn from its seed and the date. How far a log is filled moves forward in the same transaction, so a reload, a second tab or a clock set back repeats nothing. After a longer absence only the last 7 days are filled in.
3. **The reader sets the pace.** Settings has Off, Quiet, Normal and Lively. Normal is about 2 entries a day on an empty planet and 4 on a busy one. Notes, works and essays connected to a planet add up to 3 more. Turning it back on fills in nothing from the time it was off.
4. **Some moments leave a mark.** A crater, a lake or a ring stays on the planet, three at most.
5. **Any two finds can meet.** Their needs, themes and temperament decide how often and how it goes. Five good meetings make them friends. A pair the journal already showed together starts with three. A friendship lasts when one moves away.
6. **Fauna evolve, up to three forms.** One is ready after 7 days on its planet and a first friendship, and again at least 14 days after its last form. Moving it starts the 7 days again. Weather or a good meeting with a friend can then set it off. What it becomes takes after whatever did, and the log says why.
7. **An evolution changes the outline at a glance.** Its colors, face and kind of animal carry over. It takes a new species name. Its nickname, observations, rarity, heart and home stay. Its measurements are worked out again within the same size.
8. **The reader stays in charge.** An entry shows every form, and any of them can be chosen again. **Hold evolution** keeps a creature as it is, and choosing an earlier form turns it on. **Let Fauna evolve** in Settings turns all of it off, and so does **Pace** at Off.
9. **An update doesn't change everyone at once.** The first visit to a planet evolves nobody, and one visit evolves three creatures at most.
10. **Everyday entries are built in.** In Dynamic mode a model draws the next form of a creature it drew before and writes the line for a new friendship. Both finds have to be drawn by a model before it is asked about their friendship. Both requests use the line and hourly limit of [0081](0081-dynamic-designs.md), and new finds go first. When a model can't help, or the line is paused, failing or at its limit, the form is drawn on the device at once and the built-in line stays.
11. **Names in the log are looked up when it is read.** A renamed find shows its new name, and a hidden work is never named.
12. **A log keeps its newest 200 everyday entries** and every big moment: evolutions, new friendships and arrivals.

## Alternatives

| Option | Why not |
| --- | --- |
| Run a timer in the background | The app is often closed, and it would work for planets nobody looks at. |
| Work out the log each time it is read, and save nothing | A changed setting or a move would rewrite what the reader already read. |
| Swap an item or a color as an evolution | The maintainer saw this and found it too small a change. |
| Let a model write the whole log | It costs a request for every nap and needs a connection. |
| Let a model draw the next form of a built-in creature | It has no design to start from, so the face and colors would not carry over. |
| Evolve by chance alone | A reader could not tell why. An event with a reason reads as a story. |
| Replace the earlier form | The maintainer chose to keep its past. |

## Trade-offs

Opening a page writes to the library, so opening it needs a write that a plain reading would not. Home fills in up to eight planets with residents at a time. An empty planet waits until Planets or its own page is opened. The built-in lines repeat over months. A Dynamic creature that a model fails to draw takes a form drawn on the device in its own colors. Only the first form can get another design. Deleting a find also takes its log entries away.

## Threat model

The boundaries are those of [0088](0088-planets.md#threat-model): from a page to the server behind the [local session](0049-local-session.md), and from the server to an AI provider in Dynamic mode. Two requests are new, for an evolution and for a friendship. Scores are DREAD totals out of 50.

| ID | Type | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- | --- |
| PE-T1 | Information disclosure | A nickname, an observation, a title or words of an essay reach an AI provider | 27 | A request is built only from designs a model made and the kind of place. A built-in name can hold a word from an essay, so nothing is sent about a find with a Preset look | LIFE-06 |
| PE-T2 | Information disclosure | A find from a hidden work, an essay in Trash or one with a Preset look is sent, by itself or inside earlier lines. A changed library puts instructions in an earlier line | 24 | Each is checked again just before a request and when the reply arrives. Earlier lines about such finds are left out, and so are those that break the rules for a reply | LIFE-06 |
| PE-T3 | Information disclosure | A log names a hidden work, or another reader's planet or find | 22 | Lines hold IDs, and names are filled in for this reader when read. Hidden works lose their name | LIFE-02, LIFE-04 |
| PE-T4 | Tampering | A model's line holds a link, markup or a name it was never told | 21 | The schema takes one line that names both finds as `{a}` and `{b}`, and refuses links, markup and hidden characters. It is shown as text | LIFE-06 |
| PE-T5 | Tampering | Two tabs, a retry or a changed clock repeat days, friendships or an evolution | 20 | One transaction writes the entries and how far the log is filled. The clock moving back does nothing, and a time from a clock that was ahead is passed over | LIFE-01, LIFE-03 |
| PE-T6 | Tampering | A reply arrives after the reader held the creature, chose a form or took a new design | 17 | The reply is kept only if what waited is still the same. For a friendship, both finds have to look as they did. Otherwise it is dropped | LIFE-06 |
| PE-T7 | Denial of service | Many planets and a long absence make one visit slow or the library large | 21 | 7 days, 100 planets a request, three evolutions a visit, a pause after every eight planets, 200 everyday entries a planet, and 40 residents weighed at a time | LIFE-01, SCALE-03 |
| PE-T8 | Denial of service | Friendships and evolutions spend money | 22 | They share one line and its hourly limit, and wait behind new finds. **Pace** at Off stops both, also those that wait. **Let Fauna evolve** stops evolutions | BW-36, LIFE-06 |
| PE-T9 | Repudiation | A reader cannot tell why a creature changed | 9 | The log and the entry give the date and the reason. Every form is kept | LIFE-03 |

Spoofing and elevation of privilege add nothing to the session's own threats, and each new address matches the owner. A model's own words about a creature are sent back to it, and they can echo what its essay is about. The essay's title and single words were sent when it was designed, so this tells the provider nothing new unless the provider was changed since.

## Verification

- [LIFE-01 to LIFE-08](../test-suites/05-book-worlds.md#life-on-planets) hold the checks.
- Migration 0033 adds three tables and new columns. `tests/unit/library-storage.test.ts` upgrades a library from the release before it. `tests/unit/planet-life.test.ts` backs up and restores a library with a log. The first version put a slash in the ID of each entry, and a restore refuses those, so no backup with a log could have been restored. A review found it before release.
- `tests/unit/evolution.test.ts` draws every built-in creature in three forms, in three ways each, and compares the outlines. A gallery was looked over by eye. No independent reader has reviewed it, and no real model has drawn an evolution or written a line yet.

## Revisit

Revisit the pace if readers skip the log or find it repeats. Revisit the waiting times if evolutions come too rarely to notice or often enough to be routine.
