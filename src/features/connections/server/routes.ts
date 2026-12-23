import "server-only";
import { z } from "zod";
import { notFound } from "@/server/errors";
import { route } from "@/server/http/api";
import {
  LINKABLE,
  linkInput,
  reflectionChange,
  reflectionInput,
  subjectChange,
  subjectInput,
} from "../shared/connections";
import { exportWriting } from "./export";
import { addLink, listLinks, type RecordRef, removeLink } from "./links";
import { changeReflection, createReflection, deleteReflection, listReflections } from "./reflections";
import { changeSubject, createSubject, deleteSubject, getSubject, listSubjects } from "./subjects";

/** Room for a long reflection with every passage it can hold. */
const maxBytes = 4 * 1024 * 1024;
const searchOf = (query: URLSearchParams) => (query.get("q") ?? "").trim().slice(0, 200);

function recordOf(kind: string | null | undefined, id: string | null | undefined): RecordRef {
  const found = z.enum(LINKABLE).safeParse(kind);
  if (!found.success || !id) throw notFound("page");
  return { kind: found.data, id };
}

export const connectionRoutes = [
  route("GET /subjects", {}, ({ app, query }) => listSubjects(app, searchOf(query), query.get("after"))),
  route("POST /subjects", { input: subjectInput }, ({ app, input }) => createSubject(app, input.name)),
  route("GET /subjects/:id", {}, ({ app, params }) => getSubject(app, params.id!)),
  route("PATCH /subjects/:id", { input: subjectChange }, ({ app, params, input }) =>
    changeSubject(app, params.id!, input),
  ),
  route("DELETE /subjects/:id", {}, ({ app, params }) => deleteSubject(app, params.id!)),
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
