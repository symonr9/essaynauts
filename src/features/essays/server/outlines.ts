import "server-only";
import { and, count, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Db } from "@/server/db/library";
import { essayOutline, outline } from "@/server/db/schema";
import { AppError, notFound } from "@/server/errors";
import type { App } from "@/server/platform/app";
import {
  MAX_OUTLINES,
  type Outline,
  type outlineInput,
  storedSections,
  type Section,
  STARTERS,
} from "../shared/outlines";

/** Read saved headings. A record this version cannot read is left out, because hints must never stop an essay from opening. */
function readSections(stored: string): Section[] | null {
  try {
    return storedSections.safeParse(JSON.parse(stored)).data ?? null;
  } catch {
    return null;
  }
}

const present = (row: typeof outline.$inferSelect): Outline => ({
  id: row.id,
  name: row.name,
  sections: readSections(row.sections) ?? [],
});

export const listOutlines = (app: App): { outlines: Outline[] } => ({
  outlines: app.db
    .select()
    .from(outline)
    .where(eq(outline.ownerId, app.ownerId))
    .orderBy(desc(outline.createdAt), desc(outline.id))
    .limit(MAX_OUTLINES)
    .all()
    .map(present)
    .filter(({ sections }) => sections.length),
});

export function findOutline(app: App, id: string): Outline {
  const starter = STARTERS.find((item) => item.id === id);
  if (starter) return starter;
  const row = app.db
    .select()
    .from(outline)
    .where(and(eq(outline.id, id), eq(outline.ownerId, app.ownerId)))
    .get();
  if (!row) throw notFound("outline");
  const found = present(row);
  if (!found.sections.length) throw notFound("outline");
  return found;
}

export function saveOutline(app: App, input: z.output<typeof outlineInput>): Promise<Outline> {
  return app.write((tx) => {
    const id = input.id ?? randomUUID();
    const existing = tx
      .select()
      .from(outline)
      .where(and(eq(outline.id, id), eq(outline.ownerId, app.ownerId)))
      .get();
    if (existing) return present(existing);
    const { total } = tx
      .select({ total: count() })
      .from(outline)
      .where(eq(outline.ownerId, app.ownerId))
      .get()!;
    if (total >= MAX_OUTLINES) {
      throw new AppError("too_many", 409, `You can save up to ${MAX_OUTLINES} outlines. Delete one first.`);
    }
    const row = {
      id,
      ownerId: app.ownerId,
      name: input.name,
      sections: JSON.stringify(input.sections),
      createdAt: app.timestamp(),
    };
    tx.insert(outline).values(row).run();
    return present(row);
  });
}

export async function deleteOutline(app: App, id: string) {
  await app.write((tx) => {
    const { changes } = tx
      .delete(outline)
      .where(and(eq(outline.id, id), eq(outline.ownerId, app.ownerId)))
      .run();
    if (!changes) throw notFound("outline");
    app.audit(tx, "outline.deleted", id);
  });
  return {};
}

/** Keep the hints beside the essay. An outline without hints leaves nothing to show. */
export function linkOutline(tx: Db, essayId: string, { name, sections }: Outline): void {
  if (!sections.some(({ hint }) => hint)) return;
  tx.insert(essayOutline)
    .values({ essayId, name, sections: JSON.stringify(sections) })
    .run();
}

export function outlineOf(app: App, essayId: string): Omit<Outline, "id"> | null {
  const row = app.db.select().from(essayOutline).where(eq(essayOutline.essayId, essayId)).get();
  const sections = row && readSections(row.sections);
  return sections ? { name: row.name, sections } : null;
}
