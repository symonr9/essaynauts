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
          "Home shows where you left off: the essay to continue, what you are in the middle of, your newest Notes, what your library holds, your newest worlds and Fauna, and what you started each week.",
          "Choose New to add an essay, a library entry or a Note, to get a question to start from, or to import notes. New here? Try the guided example, or take the tour again.",
        ],
      },
    ],
  },
  search: {
    title: "Search",
    pages: [
      {
        body: [
          "Search looks through your Notes, highlights, essays, reflections and library at once. Press Ctrl+K on any page to open it.",
          "Match by Words and meaning finds your words and ideas close to them. Exact words keeps only results with every word. Themes looks past the wording. Each result can tell you why it is there. View shows results as a grid or a list.",
        ],
        example:
          "Search for “mercy instead of punishment” and you can find a Quote about candlesticks, because you once wrote why it stayed with you.",
      },
      {
        body: [
          "Results come in one collection, best match first. Each card names its type, and All types can show one type alone. The page also tells you when nothing you saved contains one of your words.",
          "Settings shows three modes under Search and summaries: Words, Meaning, and Meaning and answers. To search by meaning, open Meaning there and download the search model. Essaynauts then goes through your library in the background, one short passage at a time.",
          "Summaries are optional. Choose Claude, Ollama Cloud or Ollama under Meaning and answers, and Search gets a Summarize button. A summary uses only passages you saved and numbers them, so you can check each point. Point at one, or tap it, to see its passages outlined. The summary can still misread them, so open a source before you rely on it.",
        ],
      },
    ],
  },
  library: {
    title: "Library",
    pages: [
      {
        body: [
          "Your library holds the books you read, the movies and TV shows you watch, the games you play, the articles you save and the talks you hear. Add one by hand, where only the title is needed, or import a file from another service.",
          "Choose Add to library, then what you are adding, and search for it. Choose a result to fill in its details, then change anything before you add it. You can turn search off in Settings.",
          "To add an article or a talk, paste its link and choose Get details. The title, name and picture come from its page. Some sites do not share them, and then you can type them. A button on its page takes you back to it.",
          "A talk is a podcast, sermon, lecture, interview or video. Add a podcast once, and name the episode in each Note.",
          "To find a cover, choose Search the web. In the search, open a picture and choose Copy image. Come back and choose Paste cover. You can also upload a picture, or change the cover later under details on its page. Settings has the choice of search engine.",
          "Choose Crop under a cover to pick the part that shows, and whether it stands tall or wide. A wide cover runs across the top of its card.",
          "Set how far you are as you go, and rate it in half stars. For when you started or finished, a year is enough. Open anything in the library to see its world, its Notes and its essays, add editions or versions, or hide it.",
          "The menu on a card also changes the status, rating and date finished. To tag several works, choose Select works. If something is here twice, open the one to keep and choose Merge with another entry from its menu.",
        ],
        example:
          "Add a book about a lighthouse and say what it is about. Its world takes shape around a harbor. Mark it Reading and the first plant appears.",
      },
      {
        body: [
          "Each book, movie, show, game, article or talk is a world, and its landmark comes from what it is about. An article gets its world when you start or finish it. Starting and finishing each grow something new and bring a Flora. Writing about it brings Fauna to live there.",
          "Choose World on its page to look around. You can add one thing that stayed with you, and it appears in the distance.",
          "To try other looks, choose Change this world. Randomize draws from what it is about again, and Surprise me does not. Nothing changes until you keep one.",
        ],
        example:
          "A book about a lighthouse becomes a harbor world. Starting and finishing the book each change the harbor, and the lighthouse stays where it is.",
      },
      {
        body: [
          "To bring in what you kept elsewhere, first export it from Goodreads, Letterboxd or IMDb. Then choose Import on the Library page, pick the file and look over the list.",
          "Mark which ones you want and check any that may already be here. Nothing is added until you confirm. You can stop and come back later.",
        ],
      },
    ],
  },
  notes: {
    title: "Notes",
    pages: [
      {
        body: [
          "A Note is a Thought, a Quote, an Anecdote or a Link. Save one whenever something is worth keeping, and link it to works and subjects. Press Alt+N outside a text field to start one, and Ctrl+Enter to save it.",
          "A Quote keeps the exact words from the source and where they came from. Your own thoughts about it stay separate. All quotes lists every Quote and highlight once, newest first.",
          "A Note opens in a window over the list, with everything you can do to it along the bottom. Close the window or go back, and the list is where you left it.",
        ],
        example:
          "Save a Quote with page 17, then write why it matters in Your thoughts about it. Later, cite it in an essay and the essay keeps those exact words.",
      },
      {
        body: [
          "To save a Quote, choose New Note and then Quote. Type or paste the exact words, choose where it is from and add the place, such as a page.",
          "Write your own thoughts below it. To use only part of a long Quote, open it and highlight those words. The highlight can be cited by itself.",
          "Typing several Quotes from one book? Save and add another keeps the book and chapter for the next one. To tag or remove several Notes at once, choose Select Notes. Anything you move to Trash comes back with Undo.",
        ],
      },
      {
        body: [
          "To use a Quote in an essay, open the essay and its sidebar. Under Sources, search for a word from the Quote and add it.",
          "The essay gets the exact words and a reference. If you change those words later, Sources tells you they no longer match.",
        ],
      },
      {
        body: [
          "A subject gathers your Notes and essays on one topic. Choose All subjects, type a name under New subject, then link writing to it. Open the subject to see everything in one place and choose the main essay about it.",
          "All reflections shows what you thought and when. Months later, add a new reflection and compare the two.",
        ],
        example: "Make a subject called “trust” and link a Quote, an Anecdote and two essays to it.",
      },
      {
        body: [
          "To bring in notes from another app, choose Import notes and paste them. The question mark on that page explains each step.",
        ],
      },
    ],
  },
  noteImport: {
    title: "Import notes",
    pages: [
      {
        body: [
          "Paste notes from another app and turn them into Quotes and Thoughts. First choose the book they are from or add a new one, if there is one. Then paste a note or a whole page and choose Sort my notes.",
          "Check what your notes became. You can edit, divide or leave out any of them, or change many at once. Select one, then hold Shift and click the box of another to select everything between. Tick a new work if you have finished it. Then add your notes. You can undo the import right after.",
          "You can stop at any time. Choose Put in or Leave out as you go, and use Show to see only the Notes you have not reviewed. Add what you put in, and the others wait under Review in progress on this page.",
          "A page can hold notes from many books and talks. Leave an empty line before each and begin it with its name. You can then check the list of sources, sort them a few at a time and go on another day.",
          "On an iPhone, open the note at icloud.com or on your phone and copy its text. In Google Docs, select the page and copy it. Bullets and headings are kept.",
        ],
      },
      {
        body: [
          "You do not need a model. Without one, leave an empty line between notes. Start a line with > for a Quote and with # for a chapter. Each bullet is a Note and keeps the bullets below it. Most other text becomes a Thought.",
        ],
        example: "> A lamp is a small promise.",
      },
      {
        body: [
          "A model is optional and usually sorts better. You do not need the marks then. It also finds works and speakers, and suggests tags and repairs of scanning mistakes. Your words stay as you pasted them unless you accept a repair.",
          "Choose a model under Search and summaries in Settings. Then use Importing notes in Settings to say how you write and what it may suggest.",
        ],
      },
    ],
  },
  essays: {
    title: "Essays",
    pages: [
      {
        body: [
          "All your essays are listed here. Start with a blank page, or choose a type such as Review or Personal essay. A Mini-essay aims for 500 words, and you can write past it or remove the target.",
          "Type or outline also offers outlines for a close reading, a comparison and a personal reflection. An outline adds headings, and its hints stay beside the essay. To reuse your own, open an essay and choose Save as outline from its options.",
          "Archive an essay to set it aside with its status and links. Trash holds essays you removed until you restore them or delete them forever.",
        ],
      },
      {
        body: [
          "New prompt shows a question or a small exercise at once, beside something from your library. You never need one to write. Choose New prompt for different words or Random work for something else you know.",
          "Custom narrows it to works you choose, a period or nothing from your library. Start a draft to get an empty essay with the prompt beside it, or save the prompt for later.",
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
          "Select a sentence you are unsure of and choose Challenge my thinking. The sidebar opens with a question about that sentence.",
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
          "Sources as you write shows what you saved that is close to the paragraph you are in, once you pause. It compares meaning, so it needs the search model from Settings. Anecdotes never appear there by themselves. Press the sparkles to turn it on or off.",
          "The quotation mark, Quotes for this paragraph, looks for saved Quotes that bear on the words you are in or have selected.",
          "Search everything you saved at the top. A Quote can go into your essay, whole or in part, with its source. Use the button, the keyboard or drag it in. Your thoughts and other essays open instead.",
          "The filter icon, Look in, narrows the search to Quotes that hold your exact words, from your whole library, this essay's works or what you linked.",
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
          "Under Repeated words, the magnifier checks this essay for doubled words and words that return soon in one paragraph. Whether to change them is up to you.",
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
          "Press Challenge my thinking to get a question about something you wrote. Is it true in every circumstance? What does it leave out? Select words first to choose what the question is about.",
          "What I saved about this sets your own Notes, Quotes and essays beside the claim. If you chose who writes under Search and summaries in Settings, Question from my Notes asks one that rests on them.",
          "Then change your essay, or ask another question. To keep your answer, choose Write down what you think. There you can weigh saved passages and say where that leaves the claim. The reflection is saved with the date.",
        ],
        example:
          "You wrote “Breaking a promise always shows disloyalty.” The question asks whether “always” has an exception. You think of a promise broken to protect a friend, and rewrite the sentence.",
      },
    ],
  },
  "this-essay": {
    title: "Properties",
    pages: [
      {
        body: [
          "Properties holds what surrounds the essay: its type, its Flora and Fauna, its works, linked writing, its word target and tags.",
          "Once the essay reaches your minimum length, you can unlock its Fauna while it is still a Draft, or mark it complete. A complete essay stays editable, and you can return it to Draft.",
        ],
      },
    ],
  },
  journal: {
    title: "Field Journal",
    pages: [
      {
        body: [
          "The Field Journal keeps every Flora and Fauna you have found, with when you found it.",
          "Search by name, title or observation, and filter by kind, home and date. Open an entry to see its traits and habitat, give it a nickname and write what you noticed. Its species name stays the same. The arrows lead to the entry before and after.",
        ],
      },
      {
        body: [
          "To find an artifact, save a reflection on a book, movie, show, game, article or talk that uses a Quote from it. Each has one.",
          "To see a celestial event, complete an essay about two or more works. Each essay finds at most one, and each pair of works gives one. Artifacts and events stay when you delete the writing they came from.",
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
          "Quotes and other Notes show the cover of their work when it has one. Turn either off under Appearance, or with Show covers on the Notes page.",
          "Download your writing as a ZIP of Markdown files to read or use elsewhere. Essaynauts cannot read it back in.",
        ],
      },
      {
        body: [
          "Planets, Flora and Fauna sets how natural or strange new finds are and how often rare ones appear. A sample shows what to expect. What you already have stays the same.",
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
