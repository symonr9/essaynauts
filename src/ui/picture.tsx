"use client";

import { type Ref, useEffect, useRef } from "react";
import { Button } from "./controls";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
export const isPictureType = (file: Blob) => TYPES.includes(file.type);
export const PICTURE_TYPE_ERROR = "Choose a PNG, JPEG or WebP picture.";

const NO_PICTURE = "There is no picture to paste. Copy the picture itself, not its link, then try again.";
const REFUSED = "This browser did not allow that. Press Ctrl+V, or Command+V on a Mac, to paste the picture.";

/** Pictures in a paste or a drop. A copied picture often comes with its address, which is not used. */
export const pictureIn = (data: DataTransfer): File | null =>
  Array.from(data.files).find((file) => file.type.startsWith("image/")) ?? null;

async function copiedPicture(name: string): Promise<File | null> {
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((one) => one.startsWith("image/"));
    if (type) return new File([await item.getType(type)], name, { type });
  }
  return null;
}

interface PictureButtonsProps {
  /** What the picture is, such as a cover. The buttons say it. */
  noun: "cover" | "image";
  busy: boolean;
  /** Takes focus when another button goes away. */
  uploadRef?: Ref<HTMLButtonElement>;
  onPicture: (file: File) => void;
  onProblem: (text: string) => void;
}

/** Paste a picture or choose a file. The place that shows the picture is the answer to what was chosen. */
export function PictureButtons({ noun, busy, uploadRef, onPicture, onProblem }: PictureButtonsProps) {
  const input = useRef<HTMLInputElement>(null);
  /** The newest handlers, or null once this is gone. */
  const latest = useRef<Pick<PictureButtonsProps, "busy" | "onPicture" | "onProblem"> | null>(null);
  useEffect(() => {
    latest.current = { busy, onPicture, onProblem };
    return () => void (latest.current = null);
  });
  const paste = async () => {
    const found = await copiedPicture(noun).catch(() => REFUSED);
    // The browser may ask the reader first. Meanwhile the form can close, or save the picture it shows.
    const now = latest.current;
    if (!now || now.busy) return;
    if (found instanceof File) now.onPicture(found);
    else now.onProblem(found ?? NO_PICTURE);
  };
  return (
    <>
      <Button icon="image" busy={busy} onClick={() => void paste()}>
        Paste {noun}
      </Button>
      {/* The browser's own file box would only name a file, and miss a paste. */}
      <input
        ref={input}
        hidden
        type="file"
        accept={TYPES.join()}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // An empty input can take the same file again.
          event.target.value = "";
          if (file) onPicture(file);
        }}
      />
      <Button ref={uploadRef} icon="upload" busy={busy} onClick={() => input.current?.click()}>
        Upload {noun}
      </Button>
    </>
  );
}
