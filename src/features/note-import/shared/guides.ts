/** How to bring notes in, one short guide for each way. The import page and Help both show these. */
export interface Guide {
  id: string;
  title: string;
  aside: string;
  steps: string[];
  after?: string;
}

export const GUIDES: Guide[] = [
  {
    id: "paste",
    title: "Paste text",
    aside: "from any app",
    steps: [
      "Open the note where you keep it, then select its text and copy it.",
      "Choose Paste text here and paste it.",
      "To bring in several at once, start each one with ## and a name.",
    ],
    after: "Check that lists and line breaks arrived as you expect. You see every Note before it is added.",
  },
  {
    id: "passages",
    title: "Passages from a book",
    aside: "copied or scanned with a phone",
    steps: [
      "Put the title on the first line and the author on the second.",
      "Leave a blank line between passages. Start a chapter or topic with # and its name.",
      "Paste the note here. Under How this was read, choose the title, the blank lines and the copied text.",
      "If a scan left mistakes, select the Notes and choose More, then Clean up scanned text.",
    ],
    after: "Essaynauts reads the next import the same way until you change it.",
  },
  {
    id: "text",
    title: "Text files",
    aside: "for many notes",
    steps: [
      "Paste your notes into one text file. Start each note with ## and a name.",
      "Save it in your import folder. The name should end in .txt or .md.",
      "Come back here and choose Review.",
    ],
    after: "You can keep adding to the same file. The next import offers only what is new.",
  },
  {
    id: "markdown",
    title: "Obsidian",
    aside: "and other Markdown apps",
    steps: [
      "Copy the folder that holds your notes into your import folder.",
      "Come back here and choose Review.",
    ],
    after: "Folders inside it are read too. Fields that Essaynauts does not know are listed and not used.",
  },
];

export const EXAMPLE = `book: Dune
author: Frank Herbert
tags: power, ecology

## Fear as a test
Paul is tested before he knows why.

## Chapter 3

> A line copied from the book.
page: 12
note: What I think about that line.
`;
export const EXAMPLE_NAME = "essaynauts-example.md";
