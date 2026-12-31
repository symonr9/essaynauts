import "server-only";
import { z } from "zod";
import { route } from "@/server/http/api";
import { summariesOf } from "@/features/library/server/books";
import { offerInput, type OfferPage, saveInput } from "../shared/prompts";
import {
  listSavedPrompts,
  offerPrompt,
  removeSavedPrompt,
  restoreAside,
  savePrompt,
  setAside,
} from "./prompts";

const asideInput = z.strictObject({ dismissed: z.boolean() });

export const promptRoutes = [
  route("POST /prompts/next", { input: offerInput }, async ({ app, input }): Promise<OfferPage> => {
    const offer = await offerPrompt(app, input);
    return { ...offer, cards: summariesOf(app, offer.prompt?.books.map(({ id }) => id) ?? []) };
  }),
  route("PATCH /prompts/:key", { input: asideInput }, ({ app, params, input }) =>
    setAside(app, params.key!, input.dismissed),
  ),
  route("DELETE /prompts/aside", {}, ({ app }) => restoreAside(app)),
  route("GET /prompts/saved", {}, ({ app, query }) => listSavedPrompts(app, query.get("after"))),
  route("POST /prompts/saved", { input: saveInput }, ({ app, input }) => savePrompt(app, input)),
  route("DELETE /prompts/saved/:id", {}, ({ app, params }) => removeSavedPrompt(app, params.id!)),
];
