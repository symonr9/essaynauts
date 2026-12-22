import "server-only";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import { lookupCoverResponse } from "@/features/library/server/covers";
import { lookupKey, MAX_PAGES } from "../shared/lookup";
import { lookupDetails, searchBooks } from "./open-library";

const searchText = z.string().trim().min(1, "Type a title, an author or an ISBN.").max(200);

export const lookupRoutes = [
  route("GET /lookup/books", {}, ({ app, query }) => {
    const text = searchText.safeParse(query.get("q") ?? "");
    if (!text.success) throw new AppError("invalid_input", 400, text.error.issues[0]!.message);
    const page = Number(query.get("page") ?? 1);
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGES)
      throw new AppError("invalid_input", 400, "That page of results does not exist.");
    return searchBooks(app, text.data, page);
  }),
  route("GET /lookup/details", {}, ({ app, query }) => {
    const key = lookupKey.safeParse(query.get("work") ?? "");
    if (!key.success) throw new AppError("invalid_input", 400, key.error.issues[0]!.message);
    return lookupDetails(app, key.data);
  }),
  route("GET /lookup/covers/:id", {}, ({ app, params }) => {
    if (!/^[1-9]\d{0,9}$/.test(params.id ?? ""))
      throw new AppError("not_found", 404, "That cover does not exist.");
    return lookupCoverResponse(app, Number(params.id));
  }),
];
