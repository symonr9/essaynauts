# 0085. Search Podcast Index and read the chosen show’s feed

**Status** Accepted on 2026-12-30, details proposed. The maintainer asked for podcast covers and descriptions from free and open sources, hoped to avoid feeds, and chose them after comparing the options. Adds to [0068](0068-media-sources.md) and [0072](0072-talks.md).

## Context

A podcast had to be added from the link of its page or found in Wikidata, which has no covers and is uneven. Essaynauts will also be a paid service with a free download, and its code is public.

## Decision

1. **Search Podcast Index without a key.** Its search for replacing Apple’s gives the title, author, genres, cover and feed address of a show. The app sends its name and version, as the terms ask.
2. **Read the feed of the chosen show.** One request brings the description, hosts and cover. Nothing is opened before the choice, and nothing is checked later.
3. **Read the show, not its episodes.** The app reads at most the first megabyte of a feed. [Decision 0086](0086-episodes-in-notes.md) adds the list of episodes, read only when the reader opens it.
4. **Put the typed title first.** The service matches any of the words, so the app sorts what arrives.
5. **Keep going without the feed.** The title, author, genres and cover from the search stay, and the reader can try again.
6. **Keep a copy of the cover.** It is made smaller and saved with the work, like any other cover.

## Alternatives

| Option | Why not |
| --- | --- |
| A Podcast Index key in the app | Its terms do not allow a key in public code. |
| A key for each reader | Sign-up refuses free email services, so most readers could not get one. It would bring descriptions without the feed. |
| A server of ours that passes requests on | The terms do not allow a public service that does so. |
| Apple’s search | Its artwork may only promote its store. |
| Listen Notes or Taddy | Small free tiers, then paid. |
| Wikidata | No covers, and it was never measured for podcasts. Works that came from it keep their key. |

## Trade-offs

A very common title can miss the 60 shows the service returns. On 2026-12-30, 11 of 13 real shows came up in the first three results before any sorting. *The Daily* and *Overthink* did not come up at all, and adding the publisher’s name found the first. Search results show no covers, because loading them would ask many sites at once.

The service is run on donations and promises nothing. Without it, a podcast can still be added by link or by hand.

## Threat model

The new boundaries are the app to Podcast Index, and the app to a feed and a picture anywhere on the public web. The second uses the same opener as [Decision 0069](0069-articles.md#threat-model), so its controls and its remaining risk apply.

| ID | Type | Threat | Control | Check |
| --- | --- | --- | --- | --- |
| PS-T1 | Spoofing | The search names a feed inside the reader’s network, or redirects there | Every step is checked against the address it connects to. The reader sees only that details are missing | MED-18, ART-04 |
| PS-T2 | Tampering | A feed carries markup, scripts, entities or hidden characters | A parser that loads nothing and expands no entities of a file. Plain text with a limit for each part | MED-19 |
| PS-T3 | Tampering | A feed or picture address is not a web address | Only `http` and `https`, checked again when opened | MED-18, MED-19 |
| PS-T4 | Repudiation | Nobody can tell where a cover came from | The audit row says it came from the page, and the work keeps its key | ART-04 |
| PS-T5 | Information disclosure | A show’s host learns what the reader searched for | Only the chosen show’s feed and cover are asked for, wherever they are kept, without cookies or a referrer. Those sites see the network address, as they do when any podcast app opens the feed | MED-18 |
| PS-T6 | Denial of service | A huge, slow or deeply nested feed holds up the app | Limits for bytes, time and nesting. The next podcast search does not wait for a feed | MED-19 |
| PS-T7 | Elevation of privilege | The page asks the server to open any feed or picture | Only shows a search has offered, and pictures under names the server made up | MED-18 |

## Verification

- [MED-18 and MED-19](../test-suites/02-library-and-imports.md#other-media) hold the checks.
- The built code read a saved reply of the real service and the published example feed of Podcasting 2.0. No feed of a real show was opened, because the build machine cannot reach them.
- The terms were read on 2026-12-30, version 2.0 of October 2026.

## Revisit

Revisit if the search without a key ends, or before a hosted release.
