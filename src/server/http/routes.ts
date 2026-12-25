import "server-only";
import { answerRoutes } from "@/features/answers/server/routes";
import { backupRoutes } from "@/features/backup/server/routes";
import { connectionRoutes } from "@/features/connections/server/routes";
import { essayRoutes } from "@/features/essays/server/routes";
import { homeRoutes } from "@/features/home/server/summary";
import { importRoutes } from "@/features/imports/server/routes";
import { libraryRoutes } from "@/features/library/server/routes";
import { lookupRoutes } from "@/features/lookup/server/routes";
import { noteImportRoutes } from "@/features/note-import/server/routes";
import { noteRoutes } from "@/features/notes/server/routes";
import { promptRoutes } from "@/features/prompts/server/routes";
import { searchRoutes } from "@/features/search/server/routes";
import { settingsRoutes } from "@/features/settings/server/settings";
import { storageCheckRoutes } from "@/features/storage-check/server/storage-check";
import { wordRoutes } from "@/features/words/server/routes";
import { worldRoutes } from "@/features/worlds/server/routes";
import type { Route } from "./api";
import { unsavedRoutes } from "./unsaved";

/** Every browser-facing operation. A route listed here always passes the session and origin checks. */
export const routes: Route[] = [
  ...settingsRoutes,
  ...backupRoutes,
  ...storageCheckRoutes,
  ...essayRoutes,
  ...libraryRoutes,
  ...lookupRoutes,
  ...noteRoutes,
  ...noteImportRoutes,
  ...importRoutes,
  ...connectionRoutes,
  ...searchRoutes,
  ...answerRoutes,
  ...wordRoutes,
  ...promptRoutes,
  ...worldRoutes,
  ...homeRoutes,
  ...unsavedRoutes,
];
