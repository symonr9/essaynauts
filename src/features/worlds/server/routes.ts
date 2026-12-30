import "server-only";
import { z } from "zod";
import { route } from "@/server/http/api";
import { readDown } from "@/server/db/query";
import {
  draftInput,
  influenceInput,
  JOURNAL_SORTS,
  observationInput,
  presetInput,
  redesignInput,
} from "../shared/worlds";
import {
  chooseFloraPreset,
  choosePreset,
  chooseWorldPreset,
  designLine,
  makeDesign,
  retryDesigns,
} from "./designs";
import { draftPlanet, redesignPlanet } from "./redesign";
import { getResearch, research, setResearch } from "./research";
import { settle } from "./settle";
import { listWonders } from "./wonders";
import {
  chooseInfluence,
  getEssayWorlds,
  getSpecimen,
  getSystem,
  getWorld,
  listHomes,
  listJournal,
  observe,
} from "./worlds";

const oneOf = <Value extends string>(options: readonly { value: Value }[], value: string | null) =>
  options.find((option) => option.value === value)?.value ?? null;
const words = (query: URLSearchParams) => (query.get("q") ?? "").trim().slice(0, 200);

const moment = (value: string | null) => z.iso.datetime().safeParse(value).data ?? null;

const journalQuery = (query: URLSearchParams) => ({
  search: words(query),
  bookId: query.get("book"),
  since: moment(query.get("since")),
  until: moment(query.get("until")),
  sort: oneOf(JOURNAL_SORTS, query.get("sort")) ?? "found",
  down: readDown(query),
  after: query.get("after"),
});

export const worldRoutes = [
  route("POST /worlds/settle", {}, ({ app }) => settle(app)),
  route("GET /designs", {}, ({ app }) => designLine(app)),
  route("POST /designs/next", {}, ({ app }) => makeDesign(app)),
  route("POST /designs/retry", {}, ({ app }) => retryDesigns(app)),
  route("PUT /essays/:id/preset", { input: presetInput }, ({ app, params, input }) =>
    choosePreset(app, params.id!, input.preset),
  ),
  route("PUT /worlds/:id/preset", { input: presetInput }, ({ app, params, input }) =>
    chooseWorldPreset(app, params.id!, input.preset),
  ),
  route("POST /journal/:id/preset", {}, ({ app, params }) => chooseFloraPreset(app, params.id!)),
  route("GET /worlds/:id", {}, ({ app, params }) => getWorld(app, params.id!)),
  route("POST /worlds/:id/draft", { input: draftInput }, ({ app, params, input }) =>
    draftPlanet(app, params.id!, input),
  ),
  route("PUT /worlds/:id", { input: redesignInput }, ({ app, params, input }) =>
    redesignPlanet(app, params.id!, input),
  ),
  route("GET /worlds/:id/research", {}, ({ app, params }) => getResearch(app, params.id!)),
  route("POST /worlds/:id/research", {}, ({ app, params, request }) => research(app, params.id!, request)),
  route("DELETE /worlds/:id/research", {}, ({ app, params }) => setResearch(app, params.id!, null)),
  route("PUT /worlds/:id/influence", { input: influenceInput }, ({ app, params, input }) =>
    chooseInfluence(app, params.id!, input),
  ),
  route("GET /worlds/:id/system", {}, ({ app, params }) => getSystem(app, params.id!)),
  route("GET /journal", {}, ({ app, query }) => {
    const kind = query.get("kind");
    return listJournal(app, {
      ...journalQuery(query),
      kind: kind === "flora" || kind === "fauna" ? kind : null,
    });
  }),
  route("GET /wonders", {}, ({ app, query }) => listWonders(app, journalQuery(query))),
  route("GET /homes", {}, ({ app }) => listHomes(app)),
  route("GET /journal/:id", {}, ({ app, params }) => getSpecimen(app, params.id!)),
  route("PUT /journal/:id", { input: observationInput }, ({ app, params, input }) =>
    observe(app, params.id!, input),
  ),
  route("GET /essays/:id/worlds", {}, ({ app, params }) => getEssayWorlds(app, params.id!)),
];
