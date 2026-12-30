import "server-only";
import { route } from "@/server/http/api";
import { addInput, openInput, reviewInput, sortInput, undoInput } from "../shared/import";
import { draftInput } from "../shared/draft";
import { headsInput, runInput, sourcesInput } from "../shared/sources";
import { readDraft, saveDraft } from "./drafts";
import { addNotes, undoNotes } from "./import";
import { openReview, saveReview, startReview } from "./reviews";
import { letGo, listSources, readPasted, resume, retryReview, startRun, stopReview, stopRun } from "./runs";
import { clearSources, dropSource, nameSources, saveSources } from "./sources";

/** Letters outside English take up to three bytes, and a review can repeat a chapter on every Note. */
const maxBytes = 2 * 1024 * 1024;
/** A review also holds the suggested repairs, so a word can be in it twice. */
const maxReviewBytes = 2 * maxBytes;
/** The box holds the text, and its sources hold it once more. */
const maxDraftBytes = 3 * maxBytes;

export const noteImportRoutes = [
  route("POST /note-import/sort", { input: sortInput, maxBytes }, ({ app, input, request }) =>
    startReview(app, input, request),
  ),
  route("POST /note-import", { input: addInput, maxBytes }, ({ app, input }) => addNotes(app, input)),
  route("GET /note-import/sources", {}, ({ app }) => listSources(app)),
  route("POST /note-import/sources", { input: sourcesInput, maxBytes }, async ({ app, input }) => {
    await saveSources(app, input);
    return listSources(app);
  }),
  route("DELETE /note-import/sources", {}, async ({ app }) => {
    letGo(app, null);
    await clearSources(app);
    return listSources(app);
  }),
  route("GET /note-import/draft", {}, ({ app }) => readDraft(app)),
  route("PUT /note-import/draft", { input: draftInput, maxBytes: maxDraftBytes }, ({ app, input }) =>
    saveDraft(app, input),
  ),
  route("POST /note-import/sources/names", { input: headsInput, maxBytes }, ({ app, input, request }) =>
    nameSources(app, input, request),
  ),
  route("POST /note-import/run", { input: runInput }, ({ app, input }) => startRun(app, input.isPlain)),
  route("DELETE /note-import/run", {}, ({ app }) => stopRun(app)),
  route("POST /note-import/resume", {}, ({ app }) => resume(app)),
  route("GET /note-import/sources/:id/text", {}, ({ app, params }) => readPasted(app, params.id!)),
  route("POST /note-import/sources/:id/sort", { input: runInput }, ({ app, params, input }) =>
    retryReview(app, params.id!, input.isPlain),
  ),
  route("POST /note-import/sources/:id/stop", {}, ({ app, params }) => stopReview(app, params.id!)),
  route("POST /note-import/sources/:id/open", { input: openInput }, ({ app, params, input }) =>
    openReview(app, params.id!, input.editor),
  ),
  route(
    "PUT /note-import/sources/:id",
    { input: reviewInput, maxBytes: maxReviewBytes },
    ({ app, params, input }) => saveReview(app, params.id!, input),
  ),
  route("DELETE /note-import/sources/:id", {}, async ({ app, params }) => {
    letGo(app, params.id!);
    await dropSource(app, params.id!);
    return listSources(app);
  }),
  route("POST /note-import/undo", { input: undoInput }, ({ app, input }) => undoNotes(app, input)),
];
