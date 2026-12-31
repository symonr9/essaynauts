import { sql } from "drizzle-orm";
import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/** The trusted local identity. Every private record belongs to an owner. */
export const owner = sqliteTable("owner", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
});

const ownerId = () =>
  text("owner_id")
    .notNull()
    .references(() => owner.id);

export const readerSettings = sqliteTable("reader_settings", {
  ownerId: ownerId().primaryKey(),
  revision: integer("revision").notNull(),
  theme: text("theme", { enum: ["night", "day"] }).notNull(),
  motion: text("motion", { enum: ["system", "reduced", "paused"] }).notNull(),
  welcomedAt: text("welcomed_at"),
  completionMinimum: integer("completion_minimum").notNull().default(500),
  railCollapsed: integer("rail_collapsed", { mode: "boolean" }).notNull().default(false),
  sidebarStartsOpen: integer("sidebar_starts_open", { mode: "boolean" }).notNull().default(true),
  /** Whether the reader may search Open Library when adding a book. Nothing is sent until they search. */
  bookSearch: integer("book_search", { mode: "boolean" }).notNull().default(true),
  /** An address Open Library may use to reach the reader about heavy use. Sent only when set. */
  lookupContact: text("lookup_contact"),
  /** How new planets, Flora and Fauna are made, as JSON. See src/features/worlds/shared/tuning.ts. */
  worldTuning: text("world_tuning"),
  /** How many works bring the next planet, how many Notes grow a plant and how many finds a planet holds. */
  worksPerPlanet: integer("works_per_planet").notNull().default(5),
  notesPerPlant: integer("notes_per_plant").notNull().default(5),
  planetCapacity: integer("planet_capacity").notNull().default(12),
  /** How often things happen on planets, and whether Fauna may evolve. */
  planetLife: text("planet_life", { enum: ["off", "quiet", "normal", "lively"] })
    .notNull()
    .default("normal"),
  /** When Pace was last turned on again. Nothing is filled in for the time before. */
  lifeSince: text("life_since"),
  evolves: integer("evolves", { mode: "boolean" }).notNull().default(true),
  /** Where the reader looks for cover pictures: a name from src/features/library/shared/cover-search.ts or an address. */
  imageSearch: text("image_search").notNull().default("google"),
  /** Whether a Quote, and any other Note, shows the cover of its work. */
  quoteCovers: integer("quote_covers", { mode: "boolean" }).notNull().default(true),
  noteCovers: integer("note_covers", { mode: "boolean" }).notNull().default(true),
  /** Whether the writing sidebar looks for sources by itself. It can only do so once the search model is here. */
  autoSources: integer("auto_sources", { mode: "boolean" }).notNull().default(true),
  updatedAt: text("updated_at").notNull(),
});

