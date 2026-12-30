# 0086. Pick the episode a Note is about

**Status** Accepted on 2026-12-30, details proposed. The maintainer asked to pick an episode when adding a Note. Adds to [0072](0072-talks.md) and [0085](0085-podcast-search.md).

## Context

A podcast is one work, and an episode is a place in it. Only a Quote could name its place, so a thought about an episode lost it. The reader also had to type the title.

## Decision

1. **Keep the episode on the link.** Each work a Note is about can name its part, in the new column `note_book.part`. A Quote keeps the place of its source on the Note, as before.
2. **Offer the field for works with episodes.** Talks and TV shows have it. Only podcasts have a list to pick from.
3. **List the episodes from the show’s own feed.** The reader opens the list, searches titles and show notes, and picks one. The title goes into the field and can still be changed.
4. **Find the feed again when it is needed.** The app looks the show up by its number, which can also come from a link to Apple’s page. A show without a number is searched for by its whole title, then by its title and host. When several share the title, the host decides, and without a matching host nothing is listed. The list names the show it found this way, so the reader can tell a wrong one.
5. **Keep nothing but the title.** The lists of the last three shows stay in memory for ten minutes, or one minute if the feed ran out of time. Turning online search off clears them. Show notes are not saved.
6. **Read at most 8 MB of a feed.** The app reads up to 5,000 episodes for up to four seconds. What arrived before a slow feed ran out of time is still used, and the list says when it is not whole.

## Alternatives

| Option | Why not |
| --- | --- |
| One place for the whole Note | A thought can be about two podcasts, and then nobody can tell whose episode it is. |
| A table of episodes | Copies of whole feeds would have to be stored, updated and backed up to save one title. |
| Storing the feed’s address | It can move. Podcast Index keeps up with that, and the address would need its own checks after a restore. |
| Podcast Index for the episodes | It needs a key, which [Decision 0085](0085-podcast-search.md) rules out. |

## Trade-offs

The first opening of a list takes two requests and waits for the feed. Two episodes with the same title look the same in a Note. A few feeds hold only the newest episodes, so older ones have to be typed. An imported thought still begins with its episode, because the reader may not have added the podcast yet.

## Threat model

The boundaries are those of [Decision 0085](0085-podcast-search.md#threat-model). These threats are new.

| ID | Type | Threat | Control | Check |
| --- | --- | --- | --- | --- |
| EP-T1 | Spoofing | Another show with the same title is listed | The number comes first, and an answer about another number is refused. Several matches without the right host list nothing. A show found by its title is named with its host | MED-20 |
| EP-T2 | Tampering | Show notes carry markup, scripts or hidden characters | Plain text with a limit for each episode, shown as text | MED-20 |
| EP-T3 | Repudiation | A Note names an episode the reader never chose | The app fills the field only after a press, and the Note’s revision rises with a save | MED-21 |
| EP-T4 | Information disclosure | A host learns which episode the reader writes about | The whole feed is asked for, never one episode. Searches in the list stay on this computer. A show without a number has its title and host sent to Podcast Index once the list is opened | MED-20 |
| EP-T5 | Denial of service | A huge or endless feed holds up the app | Limits for bytes, time, nesting and the number of episodes. Reading and searching both pause to answer other requests | MED-20 |
| EP-T6 | Elevation of privilege | The page asks the server to open any address | It names only a work in the library. The address comes from Podcast Index and passes the same check as every other | MED-20 |

## Verification

- [MED-20 and MED-21](../test-suites/02-library-and-imports.md#other-media) hold the checks.
- On 2026-12-30 the service returned the feed address of two real shows by number, without a key. No feed of a real show was opened, because the build machine cannot reach them.
- A made-up feed of 8 MB with 1,558 episodes was read in under a tenth of a second on the build machine.

## Revisit

Revisit if readers often have to type older episodes, or when the episodes of TV shows should be listed too.
