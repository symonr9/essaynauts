import "server-only";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import { lookupCoverResponse } from "@/features/library/server/covers";
import { TYPES } from "@/features/essays/server/images";
import { medium } from "@/features/library/shared/media";
import { articleInput, isSearched, lookupKey, MAX_PAGES, WORK_KEY } from "../shared/lookup";
import { articlePicture, readArticle } from "./article";
import { listEpisodes } from "./episodes";
import { searchWorks, workDetails } from "./lookup";
import { workCovers } from "./open-library";

const searchText = z.string().trim().min(1).max(200);

export const lookupRoutes = [
  route("GET /lookup/books", {}, ({ app, query }) => {
    const kind = medium.default("book").safeParse(query.get("medium") ?? undefined);
    if (!kind.success || !isSearched(kind.data))
      throw new AppError("invalid_input", 400, "Choose a book, movie, TV show, game or podcast.");
    const text = searchText.safeParse(query.get("q") ?? "");
    if (!text.success) {
      const what =
        kind.data === "book"
          ? "a title, an author or an ISBN"
          : kind.data === "talk"
            ? "a title or a host"
            : "a title";
      throw new AppError(
        "invalid_input",
        400,
        `Type ${what}${query.get("q")?.trim() ? ", up to 200 letters" : ""}.`,
      );
    }
    const page = Number(query.get("page") ?? 1);
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGES)
      throw new AppError("invalid_input", 400, "There are no more results.");
    return searchWorks(app, kind.data, text.data, page);
  }),
  // A POST, so the address of what someone reads stays out of any record of requests.
  route("POST /lookup/article", { input: articleInput }, ({ app, input, request }) =>
    readArticle(app, input, request.signal),
  ),
  route("GET /lookup/article/pictures/:id", {}, async ({ app, params, request }) => {
    const picture = await articlePicture(app, params.id!, request.signal);
    return new Response(new Uint8Array(picture.bytes), {
      headers: { "content-type": TYPES[picture.extension], "cache-control": "no-store" },
    });
  }),
  route("GET /lookup/episodes", {}, ({ app, query }) => {
    const after = Number(query.get("after") ?? 0);
    if (!Number.isInteger(after) || after < 0)
      throw new AppError("invalid_input", 400, "There are no more episodes.");
    return listEpisodes(app, query.get("book") ?? "", (query.get("q") ?? "").trim().slice(0, 200), after);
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
      throw new AppError("not_found", 404, "Couldn’t find that cover.");
    return lookupCoverResponse(app, Number(params.id));
  }),
];