/** A small record that proves this device can commit, reject a stale write and reopen. */
export const storageCheck = sqliteTable("storage_check", {
  id: text("id").primaryKey(),
  ownerId: ownerId(),
  revision: integer("revision").notNull(),
  marker: text("marker").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/** Who did what, when and with which result. Never holds titles, text or paths. */
export const auditEvent = sqliteTable(
  "audit_event",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    at: text("at").notNull(),
    action: text("action").notNull(),
    objectId: text("object_id"),
    outcome: text("outcome").notNull(),
  },
  // Counts what was sent to a model in the last hour.
  (table) => [index("audit_recent").on(table.action, table.at)],
);

/** A work in the reader's library. Blank details stay null, so nothing is presented as known. */
export const book = sqliteTable(
  "book",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    revision: integer("revision").notNull().default(1),
    title: text("title").notNull(),
    author: text("author").notNull(),
    /** What the work is. The table keeps the name it had when it held only books. */
    medium: text("medium", { enum: ["book", "film", "show", "game", "article", "talk"] })
      .notNull()
      .default("book"),
    /** Details that only one medium has, as JSON. See src/features/library/shared/media.ts. */
    facts: text("facts"),
    /** Where the reader is now. The first start and finish are kept apart, in milestone. */
    status: text("status", { enum: ["unread", "reading", "finished", "stopped"] })
      .notNull()
      .default("unread"),
    /** From 0.5 to 5 in half steps. SQLite keeps 3.5 exactly in an integer column, so older libraries need no change. */
    rating: integer("rating"),
    /** As exactly as the reader knows, with no time zone: 2026, 2026-02 or 2026-02-18. */
    startedOn: text("started_on"),
    finishedOn: text("finished_on"),
    readCount: integer("read_count").notNull().default(0),
    genre: text("genre"),
    /** The series this book belongs to and its number there, such as 1 or 2.5. */
    series: text("series"),
    seriesPlace: real("series_place"),
    /** The year any edition first appeared. Each edition has its own year. */
    firstYear: integer("first_year"),
    description: text("description"),
    /** Places, objects and themes a model named for this title and author, when the reader asked. */
    research: text("research"),
    reflection: text("reflection"),
    preferredEditionId: text("preferred_edition_id"),
    /** The stored picture of the cover, from the image table. */
    coverFile: text("cover_file"),
    /** Where that picture came from: "uploaded", "openlibrary:" and its number, or "page" for the picture the page of an article or a talk names. Null for older covers. */
    coverSource: text("cover_source"),
    /** The shape the cover is drawn in and the part of the picture that shows, as JSON. See src/features/library/shared/cover-crop.ts. Null for the usual shape of its medium. */
    coverCrop: text("cover_crop"),
    /** The Open Library work this book was added from, such as /works/OL59800W. */
    lookupKey: text("lookup_key"),
    /** The page of an article or a talk, as src/features/library/shared/address.ts cleans it. */
    url: text("url"),
    /** Hidden books leave the library and stay hidden when a file is imported again. */
    hiddenAt: text("hidden_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("book_title").on(table.ownerId, table.title),
    index("book_series").on(table.ownerId, table.series, table.seriesPlace),
    index("book_changed").on(table.ownerId, table.updatedAt),
    index("book_lookup").on(table.ownerId, table.lookupKey),
    index("book_cover").on(table.coverFile),
    index("book_url").on(table.ownerId, table.url),
  ],
);

/** One publication of a book. Page numbers and ISBNs belong here. */
export const edition = sqliteTable(
  "edition",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    isbn: text("isbn"),
    binding: text("binding"),
    publisher: text("publisher"),
    year: integer("year"),
    pages: integer("pages"),
    /** The language of this printing in plain words, such as English. */
    language: text("language"),
    /** The works in an anthology, one per line, in the order this edition prints them. */
    contents: text("contents"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("edition_book").on(table.bookId), index("edition_isbn").on(table.ownerId, table.isbn)],
);

/**
 * One planet. It comes from the works in planetSource and belongs to none of them. The seed fixes its identity before
 * any art exists.
 */
export const planet = sqliteTable(
  "planet",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    seed: text("seed").notNull(),
    /** Null for a planet from before planets had names. It shows the title of its work. */
    name: text("name"),
    /** What the reader calls it. */
    nickname: text("nickname").notNull().default(""),
    favorite: integer("favorite", { mode: "boolean" }).notNull().default(false),
    /** The most scenery it has reached: 0 is bare, 1 is the first and 2 is all of it. Time can only add to this. */
    stage: integer("stage").notNull().default(0),
    /** When its scenery started to grow by itself. */
    growsFrom: text("grows_from").notNull(),
    moons: integer("moons").notNull().default(0),
    /** The import that brought it, because one import brings only a few. */
    importId: text("import_id"),
    createdAt: text("created_at").notNull(),
    revealedAt: text("revealed_at"),
    /** When the reader first opened it. */
    seenAt: text("seen_at"),
    /** The finished design, saved the first time it is needed. Later rules never redraw it. */
    recipe: text("recipe"),
    /** What the reader said stayed with them. Chosen once and free to skip. */
    influence: text("influence"),
    /** Since when a model has been asked for its design. Until it is ready the recipe only gives a silhouette. */
    formingSince: text("forming_since"),
    /** How far its log is written. Null until it is first opened with a log. */
    livedTo: text("lived_to"),
    /** What events left on its face for good, as JSON. */
    marks: text("marks").notNull().default("[]"),
  },
  (table) => [
    index("planet_found").on(table.ownerId, table.createdAt),
    index("planet_unseen")
      .on(table.ownerId)
      .where(sql`${table.seenAt} is null`),
    index("planet_import")
      .on(table.importId)
      .where(sql`${table.importId} is not null`),
    // Few wait at a time, so looking for them never reads the rest.
    index("planet_forming")
      .on(table.ownerId, table.formingSince)
      .where(sql`${table.formingSince} is not null`),
  ],
);

