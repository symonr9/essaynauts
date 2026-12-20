import "server-only";
import { z } from "zod";
import { route } from "./api";

const input = z.strictObject({ tab: z.string().min(8).max(64), dirty: z.boolean() });

/** A tab says whether a form holds text that is not saved, so Quit can ask the reader first. */
export const unsavedRoutes = [
  route("POST /unsaved", { input }, ({ app, input: { tab, dirty } }) => {
    const form = `form:${tab}`;
    if (dirty) app.writers.report(form, tab, true);
    else app.writers.release(form, tab);
    return {};
  }),
];
