"use client";

import { type ClipboardEvent, type DragEvent, type Ref, useEffect, useId, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { api, apiFile, messageOf } from "@/ui/api";
import { isPictureType, PICTURE_TYPE_ERROR, pictureIn } from "@/ui/picture";
import { Button, Confirm } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { type CoverCrop, shapeOf } from "../shared/cover-crop";
import type { CoverSubject } from "../shared/cover-search";
import type { Medium } from "../shared/media";
import { WorkCovers } from "./cover-choices";
import { CropCover, cropStyle } from "./crop-cover";
import { picture, release, whenNear } from "./cover-pictures";
import { CoverTools } from "./cover-tools";

/** How large a cover is drawn. Its shape is known before its picture arrives, so nothing moves. */
export type CoverSize = "tiny" | "small" | "result" | "large";

interface CoverFrameProps {
  /** The picture, once it is here. */
  url: string | null;
  /** The work has a picture, even one that is late or cannot load. Without one the place is tall for every medium. */
  has: boolean;
  crop: CoverCrop | null;
  medium: Medium;
  size: CoverSize;
  /** Decorative by default, because the title beside it carries the meaning. */
  alt?: string;
  ref?: Ref<HTMLSpanElement>;
  onError?: () => void;
}

/** A cover or its place, in its own shape. */
export function CoverFrame({ url, has, crop, medium, size, alt = "", ref, onError }: CoverFrameProps) {
  return (
    <span
      ref={ref}
      className="cover"
      data-size={size}
      data-cover={url ? "shown" : "missing"}
      data-shape={has ? shapeOf(crop, medium) : "tall"}
    >
      {url ? (
        // A blob from the local server. next/image would fetch the picture again and skip the session check.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          decoding="async"
          data-cropped={crop ? "" : undefined}
          style={crop ? cropStyle(crop) : undefined}
          onError={onError}
        />
      ) : (
        <Icon name={medium} />
      )}
    </span>
  );
}

interface PictureProps {
  /** Names the picture. A new name loads a new picture. Null means there is none. */
  name: string | null;
  /** Where the server keeps it. */
  path: string;
  size: CoverSize;
  medium: Medium;
  crop: CoverCrop | null;
}

/** A picture that loads when it comes near the visible part of the page. */
function Picture({ name, path, ...frame }: PictureProps) {
  const box = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<{ name: string; url: string | null } | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!name || !element) return;
    let live = true;
    let using = false;
    const stop = whenNear(element, () => {
      using = true;
      picture(name, () => apiFile("GET", path)).then(
        (url) => live && setShown({ name, url }),
        () => live && setShown({ name, url: null }),
      );
    });
    return () => {
      live = false;
      stop();
      if (using) release(name);
    };
  }, [name, path]);
  const now = shown && shown.name === name ? shown : null;
  return (
    <CoverFrame
      {...frame}
      ref={box}
      url={now?.url ?? null}
      has={name !== null}
      onError={() => name && setShown({ name, url: null })}
    />
  );
}

export interface PictureSource {
  name: string;
  path: string;
}
export const bookPicture = (id: string, cover: string): PictureSource => ({
  name: `book:${id}:${cover}`,
  path: `/books/${id}/cover`,
});
export const foundPicture = (coverId: number): PictureSource => ({
  name: `found:${coverId}`,
  path: `/lookup/covers/${coverId}`,
});
const NOWHERE = { name: null, path: "" };

interface BookCoverProps {
  id: string;
  cover: string | null;
  crop: CoverCrop | null;
  size: CoverSize;
  medium: Medium;
}

/** A work's own cover, if it has one. */
export function BookCover({ id, cover, ...frame }: BookCoverProps) {
  return <Picture {...(cover ? bookPicture(id, cover) : NOWHERE)} {...frame} />;
}

/** The cover of a search result. The server fetches it, because the page never loads a picture from outside. */
interface FoundCoverProps {
  coverId: number | null;
  size?: CoverSize;
  medium?: Medium;
  crop?: CoverCrop | null;
}
export function FoundCover({ coverId, size = "result", medium = "book", crop = null }: FoundCoverProps) {
  return (
    <Picture
      {...(coverId === null ? NOWHERE : foundPicture(coverId))}
      size={size}
      medium={medium}
      crop={crop}
    />
  );
}

/** Books whose chosen cover could not be added while they were created. Their page says so once. */
const missed = new Set<string>();
export const noteCoverMissed = (bookId: string) => void missed.add(bookId);
export const takeCoverMissed = (bookId: string) => missed.delete(bookId);

const LONGEST_SIDE = 1200;

/**
 * Redraw a picture at most 1200 pixels on its longest side. This also applies its rotation and drops camera details.
 * JPEG stays JPEG. PNG and WebP become PNG, which keeps transparency and which every browser can write.
 */
async function shrink(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("empty"))), type, 0.9),
  );
}

/** Store a book's cover. The server reports an unreadable picture, so one that cannot be redrawn is sent as it is. */
export async function saveCover(
  bookId: string,
  file: Blob,
  { fromPage, crop }: { fromPage?: boolean; crop?: CoverCrop | null } = {},
): Promise<{ cover: string; coverCrop: CoverCrop | null }> {
  const query = new URLSearchParams({
    ...(fromPage && { from: "page" }),
    ...(crop && { crop: JSON.stringify(crop) }),
  });
  return api("PUT", `/books/${bookId}/cover?${query}`, await shrink(file).catch(() => file));
}