/** The works that led to a planet. A work leads to one at most, except when two entries were merged. */
export const planetSource = sqliteTable(
  "planet_source",
  {
    planetId: text("planet_id")
      .notNull()
      .references(() => planet.id, { onDelete: "cascade" }),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    addedAt: text("added_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.planetId, table.bookId] }),
    index("planet_source_book").on(table.bookId),
  ],
);

/** A work or Note that has counted toward a find. It counts once, whatever happens to it later. */
export const earning = sqliteTable(
  "earning",
  {
    kind: text("kind", { enum: ["work", "note"] }).notNull(),
    itemId: text("item_id").notNull(),
    ownerId: ownerId(),
    /** The planet it led to or the plant it feeds. Null when it brought nothing. */
    findId: text("find_id"),
    /** A work that still counts toward the next planet. */
    waits: integer("waits", { mode: "boolean" }).notNull().default(false),
    countedAt: text("counted_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.itemId] }),
    index("earning_find").on(table.findId),
    index("earning_waits")
      .on(table.ownerId)
      .where(sql`${table.waits} = 1`),
  ],
);

/** A plant that grows as the reader adds Notes about a work, or Notes about none. Full grown, it becomes a specimen with its ID. */
export const plant = sqliteTable(
  "plant",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    bookId: text("book_id").references(() => book.id),
    seed: text("seed").notNull(),
    /** How many Notes it needs, fixed when it was planted, so what the reader was told stays true. */
    goal: integer("goal").notNull(),
    notes: integer("notes").notNull(),
    /** What it will look like. It is chosen again once, when its shape first shows. */
    recipe: text("recipe"),
    /** The import that finished it, because one import finishes one for each work. */
    importId: text("import_id"),
    plantedAt: text("planted_at").notNull(),
    grownAt: text("grown_at"),
  },
  (table) => [
    index("plant_work").on(table.ownerId, table.bookId, table.grownAt),
    index("plant_growing")
      .on(table.ownerId, table.plantedAt)
      .where(sql`${table.grownAt} is null`),
  ],
);

/** The first start and finish of a book, which earned Flora before plants grew from Notes. No row is added any more. */
export const milestone = sqliteTable(
  "milestone",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    kind: text("kind", { enum: ["started", "finished"] }).notNull(),
    seed: text("seed").notNull(),
    source: text("source", { enum: ["reader", "import"] }).notNull(),
    createdAt: text("created_at").notNull(),
    revealedAt: text("revealed_at"),
  },
  (table) => [uniqueIndex("milestone_once").on(table.bookId, table.kind)],
);

export const note = sqliteTable(
  "note",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    kind: text("kind", { enum: ["thought", "quote", "anecdote", "link"] }).notNull(),
    revision: integer("revision").notNull(),
    /** For a Quote these are the exact source words. Commentary lives in its own field. */
    text: text("text").notNull(),
    commentary: text("commentary").notNull().default(""),
    /** Where the words came from. Links to other books are kept apart, in noteBook. */
    bookId: text("book_id").references(() => book.id),
    editionId: text("edition_id").references(() => edition.id),
    chapter: text("chapter").notNull().default(""),
    page: text("page").notNull().default(""),
    /** Who said it, when the source is not a book in the library. */
    attribution: text("attribution").notNull().default(""),
    url: text("url"),
    happenedOn: text("happened_on"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [
    index("note_recent").on(table.ownerId, table.trashedAt, table.updatedAt),
    index("note_source").on(table.bookId),
    index("note_started").on(table.ownerId, table.createdAt),
  ],
);

/** The words a Note held before a correction, so an older citation can still be checked. */
export const noteRevision = sqliteTable(
  "note_revision",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => note.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    text: text("text").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.noteId, table.revision] })],
);

/** Books a Note is about. A Quote keeps its one source in note.bookId. */
export const noteBook = sqliteTable(
  "note_book",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => note.id, { onDelete: "cascade" }),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    /** Which part of it the Note is about, such as an episode. A Quote keeps the place of its source on the Note. */
    part: text("part").notNull().default(""),
  },
  (table) => [
    primaryKey({ columns: [table.noteId, table.bookId] }),
    index("note_book_book").on(table.bookId),
  ],
);

/** Selected words inside a Quote. Offsets count UTF-16 units in the named revision of its text. */
export const highlight = sqliteTable(
  "highlight",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    noteId: text("note_id")
      .notNull()
      .references(() => note.id, { onDelete: "cascade" }),
    noteRevision: integer("note_revision").notNull(),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
    text: text("text").notNull(),
    comment: text("comment").notNull().default(""),
    /** A correction moved these words and the reader has not confirmed where they are now. */
    unplaced: integer("unplaced", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("highlight_note").on(table.noteId)],
);

