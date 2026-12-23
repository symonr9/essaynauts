import "server-only";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { readLimited, route } from "@/server/http/api";
import { readDown } from "@/server/db/query";
import { zip, type ZipEntry } from "@/server/zip";
import { type EssayDocument, imageNames } from "../shared/document";
import {
  booksInput,
  changeInput,
  citeInput,
  createInput,
  deleteInput,
  exportInput,
  MAX_ESSAY_BYTES,
  presenceInput,
  saveInput,
  VIEWS,
} from "../shared/essays";
import { asDoc, exportMarkdown } from "../shared/markdown";
import {
  changeEssay,
  chooseBooks,
  citeQuote,
  countTrash,
  createEssay,
  deleteEssays,
  emptyTrash,
  getEssay,
  listEssays,
  type Move,
  moveEssay,
  reportPresence,
  saveEssay,
} from "./essays";
import { MAX_EXPORT_BYTES, type Picture } from "./export-parts";
import { attachImage, imageResponse, MAX_IMAGE_BYTES, pictureSize, readImage, TYPES } from "./images";
import { webPage } from "./web-page";
import { WORD_TYPE, wordFile } from "./word";
import { deleteOutline, listOutlines, saveOutline } from "./outlines";
import { outlineInput } from "../shared/outlines";
import { artOf } from "@/features/worlds/server/worlds";
import type { App } from "@/server/platform/app";
import { draftIds, emptyTrashInput } from "@/server/trash";

/** Package exactly the text that was sent, with the images it names. Missing images are listed, not hidden. */
function exportZip(app: App, title: string, document: EssayDocument): Response {
  const entries: ZipEntry[] = [
    { name: "essay.md", bytes: Buffer.from(exportMarkdown(title, document), "utf8") },
  ];
  const missing: string[] = [];
  let total = 0;
  for (const name of imageNames(document)) {
    const bytes = readImage(app, name);
    if (!bytes) {
      missing.push(name);
      continue;
    }
    total += bytes.length;
    if (total > MAX_EXPORT_BYTES) {
      throw new AppError("too_large", 413, "The images in this essay are too large for one ZIP.");
    }
    entries.push({ name: `images/${name}`, bytes });
  }
  if (missing.length) {
    const list = missing.map((name) => `- images/${name}`).join("\n");
    entries.push({
      name: "missing-images.txt",
      bytes: Buffer.from(`These images were not found on this device. The text is complete.\n\n${list}\n`),
    });
  }
  return new Response(zip(entries), {
    headers: { "content-type": "application/zip", "x-missing-images": String(missing.length) },
  });
}

/** One file to read, print or edit elsewhere. Its pictures are inside it. */
function exportFile(app: App, format: "web" | "word", title: string, document: EssayDocument): Response {
  const pictures = new Map<string, Picture>();
  const names = imageNames(document);
  let total = 0;
  for (const name of names) {
    const bytes = readImage(app, name);
    const size = bytes && pictureSize(bytes);
    if (!size) continue;
    total += bytes.length;
    if (total > MAX_EXPORT_BYTES) {
      throw new AppError("too_large", 413, "The images in this essay are too large for one file.");
    }
    pictures.set(name, { bytes, type: TYPES[name.split(".").pop() as keyof typeof TYPES], ...size });
  }
  const doc = asDoc(document);
  const [body, type, shown] =
    format === "word"
      ? [wordFile(title.trim(), doc, pictures), WORD_TYPE, (name: string) => !name.endsWith(".webp")]
      : [webPage(title.trim(), doc, pictures), "text/html; charset=utf-8", () => true];
  const missing = names.filter((name) => !pictures.has(name) || !shown(name)).length;
  return new Response(body, {
    headers: {
      "content-type": type,
      // The page saves this file. It must never open as a page of Essaynauts itself.
      "content-disposition": "attachment",
      "x-missing-images": String(missing),
    },
  });
}

const MOVES = z.enum(["archive", "unarchive", "trash", "restore"]);

export const essayRoutes = [
  route("GET /outlines", {}, ({ app }) => listOutlines(app)),
  route("POST /outlines", { input: outlineInput }, ({ app, input }) => saveOutline(app, input)),
  route("DELETE /outlines/:id", {}, ({ app, params }) => deleteOutline(app, params.id!)),
  route("GET /essays", {}, ({ app, query }) => {
    const view = z.enum(VIEWS).catch("active").parse(query.get("view"));
    const page = listEssays(app, {
      view,
      after: query.get("after"),
      search: (query.get("q") ?? "").slice(0, 200),
      tagId: query.get("tag"),
      sort: query.get("sort") === "title" ? "title" : "recent",
      down: readDown(query),
    });
    // Only the cards draw art. What an essay in Trash found stays with it until it is restored.
    if (query.get("art") !== "1" || view === "trash") return page;
    const art = artOf(
      app,
      page.essays.map(({ id }) => id),
    );
    return { ...page, essays: page.essays.map((essay) => ({ ...essay, art: art.get(essay.id) })) };
  }),
  route("POST /essays", { input: createInput }, ({ app, input }) => createEssay(app, input)),
  route("POST /essays/export", { input: exportInput, maxBytes: MAX_ESSAY_BYTES }, ({ app, input }) =>
    input.format === "markdown"
      ? exportZip(app, input.title, input.document)
      : exportFile(app, input.format, input.title, input.document),
  ),
  route("GET /essays/:id", {}, ({ app, params }) => getEssay(app, params.id!)),
  route("PUT /essays/:id", { input: saveInput, maxBytes: MAX_ESSAY_BYTES }, ({ app, params, input }) =>
    saveEssay(app, params.id!, input),
  ),
  route("PATCH /essays/:id", { input: changeInput }, ({ app, params, input }) =>
    changeEssay(app, params.id!, input),
  ),
  route("PUT /essays/:id/books", { input: booksInput }, ({ app, params, input }) =>
    chooseBooks(app, params.id!, input.books),
  ),
  route("POST /essays/:id/presence", { input: presenceInput }, ({ app, params, input }) =>
    reportPresence(app, params.id!, input),
  ),
  route("POST /essays/:id/citations", { input: citeInput }, ({ app, params, input }) =>
    citeQuote(app, params.id!, input),
  ),
  route("POST /essays/:id/move/:move", {}, ({ app, params }) => {
    const move = MOVES.safeParse(params.move);
    if (!move.success) throw new AppError("not_found", 404, "That page or action does not exist.");
    return moveEssay(app, params.id!, move.data satisfies Move);
  }),
  route("POST /essays/:id/images", { raw: true }, async ({ app, params, query, request }) =>
    attachImage(
      app,
      params.id!,
      query.get("name") ?? "",
      Buffer.from(await readLimited(request, MAX_IMAGE_BYTES)),
    ),
  ),
  route("GET /images/:name", {}, ({ app, params }) => imageResponse(app, params.name!)),
  route("POST /trash/delete", { input: deleteInput }, ({ app, input }) => deleteEssays(app, input)),
  route("GET /trash/essays", {}, ({ app, query }) => countTrash(app, draftIds(query))),
  route("POST /trash/essays/empty", { input: emptyTrashInput }, ({ app, input }) => emptyTrash(app, input)),
];
