/**
 * Short help for each part of the application, opened from its question mark button.
 * The first page says what a part is for. Later pages are guides, one task each.
 */
export interface HelpPage {
  /** Paragraphs, in order. */
  body: string[];
  /** An optional worked example, shown set apart from the text. */
  example?: string;
}

export interface HelpTopic {
  title: string;
  pages: HelpPage[];
}

export const HELP_TOPICS = {
  home: {
    title: "Home",
    pages: [
      {
        body: [
          "Home shows where you left off: the essay to continue, what your library holds, your newest worlds and Fauna, and what you started each week.",
          "Start a new essay or find a prompt from the top. New here? Try the guided example, or take the tour again.",
        ],
      },
    ],
  },
  library: {
    title: "Library",
    pages: [
      {
        body: [
          "Your library holds the books you read. Add one by hand, where only the title is needed, or import a Goodreads export.",
          "When you add a book, you can search Open Library by title, author or ISBN. Choose a result to fill in its details and cover, then change anything before you add it. Upload or paste a cover on the book's page under Book details. You can turn search off in Settings.",
          "Set each book's reading status as you go. Starting a book and finishing it each change its world and bring a new Flora. Open a book to add editions, see its Notes and essays, or hide it.",
        ],
        example:
          "Add a book about a lighthouse and say what it is about. Its world takes shape around a harbor. Mark it Reading and the first plant appears.",
      },
      {
        body: [
          "To bring in a Goodreads shelf, first export your library from Goodreads. Then choose Import from Goodreads on the Library page, pick the file and look over the list.",
          "Mark which books you want and check any that may already be here. Nothing is added until you confirm. You can stop and come back later.",
        ],
      },
    ],
  },
  notes: {
    title: "Notes",
    pages: [
      {
        body: [
          "A Note is a Thought, a Quote, an Anecdote or a Link. Save one whenever something is worth keeping, and link it to books and subjects.",
          "A Quote keeps the exact words from the page and where they came from. Your own thoughts about it stay separate. All quotes lists every Quote and highlight once, newest first.",
        ],
        example:
          "Save a Quote with page 17, then write why it matters in Your thoughts about it. Later, cite it in an essay and the essay keeps those exact words.",
      },
      {
        body: [
          "To save a Quote, choose New Note and then Quote. Type or paste the exact words, choose the book and add the page.",
          "Write your own thoughts below it. To use only part of a long Quote, open it and highlight those words. The highlight can be cited by itself.",
        ],
      },
      {
        body: [
          "To use a Quote in an essay, open the essay and its sidebar. Under Sources, search for a word from the Quote and add it.",
          "The essay gets the exact words and a reference. If you change those words later, Sources tells you they no longer match.",
        ],
      },
    ],
  },
  essays: {
    title: "Essays",
    pages: [
      {
        body: [
          "All your essays are listed here. Start with a blank page, or choose a type such as Book review or Personal essay. A Mini-essay aims for 500 words, and you can write past it or remove the target.",
          "Type or outline also offers outlines for a close reading, a comparison and a personal reflection. An outline adds headings, and its hints stay beside the essay. To reuse your own, open an essay and choose Save as outline from its options.",
          "Archive an essay to set it aside with its status and links. Trash holds essays you removed until you restore them or delete them forever.",
        ],
      },
    ],
  },
  writing: {
    title: "Writing an essay",
    pages: [
      {
        body: [
          "Write in the page and use the toolbar to format. At the end of the toolbar, choose Visual or Markdown at any time. In Markdown, Preview shows the finished page in the same place.",
          "Focus gives the essay the whole window. The sidebar button at the end of the header shows or hides the sidebar, where you find Quotes, look up words and test a claim. The options menu holds downloads and Copy text.",
        ],
        example:
          "Select a sentence you are unsure of and choose Challenge my thinking. The sidebar opens with that sentence as your claim.",
      },
      {
        body: [
          "To begin with a structure, go to Essays and choose Type or outline. Pick an outline to see its headings, then start writing. Hints open from the line above the text.",
          "To save your own, choose Save as outline from the essay's options and leave out any heading you do not want. Only the headings are saved.",
        ],
      },
      {
        body: [
          "To make a PDF, choose Download to print from the options menu. Open the file, choose Print in your browser and pick Save as PDF.",
          "Download for Word gives you a document with Word's own headings and footnotes. Download Markdown gives you plain text, with any images in a ZIP. Each one is a copy, so changes there do not come back to Essaynauts.",
        ],
      },
    ],
  },
  sources: {
    title: "Sources",
    pages: [
      {
        body: [
          "Sources lists the Quotes your essay cites and whether each still matches what you saved. It also points out quoted words that match a Quote but are not linked to it.",
          "Find a Quote and add it, or just part of it, with its source. Use the button, the keyboard or drag it into the essay. Look in narrows the search to this essay's books or linked Quotes.",
        ],
      },
    ],
  },
  words: {
    title: "Dictionary",
    pages: [
      {
        body: [
          "Select a word in your essay, or type one, to see its meanings and other words to use. Choose one to replace the word you looked up. Undo brings the old word back.",
          "Check this essay finds doubled words and words that return soon in one paragraph. Whether to change them is up to you.",
        ],
        example:
          "Look up “gates” and you see choices for “gate”, such as “entrance”. Fix the ending yourself after you choose.",
      },
    ],
  },
  challenge: {
    title: "Challenge my thinking",
    pages: [
      {
        body: [
          "Test a claim you hold against what you saved. Select a claim in your essay or write one, then weigh passages that support it and passages that do not.",
          "A question about your reasoning can help. Then say where that leaves the claim: keep it, qualify it, change it or leave it open. Your reflection is saved with the date, and your essay stays as it is.",
        ],
        example:
          "Claim: “Breaking a promise always shows disloyalty.” Add the Quote where a character breaks a promise to protect a friend, then decide whether the claim needs a qualification.",
      },
    ],
  },
  "this-essay": {
    title: "Properties",
    pages: [
      {
        body: [
          "Properties holds what surrounds the essay: its type, its Flora and Fauna, its books, linked writing, its word target and tags.",
          "Once the essay reaches your minimum length, you can unlock its Fauna while it is still a Draft, or mark it complete. A complete essay stays editable, and you can return it to Draft.",
        ],
      },
    ],
  },
  subjects: {
    title: "Subjects",
    pages: [
      {
        body: [
          "A subject gathers your Notes and essays on one topic. Link writing to it, then open the subject to see everything in one place.",
          "Choose the main essay that says most about the subject. Reflections show how your thinking about it has changed, and you can start a challenge from here.",
        ],
        example: "Make a subject called “trust” and link a Quote, an Anecdote and two essays to it.",
      },
      {
        body: [
          "To follow one idea, type its name under New subject on the Subjects page. Open a Note or essay about it and link it to the subject.",
          "When you have a few, open the subject and start a challenge. Write the claim, add the Quotes it rests on and save where you stand. Months later, add a new reflection and compare the two.",
        ],
      },
    ],
  },
  prompts: {
    title: "Prompts",
    pages: [
      {
        body: [
          "A prompt is a question or a small exercise to begin with. You never need one to write.",
          "Choose what it should be about: anything you have begun, books you choose or a reading period. Start a draft to get an empty essay with the prompt beside it. You can also save it for later or choose Show another.",
        ],
        example:
          "Choose two books you finished this year. A prompt might ask you to compare how each one ends.",
      },
    ],
  },
  worlds: {
    title: "Worlds",
    pages: [
      {
        body: [
          "Each book in your library is a world. Its landmark comes from what the book is about.",
          "Reading changes it: starting and finishing a book each grow something new and bring a Flora. Writing about the book brings Fauna to live there. You can add one thing that stayed with you, and it appears in the distance.",
        ],
        example:
          "A book about a lighthouse becomes a harbor world. Starting and finishing the book each change the harbor, and the lighthouse stays where it is.",
      },
    ],
  },
  journal: {
    title: "Field Journal",
    pages: [
      {
        body: [
          "The Field Journal keeps every Flora and Fauna you have found, with when you found it.",
          "Search by name, book or observation, and filter by kind, home and date. Open an entry to see its traits and habitat, give it a nickname and write what you noticed. Its species name stays the same.",
        ],
      },
      {
        body: [
          "To find a book's artifact, save a reflection that uses a Quote from it. Each book has one.",
          "To see a celestial event, complete an essay about two or more books. Each essay finds at most one, and each pair of books gives one. Artifacts and events stay when you delete the writing they came from.",
        ],
      },
    ],
  },
  settings: {
    title: "Settings",
    pages: [
      {
        body: [
          "Choose the theme, how much the pages move, whether the navigation shows only icons and whether new essays open with the sidebar. Set how many words an essay needs before you can unlock its Fauna or mark it complete. The default is 500 and the lowest is 100.",
          "Download your writing as a ZIP of Markdown files to read or use elsewhere. Essaynauts cannot read it back in.",
        ],
      },
      {
        body: [
          "To back up your library, choose Download a backup and move the file to another drive or device. Anyone who has the file can read it.",
          "For daily backups, enter a folder and turn them on. Essaynauts saves one each day it is open and keeps the last seven. If one fails, Home and Settings tell you.",
        ],
      },
      {
        body: [
          "To restore, choose a backup file and then Check this backup. You see what it holds beside what you have now. Choose Replace my library to go ahead.",
          "To move to another computer, install Essaynauts there and restore your backup from its Settings. The library you replace is kept, and Bring back returns to it.",
        ],
      },
    ],
  },
} satisfies Record<string, HelpTopic>;

export type HelpTopicId = keyof typeof HELP_TOPICS;
