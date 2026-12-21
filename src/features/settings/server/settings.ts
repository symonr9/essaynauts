import "server-only";
import { eq } from "drizzle-orm";
import { readerSettings } from "@/server/db/schema";
import { route } from "@/server/http/api";
import type { App } from "@/server/platform/app";
import { type Settings, settingsChange, type SettingsChange } from "../shared/settings";
import { forgetLookups } from "@/features/lookup/server/open-library";

type Row = typeof readerSettings.$inferSelect;

const defaults = (app: App): Row => ({
  ownerId: app.ownerId,
  revision: 0,
  theme: "night",
  motion: "system",
  completionMinimum: 500,
  welcomedAt: null,
  railCollapsed: false,
  sidebarStartsOpen: true,
  bookSearch: true,
  lookupContact: null,
  updatedAt: app.timestamp(),
});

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
});

export const getSettings = (app: App): Settings => present(read(app));

export async function changeSettings(app: App, change: SettingsChange): Promise<Settings> {
  const { welcomed, ...values } = change;
  return app.write((tx) => {
    const current = read(app);
    const next: Row = {
      ...current,
      ...values,
      welcomedAt: current.welcomedAt ?? (welcomed ? app.timestamp() : null),
      revision: current.revision + 1,
      updatedAt: app.timestamp(),
    };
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
    if (!settings.bookSearch) forgetLookups(app);
    return settings;
  }),
];
