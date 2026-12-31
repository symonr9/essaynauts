import { download } from "@/ui/download";
import { type Raster, toRgba } from "../shared/raster";

/** About how wide and tall a saved picture is. */
const SIDE = 1024;

/** A find as a PNG with nothing but its art. Each pixel becomes a whole square, so its edges stay sharp. */
export async function savePicture(raster: Raster, palette: readonly string[], name: string): Promise<void> {
  const { width, height } = raster;
  const by = Math.max(1, Math.floor(SIDE / Math.max(width, height)));
  const [small, large] = [document.createElement("canvas"), document.createElement("canvas")];
  Object.assign(small, { width, height });
  Object.assign(large, { width: width * by, height: height * by });
  const [from, to] = [small.getContext("2d"), large.getContext("2d")];
  if (!from || !to) throw new Error("No canvas");
  from.putImageData(new ImageData(toRgba(raster, palette), width, height), 0, 0);
  to.imageSmoothingEnabled = false;
  to.drawImage(small, 0, 0, large.width, large.height);
  const blob = await new Promise<Blob | null>((resolve) => large.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("No picture");
  const file = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  download(blob, `${file || "find"}.png`);
}
