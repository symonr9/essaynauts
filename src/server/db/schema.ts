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
  /** Where the reader looks for cover pictures: a name from src/features/library/shared/cover-search.ts or an address. */
  imageSearch: text("image_search").notNull().default("google"),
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
export const auditEvent = sqliteTable("audit_event", {
  id: text("id").primaryKey(),
  ownerId: ownerId(),
  at: text("at").notNull(),
  action: text("action").notNull(),
  objectId: text("object_id"),
  outcome: text("outcome").notNull(),
});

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
    medium: text("medium", { enum: ["book", "film", "show", "game", "article"] })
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
    /** Calendar dates as the reader wrote them, with no time zone. */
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
    /** Where that picture came from: "uploaded", "openlibrary:" and its number, or "page" for the picture an article's page names. Null for older covers. */
    coverSource: text("cover_source"),
    /** The Open Library work this book was added from, such as /works/OL59800W. */
    lookupKey: text("lookup_key"),
    /** The page of an article, as src/features/library/shared/address.ts cleans it. */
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

/** One personal world per work. An article gets its own at its first start or finish. The seed fixes its identity before any art exists. */
export const planet = sqliteTable(
  "planet",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id),
    seed: text("seed").notNull(),
    createdAt: text("created_at").notNull(),
    revealedAt: text("revealed_at"),
    /** The finished design, saved the first time it is needed. Later rules never redraw it. */
    recipe: text("recipe"),
    /** What the reader said stayed with them. Chosen once and free to skip. */
    influence: text("influence"),
  },
  (table) => [uniqueIndex("planet_book").on(table.bookId)],
);

/** The first start and the first finish of a book. Each earns one Flora and is never earned twice. */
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
  },
  (table) => [
    uniqueIndex("creature_essay").on(table.essayId),
    index("creature_waiting").on(table.ownerId, table.unlockedAt),
  ],
);

/**
 * One discovered plant or creature. It shares its ID with the milestone or the creature that earned it, so an event can
 * never produce two. No seed is kept here, because pages receive these records.
 */
