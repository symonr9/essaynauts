"use client";

import { useEffect, useRef, useState } from "react";
import { Button, CancelButton, Field } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { LOCAL_IMAGE } from "../shared/document";
import { loadImage } from "./files";
import { isPictureType, PICTURE_TYPE_ERROR, pictureIn, PictureButtons } from "@/ui/picture";

export interface EssayImage {
  src: string;
  alt: string;
  /** Written in Markdown after the address. It belongs to one picture, so another one starts without it. */
  title: string | null;
}

/** The address of an attached image once it is read, or why there is nothing to see. */
function useStored(src: string | undefined): { address?: string; problem?: string } {
  const name = src && LOCAL_IMAGE.exec(src)?.[1];
  const [stored, setStored] = useState<{ address?: string; problem?: string }>({});
  useEffect(() => {
    if (!name) return;
    let address: string | undefined;
    let isGone = false;
    loadImage(name).then(
      (blob) => {
        if (isGone) return;
        address = URL.createObjectURL(blob);
        setStored({ address });
      },
      () => isGone || setStored({ problem: "This image is missing from this device." }),
    );
    return () => {
      isGone = true;
      if (address) URL.revokeObjectURL(address);
    };
  }, [name]);
  // As in the text, an address on the web is never requested.
  return src && !name
    ? { problem: "This image is on the web, so it is not loaded. Attach a copy to see it." }
    : stored;
}

interface ImageFormProps {
  /** The image that is selected in the essay. */
  current: EssayImage | null;
  /** Stores the file and gives its address, or null when it could not. */
  onAttach: (file: File) => Promise<string | null>;
  onApply: (image: EssayImage) => void;
}

/** Choose or replace an image and describe it. The picture shown is the one that Apply uses. */
export function ImageForm({ current, onAttach, onApply }: ImageFormProps) {
  const [alt, setAlt] = useState(current?.alt ?? "");
  const [chosen, setChosen] = useState<{ file: File; address: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stored = useStored(current?.src);
  const shown = chosen?.address ?? stored.address;
  const upload = useRef<HTMLButtonElement>(null);
  useEffect(() => () => void (chosen && URL.revokeObjectURL(chosen.address)), [chosen]);
  useEntered({ dirty: chosen !== null || alt !== (current?.alt ?? ""), busy });
  const choose = (file: File) => {
    if (busy) return;
    if (!isPictureType(file)) return setError(PICTURE_TYPE_ERROR);
    setError(null);
    setChosen({ file, address: URL.createObjectURL(file) });
  };
  const apply = async () => {
    if (busy) return;
    let src = current?.src ?? null;
    if (chosen) {
      setBusy(true);
      src = await onAttach(chosen.file).finally(() => setBusy(false));
      if (!src) return setError("That image could not be attached. Choose a PNG, JPEG or WebP under 10 MB.");
    }
    if (src) return onApply({ src, alt: alt.trim(), title: chosen ? null : (current?.title ?? null) });
    setError("Choose an image first.");
    upload.current?.focus();
  };
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void apply();
      }}
      // Words still paste into the description. Only a picture is taken here.
      onPaste={(event) => {
        const file = pictureIn(event.clipboardData);
        // A spreadsheet copies its words with a picture of them.
        const hasWords =
          event.target instanceof HTMLInputElement && event.clipboardData.getData("text/plain");
        if (!file || hasWords) return;
        event.preventDefault();
        choose(file);
      }}
      onDragOver={(event) => event.dataTransfer.types.includes("Files") && event.preventDefault()}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        const file = pictureIn(event.dataTransfer);
        if (file) choose(file);
        else setError(PICTURE_TYPE_ERROR);
      }}
    >
      <div role="group" aria-label="Image" className="stack-tight">
        {shown && (
          // The reader's own file. next/image has nothing to fetch.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="image-now"
            src={shown}
            alt={chosen ? "The image you chose" : "The image in your essay"}
          />
        )}
        {!chosen && stored.problem && <p className="small">{stored.problem}</p>}
        <div className="row">
          <PictureButtons
            noun="image"
            busy={busy}
            uploadRef={upload}
            onPicture={choose}
            onProblem={setError}
          />
        </div>
        <p className="small quiet">PNG, JPEG or WebP, up to 10 MB. You can also drop or paste one here.</p>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <Field
        label="Description"
        hint="For readers who cannot see the image. Leave it empty if the image is decoration."
      >
        {(control) => (
          <input {...control} readOnly={busy} value={alt} onChange={(event) => setAlt(event.target.value)} />
        )}
      </Field>
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Apply
        </Button>
        <CancelButton busy={busy} />
      </div>
    </form>
  );
}
