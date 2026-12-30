# Search and covers

Readers search a free source for details and search the web for a cover. No step needs a key or an account. Adding by hand always works. [Decision 0068](../decisions/0068-media-sources.md) records the choice and its [threat model](../decisions/0068-media-sources.md#threat-model).

## Where details come from

| Medium | Source | Gives | Terms as found in 2026 |
| --- | --- | --- | --- |
| Book | [Open Library](https://openlibrary.org/developers/api) | What it gives today | Asks not to serve high-traffic commercial use |
| TV show | [TVmaze](https://www.tvmaze.com/api) | Summary, genres, network, seasons, status | CC BY-SA with a link back. 20 calls in 10 seconds for each address. |
| Podcast | [Podcast Index](https://api.podcastindex.org/tos_accept) | Title, host, genres and the addresses of the feed and cover | Free for any lawful use, also commercial. No bulk copying. Read on 2026-12-30. |
| Podcast | The show’s own feed | Description, hosts, cover and the list of episodes | The show’s own words and picture |
| Movie and game | [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | Title, year, director or developer, runtime, platforms, series | Public domain |
| Movie and game | [Wikipedia](https://en.wikipedia.org/wiki/Wikipedia:Reusing_Wikipedia_content) | The opening paragraph, as the description | CC BY-SA with a link back |

Read the live terms first and note the date in Decision 0068.

### What each source can fill in

| Detail | TV show | Movie | Game |
| --- | --- | --- | --- |
| Title and year | TVmaze | Wikidata | Wikidata |
| Creator | TVmaze crew, when listed | Director, Wikidata | Developer, Wikidata |
| Description | TVmaze summary | Wikipedia opening | Wikipedia opening |
| Genre | TVmaze | Wikidata | Wikidata |
| Length | Seasons, episodes and runtime, TVmaze | Runtime, Wikidata | None. The reader types hours. |
| Medium details | Network and status, TVmaze | Cast, country and language, Wikidata | Platforms, publisher and modes, Wikidata |
| Series | None | Wikidata | Wikidata |
| Cover | Web search | Web search | Web search |

Wikidata is uneven for lesser-known works, so expect gaps and leave them empty. The TVmaze fields come from a published type package. The Wikidata fields are expected and need checking in the trial.

### Sources that were ruled out

| Source | Reason |
| --- | --- |
| [TMDB](https://www.themoviedb.org/api-terms-of-use) | Commercial use needs a written agreement. Its terms also reportedly limit how long data is kept and its use with AI, which conflicts with a permanent library, backups and search by meaning. |
| [OMDb](https://www.omdbapi.com/) | Content is licensed for non-commercial use |
| [IGDB](https://www.igdb.com/faq) | Needs a Twitch account, and commercial use needs a partnership |
| RAWG | Needs a key, and its commercial terms conflict between pages |
| Google image search API | [Closed to new customers and ends on 1 January 2027](https://brave.com/learn/google-api-shutdown/) |
| [Brave image search API](https://api-dashboard.search.brave.com/terms-of-service) | Paid, and its terms bar storing results |
| [Apple search API](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/index.html) | Artwork may only promote its store |

## One lookup with several providers

`open-library.ts` already does the hard part. It checks redirects against an exact host list, limits bytes and time, spaces requests, cleans pictures and serves covers only for results it offered. `service.ts` now holds the shared parts. LIB-20 to LIB-27 passed unedited after that move. Each provider adds only what differs:

```ts
interface Service {
  id: string;
  name: string;
  noun: string;
  origins: (network: Network) => (string | null)[];
  allows: (url: URL) => boolean;
  contact: (url: URL) => boolean;
  spacing: number;
}
```

- Add each address to `Network` in `src/server/platform/network.ts`. The test profile uses a local stand-in, as it does now.
- Keep a separate queue and offered list for each provider, so a slow one cannot block another.
- Keep one setting that turns every lookup off. `forgetLookups` must clear every provider.
- Name the source beside results and on the details page, with a link.
- Remove markup from TVmaze summaries, which arrive as HTML.
- Escape Wikidata search operators in what the reader typed.
- Send a general application name in the request header. Never send a reader's details.

### Share-alike text

Descriptions from TVmaze and Wikipedia are CC BY-SA. The source key of the work gives the name and link, so the credit stays when a reader edits the text. Name the source wherever an export contains the text. Decide what a public essay may include before [public sharing](../test-suites/08-public-sharing.md) exists.

## The search trial

The trial ran on 2026-12-22. Each title was searched on Wikidata and the replies were read by the built code.

| Kind | Right work in the first 12, by title alone | Missed |
| --- | --- | --- |
| Movies | 17 of 20 | *Moonlight* (2016), *The Thing* (1982), *Up* (2009) |
| Games | 19 of 20 | *Doom* (2016) |

Games pass the threshold of 18. Movies miss it by one. All four misses are short titles that many longer titles contain. With the year added, as in *Up 2009*, each of the four came first. So search stays, and a long list of results suggests adding the year. The maintainer can still leave movies to manual entry and imports.

*Dune* (2021) was eighth and *Hades* fifth. Wikidata answered too many requests or a busy search with a wait of about a minute, many times. The trial shared a cloud address, so a reader at home may see fewer. The published limits could not be read from here.

Wikidata was not made for picking a movie from a list, so the trial uses 20 movies and 20 games. They include:

- remakes with one title, such as *Funny Games* from 1997 and 2007
- a film named after its book, such as *Dune*
- titles that are common words, such as *Her* or *It*
- titles with numbers or other scripts, such as *8½* or *千と千尋の神隠し*
- a game with ports, a remake and a remaster
- an expansion and a bundle
- recent releases

The proposed threshold was the right work in the first 12 results for at least 18 of each 20, with a year and creator.

The provider uses `haswbstatement`, which filters the ordinary search by type. `wbsearchentities` cannot filter by type. All 14 type numbers in `wikidata.ts` were checked against their names on Wikidata.

## Choosing a cover

The same picker appears in two places:

- **Add to library**, below the details. Book covers load as soon as the reader picks a search result. The details page loads them after **Covers from Open Library**.
- **Book details** on the work's page, in the **Cover** box.

```text
Cover
[cover] [cover] [cover] [cover] [cover] [cover]        (books only)

( Search the web )  [ Paste cover ]  [ Upload cover ]
In the search, open a picture and choose Copy image. Then come back and choose Paste cover.
```

| Medium | Covers the app can offer |
| --- | --- |
| Book | Covers of the work's editions from Open Library |
| TV show | None. TVmaze has posters, but its staff [prefer links to copies](https://www.tvmaze.com/threads/6552/using-posters-and-data-from-tvmaze-api-on-a-commercial-website). Leave them out unless it agrees. |
| Movie | None. [Most posters are not free to use](https://commons.wikimedia.org/wiki/Category:Film_posters). |
| Game | None |

### Behavior

- Show up to 12 covers, then **Show more**. Load small versions first, as they come into view.
- The server fetches, checks and cleans every offered picture. The page never loads one from another site.
- Only a picture the server offered can be saved by its number. There is no box for an image address, because fetching any address a reader types would let them reach the server's own network.
- A picture the reader brings opens a popup to crop it, tall or wide. **Crop** opens it for any other cover. [Decision 0075](../decisions/0075-cover-shapes.md) has the shapes.
- A failed or slow source never stops the reader from saving the work.
- A reader can use the work's planet in place of a cover.
- Choosing a cover on the details page saves it and replaces the old one. Closing the picker changes nothing.
- Record a cover's source. Uploads and pastes are `uploaded`.
- Keep covers out of public essays and shared images.

### Bringing a cover from the web

1. **Search the web** opens the reader's search engine in a small window beside the app. The search holds the title, year and a word for the medium, such as "movie poster".
2. The reader copies a picture there.
3. **Paste cover** reads it, shrinks it and saves it.

```text
+-- Essaynauts -----------------+
| Dune                +-- Image search ---------+
| Movie, 2021         | Dune 2021 movie poster  |
|                     | [ ] [ ] [ ]             |
| Cover  [planet]     | [ ] [ ] [ Copy image ]  |
| (Search) [Paste]    +-------------------------+
+-------------------------------+
```

A frame inside the app cannot do this. [Google refuses to load in one](https://bugzilla.mozilla.org/show_bug.cgi?id=1624914), and a page cannot see what a reader clicks in a frame from another site. Do not relay search pages through the server.

- Offer Google, Bing, DuckDuckGo, Brave and a custom address. A custom address must start with `https://` and contain `%s` where the words go. Encode the words. Check each built-in address by hand, because they were not opened during research.
- Remember the choice as a reader setting. Leave the custom address out of diagnostics.
- Open the window with `noopener`. A browser may still open a tab.
- Accept Ctrl+V or Cmd+V anywhere in the picker, a dropped picture and an uploaded file. Phones will mostly use upload.
- If the browser refuses clipboard access, say to press Ctrl+V or Cmd+V. If the clipboard holds no picture, say to choose **Copy image**.
- Reuse `saveCover` and `cleanImage`. `CoverField` already handles paste and upload on the details page. The add form has no book yet, so hold the picture until the work is saved.

A test page in Chromium confirmed three steps. A site with Google's kind of block would not load in a frame, a side window opened, and one press of a button read a copied PNG. Firefox, Safari and the real search sites were not tried.

### In the Windows app

The app needs no extra browser. It uses the WebView2 engine that Windows keeps up to date.

- `Window.cs` sends outside links to the default browser, so **Search the web** opens an ordinary tab.
- `Window.cs` allows reading the clipboard only for the app's own address and only after a click. It denies every other permission. Nobody has tried **Paste cover** or Ctrl+V in the packaged app yet.
- A search window inside the Windows app is possible later. It would bring outside pages into the application and needs its own security review.

### Is it legal?

This is a summary for engineers, not legal advice.

- Most covers and posters are copyrighted. Finding one gives no right to use it, whoever picks it.
- In the United States, a service that stores what users upload can be [protected if it meets several conditions](https://www.copyright.gov/512/). They include registering an agent, removing reported material and acting on repeat infringement. Pictures the service chooses itself may not be covered.
- Before a hosted release, add a way to report and remove a cover, and have a lawyer review it. [Decision 0029](../decisions/0029-copyright.md) covers quotations.

## If the app becomes hosted

- All readers would share a few server addresses, and so share each provider's limit. Add a shared cache and a queue first.
- A shared cache must hold provider data only, never a reader's edits.
- Agree terms with Open Library and TVmaze.
