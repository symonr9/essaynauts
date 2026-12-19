import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
