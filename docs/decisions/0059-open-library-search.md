# 0059. Find books on Open Library and keep their covers

**Status** Proposed, in progress on `feat/book-search`. The maintainer chose Open Library, search with a results grid, imported covers and an optional contact email on 2026-12-20, and revised the offline rule in [0034](0034-local-desktop.md) the same day. On 2026-12-21 they asked for a scrolling grid of two rows and for as many details as Open Library has, including descriptions and tags. That revised points 1, 4 and 5.

## Context

Adding a book by hand means typing its title, author, year and pages. A Goodreads export helps only readers who use Goodreads. The maintainer did not want a pasted Goodreads page parsed. They asked for a search that shows a grid of books to pick from, and for covers on every book, whether found, uploaded or pasted.

Phase 1 promised that the app works offline. The maintainer narrowed that promise to the core workflow. Finding a book is peripheral, so it may use a service, provided the core path never depends on it.

## Decision

1. **Search Open Library from the server.** The page asks the local server, and the server asks `openlibrary.org/search.json`. It sends what the reader typed, or an ISBN when the text is one, and asks for 12 results with only the fields the form uses. **Load more** asks for the next 12, up to 20 pages. The results sit in a box two rows high that scrolls, so the form below stays close. Nothing is sent until the reader submits a search.
2. **Trust nothing in the reply.** Each result is checked and cleaned before the page sees it. A work key must look like `/works/OL…W`, text loses control and direction characters and is cut to the form's limits, and numbers outside their range become empty. A reply over 1 MiB, or one that does not parse, is refused.
3. **Be a polite client.** One search or details request runs at a time, at least a second after the last, and a newer waiting search replaces an older one. Requests name the app and its version. If the reader gives a contact email in Settings, it is added for Open Library's own hosts and nowhere else. One deadline covers each search with its redirects, and one covers both halves of a details lookup.
4. **Fetch covers through the server and clean them.** The cover service redirects to the Internet Archive. The server follows at most three redirects, over HTTPS, to `openlibrary.org`, `covers.openlibrary.org`, `archive.org` or its subdomains, and nowhere else. Searches and details stay on `openlibrary.org`. A cover must be a PNG, JPEG or WebP under 5 MiB and 3000 pixels a side. It is rebuilt without metadata by the same code as essay images. The page shows it as a `blob:` address, so the content security policy is unchanged. Only covers of recent results can be fetched, six at a time, and up to 200 are kept in memory. The page asks only for covers that are in view.
5. **A picked result fills the form.** Title, authors, first year, series and the matching edition's ISBN fill the add form at once. The server then reads that one work and that one edition for the description, genre, tags, format, publisher, edition year, pages and language. The reader can change everything before saving, and anything they typed, emptied or took off themselves stays that way. Editing the title keeps the match. Emptying it or replacing all of it starts another book, and the values that were filled in go with the match. If a request fails, the form says so and offers **Try again**. The book keeps the work key, so later searches mark it as already in the library.

   The first version left out descriptions and subjects as noisy. They now pass a filter. Descriptions lose links, web addresses, markup and source notes. Subjects lose prizes, bestseller lists, reading levels, formats and other languages, and at most eight become tags. A description also lets the book's world follow its plot ([0056](0056-drawn-worlds.md)).
6. **Covers belong to books.** A book has at most one cover. The reader can upload, paste, replace or remove it, and it shows wherever the book does. A cover change does not change the book's revision, so an open form stays current. A replaced picture is deleted. The start-up clean-up counts covers as uses.
7. **Search can be turned off.** Settings has a switch, on by default. Off, the search disappears and no request is made. The test profile makes no request unless a test points it at a local stand-in, and other profiles ignore that setting.
8. **Record what happened, not what was searched.** Audit rows record adding a book from Open Library, each cover change and each change to the switch or contact email. They never hold the search, the title or the address.

## Alternatives

| Option | Why not now |
| --- | --- |
| Google Books API | Needs a key for steady use, and its terms limit how results and covers are stored. |
| Wikidata | Free and open, but few covers, and editions are hard to tell apart in a short search. |
| ISBNdb and similar | Paid, with keys and limits that do not suit a free local app. |
| Parse a pasted Goodreads page | The maintainer declined it. Pages change without notice. |
| Load covers in the page directly | Would need a wider content security policy and would send every cover request from the page. |

## Consequences

Search results depend on Open Library's catalogue, which can be wrong or missing a book. The reader confirms before saving, and adding by hand always works. Searches and the optional contact email reach Open Library and the Internet Archive under their own policies. The page still decodes a third-party picture after it is rebuilt. The cache lives only in memory, so covers in the results grid load again after a restart.

## Threat model

New boundary: the local server to Open Library and the Internet Archive. STRIDE was applied per element before building and checked again in review.

