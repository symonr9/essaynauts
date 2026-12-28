import "server-only";
import { AppError } from "@/server/errors";
import { route } from "@/server/http/api";
import type { App } from "@/server/platform/app";
import { findQuote } from "@/features/notes/server/notes";
import {
  besideInput,
  type BesideReply,
  keptInput,
  MAX_ASKED,
  quotesInput,
  type QuoteSuggestions,
  type RootKind,
  type Search,
  searchInput,
} from "../shared/search";
import { finderOf, type Hit } from "./finder";

const ROOTS: readonly RootKind[] = ["note", "essay", "book", "reflection"];

/** The Quote behind a passage, whether its words, a highlight or the thoughts on it were found. */
const quoteOf = (app: App, { record }: Hit) =>
  record.kind === "note" || record.kind === "highlight" ? findQuote(app, record.kind, record.id) : null;
/** The sidebar is narrow, so it shows fewer results than the page. */
const BESIDE = 12;
/** What appears without being asked for takes less room. */
const WHILE_WRITING = 6;

export const searchRoutes = [
  // The words travel in the body, so they never land in an address or a log.
  route("POST /search", { input: searchInput }, ({ app, input }) => finderOf(app).find(input)),
  /** The same search, as Quotes that can go into the essay with their source. */
  route("POST /search/quotes", { input: quotesInput }, async ({ app, input }): Promise<QuoteSuggestions> => {
    const { hits, byMeaning } = await finderOf(app).hits(
      {
        text: input.text.slice(0, MAX_ASKED),
        essay: input.essay,
        style: "balanced",
        place: "quote",
        book: null,
      },
      8,
    );
    return {
      byMeaning,
      quotes: hits.flatMap((hit) => {
        const quote = quoteOf(app, hit);
        return quote ? [{ ...quote, why: hit.found.why }] : [];
      }),
    };
  }),
  /** The whole library beside an essay, with the Quotes among the results ready to cite. */
  route("POST /search/beside", { input: besideInput }, async ({ app, input }): Promise<BesideReply> => {
    const finder = finderOf(app);
    const { text, essay, writing } = input;
    const search: Search = { text, essay, style: "balanced", place: "", book: null };
    const found = await (writing
      ? finder.closeTo(search, writing.cited, WHILE_WRITING)
      : finder.hits(search, BESIDE));
    const quotes: BesideReply["quotes"] = {};
    for (const hit of found.hits) {
      const quote = quoteOf(app, hit);
      if (quote) quotes[hit.found.id] = quote;
    }
    return { ...finder.replyTo(search, found), quotes };
  }),
  route("POST /search/kept", { input: keptInput }, ({ app, input }) => {
    const finder = finderOf(app);
    return { current: input.passages.every((passage) => finder.holds(passage)) };
  }),
  route("GET /search/status", {}, ({ app }) => finderOf(app).status()),
  route("GET /search/near/:kind/:id", {}, async ({ app, params }) => {
    const kind = ROOTS.find((one) => one === params.kind);
    if (!kind) throw new AppError("invalid_input", 400, "That kind of record cannot be compared.");
    const finder = finderOf(app);
    const hits = await finder.near(kind, params.id!);
    return { results: hits.map(({ found }) => found), status: finder.status() };
  }),
  /** Begin the download and answer at once. The page asks for the status to follow it. */
  route("POST /search/model", {}, async ({ app }) => {
    const finder = finderOf(app);
    const { state } = finder.status().model;
    if (state === "none" || state === "failed") {
      await app.write((tx) => app.audit(tx, "search.model_download", null, "started"));
      void finder.embedder.fetchModel().then(
        () => finder.resume(),
        // The status holds the reason.
        () => {},
      );
    }
    return finder.status();
  }),
  route("DELETE /search/model", {}, async ({ app }) => {
    const finder = finderOf(app);
    await finder.removeModel();
    await app.write((tx) => app.audit(tx, "search.model_removed", null));
    return finder.status();
  }),
];
