import "server-only";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import { lookupCoverResponse } from "@/features/library/server/covers";
import { medium } from "@/features/library/shared/media";
import { lookupKey, MAX_PAGES, WORK_KEY } from "../shared/lookup";
import { searchWorks, workDetails } from "./lookup";
import { workCovers } from "./open-library";

const searchText = z.string().trim().min(1).max(200);

export const lookupRoutes = [
  route("GET /lookup/books", {}, ({ app, query }) => {
    const kind = medium.default("book").safeParse(query.get("medium") ?? undefined);
    if (!kind.success) throw new AppError("invalid_input", 400, "Choose a book, movie, TV show or game.");
    const text = searchText.safeParse(query.get("q") ?? "");
    if (!text.success) {
      const what = kind.data === "book" ? "a title, an author or an ISBN" : "a title";
      throw new AppError(
        "invalid_input",
        400,
        `Type ${what}${query.get("q")?.trim() ? ", up to 200 letters" : ""}.`,
      );
    }
    const page = Number(query.get("page") ?? 1);
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGES)
      throw new AppError("invalid_input", 400, "That page of results does not exist.");
    return searchWorks(app, kind.data, text.data, page);
  }),
  route("GET /lookup/details", {}, ({ app, query }) => {
    const key = lookupKey.safeParse(query.get("work") ?? "");
    if (!key.success) throw new AppError("invalid_input", 400, key.error.issues[0]!.message);
    return workDetails(app, key.data);
  }),
  route("GET /lookup/covers", {}, ({ app, query }) => {
    const key = query.get("work") ?? "";
    if (!WORK_KEY.test(key)) throw new AppError("invalid_input", 400, "That is not an Open Library work.");
    return workCovers(app, key);
  }),
  route("GET /lookup/covers/:id", {}, ({ app, params }) => {
    if (!/^[1-9]\d{0,9}$/.test(params.id ?? ""))
      throw new AppError("not_found", 404, "That cover does not exist.");
    return lookupCoverResponse(app, Number(params.id));
  }),
];
