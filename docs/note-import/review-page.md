# Review page

A reader should be able to check what an import will add, fix one Note or many at once, and leave without losing that work. The maintainer asked for this page and its bulk changes on 2026-12-23. Stage 1 is built. Parts marked with a later stage are proposed. Return to the [import plan](README.md).

## Steps

**Notes** gets an **Import notes** button that opens `/notes/import`.

1. **Choose.** Use the [import folder](#import-folder), drop files on the page, press **Choose files**, or paste text. [Instructions](instructions.md) for each app sit beside it.
2. **Review.** Questions come first, then the list of Notes. Nothing has been added yet.
3. **Import.** A progress count, then a summary with links to the new Notes and a list of anything left out. **Move these to Trash** undoes the import for Notes that have not changed since.

## Import folder

The maintainer asked on 2026-12-23 for a folder to drop files into and a way to open it from the app.

- It is `Essaynauts\Import` inside the reader’s Documents. It stays outside the program, the library and any copy of the source code, so notes cannot be committed by accident. A development profile uses its own folder.
- **Open folder** makes the folder if needed and shows it in File Explorer. A page cannot open a folder itself, so the local server does. The request carries no path, and the server opens only this folder.
- The page lists the files with how many Notes each holds, and marks them **New**, **Changed** or **Imported**. It says why a file cannot be read. It looks when the page opens, when the reader returns to it and on **Check again**.
- Nothing imports by itself. **Review** reads the new and changed files.
- The app never moves, edits or deletes these files. It follows no shortcuts or links to other folders, and reads only the listed file kinds.
- If the folder cannot be opened, show its address with **Copy**. The other ways to add files still work.

A hosted edition has no such folder and would keep only the other ways.

## Layout

```text
Review your import                              42 Notes, 18 files

  2 questions
  "The Dispossesed"   9 Notes   [ The Dispossessed    v ]
  "Solaris"           4 Notes   [ Add to library      v ]
  How this was read  >

  [ Ready 38 ] [ Needs a choice 1 ] [ Left out 3 ] [ Already imported 0 ]
  [ Find in these notes   ]   Group by [ File v ]

  3 selected   Work   Kind   Tags   Place   Leave out   More   Clear
  ----------------------------------------------------------------
  arrakis.md                                              select all
  [x] Fear is the mind-killer.      Quote    Dune   ch. 3, p. 12
  [x] Paul is tested before he...   Thought  Dune   ch. 3
  [x] Every custom in the desert... Thought  Dune   ch. 3
  iphone-notes.txt                                        select all
  [ ] She is wrong about every...   Thought  Emma

  Undo last change                            [ Import 38 Notes ]
```

A checkbox only selects a Note for a change. It never decides whether the Note is imported. **Leave out** does that, and moves the Note to its own filter, where **Put back** returns it. The main button always states how many Notes it adds.

**How this was read** holds the settings for titles, blank lines, copied text, headings and Quotes, and lists what could not be used. Changing a setting reads the files again.

## Change one Note

Open a row to see the whole Note beside the text it came from, with the file’s name. The reader can:

- edit the text and the comment
- change its kind, work, other works, chapter, page, speaker, date and tags
- in stage 2, **Split here** at the cursor
- **Leave out**, or **Start over** to return to what the file said
- move to the next or previous Note

The original file never changes.

## Change many

| Action | Effect on the selected Notes |
| --- | --- |
| **Work** | Set or clear the work, or add another work the Notes are about |
| **Kind** | Thought, Quote, Anecdote or Link |
| **Tags** | Add some or remove some. Other tags stay. |
| **Place** | Set or clear the chapter and page |
| **Leave out** or **Put back** | Choose what is imported |
| **Join** | Make one Note from selected neighbors in the same file, in file order. They must share a kind, a work and a speaker, and cannot have two dates. The first one’s chapter and page stay. **Start over** separates them. |
| **Said by** | Name the speaker, or clear it when the words are the author’s |
| **Make each paragraph a Quote** | Divide long Quotes when they are imported. **Keep the paragraphs together** takes it back. |
| **Clean up scanned text** | Show what [clean-up](README.md#clean-up) would mend, then mend it |
| **Make it the comment of the Quote above** | Move each Thought into the comment of the Quote before it in the file, with its address, tags and works |
| **Start over** | Return to what the files said |

Ways to select:

- a checkbox, or Shift with a second one for everything between
- **select all** for a file, a work or a kind, depending on the grouping
- **Select all 38** for every Note that matches the filter and search, including those not loaded yet

Rules:

1. A change applies to all the selected Notes or to none. If one cannot take it, say which and why, and offer to change the rest. A Note without an address cannot become a Link, for example.
2. The selection stays after a change that keeps its Notes in the list, so several can follow. It clears after a change that can move Notes out of the list, when the filter, search or grouping changes, and after any other change to the import.
3. **Undo last change** reverses one step, whether it touched one Note or a thousand.
4. A change made by hand wins over the settings in **How this was read**. If a new setting would split or join a Note the reader changed, ask first and name how many would be reset.
5. **Work** answers the question for those Notes only. An answer at the top covers every Note that names that work, except ones set by hand.

## Leave and return

Each change is stored as it is made. The reader can close the app and find the review where they left it, for as long as other imports are kept. **Notes** shows **Continue import** while one is open. Text typed for one Note and not saved is kept in the tab. The list points to it, and **Import** waits until it is saved or discarded. Starting another asks before replacing it.

If the library changes in the meantime, for example when a chosen work is hidden, that Note asks again.

## Large imports

Load the list in pages and draw only what is near the screen. Send a bulk change as one request that names the filter or the chosen Notes, never one request for each Note. Apply an import in batches so writing in another tab still saves. Test with 10,000 Notes.

## Access

- Everything works with a keyboard. Dragging is never the only way.
- Announce how many Notes are selected, what a change did and how far the import is.
- After Notes leave the list, focus moves to the next one.
- At 320 px the row becomes two lines, and the bulk actions become one **Change selected** menu.
- Text boxes and menus stay narrower than the page.

Follow the [accessibility guide](../accessibility.md).
