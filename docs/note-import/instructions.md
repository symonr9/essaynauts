# Instructions in the app

A reader should learn how to get notes out of the app they use without leaving Essaynauts to search. The maintainer asked for this on 2026-12-23. The page shows the short guides in `src/features/note-import/shared/guides.ts` for pasted text, text files and Markdown folders. They name no menus of other apps. The steps below for specific apps are drafts and are not in the app. Return to the [import plan](README.md).

## Where they appear

- **On the import page**, one closed section for each way, next to the file button. The reader opens only theirs.
- **In Help for Notes**, a guide with the same steps. Both come from `guides.ts`.
- **Copy the example** and **Download it** give a small file with fields, headings and a Quote.

## Draft steps

“Checked” means that someone followed the steps with real notes. No route has been checked. Do not ship a route until it has, and record the date and version here.

### Paste text

For a few notes, from anywhere.

1. Copy the text.
2. Choose **Paste text** and paste it.
3. Add a heading such as `## My note` above each one to keep them apart.

### iPhone Notes, from a Windows PC

The maintainer has no Mac and plans to use this route, so check it first.

1. Open icloud.com/notes and sign in.
2. Open a note, select its text and copy it.
3. Paste it into one text file. Start each note with `##` and a name.
4. Save the file in your import folder.

The notes must be stored in iCloud, not only on the phone. For hundreds of notes, use the copy from Apple below.

### iPhone Notes, one at a time

Needs iOS 26 or later.

1. Open the note and tap Share.
2. Choose the option to export as Markdown and save it to iCloud Drive, or send it to your computer.
3. Choose the files here.

### iPhone Notes, all at once with a Mac

Needs macOS 26 or later.

1. Open Notes on the Mac and select the notes.
2. Choose File, then Export as Markdown.
3. Choose the folder here.

### iPhone Notes, all at once without a Mac

Two routes need a trial before one is recommended.

- **A Shortcut.** Find Notes, repeat for each, then save the text as a file in a folder on iCloud Drive. A ready-made Shortcut would spare readers from building it.
- **A copy from Apple.** Sign in at privacy.apple.com, request a copy of iCloud Notes and download it when Apple sends a message. Apple says this can take up to seven days.

### Google Docs

1. In Google Drive, select your documents or a folder.
2. Right-click and choose Download. Several files arrive as one ZIP.
3. Choose the ZIP here. There is no need to unzip it.

For one document, open it and choose File, Download, then Microsoft Word or Markdown.

### Obsidian and other Markdown apps

1. Choose the folder that holds your notes.
2. If your field names differ from ours, match them once on the review page.

### Make sorting easier

Add these lines at the top of a file to attach it to a book:

```text
book: Dune
tags: power, ecology
```

Start each note with a heading. Put `>` before words you copied from the book.

## What is known about each route

| Route | Evidence | Check first |
| --- | --- | --- |
| Share one iPhone note | [A guide to iOS 26](https://www.macrumors.com/how-to/ios-import-export-markdown-apple-notes/) | The exact menu words, and what happens to pictures |
| iCloud website | None yet | That copying keeps line breaks and lists |
| Export many on a Mac | [A forum post](https://forums.macrumors.com/threads/ios-26-import-and-export-markdown-files-in-apple-notes.2464544) | Whether folders and all selected notes survive |
| Shortcut | [A forum answer](https://discussions.apple.com/thread/255729424) that saves PDFs | Whether it can save text, and how it handles hundreds of notes and locked ones |
| Copy from Apple | [Apple’s support page](https://support.apple.com/en-us/HT208502) for the request. One reader [reported missing notes](https://discussions-cn-prz.apple.com/thread/256188501). | The file format and whether it is complete |
| Google Drive | [Google’s help page](https://support.google.com/drive/answer/2423534) | That a ZIP holds Word files, and that one document offers Markdown |

If a route loses notes, say so in its steps or leave it out. The review page shows how many Notes it found, so readers can compare.
