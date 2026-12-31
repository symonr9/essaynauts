"use client";

import { api } from "@/ui/api";
import { tellArrived } from "@/ui/changes";
import type { Lived, PlanetsNews } from "../shared/planet-life";
import { nudgeDesigns } from "./design-line";

function hear<Reply extends { changed: boolean; isWaiting: boolean }>(reply: Reply): Reply {
  if (reply.changed) tellArrived();
  if (reply.isWaiting) nudgeDesigns();
  return reply;
}

/** Fill in what happened on these planets, then show it. A failure leaves every log as it was. */
export const live = (ids: string[], since?: string | null): Promise<Lived | null> =>
  api<Lived>("POST", "/planets/live", { ids, since }).then(hear, () => null);

/** The same for a few planets with someone on them, and the latest big moment on any. */
export const planetNews = () => api<PlanetsNews>("POST", "/planets/news").then(hear);
