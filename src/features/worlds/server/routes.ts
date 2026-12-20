import "server-only";
import { z } from "zod";
import { STATUSES } from "@/features/library/shared/library";
import { route } from "@/server/http/api";
import { influenceInput, JOURNAL_SORTS, observationInput, WORLD_KINDS, WORLD_SORTS } from "../shared/worlds";
import { settle } from "./settle";
import {
  chooseInfluence,
  getEssayWorlds,
  getSpecimen,
  getSystem,
  getWorld,
  listHomes,
  listJournal,
  listWorlds,
  observe,
} from "./worlds";

const oneOf = <Value extends string>(options: readonly { value: Value }[], value: string | null) =>
  options.find((option) => option.value === value)?.value ?? null;
const words = (query: URLSearchParams) => (query.get("q") ?? "").trim().slice(0, 200);

const moment = (value: string | null) => z.iso.datetime().safeParse(value).data ?? null;

export const worldRoutes = [
  route("POST /worlds/settle", {}, ({ app }) => settle(app)),
  route("GET /worlds", {}, ({ app, query }) =>
    listWorlds(app, {
      search: words(query),
      status: oneOf(STATUSES, query.get("status")),
      kind: oneOf(WORLD_KINDS, query.get("kind")) ?? "all",
      sort: oneOf(WORLD_SORTS, query.get("sort")) ?? "added",
      after: query.get("after"),
    }),
  ),
  route("GET /worlds/:id", {}, ({ app, params }) => getWorld(app, params.id!)),
  route("PUT /worlds/:id/influence", { input: influenceInput }, ({ app, params, input }) =>
    chooseInfluence(app, params.id!, input),
  ),
  route("GET /worlds/:id/system", {}, ({ app, params }) => getSystem(app, params.id!)),
  route("GET /journal", {}, ({ app, query }) => {
    const kind = query.get("kind");
    return listJournal(app, {
      search: words(query),
      kind: kind === "flora" || kind === "fauna" ? kind : null,
      bookId: query.get("book"),
      since: moment(query.get("since")),
      until: moment(query.get("until")),
      sort: oneOf(JOURNAL_SORTS, query.get("sort")) ?? "found",
      after: query.get("after"),
    });
  }),
  route("GET /homes", {}, ({ app }) => listHomes(app)),
  route("GET /journal/:id", {}, ({ app, params }) => getSpecimen(app, params.id!)),
  route("PUT /journal/:id", { input: observationInput }, ({ app, params, input }) =>
    observe(app, params.id!, input),
  ),
  route("GET /essays/:id/worlds", {}, ({ app, params }) => getEssayWorlds(app, params.id!)),
];
