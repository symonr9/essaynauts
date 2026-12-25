import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "@/server/db/library";
import { book, bookTag, essay, essayTag, note, noteTag, tag } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import { type Tag, type Tagged, tagKey, type tagManyInput } from "../shared/library";

const LINKS = {
  books: { links: bookTag, items: book, what: "work" },
  notes: { links: noteTag, items: note, what: "Note" },
  essays: { links: essayTag, items: essay, what: "essay" },
};

export function listTags(app: App): (Tag & { uses: number })[] {
  const uses = (links: typeof bookTag | typeof noteTag | typeof essayTag) =>
    sql`(select count(*) from ${links} where ${links.tagId} = ${tag.id})`;
  return app.db
    .select({
      id: tag.id,
      name: tag.name,
      uses: sql<number>`${uses(bookTag)} + ${uses(noteTag)} + ${uses(essayTag)}`,
    })
    .from(tag)
    .where(eq(tag.ownerId, app.ownerId))
    .orderBy(asc(tag.key))
    .all();
}

export function tagsOf(app: App, kind: Tagged, id: string): Tag[] {
  const { links } = LINKS[kind];
  return app.db
    .select({ id: tag.id, name: tag.name })
    .from(links)
    .innerJoin(tag, eq(links.tagId, tag.id))
    .where(and(eq(links.itemId, id), eq(tag.ownerId, app.ownerId)))
    .orderBy(asc(tag.key))
    .all();
}

/** The tags of every item on one page of a list, read at once. */
export function tagsOfAll(app: App, kind: Tagged, ids: string[]): Map<string, Tag[]> {
  const { links } = LINKS[kind];
  const found = new Map<string, Tag[]>();
  const rows = app.db
    .select({ itemId: links.itemId, id: tag.id, name: tag.name })
    .from(links)
    .innerJoin(tag, eq(links.tagId, tag.id))
    .where(and(inArray(links.itemId, ids), eq(tag.ownerId, app.ownerId)))
    .orderBy(asc(tag.key))
    .all();
  for (const { itemId, ...one } of rows) found.set(itemId, [...(found.get(itemId) ?? []), one]);
  return found;
}

/** True when this item carries the tag. Use it inside a list's conditions. */
export function hasTag(kind: Tagged, itemId: unknown, id: string) {
  const { links } = LINKS[kind];
  return sql`exists (select 1 from ${links} where ${links.itemId} = ${itemId} and ${links.tagId} = ${id})`;
}

function ownItem(app: App, tx: Db, kind: Tagged, id: string) {
  const { items, what } = LINKS[kind];
  const found = tx
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.id, id), eq(items.ownerId, app.ownerId)))
    .get();
  if (!found) throw notFound(what);
}

/** Add a tag by name. An existing tag is reused whatever its capital letters. */
export function attachTag(app: App, tx: Db, kind: Tagged, itemId: string, name: string): void {
  ownItem(app, tx, kind, itemId);
  const key = tagKey(name);
  const existing = tx
    .select()
    .from(tag)
    .where(and(eq(tag.ownerId, app.ownerId), eq(tag.key, key)))
    .get();
  const id = existing?.id ?? randomUUID();
  if (!existing) tx.insert(tag).values({ id, ownerId: app.ownerId, name, key }).run();
  tx.insert(LINKS[kind].links).values({ tagId: id, itemId }).onConflictDoNothing().run();
}

export async function addTag(app: App, kind: Tagged, itemId: string, name: string): Promise<Tag[]> {
  await app.write((tx) => attachTag(app, tx, kind, itemId, name));
  return tagsOf(app, kind, itemId);
}

export async function removeTag(app: App, kind: Tagged, itemId: string, id: string): Promise<Tag[]> {
  const { links } = LINKS[kind];
  await app.write((tx) => {
    ownItem(app, tx, kind, itemId);
    tx.delete(links)
      .where(and(eq(links.itemId, itemId), eq(links.tagId, id)))
      .run();
  });
  return tagsOf(app, kind, itemId);
}

/** Put one tag on many items, or take it off them. If one item is not the reader's, none change. */
export async function tagMany(
  app: App,
  kind: Tagged,
  { ids, name, off }: z.output<typeof tagManyInput>,
): Promise<{ changed: number }> {
  const { links } = LINKS[kind];
  const changed = await app.write((tx) => {
    const items = [...new Set(ids)];
    for (const id of items) ownItem(app, tx, kind, id);
    const key = tagKey(name);
    const find = () =>
      tx
        .select({ id: tag.id })
        .from(tag)
        .where(and(eq(tag.ownerId, app.ownerId), eq(tag.key, key)))
        .get()?.id;
    if (off) {
      const id = find();
      return id
        ? tx
            .delete(links)
            .where(and(eq(links.tagId, id), inArray(links.itemId, items)))
            .run().changes
        : 0;
    }
    const known = find();
    const tagId = known ?? randomUUID();
    if (!known) tx.insert(tag).values({ id: tagId, ownerId: app.ownerId, name, key }).run();
    return tx
      .insert(links)
      .values(items.map((itemId) => ({ tagId, itemId })))
      .onConflictDoNothing()
      .run().changes;
  });
  return { changed };
}

const ownTag = (app: App, id: string) => and(eq(tag.id, id), eq(tag.ownerId, app.ownerId));

export async function renameTag(app: App, id: string, name: string): Promise<Tag> {
  return app.write((tx) => {
    if (!tx.select().from(tag).where(ownTag(app, id)).get()) throw notFound("tag");
    const taken = tx
      .select()
      .from(tag)
      .where(and(eq(tag.ownerId, app.ownerId), eq(tag.key, tagKey(name))))
      .get();
    if (taken && taken.id !== id)
      throw new AppError("name_taken", 409, "You already have a tag with that name.");
    tx.update(tag)
      .set({ name, key: tagKey(name) })
      .where(ownTag(app, id))
      .run();
    return { id, name };
  });
}

/** Remove a tag everywhere. The books, Notes and essays that used it stay. */
export async function deleteTag(app: App, id: string): Promise<{ id: string }> {
  await app.write((tx) => {
    if (!tx.delete(tag).where(ownTag(app, id)).run().changes) throw notFound("tag");
    app.audit(tx, "tag.remove", id);
  });
  app.library.forget();
  return { id };
}
