import "server-only";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import { readDown } from "@/server/db/query";
import { draftIds, emptyTrashInput } from "@/server/trash";
import {
  highlightChange,
  highlightInput,
  KINDS,
  noteChange,
  noteDeleteInput,
  noteInput,
  noteMoveInput,
  quoteScope,
} from "../shared/notes";
import {
  addHighlight,
  changeHighlight,
  changeNote,
  countNoteTrash,
  createNote,
  deleteNotes,
  emptyNoteTrash,
  getNote,
  listNotes,
  listQuotes,
  moveNote,
  moveNotes,
  removeHighlight,
} from "./notes";

/** A long passage with its commentary. */
const maxBytes = 4 * 1024 * 1024;
const searchOf = (query: URLSearchParams) => (query.get("q") ?? "").trim().slice(0, 200);

export const noteRoutes = [
  route("GET /notes", {}, ({ app, query }) =>
    listNotes(app, {
      search: searchOf(query),
      kind: KINDS.find((kind) => kind.value === query.get("kind"))?.value ?? null,
      tagId: query.get("tag"),
      bookId: query.get("book"),
      sort: query.get("sort") === "added" ? "added" : "recent",
      down: readDown(query),
      view: query.get("view") === "trash" ? "trash" : "active",
      after: query.get("after"),
      ...(/^[1-9]$/.test(query.get("limit") ?? "") && { limit: Number(query.get("limit")) }),
    }),
  ),
  route("POST /notes", { input: noteInput, maxBytes }, ({ app, input }) => createNote(app, input)),
  route("POST /notes/delete", { input: noteDeleteInput }, ({ app, input }) => deleteNotes(app, input)),
  route("POST /notes/trash", { input: noteMoveInput }, ({ app, input }) =>
    moveNotes(app, input.ids, "trash"),
  ),
  route("POST /notes/restore", { input: noteMoveInput }, ({ app, input }) =>
    moveNotes(app, input.ids, "restore"),
  ),
  route("GET /trash/notes", {}, ({ app, query }) => countNoteTrash(app, draftIds(query))),
  route("POST /trash/notes/empty", { input: emptyTrashInput }, ({ app, input }) =>
    emptyNoteTrash(app, input),
  ),
  route("GET /notes/:id", {}, ({ app, params }) => getNote(app, params.id!)),
  route("PATCH /notes/:id", { input: noteChange, maxBytes }, ({ app, params, input }) =>
    changeNote(app, params.id!, input),
  ),
  route("POST /notes/:id/trash", {}, ({ app, params }) => moveNote(app, params.id!, "trash")),
  route("POST /notes/:id/restore", {}, ({ app, params }) => moveNote(app, params.id!, "restore")),
  route("POST /notes/:id/highlights", { input: highlightInput }, ({ app, params, input }) =>
    addHighlight(app, params.id!, input),
  ),
  route("PATCH /highlights/:id", { input: highlightChange }, ({ app, params, input }) =>
    changeHighlight(app, params.id!, input),
  ),
  route("DELETE /highlights/:id", {}, ({ app, params }) => removeHighlight(app, params.id!)),
  route("GET /quotes", {}, ({ app, query }) => {
    const scope = quoteScope.safeParse(Object.fromEntries(query));
    if (!scope.success) throw new AppError("invalid_input", 400, "That place to look does not exist.");
    return listQuotes(app, searchOf(query), query.get("after"), scope.data);
  }),
];
