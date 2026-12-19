import { api, apiFile } from "@/ui/api";
import { type EssayDocument, imageNames } from "../shared/document";
import { displayTitle } from "../shared/essays";
import { exportMarkdown } from "../shared/markdown";

export const loadImage = (name: string) => apiFile("GET", `/images/${name}`);

/** Redraw a picture before it leaves the page. This applies its rotation and drops camera details. */
async function redraw(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("empty"))), type, 0.92),
  );
}

export async function attachImage(essayId: string, file: File): Promise<{ src: string }> {
  // The server reports an unreadable or oversized picture, so send the original when it cannot be redrawn.
  const blob = file.size > 10 * 1024 * 1024 ? file : await redraw(file).catch(() => file);
  return api("POST", `/essays/${essayId}/images?name=${encodeURIComponent(file.name)}`, blob);
}

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

const fileName = (title: string) =>
  displayTitle(title)
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, "") || "essay";

/** Download the open text. Plain Markdown is made in the page, so it works when the server cannot save. */
export async function downloadEssay(title: string, document: EssayDocument): Promise<string> {
  const name = fileName(title);
  const text = () => new Blob([exportMarkdown(title, document)], { type: "text/markdown;charset=utf-8" });
  if (!imageNames(document).length) {
    download(text(), `${name}.md`);
    return "Markdown file downloaded.";
  }
  try {
    const archive = await apiFile("POST", "/essays/export", { title, document });
    download(archive, `${name}.zip`);
    return "ZIP with Markdown and images downloaded.";
  } catch {
    download(text(), `${name}.md`);
    return "The images could not be packaged, so only the text was downloaded.";
  }
}

export const downloadRaw = (title: string, raw: string) =>
  download(new Blob([raw], { type: "text/plain;charset=utf-8" }), `${fileName(title)}.txt`);
