import "server-only";
import { calendarDate } from "@/features/library/shared/library";
import { AppError } from "@/server/errors";
import { readLimited, route } from "@/server/http/api";
import { CSV_LIMITS } from "../shared/csv";
import { approveInput, choiceInput, ROW_KINDS, type RowKind } from "../shared/imports";
import {
  applyImport,
  chooseRows,
  currentImport,
  endImport,
  getImport,
  listRows,
  previewImport,
} from "./imports";

export const importRoutes = [
  route("POST /imports", { raw: true }, async ({ app, query, request }) => {
    const given = query.get("exported");
    const date = given ? calendarDate.safeParse(given) : null;
    if (date && !date.success) throw new AppError("invalid_input", 400, "Enter a real date for the export.");
    const bytes = await readLimited(request, CSV_LIMITS.bytes);
    return previewImport(app, bytes, date?.data ?? null);
  }),
  route("GET /imports/current", {}, ({ app }) => currentImport(app)),
  route("GET /imports/:id", {}, ({ app, params }) => getImport(app, params.id!)),
  route("GET /imports/:id/rows", {}, ({ app, params, query }) =>
    listRows(
      app,
      params.id!,
      query.getAll("kind").filter((kind): kind is RowKind => Object.hasOwn(ROW_KINDS, kind)),
      Number(query.get("after")) || 0,
    ),
  ),
  route("POST /imports/:id/choices", { input: choiceInput }, ({ app, params, input }) =>
    chooseRows(app, params.id!, input),
  ),
  route("POST /imports/:id/apply", { input: approveInput }, ({ app, params, input }) =>
    applyImport(app, params.id!, input.generation),
  ),
  route("POST /imports/:id/end", {}, ({ app, params }) => endImport(app, params.id!)),
];
