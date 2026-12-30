import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { book, earning, note, planet, planetSource, storageCheck } from "../db/schema";
import type { App } from "../platform/app";
import { populate } from "./population";
import { lockProfile } from "../platform/lock";
import { isInside, profileRoot, type ProfileName } from "../platform/profile";

/** Raise this when seeded records change. Evidence names the version it used. */
export const FIXTURE_VERSION = 5;
export const FIXTURE_TIME = "2026-01-05T09:00:00.000Z";

/** A repeatable identity for a named fixture record. */
export function fixtureId(name: string): string {
  const hex = createHash("sha256").update(`essaynauts-fixture:${name}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const SEEDED: ProfileName[] = ["demo", "large", "test"];
/** Tests add what they need, so their profile starts small. */
const SIZES: Partial<Record<ProfileName, { books: number; essays: number }>> = {
  demo: { books: 6, essays: 3 },
  large: { books: 500, essays: 10_000 },
};

/** Fill an empty profile with synthetic records. Running it twice changes nothing. */
export async function seed(app: App): Promise<boolean> {
  if (!SEEDED.includes(app.profile.name)) return false;
  if (app.db.select().from(storageCheck).get()) return false;
  if (app.db.select({ id: book.id }).from(book).get()) {
    throw new Error("This library was only partly filled. Reset the profile, then start it again.");
  }
  const size = SIZES[app.profile.name];
  if (size) await populate(app, size);
  // The marker comes last, so a fill that stopped early never looks complete.
  await app.write((tx) => {
    tx.insert(storageCheck)
      .values({
        id: fixtureId("storage-check"),
        ownerId: app.ownerId,
        revision: 1,
        marker: `fixture ${FIXTURE_VERSION}`,
        createdAt: FIXTURE_TIME,
        updatedAt: FIXTURE_TIME,
      })
      .run();
    const shared = { ownerId: app.ownerId, createdAt: FIXTURE_TIME, updatedAt: FIXTURE_TIME };
    const bookId = fixtureId("book");
    tx.insert(book)
      .values({ ...shared, id: bookId, title: "The Orchard Gate", author: "A. Vale" })
      .run();
    tx.insert(planet)
      .values({
        id: fixtureId("planet"),
        ownerId: app.ownerId,
        seed: fixtureId("planet-seed"),
        name: "",
        growsFrom: FIXTURE_TIME,
        createdAt: FIXTURE_TIME,
        revealedAt: FIXTURE_TIME,
      })
      .run();
    tx.insert(planetSource)
      .values({ planetId: fixtureId("planet"), bookId, addedAt: FIXTURE_TIME })
      .run();
    tx.insert(earning)
      .values(
        [
          { kind: "work" as const, itemId: bookId, findId: fixtureId("planet") },
          { kind: "note" as const, itemId: fixtureId("quote") },
        ].map((one) => ({ ...one, ownerId: app.ownerId, countedAt: FIXTURE_TIME })),
      )
      .run();
    tx.insert(note)
      .values({
        ...shared,
        id: fixtureId("quote"),
        kind: "quote",
        revision: 1,
        text: "I left the gate open.",
        bookId,
        page: "17",
      })
      .run();
  });
  return true;
}

const DISPOSABLE: ProfileName[] = ["development", "demo", "empty", "large", "test"];

/** Empty one disposable profile. The personal library and its private snapshot are never disposable. */
export function resetProfile(name: string, env: Record<string, string | undefined> = process.env): void {
  const { name: profile, root } = profileRoot(name, env);
  if (!DISPOSABLE.includes(profile))
    throw new Error("This profile holds private writing and cannot be reset.");
  if (!fs.existsSync(root)) return;
  if (fs.lstatSync(root).isSymbolicLink() || !fs.existsSync(path.join(root, "profile.json"))) {
    throw new Error("This directory is not an Essaynauts profile, so it was left alone.");
  }
  const marker = JSON.parse(fs.readFileSync(path.join(root, "profile.json"), "utf8")) as { profile: string };
  if (marker.profile !== profile) throw new Error("This directory belongs to another profile.");
  lockProfile(root)();
  for (const entry of fs.readdirSync(root)) {
    const target = path.join(root, entry);
    if (isInside(target, root)) fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
  }
}
