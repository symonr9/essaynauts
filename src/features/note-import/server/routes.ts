import "server-only";
import { route } from "@/server/http/api";
import { addInput, sortInput, undoInput } from "../shared/import";
import { addNotes, propose, undoNotes } from "./import";

/** Letters outside English take up to three bytes, and a review can repeat a chapter on every Note. */
const maxBytes = 2 * 1024 * 1024;

export const noteImportRoutes = [
  route("POST /note-import/sort", { input: sortInput, maxBytes }, ({ app, input, request }) =>
    propose(app, input, request),
  ),
  route("POST /note-import", { input: addInput, maxBytes }, ({ app, input }) => addNotes(app, input)),
  route("POST /note-import/undo", { input: undoInput }, ({ app, input }) => undoNotes(app, input)),
];
