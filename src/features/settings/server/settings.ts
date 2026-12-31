import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { planet, readerSettings } from "@/server/db/schema";
import { route } from "@/server/http/api";
import type { App } from "@/server/platform/app";
import { DEFAULT_MINIMUM, type Settings, settingsChange, type SettingsChange } from "../shared/settings";
import { NOTES_PER_PLANT, PLANET_CAPACITY, WORKS_PER_PLANET } from "@/features/worlds/shared/growth";
import { readTuning } from "@/features/worlds/shared/tuning";
import { forgetArticles } from "@/features/lookup/server/article";
import { forgetLookups } from "@/features/lookup/server/open-library";

type Row = typeof readerSettings.$inferSelect;

const defaults = (app: App): Row => ({
  ownerId: app.ownerId,
  revision: 0,
  theme: "night",
  motion: "system",
  completionMinimum: DEFAULT_MINIMUM,
  welcomedAt: null,
  railCollapsed: false,
  sidebarStartsOpen: true,
  bookSearch: true,
  lookupContact: null,
  imageSearch: "google",
  worldTuning: null,
  worksPerPlanet: WORKS_PER_PLANET,
  notesPerPlant: NOTES_PER_PLANT,
  planetCapacity: PLANET_CAPACITY,
  planetLife: "normal",
  lifeSince: null,
  evolves: true,
  quoteCovers: true,
  noteCovers: true,
  autoSources: true,
  updatedAt: app.timestamp(),
});

const tuningIn = (stored: string | null) => {
  try {
    return readTuning(JSON.parse(stored ?? "null"));
  } catch {
    return readTuning(null);
  }
};

const read = (app: App): Row =>
  app.db.select().from(readerSettings).where(eq(readerSettings.ownerId, app.ownerId)).get() ?? defaults(app);

const present = (row: Row): Settings => ({
  theme: row.theme,
  motion: row.motion,
  completionMinimum: row.completionMinimum,
  welcomed: row.welcomedAt !== null,
  railCollapsed: row.railCollapsed,
  sidebarStartsOpen: row.sidebarStartsOpen,
  bookSearch: row.bookSearch,
  lookupContact: row.lookupContact,
  imageSearch: row.imageSearch,
  quoteCovers: row.quoteCovers,
  noteCovers: row.noteCovers,
  autoSources: row.autoSources,
  worlds: tuningIn(row.worldTuning),
  worksPerPlanet: row.worksPerPlanet,
  notesPerPlant: row.notesPerPlant,
  planetCapacity: row.planetCapacity,
  planetLife: row.planetLife,
  evolves: row.evolves,
});

export const getSettings = (app: App): Settings => present(read(app));

/** When planets last came back to life after Pace was off. */
export const lifeSince = (app: App): string | null => read(app).lifeSince;

export async function changeSettings(app: App, change: SettingsChange): Promise<Settings> {
  const { welcomed, worlds, ...values } = change;
  return app.write((tx) => {
    const current = read(app);
    const next: Row = {
      ...current,
      ...values,
      worldTuning: worlds ? JSON.stringify(worlds) : current.worldTuning,
      welcomedAt: current.welcomedAt ?? (welcomed ? app.timestamp() : null),
      revision: current.revision + 1,
      updatedAt: app.timestamp(),
    };
    // Nothing happened while planets stood still, so they go on from now.
    if (current.planetLife === "off" && next.planetLife !== "off") {
      next.lifeSince = app.timestamp();
      tx.update(planet)
        .set({ livedTo: app.timestamp() })
        .where(and(eq(planet.ownerId, app.ownerId), isNotNull(planet.livedTo)))
        .run();
    }
    // What changed is recorded, never the address itself.
    if (values.bookSearch !== undefined && values.bookSearch !== current.bookSearch) {
      app.audit(tx, values.bookSearch ? "settings.book_search_on" : "settings.book_search_off", null);
    }
    if (values.lookupContact !== undefined && values.lookupContact !== current.lookupContact) {
      app.audit(
        tx,
        values.lookupContact ? "settings.lookup_contact_set" : "settings.lookup_contact_cleared",
        null,
      );
    }
    if (values.imageSearch !== undefined && values.imageSearch !== current.imageSearch) {
      app.audit(tx, "settings.image_search_changed", null);
    }
    tx.insert(readerSettings)
      .values(next)
      .onConflictDoUpdate({ target: readerSettings.ownerId, set: next })
      .run();
    return present(next);
  });
}

export const settingsRoutes = [
  route("GET /settings", {}, ({ app }) => getSettings(app)),
  route("PATCH /settings", { input: settingsChange }, async ({ app, input }) => {
    const settings = await changeSettings(app, input);
    // Nothing fetched while search was on is served after it is turned off.
    if (!settings.bookSearch) {
      forgetLookups(app);
      forgetArticles(app);
    }
    return settings;
  }),
];
