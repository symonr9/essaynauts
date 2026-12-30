import "server-only";
import { z } from "zod";
import { notFound } from "@/server/errors";
import { route } from "@/server/http/api";
import { LINKABLE, linkInput, reflectionChange, reflectionInput } from "../shared/connections";
import { exportWriting } from "./export";
import { addLink, listLinks, type RecordRef, removeLink } from "./links";
import { changeReflection, createReflection, deleteReflection, listReflections } from "./reflections";

/** Room for a long reflection with every passage it can hold. */
const maxBytes = 4 * 1024 * 1024;

function recordOf(kind: string | null | undefined, id: string | null | undefined): RecordRef {
  const found = z.enum(LINKABLE).safeParse(kind);
  if (!found.success || !id) throw notFound("page");
  return { kind: found.data, id };
}

export const connectionRoutes = [
  route("GET /linked/:kind/:id", {}, ({ app, params, query }) =>
    listLinks(app, recordOf(params.kind, params.id), query.get("after")),
  ),
  route("POST /linked/:kind/:id", { input: linkInput }, ({ app, params, input }) =>
    addLink(app, recordOf(params.kind, params.id), input),
  ),
  route("DELETE /linked/:kind/:id/:link", {}, ({ app, params }) =>
    removeLink(app, recordOf(params.kind, params.id), params.link!),
  ),
  route("GET /reflections", {}, ({ app, query }) =>
    listReflections(
      app,
      query.get("kind") ? recordOf(query.get("kind"), query.get("id")) : null,
      query.get("after"),
    ),
  ),
  route("POST /reflections", { input: reflectionInput, maxBytes }, ({ app, input }) =>
    createReflection(app, input),
  ),
  route("PATCH /reflections/:id", { input: reflectionChange, maxBytes }, ({ app, params, input }) =>
    changeReflection(app, params.id!, input),
  ),
  route("DELETE /reflections/:id", {}, ({ app, params }) => deleteReflection(app, params.id!)),
  route("POST /export/writing", {}, ({ app }) => exportWriting(app)),
];
