import { FILE_KINDS, isReadable } from "../shared/read";
import { LIMITS, type UploadHeader } from "../shared/review";

export const accept = FILE_KINDS.join(",");

export interface Picked {
  name: string;
  content: Blob;
  pasted?: boolean;
}

/** Keep the files that can be read, and say what happened to the others. */
export function sortFiles(files: File[]): { ready: Picked[]; skipped: string[] } {
  const ready = files
    .filter(({ name }) => isReadable(name))
    .map((file) => ({ name: file.name, content: file }));
  return { ready, skipped: files.filter(({ name }) => !isReadable(name)).map(({ name }) => name) };
}

/** Why these files cannot be sent together, or null. */
export function refusalOf(files: Picked[]): string | null {
  if (files.length > LIMITS.files)
    return `Choose up to ${LIMITS.files.toLocaleString("en")} files at a time.`;
  const size = files.reduce((total, { content }) => total + content.size, 0);
  return size > LIMITS.bytes ? "These files are larger than 50 MB together. Choose fewer at a time." : null;
}

/** One request body: the length of the description, the description, then every file. */
export function pack(files: Picked[]): Blob {
  const header: UploadHeader = files.map(({ name, content, pasted = false }) => ({
    name,
    size: content.size,
    pasted,
  }));
  const json = new TextEncoder().encode(JSON.stringify(header));
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, json.byteLength);
  return new Blob([length.buffer, json, ...files.map(({ content }) => content)]);
}
