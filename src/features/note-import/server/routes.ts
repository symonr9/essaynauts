import "server-only";
import { z } from "zod";
import { readLimited, route } from "@/server/http/api";
import {
  answerInput,
  changeInput,
  cleanInput,
  editInput,
  generationInput,
  GROUPS,
  LIMITS,
  settingsInput,
} from "../shared/review";
import { applyNotes, endImport, undoImport } from "./apply";
import { folderSources, listFolder, openFolder } from "./folder";
import {
  answerWorks,
  changeRows,
  changeSettings,
  currentImport,
  editRow,
  getImport,
  getRow,
  isFilter,
  listAdded,
  listFiles,
  listLooks,
  listPositions,
  listRows,
  listWorks,
  nameBook,
  previewClean,
  type RowQuery,
  startImport,
  undoChange,
} from "./review";
import { HEADER_ROOM, readUpload } from "./upload";

const readQuery = (query: URLSearchParams): RowQuery => {
  const filter = query.get("filter");
  return {
    filter: isFilter(filter) ? filter : "ready",
    search: (query.get("q") ?? "").trim().slice(0, 200),
    group: GROUPS.find(({ value }) => value === query.get("group"))?.value ?? "file",
  };
};
const readAfter = (query: URLSearchParams) => Math.max(0, Math.trunc(Number(query.get("after")) || 0));
const wantsReplace = (query: URLSearchParams) => query.get("replace") === "yes";
/** A list of 10,000 answers, or one Note with a long text and comment. */
const maxBytes = 4 * 1024 * 1024;

export const noteImportRoutes = [
  route("POST /note-imports", { raw: true }, async ({ app, query, request }) =>
    startImport(app, readUpload(await readLimited(request, LIMITS.bytes + HEADER_ROOM)), wantsReplace(query)),
  ),
  route("GET /note-imports/current", {}, ({ app }) => currentImport(app)),
  route("GET /note-imports/folder", {}, ({ app }) => listFolder(app)),
  // Neither request can name a folder, because the server knows the only one it uses.
  route("POST /note-imports/folder/open", { input: z.strictObject({}) }, ({ app }) => openFolder(app)),
  route("POST /note-imports/folder/review", { input: z.strictObject({}) }, ({ app, query }) =>
    startImport(app, folderSources(app), wantsReplace(query)),
  ),
  route("GET /note-imports/:id", {}, ({ app, params }) => getImport(app, params.id!)),
  route("GET /note-imports/:id/rows", {}, ({ app, params, query }) =>
    listRows(app, params.id!, readQuery(query), readAfter(query)),
  ),
  route("GET /note-imports/:id/positions", {}, ({ app, params, query }) =>
    listPositions(app, params.id!, readQuery(query), query.get("key")),
  ),
  route("GET /note-imports/:id/rows/:position", {}, ({ app, params, query }) =>
    getRow(app, params.id!, Number(params.position), readQuery(query)),
  ),
  route("PATCH /note-imports/:id/rows/:position", { input: editInput, maxBytes }, ({ app, params, input }) =>
    editRow(app, params.id!, Number(params.position), input),
  ),
  route("GET /note-imports/:id/works", {}, ({ app, params }) => listWorks(app, params.id!)),
  route("GET /note-imports/:id/looks", {}, ({ app, params }) => listLooks(app, params.id!)),
  route("POST /note-imports/:id/books/:book", { input: z.strictObject({}) }, ({ app, params }) =>
    nameBook(app, params.id!, params.book!),
  ),
  route("POST /note-imports/:id/works", { input: answerInput, maxBytes }, ({ app, params, input }) =>
    answerWorks(app, params.id!, input),
  ),
  route("GET /note-imports/:id/files", {}, ({ app, params }) => listFiles(app, params.id!)),
  route("GET /note-imports/:id/added", {}, ({ app, params, query }) =>
    listAdded(app, params.id!, readAfter(query)),
  ),
  route("POST /note-imports/:id/change", { input: changeInput, maxBytes }, ({ app, params, input }) =>
    changeRows(app, params.id!, input),
  ),
  route("POST /note-imports/:id/clean-up", { input: cleanInput, maxBytes }, ({ app, params, input }) =>
    previewClean(app, params.id!, input),
  ),
  route("POST /note-imports/:id/settings", { input: settingsInput }, ({ app, params, input }) =>
    changeSettings(app, params.id!, input),
  ),
  route("POST /note-imports/:id/undo", { input: generationInput }, ({ app, params, input }) =>
    undoChange(app, params.id!, input.generation),
  ),
  route("POST /note-imports/:id/apply", { input: generationInput }, ({ app, params, input }) =>
    applyNotes(app, params.id!, input.generation),
  ),
  route("POST /note-imports/:id/end", { input: z.strictObject({}) }, ({ app, params }) =>
    endImport(app, params.id!),
  ),
  route("POST /note-imports/:id/trash", { input: z.strictObject({}) }, ({ app, params }) =>
    undoImport(app, params.id!),
  ),
];
