import "server-only";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import { lookupCoverResponse } from "@/features/library/server/covers";
import { searchBooks } from "./open-library";

const searchText = z.string().trim().min(1, "Type a title, an author or an ISBN.").max(200);

export const lookupRoutes = [
  route("GET /lookup/books", {}, ({ app, query }) => {
    const text = searchText.safeParse(query.get("q") ?? "");
    if (!text.success) throw new AppError("invalid_input", 400, text.error.issues[0]!.message);
    return searchBooks(app, text.data);
  }),
  route("GET /lookup/covers/:id", {}, ({ app, params }) => {
    if (!/^[1-9]\d{0,9}$/.test(params.id ?? ""))
      throw new AppError("not_found", 404, "That cover does not exist.");
    return lookupCoverResponse(app, Number(params.id));
  }),
];
