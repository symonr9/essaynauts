import "server-only";
import { z } from "zod";
import { route } from "@/server/http/api";
import { readDown, readPage } from "@/server/db/query";
import {
  draftInput,
  favoriteInput,
  influenceInput,
  type JournalFilter,
  JOURNAL_KINDS,
  JOURNAL_SORTS,
  observationInput,
  presetInput,
  redesignInput,
  seenInput,
} from "../shared/worlds";
import { TIERS } from "../shared/random";
import {
  chooseDesign,
  chooseWorldPreset,
  designLine,
  makeDesign,
  retryDesigns,
  shuffleDesign,
} from "./designs";
import { draftPlanet, redesignPlanet } from "./redesign";
import { getResearch, research, setResearch } from "./research";
import { settle } from "./settle";
import {
  chooseInfluence,
  getEssayWorlds,
  getOrder,
  getSpecimen,
  getSpread,
  getSystem,
  getWorld,
  listHomes,
  listJournal,
  markSeen,
  observe,
  setFavorite,
} from "./worlds";

const oneOf = <Value extends string>(options: readonly { value: Value }[], value: string | null) =>
  options.find((option) => option.value === value)?.value ?? null;
const words = (query: URLSearchParams) => (query.get("q") ?? "").trim().slice(0, 200);

const moment = (value: string | null) => z.iso.datetime().safeParse(value).data ?? null;

function journalFilter(query: URLSearchParams): JournalFilter {
  const kind = oneOf(JOURNAL_KINDS, query.get("kind"));
  return {
    search: words(query),
    kind: kind === "both" ? null : kind,
    bookId: query.get("book"),
    since: moment(query.get("since")),
    until: moment(query.get("until")),
    tier: TIERS.find((tier) => tier === query.get("tier")) ?? null,
    unwritten: query.get("unwritten") === "1",
    favorite: query.get("favorite") === "1",
    sort: oneOf(JOURNAL_SORTS, query.get("sort")) ?? "found",
    down: readDown(query),
  };
}

export const worldRoutes = [
  route("POST /worlds/settle", {}, ({ app }) => settle(app)),
  route("GET /designs", {}, ({ app }) => designLine(app)),
  route("POST /designs/next", {}, ({ app }) => makeDesign(app)),
  route("POST /designs/retry", {}, ({ app }) => retryDesigns(app)),
  route("PUT /worlds/:id/preset", { input: presetInput }, ({ app, params, input }) =>
    chooseWorldPreset(app, params.id!, input.preset),
  ),
  route("PUT /journal/:id/preset", { input: presetInput }, ({ app, params, input }) =>
    chooseDesign(app, params.id!, input.preset),
  ),
  route("POST /journal/:id/shuffle", {}, ({ app, params }) => shuffleDesign(app, params.id!)),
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
  route("GET /journal", {}, ({ app, query }) =>
    listJournal(app, { ...journalFilter(query), after: query.get("after") }),
  ),
  route("GET /spreads", {}, ({ app, query }) =>
    getSpread(app, { ...journalFilter(query), page: readPage(query) }),
  ),
  route("GET /spreads/order", {}, ({ app, query }) => getOrder(app, journalFilter(query))),
  route("POST /journal/seen", { input: seenInput }, ({ app, input }) => markSeen(app, input)),
  route("PUT /journal/:id/favorite", { input: favoriteInput }, ({ app, params, input }) =>
    setFavorite(app, params.id!, input),
  ),
  route("GET /homes", {}, ({ app }) => listHomes(app)),
  route("GET /journal/:id", {}, ({ app, params }) => getSpecimen(app, params.id!)),
  route("PUT /journal/:id", { input: observationInput }, ({ app, params, input }) =>
    observe(app, params.id!, input),
  ),
  route("GET /essays/:id/worlds", {}, ({ app, params }) => getEssayWorlds(app, params.id!)),
];
