import "server-only";
import { z } from "zod";
import { AppError, notFound } from "@/server/errors";
import { route } from "@/server/http/api";
import { readDown } from "@/server/db/query";
import {
  bookChange,
  bookInput,
  editionChange,
  newEditionInput,
  SORTS,
  type Sort,
  type Status,
  STATUSES,
  tagInput,
  tagManyInput,
  TAGGED,
  type Tagged,
} from "../shared/library";
import { MEDIUM_OPTIONS, TALK_KINDS } from "../shared/media";
import {
  addEdition,
  changeBook,
  changeEdition,
  createBook,
  finishedYears,
  getBook,
  listBooks,
  listDiscoveries,
  reveal,
  setHidden,
} from "./books";
import { mergeInput } from "../shared/merge";
import { mergeBooks, previewMerge } from "./merge";
import { addTag, deleteTag, listTags, removeTag, renameTag, tagMany } from "./tags";
import { coverCropChange, readCrop } from "../shared/cover-crop";
import { coverFromOpenLibrary, coverResponse, cropCover, removeCover, uploadCover } from "./covers";
import { readLimited } from "@/server/http/api";
import { MAX_IMAGE_BYTES } from "@/features/essays/server/images";
import { coverFromLookup } from "@/features/lookup/shared/lookup";
import { withWorlds } from "@/features/worlds/server/worlds";
import { WORLD_KINDS, type WorldKind } from "@/features/worlds/shared/worlds";

const oneOf = <Value extends string>(options: readonly { value: Value }[], value: string | null) =>
  options.find((option) => option.value === value)?.value ?? null;

function tagged(kind: string | undefined): Tagged {
  const found = z.enum(TAGGED).safeParse(kind);
  if (!found.success) throw notFound("page");
  return found.data;
}

export const libraryRoutes = [
  route("GET /books", {}, ({ app, query }) => {
    const page = listBooks(app, {
      search: (query.get("q") ?? "").trim().slice(0, 200),
      status: oneOf<Status>(STATUSES, query.get("status")),
      tagId: query.get("tag"),
      sort: oneOf<Sort>(SORTS, query.get("sort")) ?? "recent",
      down: readDown(query),
      hidden: query.get("hidden") === "1",
      kind: oneOf<WorldKind>(WORLD_KINDS, query.get("kind")) ?? "all",
      medium: oneOf(MEDIUM_OPTIONS, query.get("medium")),
      form: oneOf(TALK_KINDS, query.get("form")),
      year: /^\d{4}$/.exec(query.get("year") ?? "")?.[0] ?? null,
      except: query.get("except"),
      after: query.get("after"),
    });
    // Lists that only name books leave the art out.
    return query.get("worlds") === "1" ? withWorlds(app, page) : page;
  }),
  route("POST /books", { input: bookInput }, ({ app, input }) => createBook(app, input)),
  route("GET /books/:id", {}, ({ app, params }) => getBook(app, params.id!)),
  route("PATCH /books/:id", { input: bookChange }, ({ app, params, input }) =>
    changeBook(app, params.id!, input),
  ),
  route("GET /books/:id/cover", {}, ({ app, params }) => coverResponse(app, params.id!)),
  route(
    "PUT /books/:id/cover",
    { raw: true, maxBytes: MAX_IMAGE_BYTES },
    async ({ app, params, query, request }) => {
      const asked = query.get("crop");
      const crop = asked === null ? undefined : (readCrop(asked) ?? undefined);
      if (asked !== null && !crop)
        throw new AppError("invalid_input", 400, "That crop goes outside the picture.");
      const bytes = Buffer.from(await readLimited(request, MAX_IMAGE_BYTES));
      return uploadCover(app, params.id!, bytes, query.get("from") === "page", crop);
    },
  ),
  route("PUT /books/:id/cover/crop", { input: coverCropChange }, ({ app, params, input }) =>
    cropCover(app, params.id!, input),
  ),
  route("DELETE /books/:id/cover", {}, ({ app, params }) => removeCover(app, params.id!)),
  route("POST /books/:id/cover/lookup", { input: coverFromLookup }, ({ app, params, input }) =>
    coverFromOpenLibrary(app, params.id!, input.coverId, input.crop),
  ),
  route("GET /finished-years", {}, ({ app }) => finishedYears(app)),
  route("GET /books/:id/merge/:from", {}, ({ app, params }) => previewMerge(app, params.id!, params.from!)),
  route("POST /books/:id/merge", { input: mergeInput }, ({ app, params, input }) =>
    mergeBooks(app, params.id!, input),
  ),
  route("POST /books/:id/hide", {}, ({ app, params }) => setHidden(app, params.id!, true)),
  route("POST /books/:id/unhide", {}, ({ app, params }) => setHidden(app, params.id!, false)),
  route("POST /books/:id/editions", { input: newEditionInput }, ({ app, params, input }) =>
    addEdition(app, params.id!, input),
  ),
  route("PUT /editions/:id", { input: editionChange }, ({ app, params, input }) =>
    changeEdition(app, params.id!, input),
  ),
  route("GET /discoveries", {}, ({ app }) => listDiscoveries(app)),
  route("POST /discoveries/reveal", {}, ({ app }) => reveal(app, null)),
  route("POST /discoveries/:id/reveal", {}, ({ app, params }) => reveal(app, params.id!)),
  route("GET /tags", {}, ({ app }) => ({ tags: listTags(app) })),
  route("PATCH /tags/:id", { input: tagInput }, ({ app, params, input }) =>
    renameTag(app, params.id!, input.name),
  ),
  route("DELETE /tags/:id", {}, ({ app, params }) => deleteTag(app, params.id!)),
  route("POST /tagged/:kind", { input: tagManyInput }, ({ app, params, input }) =>
    tagMany(app, tagged(params.kind), input),
  ),
  route("POST /tagged/:kind/:id", { input: tagInput }, async ({ app, params, input }) => ({
    tags: await addTag(app, tagged(params.kind), params.id!, input.name),
  })),
  route("DELETE /tagged/:kind/:id/:tag", {}, async ({ app, params }) => ({
    tags: await removeTag(app, tagged(params.kind), params.id!, params.tag!),
  })),
];