export const tag = sqliteTable(
  "tag",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    name: text("name").notNull(),
    /** The name without differences of case or spacing. */
    key: text("key").notNull(),
  },
  (table) => [uniqueIndex("tag_key").on(table.ownerId, table.key)],
);

const tagId = () =>
  text("tag_id")
    .notNull()
    .references(() => tag.id, { onDelete: "cascade" });

export const bookTag = sqliteTable(
  "book_tag",
  {
    tagId: tagId(),
    itemId: text("book_id")
      .notNull()
      .references(() => book.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.tagId] }), index("book_tag_tag").on(table.tagId)],
);

export const noteTag = sqliteTable(
  "note_tag",
  {
    tagId: tagId(),
    itemId: text("note_id")
      .notNull()
      .references(() => note.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.tagId] }), index("note_tag_tag").on(table.tagId)],
);

export const essay = sqliteTable(
  "essay",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    title: text("title").notNull(),
    revision: integer("revision").notNull(),
    /** A versioned document envelope. See src/features/essays/shared/document.ts. */
    content: text("content").notNull(),
    /** Detects a damaged row before it is shown or replaced. */
    contentHash: text("content_hash").notNull(),
    lastOperation: text("last_operation"),
    state: text("state", { enum: ["draft", "complete"] }).notNull(),
    type: text("type"),
    wordTarget: integer("word_target"),
    wordCount: integer("word_count").notNull(),
    sidebarOpen: integer("sidebar_open", { mode: "boolean" }).notNull(),
    createdAt: text("created_at").notNull(),
    /** Changes only when the title or text changes. */
    modifiedAt: text("modified_at").notNull(),
    completedAt: text("completed_at"),
    archivedAt: text("archived_at"),
    trashedAt: text("trashed_at"),
  },
  (table) => [
    index("essay_recent").on(table.ownerId, table.trashedAt, table.archivedAt, table.modifiedAt),
    index("essay_started").on(table.ownerId, table.createdAt),
  ],
);

