import type { Review, UploadHeader } from "@/features/note-import/shared/review";
import type { browserFor } from "./library";

type Browse = ReturnType<typeof browserFor>;
export type TestFile = [name: string, content: string | Uint8Array, pasted?: boolean];

/** The body the page sends: a description of the files, then their bytes. */
export function packFiles(files: TestFile[]): Uint8Array {
  const parts = files.map(([, content]) => Buffer.from(content as string));
  const header: UploadHeader = files.map(([name, , pasted], index) => ({
    name,
    size: parts[index]!.byteLength,
    pasted: pasted ?? false,
  }));
  const json = Buffer.from(JSON.stringify(header));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(json.byteLength);
  return Buffer.concat([length, json, ...parts]);
}

/** Drive one import through the real routes, as the page does. */
export function importer(browse: Browse) {
  let review: Review;
  const keep = (answer: Awaited<ReturnType<Browse>>) => {
    if (answer.status !== 200) throw new Error(`${answer.status}: ${answer.text}`);
    review = answer.body as Review;
    return review;
  };
  const post = (action: string, body: object = {}) =>
    browse("POST", `/note-imports/${review.id}/${action}`, { generation: review.generation, ...body });
  return {
    get review() {
      return review;
    },
    start: async (...files: TestFile[]) => keep(await browse("POST", "/note-imports", packFiles(files))),
    folder: async () => keep(await browse("POST", "/note-imports/folder/review", {})),
    tryStart: (query: string, ...files: TestFile[]) =>
      browse("POST", `/note-imports${query}`, packFiles(files)),
    rows: async (filter = "ready", more = "") =>
      (await browse("GET", `/note-imports/${review.id}/rows?filter=${filter}${more}`)).body,
    row: async (position: number) =>
      (await browse("GET", `/note-imports/${review.id}/rows/${position}`)).body,
    works: async () => (await browse("GET", `/note-imports/${review.id}/works`)).body.works,
    files: async () => (await browse("GET", `/note-imports/${review.id}/files`)).body.files,
    change: async (rows: number[], change: object, more: object = {}) =>
      keep(await post("change", { rows, change, ...more })),
    tryChange: (rows: number[], change: object, more: object = {}) =>
      post("change", { rows, change, ...more }),
    edit: async (position: number, draft: object) =>
      keep(
        await browse("PATCH", `/note-imports/${review.id}/rows/${position}`, {
          generation: review.generation,
          draft,
        }),
      ),
    answer: async (...answers: object[]) => keep(await post("works", { answers })),
    settings: async (settings: object) => keep(await post("settings", settings)),
    trySettings: (settings: object) => post("settings", settings),
    undo: async () => keep(await post("undo")),
    applyOnce: async () => keep(await post("apply")),
    tryApply: () => post("apply"),
    async apply() {
      do keep(await post("apply"));
      while (review.state === "applying");
      return review;
    },
    end: async () => keep(await browse("POST", `/note-imports/${review.id}/end`, {})),
    trash: async () => keep(await browse("POST", `/note-imports/${review.id}/trash`, {})),
  };
}
