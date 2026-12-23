# 0069. Save articles by their link

**Status** Proposed, in progress on a branch. On 2026-12-23 the maintainer asked for articles as another medium, added from a link, with a cover and a description. They chose a world only once an article is started or finished, the page's own preview picture as its cover, and details without the article's text for the first version. They also asked for a link on its page that opens the article in a new window. The design below is this record's proposal.

## Context

[Other media](0067-other-media.md) gave the library record a medium, so an article needs few new parts. Its details are different. No catalog lists every article, but most pages describe themselves for link previews.

Reading that description means the server opens an address a reader pastes. [Decision 0068](0068-media-sources.md) ruled that out for covers, because such an address can lead to a router, another program on the device or a hosted service's own network. That is the constraint that matters most here.

## Decision

1. **An article is a medium.** It gets the same ratings, Notes, essays and discoveries. The `url` column holds its address. The site, date and minutes are checked `facts`.
2. **Its world waits.** Links pile up unread. An article gets its planet at its first start or finish. Every other medium keeps its planet from the beginning. A work that already has a world keeps it when its medium changes to an article. A creature from an essay about several works lives in one that has a world, when there is one.
3. **The reader asks.** **Get details** reads the page once. Pasting alone sends nothing, and the setting for library search turns it off. Typing the details always works.
4. **The page describes itself.** Read Open Graph and similar tags, then JSON-LD, then the title. Keep them as plain text. Never run the page's scripts. Never store its text.
5. **Only the public web.** This is the one exception to point 6 of Decision 0068. It covers the page of an article and the picture that page names. Pictures elsewhere still come through the reader's clipboard or a file.
6. **An address is the identity.** Tracking codes and the place on the page are removed. **Get details** names an article the library already has, and lets the reader add it again.
7. **Link Notes stay.** A Link is a passing reference. **Add as an article** starts an article from one and leaves the Note as it is.

## Reaching only the public web

`src/server/platform/public-web.ts` makes the connection.

- Only `http` and `https` on their usual ports, with no name or password in the address.
- The name is looked up once. If any answer is private, local, reserved or on the same network as this device, nothing connects. The connection uses the answers that were checked, so a name cannot change its answer in between.
- Every redirect goes through the same check, up to five.
- No cookies, no referrer and no reader details are sent. The request names the app.
- A page is read to 2 MB and a picture to 10 MB, after unpacking, within 12 seconds each.
- Parsing stops when a page nests past about 1,000 levels or takes half a second.
- The browser gets a random name for the picture, never its address, and can ask for nothing else.

`htmlparser2` 12.0.0 reads the markup. It has no network or file access and brings five small packages by the same author. A pattern search would misread quoting, comments and scripts.

## Alternatives

| Option | Why not |
| --- | --- |
| Check the address, then use `fetch` | `fetch` looks the name up again, so a name can answer differently the second time. |
| A preview service | It costs money or needs a key, and it learns what each reader saves. |
| Ask from the browser | Other sites do not allow the app's page to read them. |
| A browser extension | It would work behind a subscription or a login. It is a second product to maintain, and it can come later. |
| Store the article's text | It needs text extraction and raises the questions in [Decision 0029](0029-copyright.md). The maintainer chose to wait. |
| A planet for every saved link | One import of 300 links would make 300 planets nobody has read about. |

## Consequences

Some sites refuse apps, sit behind a subscription or build their page with scripts. The app says so and keeps the link. Preview pictures are usually copyrighted. The copy stays in the private library, and its record says it came from the page. If the reader changes the address afterwards, the record says uploaded, because the picture no longer belongs to that address. Some mobile and IPv6-only networks answer with translated addresses. The app refuses those, so an article there is filled in by hand. Before a hosted release, ask a lawyer about these copies and move the requests to a network that reaches nothing internal.

## Threat model

New boundary: the local server to any public web site the reader names. Three elements were checked against all six STRIDE categories: the request, the page or picture that comes back, and the stored record. Scores are DREAD totals out of 50 before the control.

| ID | Type | Threat | Score | Control | Check |
| --- | --- | --- | ---: | --- | --- |
| AR-T1 | Elevation of privilege | A link, a redirect or a name that changes its answer makes the server reach a router, a local program or a cloud account's settings | 38 | Check every answer, connect to the checked one, and check each redirect | ART-05 |
| AR-T2 | Denial of service | A page that never ends, unpacks to a huge size or nests deeply freezes the app | 32 | Limits on bytes, time, redirects and nesting. A newer link stops the older. | ART-03, ART-04 |
| AR-T3 | Tampering | A page puts markup, scripts or hidden characters into the library | 27 | Plain text with length limits, and the content security policy | ART-03 |
| AR-T4 | Tampering | A picture is really another kind of file | 24 | `cleanImage` rebuilds it, as for uploads. SVG is refused. | ART-04 |
| AR-T5 | Spoofing | A page claims another site's address, or an address runs a script when opened | 24 | Believe a page's own address only on its own site. Accept only web addresses, and check again before showing the link. | ART-01, ART-03 |
| AR-T6 | Information disclosure | The site or a log learns more than it needs to | 20 | No cookies, referrer or contact address. The link travels in a request body and is kept out of audit rows and diagnostics. | ART-04, ART-05 |
| AR-T7 | Information disclosure | Different error messages map a private network | 14 | Every private address gets one message and no connection | ART-04 |
| AR-T8 | Repudiation | Nobody can tell where a disputed cover came from | 13 | Record that it came from the page, beside the article's address | ART-04 |

One risk remains. Some home routers answer on their own public address, and a site could redirect there. With IPv4 the device does not know that address, so the app cannot recognize it. The same goes for a neighbor on another part of the home network. It could send one plain request to port 80 or 443, and the site would not see the reply.

The site sees the reader's network address when the reader asks for details, as it would on a visit. Plain `http` pages can be changed on the way, so the reader checks the details before saving. Spoofing the reader and tampering with the stored record are covered by the session checks every route shares.

## Verification

- ART-01 to ART-08 in [the library suite](../test-suites/02-library-and-imports.md#articles) hold the checks and what is open.
- The connection code read one real page over HTTPS. The page reader also read saved copies of four real pages from three sites. Wikipedia showed that structured data can hold a summary as its headline, so preview titles come first.
- A page with 160,000 nested elements took the parser over nine seconds before the nesting limit was added. The check in ART-03 now covers a deeper one.

## Revisit

Revisit if many sites refuse, if readers ask to read or highlight the article in the app, or before a hosted release.