/** A link from a label in the essay to the exact words it quotes. Keeps its own copy of those words. */
export const essayCitation = sqliteTable(
  "essay_citation",
  {
    id: text("id").primaryKey(),
    essayId: text("essay_id")
      .notNull()
      .references(() => essay.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    noteId: text("note_id").notNull(),
    noteRevision: integer("note_revision").notNull(),
    bookId: text("book_id"),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
    text: text("text").notNull(),
    source: text("source").notNull(),
    createdAt: text("created_at").notNull(),
    /** Whether the saved text still refers to it. One the writer took out is kept, because undo can bring it back. */
    used: integer("used", { mode: "boolean" }).notNull().default(true),
  },
  (table) => [uniqueIndex("essay_citation_label").on(table.essayId, table.label)],
);

/** Compressed copies for repairing an essay. There is no screen for browsing them. */
export const recoveryPoint = sqliteTable(
  "recovery_point",
  {
    id: text("id").primaryKey(),
    essayId: text("essay_id")
      .notNull()
      .references(() => essay.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    reason: text("reason", { enum: ["interval", "conversion", "damaged"] }).notNull(),
    title: text("title").notNull(),
    content: blob("content", { mode: "buffer" }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("recovery_point_recent").on(table.essayId, table.createdAt)],
);

export const image = sqliteTable("image", {
  fileName: text("file_name").primaryKey(),
  ownerId: ownerId(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  bytes: integer("bytes").notNull(),
  createdAt: text("created_at").notNull(),
});

/** An image stays while any essay that ever used it exists, so undo and recovery keep working. */
export const essayImage = sqliteTable(
  "essay_image",
  {
    essayId: text("essay_id")
      .notNull()
      .references(() => essay.id, { onDelete: "cascade" }),
    fileName: text("file_name")
      .notNull()
      .references(() => image.fileName),
  },
  (table) => [primaryKey({ columns: [table.essayId, table.fileName] })],
);

/** One possible creature per essay. Its place is kept from the start, and it has no shape until it is unlocked. */
export const creature = sqliteTable(
  "creature",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    essayId: text("essay_id").references(() => essay.id),
    seed: text("seed").notNull(),
    reservedAt: text("reserved_at").notNull(),
    unlockedAt: text("unlocked_at"),
    /** What the essay was about when the creature appeared. Holds record IDs and the names of themes, and no writing. */
    context: text("context"),
    /** The writer chose a built-in design, or a model could not make one. Nothing of the essay is sent to a model. */
    preset: integer("preset", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("creature_essay").on(table.essayId),
    index("creature_waiting").on(table.ownerId, table.unlockedAt),
  ],
);

/**
 * One discovered plant or creature. It shares its ID with the plant, milestone or creature that earned it, so an event
 * can never produce two. No seed is kept here, because pages receive these records.
 */
export const specimen = sqliteTable(
  "specimen",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    kind: text("kind", { enum: ["flora", "fauna"] }).notNull(),
    /** The work it came from. A creature from an essay with no works has none. */
    bookId: text("book_id").references(() => book.id),
    /** The planet it lives on. Null until the reader places it. */
    planetId: text("planet_id").references(() => planet.id),
    placedAt: text("placed_at"),
    tier: text("tier", { enum: ["common", "rare", "mythical"] }).notNull(),
    name: text("name").notNull(),
    signature: text("signature").notNull(),
    offers: text("offers").notNull(),
    needs: text("needs").notNull(),
    recipe: text("recipe").notNull(),
    /** A model is making its design. Until then it is shown as a silhouette of this built-in one, without its name. */
    forming: integer("forming", { mode: "boolean" }).notNull().default(false),
    revision: integer("revision").notNull().default(1),
    nickname: text("nickname").notNull().default(""),
    observation: text("observation").notNull().default(""),
    favorite: integer("favorite", { mode: "boolean" }).notNull().default(false),
    foundAt: text("found_at").notNull(),
    /** When the reader first opened its entry. Neither this nor a favorite raises the revision. */
    seenAt: text("seen_at"),
    /** Which of its forms it shows now, from 1. The others are in specimen_form. */
    form: integer("form").notNull().default(1),
    /** The reader asked it to stay as it is. */
    held: integer("held", { mode: "boolean" }).notNull().default(false),
    evolvedAt: text("evolved_at"),
    /** What it takes after and why, as JSON, while a model draws its next form. */
    evolving: text("evolving"),
  },
  (table) => [
    uniqueIndex("specimen_signature").on(table.ownerId, table.signature),
    uniqueIndex("specimen_name").on(table.ownerId, table.name),
    index("specimen_found").on(table.ownerId, table.foundAt),
    index("specimen_unseen")
      .on(table.ownerId)
      .where(sql`${table.seenAt} is null`),
    index("specimen_offer").on(table.planetId, table.offers, table.id),
    index("specimen_need").on(table.planetId, table.needs, table.id),
    index("specimen_home").on(table.planetId, table.placedAt),
    index("specimen_book").on(table.bookId),
    // Few wait at a time, so looking for them never reads the rest.
    index("specimen_forming")
      .on(table.ownerId)
      .where(sql`${table.forming} = 1`),
    index("specimen_evolving")
      .on(table.ownerId)
      .where(sql`${table.evolving} is not null`),
  ],
);

/** Every form of a creature that has evolved, the one it was found in included. Its other fields stay on the specimen. */
export const specimenForm = sqliteTable(
  "specimen_form",
  {
    specimenId: text("specimen_id")
      .notNull()
      .references(() => specimen.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    ownerId: ownerId(),
    name: text("name").notNull(),
    signature: text("signature").notNull(),
    recipe: text("recipe").notNull(),
    /** What set it off, in a few words. Empty for the first. */
    reason: text("reason").notNull().default(""),
    at: text("at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.specimenId, table.number] }),
    uniqueIndex("form_signature").on(table.ownerId, table.signature),
    uniqueIndex("form_name").on(table.ownerId, table.name),
  ],
);

/** How well two finds know each other. The two are kept in order, so a pair has one row. */
export const bond = sqliteTable(
  "bond",
  {
    oneId: text("one_id")
      .notNull()
      .references(() => specimen.id, { onDelete: "cascade" }),
    otherId: text("other_id")
      .notNull()
      .references(() => specimen.id, { onDelete: "cascade" }),
    ownerId: ownerId(),
    /** Good meetings only. */
    meetings: integer("meetings").notNull(),
    lastAt: text("last_at").notNull(),
    friendsAt: text("friends_at"),
  },
  (table) => [primaryKey({ columns: [table.oneId, table.otherId] }), index("bond_other").on(table.otherId)],
);

/** One entry in a planet's log. */
export const planetEvent = sqliteTable(
  "planet_event",
  {
    /** The planet, the day and the place in that day, so the same moment is never written twice. */
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    planetId: text("planet_id")
      .notNull()
      .references(() => planet.id, { onDelete: "cascade" }),
    at: text("at").notNull(),
    kind: text("kind").notNull(),
    /** An arrival, a friendship or an evolution. These are kept for good. */
    big: integer("big", { mode: "boolean" }).notNull().default(false),
    /** What happened, with {a}, {b} and {work} where names go. Names are filled in when it is read. */
    line: text("line").notNull(),
    oneId: text("one_id").references(() => specimen.id, { onDelete: "cascade" }),
    otherId: text("other_id").references(() => specimen.id, { onDelete: "cascade" }),
    bookId: text("book_id").references(() => book.id),
    /** The form it evolved into. */
    form: integer("form"),
    /** A model may write a line of its own for it. */
    waits: integer("waits", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    index("event_recent").on(table.planetId, table.at, table.id),
    index("event_big")
      .on(table.ownerId, table.at)
      .where(sql`${table.big} = 1`),
    index("event_one").on(table.oneId, table.at),
    index("event_other").on(table.otherId, table.at),
    index("event_book").on(table.bookId),
    index("event_waits")
      .on(table.ownerId)
      .where(sql`${table.waits} = 1`),
  ],
);

/**
 * An artifact from a reflection or a celestial event from an essay. These are things and moments, not residents, so
 * they stay apart from the plants and creatures that live on worlds. Each is drawn once and kept.
 */
export const wonder = sqliteTable(
  "wonder",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    kind: text("kind", { enum: ["artifact", "celestial"] }).notNull(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    /** The second book of a celestial event. The two are kept in order, so a pair has one form. */
    otherBookId: text("other_book_id").references(() => book.id),
    /** Where it was found. The record stays when that writing is deleted. */
    reflectionId: text("reflection_id").references(() => reflection.id, { onDelete: "set null" }),
    essayId: text("essay_id").references(() => essay.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    recipe: text("recipe").notNull(),
    favorite: integer("favorite", { mode: "boolean" }).notNull().default(false),
    foundAt: text("found_at").notNull(),
    /** When the Field Journal first showed it. It has no entry to open. */
    seenAt: text("seen_at"),
  },
  (table) => [
    uniqueIndex("wonder_artifact")
      .on(table.bookId)
      .where(sql`${table.kind} = 'artifact'`),
    uniqueIndex("wonder_pair")
      .on(table.bookId, table.otherBookId)
      .where(sql`${table.kind} = 'celestial'`),
    uniqueIndex("wonder_essay").on(table.essayId),
    index("wonder_reflection").on(table.reflectionId),
    index("wonder_other_book").on(table.otherBookId),
    index("wonder_found").on(table.ownerId, table.foundAt),
  ],
);

export const essayTag = sqliteTable(
  "essay_tag",
  {
    tagId: tagId(),
    itemId: text("essay_id")
      .notNull()
      .references(() => essay.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.tagId] }), index("essay_tag_tag").on(table.tagId)],
);

/** Books the writer chose for an essay. Cited books are found through essayCitation. */
export const essayBook = sqliteTable(
  "essay_book",
  {
    essayId: text("essay_id")
      .notNull()
      .references(() => essay.id, { onDelete: "cascade" }),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    addedAt: text("added_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.essayId, table.bookId] }),
    index("essay_book_book").on(table.bookId),
  ],
);

/** A Note that an essay grew from. */
export const essayNote = sqliteTable(
  "essay_note",
  {
    essayId: text("essay_id")
      .notNull()
      .references(() => essay.id, { onDelete: "cascade" }),
    noteId: text("note_id")
      .notNull()
      .references(() => note.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.essayId, table.noteId] }),
    index("essay_note_note").on(table.noteId),
  ],
);

/** One uploaded file. The generation changes with every choice, so an old approval cannot apply. */
export const importBatch = sqliteTable(
  "import_batch",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    state: text("state", { enum: ["preview", "applying", "applied", "cancelled", "expired"] }).notNull(),
    generation: integer("generation").notNull(),
    /** The service the file came from. */
    source: text("source", { enum: ["goodreads", "letterboxd", "imdb"] })
      .notNull()
      .default("goodreads"),
    /** When the reader says the file was exported. Null means unknown. */
    exportedOn: text("exported_on"),
    /** The file may be older than one applied before, so nothing changes without a choice. */
    careful: integer("careful", { mode: "boolean" }).notNull(),
    /** Books from earlier files that this file does not mention. */
    missing: integer("missing").notNull(),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    finishedAt: text("finished_at"),
  },
  (table) => [index("import_batch_recent").on(table.ownerId, table.createdAt)],
);

/** One row of a file. The incoming values are removed when the import ends. Outcomes stay. */
export const importRow = sqliteTable(
  "import_row",
  {
    id: text("id").primaryKey(),
    batchId: text("batch_id")
      .notNull()
      .references(() => importBatch.id, { onDelete: "cascade" }),
    line: integer("line").notNull(),
    shelf: text("shelf"),
    /** Parsed values, the comparison shown to the reader and the choices made. Private. */
    incoming: text("incoming"),
    proposal: text("proposal"),
    choice: text("choice"),
    selected: integer("selected", { mode: "boolean" }).notNull(),
    /** The book revision that the reader saw. A later edit makes this row a conflict. */
    targetRevision: integer("target_revision"),
    result: text("result", { enum: ["applied", "skipped", "conflict", "failed"] }),
    bookId: text("book_id").references(() => book.id),
    /** How many discoveries this row added. */
    gained: integer("gained").notNull().default(0),
    resultAt: text("result_at"),
  },
  (table) => [uniqueIndex("import_row_line").on(table.batchId, table.line)],
);

/** One source of a long paste of notes, or a paste of its own. The text and what a model made of it are removed once its Notes are added. */
export const importSource = sqliteTable(
  "import_source",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    place: integer("place").notNull(),
    title: text("title").notNull(),
    person: text("person").notNull(),
    show: text("show").notNull(),
    medium: text("medium", { enum: ["book", "film", "show", "game", "article", "talk"] }),
    kind: text("kind"),
    /** Where an article is, when its first lines say so. */
    url: text("url"),
    /** What the reader said that passages without a mark are. */
    unmarked: text("unmarked", { enum: ["quote", "thought"] }),
    /** The pasted words. Private. */
    text: text("text").notNull(),
    lines: integer("lines").notNull(),
    state: text("state", { enum: ["waiting", "sorted", "failed", "added"] }).notNull(),
    problem: text("problem", { enum: ["unusable", "long", "many"] }),
    /**
     * How the reader asked to have it sorted: "plain", or the name of the model that may read it. It stays until that is
     * over, so the next start of the app goes on with it, and never with another model.
     */
    sorting: text("sorting"),
    /** The work that a paste of its own is from, when the reader chose one first. */
    bookId: text("book_id"),
    /** What the reader will review, as JSON. */
    proposal: text("proposal"),
    /** How many Notes are still in it. Once all are added, how many that was. */
    notes: integer("notes").notNull().default(0),
    /** Pasted by itself, and so reviewed apart from the sources of a long paste. */
    isAlone: integer("is_alone", { mode: "boolean" }).notNull().default(false),
    /** How many of its Notes the reader added before the others. */
    added: integer("added").notNull().default(0),
    /** The tab that opened its review last. Only that one may change it. */
    editor: text("editor"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("import_source_place").on(table.ownerId, table.place)],
);

/** What is in the box of the Import notes page. It outlives the tab. */
export const importDraft = sqliteTable("import_draft", {
  ownerId: ownerId().primaryKey(),
  /** Rises with every save, so an older tab cannot write over a newer one. */
  revision: integer("revision").notNull(),
  /** The pasted words. Private. */
  text: text("text").notNull(),
  /** The work that was chosen first, as JSON. */
  book: text("book"),
  /** The sources that the text was divided into, as JSON. */
  sources: text("sources"),
  /** What the reader answered for every source of the long import, as JSON. */
  answers: text("answers"),
  updatedAt: text("updated_at").notNull(),
});

/** What was last taken from a source for one edition. Tells a local edit from an untouched value. */
export const importLink = sqliteTable(
  "import_link",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    sourceKey: text("source_key").notNull(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    editionId: text("edition_id")
      .notNull()
      .references(() => edition.id),
    applied: text("applied").notNull(),
    /** Incoming values the reader turned down. The same value is not suggested again. */
    declined: text("declined").notNull(),
    exportedOn: text("exported_on"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("import_link_source").on(table.ownerId, table.sourceKey),
    index("import_link_book").on(table.bookId),
  ],
);

/**
 * A link the reader made between two records. It reads the same from both ends. Exactly two of the ends are filled, and
 * removing either record removes the link and nothing else.
 */
export const connection = sqliteTable(
  "connection",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    /** Both ends in a fixed order, so one pair is never linked twice. */
    pair: text("pair").notNull(),
    noteId: text("note_id").references(() => note.id, { onDelete: "cascade" }),
    otherNoteId: text("other_note_id").references(() => note.id, { onDelete: "cascade" }),
    essayId: text("essay_id").references(() => essay.id, { onDelete: "cascade" }),
    otherEssayId: text("other_essay_id").references(() => essay.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("connection_pair").on(table.ownerId, table.pair),
    index("connection_note").on(table.noteId),
    index("connection_other_note").on(table.otherNoteId),
    index("connection_essay").on(table.essayId),
    index("connection_other_essay").on(table.otherEssayId),
  ],
);

/** A judgment the reader saved on purpose. Editing an essay or Note never creates one. */
export const reflection = sqliteTable(
  "reflection",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    revision: integer("revision").notNull(),
    claim: text("claim").notNull(),
    /** The question that led to it, when there was one. */
    question: text("question").notNull().default(""),
    /** What the reader decided about the claim. Null means they left it open. */
    decision: text("decision", { enum: ["keep", "qualify", "revise"] }),
    text: text("text").notNull(),
    /** Where the reader started from. It may be removed later, and the reflection stays. */
    noteId: text("note_id").references(() => note.id, { onDelete: "set null" }),
    essayId: text("essay_id").references(() => essay.id, { onDelete: "set null" }),
    /** True when it repeats an Anecdote. It stays true after that Note is gone. */
    fromAnecdote: integer("from_anecdote", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    /** Set when the reader corrects the wording. The date of the judgment does not move. */
    correctedAt: text("corrected_at"),
  },
  (table) => [
    index("reflection_recent").on(table.ownerId, table.createdAt),
    index("reflection_note").on(table.noteId),
    index("reflection_essay").on(table.essayId),
  ],
);

/** The words a reflection rests on, copied so that a later change to the Note is visible. */
export const reflectionEvidence = sqliteTable(
  "reflection_evidence",
  {
    id: text("id").primaryKey(),
    reflectionId: text("reflection_id")
      .notNull()
      .references(() => reflection.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    noteId: text("note_id").references(() => note.id, { onDelete: "set null" }),
    noteRevision: integer("note_revision").notNull(),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
    text: text("text").notNull(),
    source: text("source").notNull(),
  },
  (table) => [
    index("reflection_evidence_owner").on(table.reflectionId, table.position),
    index("reflection_evidence_note").on(table.noteId),
  ],
);

/** Which prompts a reader has seen or set aside. One row for each, so it never outgrows the catalog. */
export const promptState = sqliteTable(
  "prompt_state",
  {
    ownerId: ownerId(),
    promptKey: text("prompt_key").notNull(),
    /** Counts up with every offer, so the newest is the highest. */
    turn: integer("turn").notNull(),
    dismissed: integer("dismissed", { mode: "boolean" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.promptKey] })],
);

/** A prompt kept for later, with its words as they were. */
export const savedPrompt = sqliteTable(
  "saved_prompt",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    promptKey: text("prompt_key").notNull(),
    text: text("text").notNull(),
    noteId: text("note_id").references(() => note.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("saved_prompt_recent").on(table.ownerId, table.createdAt),
    index("saved_prompt_note").on(table.noteId),
  ],
);

export const savedPromptBook = sqliteTable(
  "saved_prompt_book",
  {
    promptId: text("prompt_id")
      .notNull()
      .references(() => savedPrompt.id, { onDelete: "cascade" }),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
  },
  (table) => [
    primaryKey({ columns: [table.promptId, table.bookId] }),
    index("saved_prompt_book_book").on(table.bookId),
  ],
);

/** The prompt an essay began from. It sits beside the essay and is never part of its text. */
export const essayPrompt = sqliteTable(
  "essay_prompt",
  {
    essayId: text("essay_id")
      .primaryKey()
      .references(() => essay.id, { onDelete: "cascade" }),
    promptKey: text("prompt_key").notNull(),
    text: text("text").notNull(),
    noteId: text("note_id").references(() => note.id, { onDelete: "set null" }),
  },
  (table) => [index("essay_prompt_note").on(table.noteId)],
);

/** An outline the reader saved to begin essays from. It holds headings only, and no link to where they came from. */
export const outline = sqliteTable(
  "outline",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    name: text("name").notNull(),
    /** A list of headings with their levels, as JSON. */
    sections: text("sections").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("outline_owner").on(table.ownerId, table.createdAt)],
);

/** The hints an essay began with. A copy, so a later change to the outline never reaches the essay. */
export const essayOutline = sqliteTable("essay_outline", {
  essayId: text("essay_id")
    .primaryKey()
    .references(() => essay.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** A list of headings with their hints, as JSON. */
  sections: text("sections").notNull(),
});
