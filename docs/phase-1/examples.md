# Offline reader journey

Use these synthetic inputs as independent expectations for the first packaged end-to-end test. `tests/browser/journey.spec.ts` follows the main path on a checkout or an installed copy. [1H](stage-1h.md#steps-the-installed-journey-leaves-out) lists the steps it leaves out. Exact prompt wording, citation style and Markdown dialect are illustrative.

## From a book to a question

1. Start offline in a clean data directory. Finish the welcome tour. Try the guided example separately. Start a blank essay without importing anything.
2. Preview this small Goodreads CSV excerpt. Cancel once and verify an empty library. Approve it once, then repeat. Expect one work and one planet. Save five Notes on it and expect one Flora entry.

```csv
Book Id,Title,Author,Exclusive Shelf
81001,The Orchard Gate,A. Vale,to-read
```

3. Save the Quote “I left the gate open.” on page 17. Add a separate Note “Who was expected to return?” and link it to another Note, “Trust needs an open gate.” Preview the same CSV, keep the local reading status and refresh. Preserve the page, words, Note and links.
4. Select the book and choose a curated question such as “What might change your interpretation of the ending?” Expect an empty essay linked to the book. Dismissal must leave the library unchanged. Find “gate open” and cite the verified passage.

## Test a claim

Select “Leaving the gate open proves trust.” Start a challenge and inspect the page 17 Quote. Save “It might also have been an accident” as a dated reflection. Reopen the source and reflection offline. The essay still contains the original sentence. Repeat with only an unrelated Note selected. Offer a general question without claiming a contradiction or retrieving the excluded Quote.

## From writing to a discovery

Use the toolbar for bold and a Markdown shortcut for the heading. Add a table. Compare rendered structure and text against this excerpt. Verify the citation separately against The Orchard Gate, A. Vale, page 17.

```md
# Trust

The **gate** stays open.

| Action | Question |
| --- | --- |
| Waiting | For whom? |
```

Save “April”, then type “May” and force a write failure while following a backlink. Expect no new confirmation. Export the visible text and find “May”. In a separate restart check, reopen “April”. Repeat with a successful retry and reopen “May”. Verify another essay retains its own sidebar setting.

In a fresh essay linked to the book, use 499 space-separated copies of “gate” as the entire body. Export successfully. Check the silhouette against the saved preview. Add one word. Choose **Unlock Fauna** and reopen the draft. Check the unlocked creature in the journal while the essay is still a draft. Mark it complete, retry, edit and restart. Expect one Fauna with the same traits and origin. Finish reading the book and expect no new Flora. Verify a private Field Journal observation survives restart.

## Revisit a changed planet

_This part describes the design before [Decision 0088](../decisions/0088-planets.md). Now finds and time change a planet, not reading._

Use a separate fixture based on [the two shores](variety.md#a-landscape-that-learns-to-ring). Compare the open channel, two ice spurs and joined bridge after adding, starting and finishing. With no essay, expect one bridge and two Flora. Force a chime elk in a test build. Verify the second path and bowing reeds. Unlock the shore mouse and find its prints on the longer path. Repeat in reverse discovery order. Confirm the same relationships and counts after a restart. Hide the tier before discovery. Verify the visible and accessible tier in the journal and details afterward.
