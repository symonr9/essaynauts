import { blob, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

export const book = sqliteTable(
  "book",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    title: text("title").notNull(),
    author: text("author").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("book_title").on(table.ownerId, table.title)],
);

export const note = sqliteTable(
  "note",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    kind: text("kind", { enum: ["thought", "quote", "anecdote", "link"] }).notNull(),
    revision: integer("revision").notNull(),
    /** For a Quote these are the exact source words. Commentary lives elsewhere. */
    text: text("text").notNull(),
    bookId: text("book_id").references(() => book.id),
    location: text("location").notNull().default(""),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("note_recent").on(table.ownerId, table.kind, table.updatedAt)],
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
  (table) => [index("essay_recent").on(table.ownerId, table.trashedAt, table.archivedAt, table.modifiedAt)],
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

/** One possible creature per essay, reserved when the essay begins so its outline never changes. */
export const creature = sqliteTable(
  "creature",
  {
    id: text("id").primaryKey(),
    ownerId: ownerId(),
    essayId: text("essay_id").references(() => essay.id),
    seed: text("seed").notNull(),
    reservedAt: text("reserved_at").notNull(),
    unlockedAt: text("unlocked_at"),
    /** What the essay was about when the creature appeared. Holds record IDs and no writing. */
    context: text("context"),
  },
  (table) => [uniqueIndex("creature_essay").on(table.essayId)],
);
