import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/lora";
import "@fontsource-variable/lora/wght-italic.css";
import { NOTES_PER_PLANT, PLANET_CAPACITY, WORKS_PER_PLANET } from "@/features/worlds/shared/growth";
import { BALANCED } from "@/features/worlds/shared/tuning";
import "./globals.css";
import "./styles/ui.css";
import "./styles/lists.css";
import "./styles/pages.css";
import "./styles/shell.css";
import "./styles/essay.css";
import "./styles/home.css";
import "./styles/journal.css";
import "./styles/planets.css";
import "./styles/note-import.css";
import { SettingsProvider } from "@/features/settings/client/settings-context";
import { getSettings } from "@/features/settings/server/settings";
import { getStartup } from "@/server/platform/app";
import { Shell } from "./shell/shell";

export const metadata: Metadata = {
  title: { default: "Essaynauts", template: "%s | Essaynauts" },
  description: "Keep what you love and write about it.",
};

export const dynamic = "force-dynamic";

function Gate({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="gate">
      <h1>{title}</h1>
      {children}
    </main>
  );
}

interface LayoutProps {
  children: ReactNode;
  /** The @window folder: one item shown over the page the reader came from. */
  window: ReactNode;
}

export default async function RootLayout({ children, window: item }: LayoutProps) {
  const startup = getStartup();
  const session = (await cookies()).get(startup.sessions.cookie)?.value;
  const allowed = startup.sessions.isActive(session);
  const settings =
    allowed && startup.status === "ready"
      ? getSettings(startup.app)
      : ({
          theme: "night",
          motion: "system",
          completionMinimum: 500,
          welcomed: false,
          railCollapsed: false,
          sidebarStartsOpen: true,
          bookSearch: true,
          lookupContact: null,
          imageSearch: "google",
          quoteCovers: true,
          noteCovers: true,
          autoSources: true,
          worlds: BALANCED,
          worksPerPlanet: WORKS_PER_PLANET,
          notesPerPlant: NOTES_PER_PLANT,
          planetCapacity: PLANET_CAPACITY,
          planetLife: "normal",
          evolves: true,
        } as const);
  return (
    <html lang="en" data-theme={settings.theme} data-motion={settings.motion}>
      <body>
        {!allowed ? (
          <Gate title="Open Essaynauts from its icon">
            <p>This tab lost its connection to Essaynauts.</p>
            <p className="quiet">Open it again from the Start menu or the tray icon.</p>
          </Gate>
        ) : startup.status === "failed" ? (
          <Gate title="Your library couldn’t be opened">
            <p>{startup.message}</p>
            {startup.recoveryCopy && (
              <p>
                There’s a checked copy of your library called <strong>{startup.recoveryCopy}</strong>. To find
                it, choose Open data folder from the tray icon, then open the recovery folder.
              </p>
            )}
            <p className="quiet">
              {startup.code === "upgrade_failed" && startup.recoveryCopy
                ? "To keep writing now, quit from the tray and install the version you used before. It can still open your library."
                : startup.code === "restore_unfinished"
                  ? "The library you had before is kept in the recovery folder inside your data folder."
                  : "Nothing was replaced. Quit from the tray, fix the cause, then open Essaynauts again."}
            </p>
            <p className="small quiet">Reference: {startup.code}</p>
          </Gate>
        ) : (
          <SettingsProvider initial={settings}>
            <Shell profileLabel={startup.profile.label} item={item}>
              {children}
            </Shell>
          </SettingsProvider>
        )}
      </body>
    </html>
  );
}
