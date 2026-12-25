import "server-only";
import { route } from "@/server/http/api";
import { addInput, sortInput, undoInput } from "../shared/import";
import { headsInput, sortSourcesInput, sourcesInput } from "../shared/sources";
import { addNotes, propose, undoNotes } from "./import";
import {
  clearSources,
  dropSource,
  listSources,
  nameSources,
  openSource,
  saveSources,
  sortSources,
} from "./sources";

/** Letters outside English take up to three bytes, and a review can repeat a chapter on every Note. */
const maxBytes = 2 * 1024 * 1024;

export const noteImportRoutes = [
  route("POST /note-import/sort", { input: sortInput, maxBytes }, ({ app, input, request }) =>
    propose(app, input, request),
  ),
  route("POST /note-import", { input: addInput, maxBytes }, ({ app, input }) => addNotes(app, input)),
  route("GET /note-import/sources", {}, ({ app }) => listSources(app)),
  route("POST /note-import/sources", { input: sourcesInput, maxBytes }, ({ app, input }) =>
    saveSources(app, input),
  ),
  route("DELETE /note-import/sources", {}, ({ app }) => clearSources(app)),
  route("POST /note-import/sources/names", { input: headsInput, maxBytes }, ({ app, input, request }) =>
    nameSources(app, input, request),
  ),
  route("POST /note-import/sources/sort", { input: sortSourcesInput }, ({ app, input, request }) =>
    sortSources(app, input, request),
  ),
  route("GET /note-import/sources/:id", {}, ({ app, params }) => openSource(app, params.id!)),
  route("DELETE /note-import/sources/:id", {}, ({ app, params }) => dropSource(app, params.id!)),
  route("POST /note-import/undo", { input: undoInput }, ({ app, input }) => undoNotes(app, input)),
];
