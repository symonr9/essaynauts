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
          "Home helps you pick up where you left off. You’ll see your latest essay, what you’re reading, watching or playing, and your newest notes and discoveries.",
          "Choose New to start an essay, save a note, add to your library or get a writing prompt. New here? Try the guided example.",
        ],
      },
    ],
  },
  search: {
    title: "Search",
    pages: [
      {
        body: [
          "Search your notes, quotes, essays, reflections and library, all in one place. Press Ctrl+K from any page to open it.",
          "Best match finds your words and similar ideas. Exact words only shows results with every word you typed. Similar ideas finds notes about the same thing, however they’re worded.",
        ],
        example:
          "Search for “mercy instead of punishment” and you might find a quote about candlesticks, because you once wrote why it stayed with you.",
      },
      {
        body: [
          "Turn on smart search in Settings, under Search and AI, to find ideas even when the words are different. It’s a one-time download.",
          "For a quick answer from your notes, turn on AI summaries in Settings, then choose Summarize. Each point is numbered so you can check where it came from. AI can make mistakes, so open the original before you rely on it.",
        ],
      },
    ],
  },
  library: {
    title: "Library",
    pages: [
      {
        body: [
          "Your library is everything you read, watch, play and listen to. Choose Add to library, pick a type and search for it. You only need a title, and you can change the details anytime.",
          "For an article or talk, paste its link and choose Get details. For a podcast, search for the show and add it once. When you write a note about it, you can pick the episode too.",
          "Need a cover? Choose Search the web, copy a picture you like, then come back and choose Paste cover. You can also upload your own.",
        ],
        example:
          "Add a book about a lighthouse and describe what it’s about. The next planet you find might have a harbor.",
      },
      {
        body: [
          "Open anything in your library to see its notes and essays. To change its status, rating or dates, use the menu on its card.",
          "To tag several at once, choose Select works. Added something twice? Open the one you want to keep and choose Merge with another entry.",
        ],
      },
      {
        body: [
          "The first thing you add leads you to a planet, and so does every fifth after that. An article counts once you’ve started it.",
          "Notes about something grow into plants. Open it and choose Related planets and Flora to see what it has led to.",
        ],
      },
      {
        body: [
          "Already have a list on Goodreads, Letterboxd or IMDb? Export it there, then choose Import on the Library page.",
          "You’ll get to review everything before it’s added, and you can finish later.",
        ],
      },
    ],
  },
  notes: {
    title: "Notes",
    pages: [
      {
        body: [
          "Save anything worth keeping: a thought, a quote, a memory or a link. Press Alt+N to start a note and Ctrl+Enter to save it.",
          "Quotes keep the exact words and where they came from. Your own thoughts are kept separately, so you can always tell them apart.",
        ],
        example:
          "Save a quote with its page number, then write why it matters to you. Later, add it to an essay and the source comes with it.",
      },
      {
        body: [
          "To save a quote, choose New note, then Quote. Add the words, pick where they’re from and add a page if you know it.",
          "Only need part of a long quote? Open it and highlight that part. Adding several from one book? Choose Save and add another.",
        ],
      },
      {
        body: [
          "To use a quote in an essay, open the sidebar and find it under Sources. If you edit the quote later, Sources will tell you it no longer matches your essay.",
        ],
      },
      {
        body: [
          "Use tags to group notes and essays by topic. Link a note to an essay, or to another note, when one leads to the other.",
          "All reflections shows what you thought over time. Come back in a few months and see if you still agree.",
        ],
        example: "Tag a quote, a memory and an essay “trust”, then link the memory to the essay it inspired.",
      },
      { body: ["Have notes in another app? Choose Import notes and paste them in."] },
    ],
  },
  noteImport: {
    title: "Import notes",
    pages: [
      {
        body: [
          "Paste notes from another app, and we’ll turn them into quotes and thoughts. If they’re all from one book, choose it first. Then choose Sort my notes.",
          "If something is unclear, we’ll ask a few questions first. One answer can cover many notes, and your place is saved. Then check the results before you add them. You can edit, split or leave out any note. Add the ones you keep now and finish the rest later. If you change your mind, choose Undo right after.",
        ],
      },
      {
        body: [
          "Have notes from several books on one page? Leave a blank line before each book and start with its title.",
          "On an iPhone, open the note and copy its text, or use icloud.com. In Google Docs, select the page and copy it.",
        ],
      },
      {
        body: [
          "Leave a blank line between notes. Each bullet becomes its own note, and a line in italics becomes a quote. Start a line with # for a chapter, or ## for a subheading, which becomes a tag.",
          "You can also say what a line is. Start it with Quote:, Context:, Book: or Author:. Context is kept with the quote next to it.",
        ],
        example: "Quote: A lamp is a small promise.",
      },
      {
        body: [
          "With AI on, you can paste your notes as they are. It can also find titles and speakers, suggest tags and fix scanning mistakes. You approve every fix.",
          "Turn on AI in Settings, under Search and AI. To change how notes are sorted, open Your data, then Advanced.",
        ],
      },
    ],
  },
  essays: {
    title: "Essays",
    pages: [
      {
        body: [
          "Start with a blank page, or choose Type or outline for a head start. For something short, try a Mini-essay, which aims for 500 words.",
          "Like how you’ve set up an essay? Choose Save as outline from its options to use it again.",
          "Archive essays you want to put aside. Deleted essays go to Trash, where you can restore them.",
        ],
      },
      {
        body: [
          "Not sure what to write about? Choose New prompt for a question based on something in your library. Choose Custom to pick the topic, or save a prompt for later.",
        ],
      },
    ],
  },
  writing: {
    title: "Writing an essay",
    pages: [
      {
        body: [
          "Write on the page and use the toolbar to format. Prefer Markdown? Switch at the end of the toolbar.",
          "Use the sidebar to find quotes, look up words and test your ideas. Choose Focus to hide everything but your essay.",
        ],
        example:
          "Not sure about a sentence? Select it and choose Challenge my thinking to get a question about it.",
      },
      {
        body: [
          "Need some structure? On the Essays page, choose Type or outline and pick one. You’ll find hints above your essay.",
        ],
      },
      {
        body: [
          "To save as a PDF, choose Download to print from the options menu, open the file and print it as a PDF.",
          "You can also download for Word or as Markdown. These are copies, so changes you make there won’t show up here.",
        ],
      },
    ],
  },
  sources: {
    title: "Sources",
    pages: [
      {
        body: [
          "Find your quotes and notes while you write. Search at the top, then use the button or drag a quote into your essay. Its source comes with it.",
          "Turn on Suggestions as you write, the sparkles, to see related notes for each paragraph. It needs smart search, which you can turn on in Settings. Memories you’ve saved as anecdotes won’t be suggested, but you can still search for them.",
        ],
      },
      {
        body: [
          "To find quotes for one paragraph, click into it and choose the quotation mark. To search only certain quotes, use the filter.",
          "Sources also checks the quotes in your essay and lets you know if the words don’t match what you saved.",
        ],
      },
    ],
  },
  words: {
    title: "Dictionary",
    pages: [
      {
        body: [
          "Select a word in your essay, or type one, to see what it means and find others like it. Choose a word to use it in your essay.",
          "Use the magnifier under Repeated words to find words you’ve used close together.",
        ],
        example:
          "Look up “gates” and you’ll see words for “gate”, like “entrance”. You may need to fix the ending yourself.",
      },
    ],
  },
  challenge: {
    title: "Challenge my thinking",
    pages: [
      {
        body: [
          "Get a question about something you’ve written. Is it always true? What’s missing? Select some text first to choose what the question is about.",
          "What I saved about this shows your notes on the same idea. With AI summaries on, choose Question from my notes to get a question based on them.",
          "To save your answer, choose Write your answer. You can add quotes that agree and quotes that don’t.",
        ],
        example:
          "You wrote “Breaking a promise is always disloyal.” The question asks whether “always” has an exception. You think of a promise broken to protect a friend, and rewrite the sentence.",
      },
    ],
  },
  "this-essay": {
    title: "Properties",
    pages: [
      {
        body: [
          "This is where you’ll find everything about your essay: its Fauna, type, tags, word target and linked writing. To choose the works it’s about, use Works in this essay at the top.",
          "Once your essay is long enough, you can unlock its Fauna and choose a planet for it, or mark the essay complete. You can keep editing either way.",
        ],
      },
    ],
  },
  planets: {
    title: "Planets",
    pages: [
      {
        body: [
          "Planets come from what you add to your library. Fill them with the plants and creatures you discover.",
          "Open a planet to see who lives there and what inspired it. Give it a new name with the pencil, or press the heart to keep it as a favorite.",
        ],
        example:
          "Place a pine and a fox on a bare planet. The pine takes root, the fox builds a den and the ground starts to change.",
      },
      {
        body: [
          "New finds wait under Not placed yet. Choose one to pick its planet, or drag it onto one. Choose Place them to get a suggestion for everyone at once.",
          "Changed your mind? Choose Undo right after, or move them again anytime. A planet holds 12 at first. If it’s full, you can swap someone out.",
        ],
      },
      {
        body: [
          "A planet changes as it fills up. Plants color the ground around them and creatures build homes. It also grows more scenery over time, even when nobody lives there.",
          "Want a different look? Choose Change this planet and try a few. Nothing changes until you keep one.",
        ],
      },
      {
        body: [
          "Every planet has a log of what happens there. Neighbors who get along become friends. Press the star to see only the big moments.",
          "A creature that’s settled in and made a friend can evolve, up to twice. Its entry keeps every form, and Hold evolution keeps it the way it is. Under Planets in Settings, Pace sets how much happens.",
        ],
      },
    ],
  },
  journal: {
    title: "Field Journal",
    pages: [
      {
        body: [
          "Every plant and creature you’ve found lives here. The journal opens on Fauna. Use Show for Flora, artifacts and events, or everything. Open one to learn about it, give it a nickname and write down what you notice.",
          "Turn the pages with the numbers under the journal or your left and right arrow keys. Press a heart to keep a favorite.",
        ],
      },
      {
        body: [
          "Your first note about something plants a seed. It’s full grown after 5 notes, and the next note starts another. Notes about nothing in particular grow plants too.",
          "Plants on their way are under Still growing. Fauna come from your essays. Open one, choose Properties and unlock it once the essay is long enough.",
        ],
      },
      {
        body: [
          "There’s more to find. Write a reflection that uses a quote to discover an artifact. Complete an essay about two or more works to see a celestial event.",
          "Artifacts and events are yours to keep, even if you delete the writing they came from.",
        ],
      },
    ],
  },
  settings: {
    title: "Settings",
    pages: [
      {
        body: [
          "Settings are grouped into General, Writing, Search and AI, Planets, and Your data. You’ll find less common options under Advanced.",
          "Changes save right away. If something has a Save button, choose it when you’re done typing.",
        ],
      },
      {
        body: [
          "Under Planets, choose how often you find planets and plants, and how many can live on each planet. You can also pick a style for new ones. Everything you’ve already found stays the same.",
        ],
      },
      {
        body: [
          "Back up your library so you don’t lose it. Under Your data, download a backup or choose a folder for daily ones. Essaynauts keeps the last seven.",
          "Anyone who has a backup file can open it, so keep it somewhere safe.",
        ],
      },
      {
        body: [
          "To restore a backup, choose the file and compare it with what you have now. Then choose Replace my library.",
          "Changed your mind? You’ll find your previous libraries under Advanced. To move to a new computer, install Essaynauts there and restore your backup.",
        ],
      },
    ],
  },
} satisfies Record<string, HelpTopic>;

export type HelpTopicId = keyof typeof HELP_TOPICS;