| ID | Threat | Control | Check |
| --- | --- | --- | --- |
| BS-T1 | A redirect leads to another host, plain HTTP, another port or an address with credentials | Exact host list, HTTPS on 443, no credentials, each hop checked before it is requested | LIB-24 |
| BS-T2 | An allowed name resolves to a local address | TLS must verify the name. Residual risk | Not tested |
| BS-T3 | A compressed reply expands past the limit | The decoded body is counted as it arrives | LIB-23 with an oversized plain reply. A compressed reply is not tested |
| BS-T4 | A huge picture strains the page | 3000 pixel side limit for every cover | LIB-20, LIB-24 |
| BS-T5 | A slow service holds requests open | One deadline per request, one search or details request at a time, six covers at a time, 12 results a page, repeated requests merged | LIB-23, cover limits in `book-search.test.ts` |
| BS-T6 | The contact email breaks a request header or reaches the archive | ASCII email pattern, sent only to Open Library hosts | LIB-25 |
| BS-T7 | The search appears in logs, audit rows or errors | Diagnostics have no text field, and audit rows hold actions only | LIB-22, LIB-25 |
| BS-T8 | A cover outlives turning search off | The cache is cleared when search is off, and covers and searches still waiting are not sent | LIB-23, cover limits in `book-search.test.ts` |
| BS-T9 | The page asks the server to fetch arbitrary covers | Only covers of recent results | LIB-24 |
| BS-T10 | The test stand-in setting redirects a real library | Only the test profile reads it, and only for 127.0.0.1 | LIB-25 |
| BS-T11 | Covers are deleted at start-up or by another book | Covers count as uses, and every route checks the owner | LIB-20 |
| BS-T12 | Cover and setting changes leave no trace | Audit rows for each change | LIB-22, LIB-25 |
| BS-T13 | Text in a reply hides or reorders characters | Control and direction characters are removed | LIB-21, LIB-26 |
| BS-T14 | The page asks the server to fetch any address or record as details | Only works of recent results, with keys that match one pattern | LIB-26 |
| BS-T15 | A merged record sends the server elsewhere or in circles | Only a key of the same kind is followed, on the same host, a fixed number of times | LIB-26 |
| BS-T16 | A description or subject carries a link, markup or a flood of tags | Links and markup are removed, text is cut to the form's limits, eight tags at most, and the page shows plain text only | LIB-26 |
| BS-T17 | Details replace what the reader typed | Typed fields are kept, and only values from the last result are replaced | LIB-27 |

## Verification

Jest covers LIB-20 to LIB-27 with a stand-in fetch and a recorded reply. Playwright covers search, picking, covers and failures against a local stand-in server, and fails if the page itself requests anything outside the app. Results are recorded below as they arrive.

- On 2026-12-20, 15 new Jest checks failed before the server code existed and passed after it.
- A security review before building found four gaps that would have shipped: matching archive hosts by suffix, size limits counted before decoding, a stand-in setting that any profile would read, and a start-up clean-up that would have deleted every cover. The design closed each one first.
- Reviews of the built server found these, now fixed and tested:
  - a JPEG that stated its size twice passed the side limit
  - a search or cover waiting for its turn was still sent after the reader turned search off
  - a failed cover write removed the earlier cover
  - a half-written cover was never repaired at start-up
  - the limit of four covers at a time could briefly let a fifth through
  - covers were cached in the page for a year at an address that does not change
- The final review found tests this record claimed but that did not exist yet, for the four-cover limit, the deadline, an oversized picture and a cover waiting while search was turned off. They were added. It also found a cover that could point at a picture another upload had already removed. The undo now checks the picture still exists, and the start-up clean-up clears such a cover.
- On the final build all 350 Jest tests and 130 browser checks passed, and the book search browser checks passed 45 of 45 runs. Checked in Chromium only. Not checked: screen readers, 200% zoom, the 320 px layout by eye and Windows High Contrast in a real session.
- Two mutation checks were confirmed: counting covers as uses, and restoring the earlier cover after a failed write.
- Search is on by default for new and upgraded libraries. That was this record's choice, made because nothing is sent until the reader searches, and the maintainer has not yet confirmed it.
- The numbers above describe the first version, with 24 results, four covers and no details. The revision of 2026-12-21 has its own results in the [changes below](#revision-of-2026-12-21).
- Not measured: marking results already in the library compares folded titles across the reader's books on each search. It is one query for each search the reader makes, and its cost grows with the library.

## Revision of 2026-12-21

- On 2026-12-21, all 522 Jest tests and all 148 browser checks passed on Windows in Chromium. They cover the whole branch, not only this record.
- Three independent reviews ran before the last fixes. For this record they led to one deadline for both halves of a details lookup, records that never leave `openlibrary.org`, replies dropped when search was turned off after they were asked for, and values the reader emptied staying empty.
- A browser check failed in 4 of 15 runs and showed a real fault. A key press at the moment the details arrived wrote back the older form and lost them. Each change now starts from the newest values, and the check passed 40 of 40 runs.
- A search and a choice were also tried against the live service with the generic request name, and the results were checked by eye.
- Not checked: Firefox, WebKit, screen readers, 200% zoom, Windows High Contrast in a real session and the speed of covers on a slow connection.

## Revisit

Revisit if Open Library changes its terms or limits, if readers want to choose among a work's editions, or if a hosted edition needs a shared cache.
