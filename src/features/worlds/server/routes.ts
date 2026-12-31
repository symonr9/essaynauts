import "server-only";
import { z } from "zod";
import { route } from "@/server/http/api";
import { readDown, readPage } from "@/server/db/query";
import {
  draftInput,
  favoriteInput,
  formInput,
  holdInput,
  influenceInput,
  type JournalFilter,
  JOURNAL_KINDS,
  JOURNAL_SORTS,
  observationInput,
  presetInput,
  redesignInput,
  seenInput,
} from "../shared/worlds";
import { MOST_MOVES, placeInput, PLANET_SORTS, planetChange, planetsSeen } from "../shared/planets";
import { liveInput } from "../shared/planet-life";
import { TIERS } from "../shared/random";
import {
  chooseDesign,
  choosePlanetPreset,
  designLine,
  makeDesign,
  retryDesigns,
  shuffleDesign,
} from "./designs";
import { draftPlanet, redesignPlanet } from "./redesign";
import { settleChanges } from "./changing";
import { chooseForm, holdForm } from "./forms";
import { readLog, visitPlanets, visitQuietest } from "./living";
import { getResearch, research, setResearch } from "./research";
import { placeFinds, suggestPlaces } from "./placing";
import {
  changePlanet,
  chooseInfluence,
  getGrowing,
  getNews,
  getPlanet,
  listPlanets,
  seePlanets,
} from "./planets";
import { settle } from "./settle";
import {
  getEssayWorlds,
  getOrder,
  getSpecimen,
  getSpread,
  getRelated,
  getSeries,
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
    planetId: query.get("planet"),
    notOn: query.get("not-on"),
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
  route("POST /worlds/settle", {}, async ({ app }) => {
    await settleChanges(app);
    return settle(app);
  }),
  route("POST /planets/live", { input: liveInput }, ({ app, input }) => visitPlanets(app, input)),
  route("POST /planets/news", {}, ({ app }) => visitQuietest(app)),
  route("GET /planets/:id/log", {}, ({ app, params, query }) =>
    readLog(app, params.id!, { big: query.get("big") === "1", after: query.get("after") }),
  ),
  route("PUT /journal/:id/form", { input: formInput }, ({ app, params, input }) =>
    chooseForm(app, params.id!, input.form),
  ),
  route("PUT /journal/:id/hold", { input: holdInput }, ({ app, params, input }) =>
    holdForm(app, params.id!, input.held),
  ),
  route("GET /designs", {}, ({ app }) => designLine(app)),
  route("POST /designs/next", {}, ({ app }) => makeDesign(app)),
  route("POST /designs/retry", {}, ({ app }) => retryDesigns(app)),
  route("PUT /planets/:id/preset", { input: presetInput }, ({ app, params, input }) =>
    choosePlanetPreset(app, params.id!, input.preset),
  ),
  route("PUT /journal/:id/preset", { input: presetInput }, ({ app, params, input }) =>
    chooseDesign(app, params.id!, input.preset),
  ),
  route("POST /journal/:id/shuffle", {}, ({ app, params }) => shuffleDesign(app, params.id!)),
  route("GET /planets", {}, ({ app, query }) =>
    listPlanets(app, {
      search: words(query),
      favorite: query.get("favorite") === "1",
      room: Math.max(0, Math.min(MOST_MOVES, Math.trunc(Number(query.get("room"))) || 0)),
      sort: oneOf(PLANET_SORTS, query.get("sort")) ?? "found",
      down: readDown(query),
      finds: (query.get("for") ?? "").split(",").filter(Boolean).slice(0, MOST_MOVES),
      after: query.get("after"),
    }),
  ),
  route("POST /planets/place", { input: placeInput }, ({ app, input }) => placeFinds(app, input)),
  route("GET /planets/suggest", {}, ({ app }) => suggestPlaces(app)),
  route("POST /planets/seen", { input: planetsSeen }, ({ app, input }) => seePlanets(app, input)),
  route("GET /planets/:id", {}, ({ app, params }) => getPlanet(app, params.id!)),
  route("PATCH /planets/:id", { input: planetChange }, ({ app, params, input }) =>
    changePlanet(app, params.id!, input),
  ),
  route("GET /plants/:id", {}, ({ app, params }) => getGrowing(app, params.id!)),
  route("GET /news", {}, ({ app }) => getNews(app)),
  route("GET /books/:id/related", {}, ({ app, params }) => getRelated(app, params.id!)),
  route("GET /books/:id/series", {}, ({ app, params }) => getSeries(app, params.id!)),
  route("POST /planets/:id/draft", { input: draftInput }, ({ app, params, input }) =>
    draftPlanet(app, params.id!, input),
  ),
  route("PUT /planets/:id", { input: redesignInput }, ({ app, params, input }) =>
    redesignPlanet(app, params.id!, input),
  ),
  route("GET /books/:id/research", {}, ({ app, params }) => getResearch(app, params.id!)),
  route("POST /books/:id/research", {}, ({ app, params, request }) => research(app, params.id!, request)),
  route("DELETE /books/:id/research", {}, ({ app, params }) => setResearch(app, params.id!, null)),
  route("PUT /planets/:id/influence", { input: influenceInput }, ({ app, params, input }) =>
    chooseInfluence(app, params.id!, input),
  ),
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
