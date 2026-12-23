import "server-only";
import { AppError } from "@/server/errors";
import { isReadable } from "../shared/read";
import { uploadHeader } from "../shared/review";
import type { SourceFile } from "./reading";

/** Room for the description of the files beside their bytes. */
export const HEADER_ROOM = 2 * 1024 * 1024;

const broken = () => new AppError("invalid_input", 400, "The files could not be read. Choose them again.");

/**
 * Several files in one request: the length of a description, the description, then each file's bytes in the same order.
 * Names are only shown and compared. They never become a path.
 */
export function readUpload(bytes: Uint8Array): SourceFile[] {
  if (bytes.byteLength < 4) throw broken();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = 4 + view.getUint32(0);
  if (start > bytes.byteLength || start > HEADER_ROOM) throw broken();
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(4, start)));
  } catch {
    throw broken();
  }
  const header = uploadHeader.safeParse(json);
  if (!header.success) throw broken();
  let at = start;
  const files = header.data.map(({ name, size, pasted }): SourceFile => {
    if (!pasted && !isReadable(name)) {
      throw new AppError("unsupported_file", 400, "Only .md, .markdown and .txt files can be read for now.");
    }
    const part = bytes.subarray(at, at + size);
    at += size;
    return { name, origin: pasted ? "pasted" : "file", bytes: part };
  });
  if (at !== bytes.byteLength) throw broken();
  return files;
}