export const specimen = sqliteTable(
  "specimen",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    kind: text("kind", { enum: ["flora", "fauna"] }).notNull(),
    /** The world it lives on. A creature from an essay with no books has none. */
    bookId: text("book_id").references(() => book.id),
    tier: text("tier", { enum: ["common", "rare", "mythical"] }).notNull(),
    name: text("name").notNull(),
    signature: text("signature").notNull(),
    offers: text("offers").notNull(),
    needs: text("needs").notNull(),
    recipe: text("recipe").notNull(),
    revision: integer("revision").notNull().default(1),
    nickname: text("nickname").notNull().default(""),
    observation: text("observation").notNull().default(""),
    foundAt: text("found_at").notNull(),
  },
  (table) => [
    uniqueIndex("specimen_signature").on(table.ownerId, table.signature),
    uniqueIndex("specimen_name").on(table.ownerId, table.name),
    index("specimen_found").on(table.ownerId, table.foundAt),
    index("specimen_offer").on(table.bookId, table.offers, table.id),
    index("specimen_need").on(table.bookId, table.needs, table.id),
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
    foundAt: text("found_at").notNull(),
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

/** A topic that brings linked Notes and essays together. */
export const subject = sqliteTable(
  "subject",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    name: text("name").notNull(),
    /** The name without differences of case or spacing. */
    key: text("key").notNull(),
    mainEssayId: text("main_essay_id").references(() => essay.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("subject_key").on(table.ownerId, table.key)],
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
    subjectId: text("subject_id").references(() => subject.id, { onDelete: "cascade" }),
    otherSubjectId: text("other_subject_id").references(() => subject.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("connection_pair").on(table.ownerId, table.pair),
    index("connection_note").on(table.noteId),
    index("connection_other_note").on(table.otherNoteId),
    index("connection_essay").on(table.essayId),
    index("connection_other_essay").on(table.otherEssayId),
    index("connection_subject").on(table.subjectId),
    index("connection_other_subject").on(table.otherSubjectId),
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
    subjectId: text("subject_id").references(() => subject.id, { onDelete: "set null" }),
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
    index("reflection_subject").on(table.subjectId),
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

/**
 * Notes read from files and waiting for the reader's approval. Nothing in the first four of these tables is a Note yet. What the
 * files said is removed when the import ends.
 */
export const noteImport = sqliteTable(
  "note_import",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    state: text("state", {
      enum: ["preview", "applying", "applied", "undone", "cancelled", "expired"],
    }).notNull(),
    /** Goes up with every change, so a page that shows an older review cannot approve this one. */
    generation: integer("generation").notNull(),
    /** Every heading starts a Note. */
    headings: integer("headings", { mode: "boolean" }).notNull(),
    /** Each block of lines that start with ">" is a Quote. */
    quotes: integer("quotes", { mode: "boolean" }).notNull(),
    /** Every empty line starts a Note. */
    blanks: integer("blanks", { mode: "boolean" }).notNull().default(false),
    /** Words without a mark are Quotes too. */
    copied: integer("copied", { mode: "boolean" }).notNull().default(false),
    /** The first two lines are a title and who made it. */
    titled: integer("titled", { mode: "boolean" }).notNull().default(false),
    /** A short line above a passage is a comment on it. */
    labels: integer("labels", { mode: "boolean" }).notNull().default(false),
    /** A heading below another one is a tag. */
    topics: integer("topics", { mode: "boolean" }).notNull().default(false),
    /** Each file is read by what it looks like. The settings above then say what was found. */
    auto: integer("auto", { mode: "boolean" }).notNull().default(false),
    /** What "Undo last change" would reverse. */
    undo: text("undo"),
    /** The library changed under some matches while the import ran, so they need the reader again. */
    recheck: integer("recheck", { mode: "boolean" }).notNull().default(false),
    /** How the import ended, in numbers. */
    outcome: text("outcome"),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    finishedAt: text("finished_at"),
  },
  (table) => [index("note_import_recent").on(table.ownerId, table.createdAt)],
);

/** One file of an import. Only its digest stays afterwards, to recognize the same file later. */
export const noteImportFile = sqliteTable(
  "note_import_file",
  {
    batchId: text("batch_id")
      .notNull()
      .references(() => noteImport.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** Private. Empty once the import has ended. */
    name: text("name").notNull(),
    origin: text("origin", { enum: ["folder", "file", "pasted"] }).notNull(),
    digest: text("digest").notNull(),
    problem: text("problem", { enum: ["encoding", "empty", "essay", "many"] }),
    /** Some of its Notes were neither added nor left out, so the file has to be offered again. */
    unfinished: integer("unfinished", { mode: "boolean" }).notNull().default(false),
    /** The words of the file, to read them again with other settings. Private. */
    text: text("text"),
    /** Fields nobody knows, headings with nothing below them and values that could not be used. Private. */
    remarks: text("remarks"),
  },
  (table) => [
    primaryKey({ columns: [table.batchId, table.position] }),
    index("note_import_file_digest").on(table.digest),
  ],
);

/** A work that Notes in an import name, with the reader's answer about it. */
export const noteImportWork = sqliteTable(
  "note_import_work",
  {
    id: text("id").primaryKey(),
    batchId: text("batch_id")
      .notNull()
      .references(() => noteImport.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    /** What the files say about it. */
    ref: text("ref").notNull(),
    match: text("match", { enum: ["exact", "title", "several", "none"] }).notNull(),
    /** Library works it may be. */
    candidates: text("candidates").notNull(),
    answer: text("answer", { enum: ["library", "new", "none"] }),
    bookId: text("book_id").references(() => book.id),
    /** Whether the work was hidden when the reader saw this. */
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    /** This import added the work. */
    created: integer("created", { mode: "boolean" }).notNull().default(false),
    /** The answer before the last change. */
    before: text("before"),
  },
  (table) => [uniqueIndex("note_import_work_key").on(table.batchId, table.key)],
);

/** One Note that a file describes. Its ID becomes the Note's ID, so it can only ever arrive once. */
export const noteImportRow = sqliteTable(
  "note_import_row",
  {
    id: text("id").primaryKey(),
    batchId: text("batch_id")
      .notNull()
      .references(() => noteImport.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    file: integer("file").notNull(),
    line: integer("line").notNull(),
    /** The same as in the draft, to filter and group by. */
    kind: text("kind", { enum: ["thought", "quote", "anecdote", "link"] }).notNull(),
    workId: text("work_id"),
    status: text("status", {
      enum: ["ready", "choice", "out", "already", "joined", "added"],
    }).notNull(),
    out: integer("out", { mode: "boolean" }).notNull(),
    edited: integer("edited", { mode: "boolean" }).notNull().default(false),
    /** How it relates to earlier imports, or to an earlier Note in this one. */
    known: text("known", { enum: ["already", "changed", "twin"] }),
    earlierId: text("earlier_id"),
    /** What the file says, what the reader made of it, and the lines it came from. Private. */
    read: text("read"),
    draft: text("draft"),
    original: text("original"),
    /** What it was before the last change. */
    before: text("before"),
    /** The tags the Note got, as one fingerprint, to see whether the reader changed them since. */
    tags: text("tags"),
    /** Fingerprints of everything the file says, of its words and of its place in the file. */
    exact: text("exact").notNull(),
    words: text("words"),
    place: text("place"),
  },
  (table) => [
    uniqueIndex("note_import_row_position").on(table.batchId, table.position),
    index("note_import_row_status").on(table.batchId, table.status, table.position),
  ],
);

/** Fingerprints of the Notes that came from files. They stay when a Note goes, so it is not offered again. */
export const noteImportMark = sqliteTable(
  "note_import_mark",
  {
    ownerId: ownerId(),
    exact: text("exact").notNull(),
    words: text("words"),
    place: text("place"),
    batchId: text("batch_id")
      .notNull()
      .references(() => noteImport.id, { onDelete: "cascade" }),
    noteId: text("note_id").references(() => note.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.exact] }),
    index("note_import_mark_note").on(table.noteId),
    index("note_import_mark_batch").on(table.batchId),
  ],
);