interface CoverFieldProps {
  bookId: string;
  subject: CoverSubject;
  /** The Open Library work whose covers can be offered, if the book came from one. */
  work: string | null;
  cover: string | null;
  crop: CoverCrop | null;
  onChange: (change: { cover: string | null; coverCrop: CoverCrop | null }) => void;
}

/** Show, find, paste, drop, upload, crop or remove a cover. Pasting works while this area or a button in it has focus. */
export function CoverField({ bookId, subject, work, cover, crop, onChange }: CoverFieldProps) {
  const id = useId();
  const { settings } = useSettings();
  const upload = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [removing, setRemoving] = useState(false);
  const [cropping, setCropping] = useState<"new" | "again" | null>(null);
  /** The offered cover that was saved last, until another takes its place. */
  const [picked, setPicked] = useState<number | null>(null);
  const run = async (
    work: () => Promise<Parameters<typeof onChange>[0]>,
    said: string,
    then?: () => void,
  ) => {
    setBusy(true);
    setError(null);
    setDone("");
    try {
      onChange(await work());
      setPicked(null);
      setDone(said);
      then?.();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  const refuse = (text: string) => {
    setDone("");
    setError(text);
  };
  const keep = (file: Blob) => {
    if (busy) return;
    if (!isPictureType(file)) return refuse(PICTURE_TYPE_ERROR);
    void run(
      () => saveCover(bookId, file),
      "Cover saved.",
      () => setCropping("new"),
    );
  };
  const paste = (event: ClipboardEvent<HTMLElement>) => {
    event.preventDefault();
    const file = pictureIn(event.clipboardData);
    if (file) keep(file);
    else refuse("The clipboard has no picture. Copy a PNG, JPEG or WebP picture and paste again.");
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const file = pictureIn(event.dataTransfer);
    if (file) keep(file);
    else refuse("That was not a picture. Drop a PNG, JPEG or WebP file, or copy the picture and paste it.");
  };
  return (
    <>
      <div
        role="group"
        className="cover-field"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint`}
        // A target for pasting. Nothing else here can receive a paste while it has focus.
        tabIndex={0}
        onPaste={paste}
        onDragOver={(event) => event.preventDefault()}
        onDrop={drop}
      >
        <div className="cover-now">
          <BookCover id={bookId} cover={cover} crop={crop} size="large" medium={subject.medium} />
          {cover && (
            <Button kind="quiet" icon="crop" busy={busy} onClick={() => setCropping("again")}>
              Crop
            </Button>
          )}
        </div>
        <div className="stack-tight">
          <h2 id={`${id}-title`}>Cover</h2>
          <p id={`${id}-hint`} className="small quiet">
            {cover
              ? ""
              : subject.medium === "article"
                ? "No cover yet. "
                : "No cover yet. Its planet is shown until you add one. "}
            PNG, JPEG or WebP. You can also drop a picture here, or click or tab to this box and paste.
          </p>
          {work && settings.bookSearch && (
            <WorkCovers
              work={work}
              chosen={picked}
              busy={busy}
              onChoose={(coverId) =>
                void run(
                  () => api("POST", `/books/${bookId}/cover/lookup`, { coverId }),
                  "Cover saved.",
                  () => setPicked(coverId),
                )
              }
              onProblem={refuse}
            />
          )}
          <CoverTools subject={subject} busy={busy} uploadRef={upload} onPicture={keep} onProblem={refuse} />
          {cover && (
            <div>
              <Button kind="danger" aria-disabled={busy} onClick={() => !busy && setRemoving(true)}>
                Remove cover
              </Button>
            </div>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <p className="small quiet" role="status">
            {busy ? "Saving the cover…" : done}
          </p>
        </div>
      </div>
      {/* Outside the area above, so a paste or a drop in a question is not taken for a cover. */}
      {cover && (
        <CropCover
          // Another picture is another crop.
          key={cover}
          open={cropping !== null}
          isNew={cropping === "new"}
          source={bookPicture(bookId, cover)}
          medium={subject.medium}
          crop={crop}
          onClose={() => setCropping(null)}
          onCrop={async (next) => {
            onChange(await api("PUT", `/books/${bookId}/cover/crop`, { cover, crop: next }));
            setError(null);
            setDone("");
          }}
          onDone={() => setDone("Crop saved.")}
        />
      )}
      <Confirm
        title="Remove this cover?"
        open={removing}
        action="Remove cover"
        cancel="Keep the cover"
        onClose={() => setRemoving(false)}
        onConfirm={() =>
          // Remove cover goes away with the picture, so focus moves to Upload cover.
          void run(
            () => api("DELETE", `/books/${bookId}/cover`),
            "Cover removed.",
            () => requestAnimationFrame(() => upload.current?.focus()),
          )
        }
      >
        <p>This deletes the cover of {subject.title}. You can upload another at any time.</p>
      </Confirm>
    </>
  );
}
