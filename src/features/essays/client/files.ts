import { api, apiFile, messageOf } from "@/ui/api";
import { download } from "@/ui/download";
import { type EssayDocument, imageNames } from "../shared/document";
import { displayTitle } from "../shared/essays";
import { exportMarkdown, lossesOf } from "../shared/markdown";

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
    return "Downloading your essay as Markdown. Open the file to check it before you close this tab.";
  }
  try {
    const archive = await apiFile("POST", "/essays/export", { title, document });
    download(archive, `${name}.zip`);
    return "Downloading a ZIP with your essay and its images.";
  } catch {
    download(text(), `${name}.md`);
    return "Couldn’t include the images, so only the text is downloading.";
  }
}

const FILES = {
  word: { ending: "docx", done: "Downloading. Open the file in Word or a similar app." },
  web: { ending: "html", done: "Downloading. Open the file to print it or save it as a PDF." },
};

/** Download the open text as one file with its images inside, to read or edit in another program. */
export async function downloadAs(format: keyof typeof FILES, title: string, document: EssayDocument) {
  const { ending, done } = FILES[format];
  try {
    download(
      await apiFile("POST", "/essays/export", { format, title, document }),
      `${fileName(title)}.${ending}`,
    );
    const losses = lossesOf(document);
    if (!losses.length) return done;
    const more = losses.length > 1 ? ` There are ${losses.length - 1} more like this.` : "";
    return `${done} Some formatting couldn’t be included. ${losses[0]}${more} To keep everything, download Markdown instead.`;
  } catch (error) {
    return `${messageOf(error)} You can still download the Markdown.`;
  }
}

/** Copy the open text as Markdown. It needs no disk space, so it helps when saving and downloading both fail. */
export async function copyEssay(title: string, document: EssayDocument): Promise<string> {
  try {
    await navigator.clipboard.writeText(exportMarkdown(title, document));
    return "Copied.";
  } catch {
    return "Your browser blocked copying. Select the text and copy it yourself.";
  }
}

export const downloadRaw = (title: string, raw: string) =>
  download(new Blob([raw], { type: "text/plain;charset=utf-8" }), `${fileName(title)}.txt`);
