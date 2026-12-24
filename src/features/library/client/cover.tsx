"use client";

import { type ClipboardEvent, type DragEvent, useEffect, useId, useRef, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { api, apiFile, messageOf } from "@/ui/api";
import { Button, Confirm } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import type { CoverSubject } from "../shared/cover-search";
import { hasPage, type Medium } from "../shared/media";
import { WorkCovers } from "./cover-choices";
import { CoverTools, pictureIn } from "./cover-tools";

/** How large a cover is drawn. Each size keeps the same shape, so nothing moves when the picture arrives. */
export type CoverSize = "tiny" | "small" | "result" | "large";

/**
 * Pictures already in this tab, least recently used first. Each is an object URL, and `users` counts the covers on
 * screen that show it. Only a picture nobody shows is released, so a cover never loses its picture while visible.
 */
const KEPT = 120;
const pictures = new Map<string, { url: Promise<string>; users: number }>();

function drop(key: string) {
  const kept = pictures.get(key);
  if (!kept) return;
  pictures.delete(key);
  void kept.url.then(URL.revokeObjectURL, () => {});
}

function release(key: string) {
  const kept = pictures.get(key);
  if (kept) kept.users = Math.max(0, kept.users - 1);
  if (pictures.size <= KEPT) return;
  for (const [name, entry] of pictures) {
    if (pictures.size <= KEPT) break;
    if (entry.users === 0) drop(name);
  }
}

/** Use a picture until `release` is called with the same key. */
function picture(key: string, load: () => Promise<Blob>): Promise<string> {
  const known = pictures.get(key);
  if (known) {
    pictures.delete(key);
    pictures.set(key, { ...known, users: known.users + 1 });
    return known.url;
  }
  const url = load().then((blob) => URL.createObjectURL(blob));
  // A failure is not kept, so the picture can load on a later visit.
  url.catch(() => {
    if (pictures.get(key)?.url === url) pictures.delete(key);
  });
  pictures.set(key, { url, users: 1 });
  return url;
}

/** One observer for every cover on the page. A cover loads when it comes near the visible part of the page. */
const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | null = null;

function whenNear(element: Element, show: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    show();
    return () => {};
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        waiting.get(entry.target)?.();
        waiting.delete(entry.target);
        observer?.unobserve(entry.target);
      }
    },
    { rootMargin: "200px 0px" },
  );
  waiting.set(element, show);
  observer.observe(element);
  return () => {
    waiting.delete(element);
    observer?.unobserve(element);
  };
}

interface PictureProps {
  /** Names the picture. A new name loads a new picture. Null means there is none. */
  name: string | null;
  /** Where the server keeps it. */
  path: string;
  size: CoverSize;
  /** What stands in for a missing picture. */
  medium?: Medium;
  /** Show the picture of an article in its own wide shape, not cut to the shape of a book. */
  whole?: boolean;
}

/** A cover or its place. The picture is decorative: the title beside it carries the meaning. */
function Picture({ name, path, size, medium = "book", whole }: PictureProps) {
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
  const url = shown && shown.name === name ? shown.url : null;
  return (
    <span
      ref={box}
      className="cover"
      data-size={size}
      data-cover={url ? "shown" : "missing"}
      data-wide={(whole && hasPage(medium)) || undefined}
    >
      {url ? (
        // A blob from the local server. next/image would fetch the picture again and skip the session check.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" decoding="async" onError={() => name && setShown({ name, url: null })} />
      ) : (
        <Icon name={medium} />
      )}
    </span>
  );
}

interface BookCoverProps {
  id: string;
  cover: string | null;
  size: CoverSize;
  medium: Medium;
  whole?: boolean;
}

/** A work's own cover, if it has one. */
export function BookCover({ id, cover, size, medium, whole }: BookCoverProps) {
  return (
    <Picture
      name={cover && `book:${id}:${cover}`}
      path={`/books/${id}/cover`}
      size={size}
      medium={medium}
      whole={whole}
    />
  );
}

/** The cover of a search result. The server fetches it, because the page never loads a picture from outside. */
interface FoundCoverProps {
  coverId: number | null;
  size?: CoverSize;
  medium?: Medium;
}
export function FoundCover({ coverId, size = "result", medium }: FoundCoverProps) {
  return (
    <Picture
      name={coverId === null ? null : `found:${coverId}`}
      path={`/lookup/covers/${coverId}`}
      size={size}
      medium={medium}
    />
  );
}

/** Books whose chosen cover could not be added while they were created. Their page says so once. */
const missed = new Set<string>();
export const noteCoverMissed = (bookId: string) => void missed.add(bookId);
export const takeCoverMissed = (bookId: string) => missed.delete(bookId);

const TYPES = ["image/png", "image/jpeg", "image/webp"];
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

export const COVER_TYPES = TYPES.join();
export const isCoverType = (file: Blob) => TYPES.includes(file.type);
export const COVER_TYPE_ERROR = "Choose a PNG, JPEG or WebP picture.";

/** Store a book's cover. The server reports an unreadable picture, so one that cannot be redrawn is sent as it is. */
export async function saveCover(bookId: string, file: Blob, fromPage = false): Promise<{ cover: string }> {
  return api(
    "PUT",
    `/books/${bookId}/cover${fromPage ? "?from=page" : ""}`,
    await shrink(file).catch(() => file),
  );
}

interface CoverFieldProps {
  bookId: string;
  subject: CoverSubject;
  /** The Open Library work whose covers can be offered, if the book came from one. */
  work: string | null;
  cover: string | null;
  onChange: (cover: string | null) => void;
}

/** Show, find, paste, drop, upload or remove a cover. Pasting works while this area or a button in it has focus. */
export function CoverField({ bookId, subject, work, cover, onChange }: CoverFieldProps) {
  const id = useId();
  const { settings } = useSettings();
  const input = useRef<HTMLInputElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [removing, setRemoving] = useState(false);
  /** The offered cover that was saved last, until another takes its place. */
  const [picked, setPicked] = useState<number | null>(null);
  const run = async (work: () => Promise<{ cover: string | null }>, said: string, then?: () => void) => {
    setBusy(true);
    setError(null);
    setDone("");
    try {
      onChange((await work()).cover);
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
  const upload = (file: Blob) => {
    if (busy) return;
    if (!isCoverType(file)) return refuse(COVER_TYPE_ERROR);
    void run(() => saveCover(bookId, file), "Cover saved.");
  };
  const paste = (event: ClipboardEvent<HTMLElement>) => {
    // The confirmation sits inside this area in React's tree, and a paste there is not meant for the cover.
    if (removing) return;
    event.preventDefault();
    const file = pictureIn(event.clipboardData);
    if (file) upload(file);
    else refuse("The clipboard has no picture. Copy a PNG, JPEG or WebP picture and paste again.");
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const file = pictureIn(event.dataTransfer);
    if (file) upload(file);
    else refuse("That was not a picture. Drop a PNG, JPEG or WebP file, or copy the picture and paste it.");
  };
  return (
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
      <BookCover id={bookId} cover={cover} size="large" medium={subject.medium} whole />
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
        <CoverTools subject={subject} busy={busy} onPicture={upload} onProblem={refuse} />
        <input
          ref={input}
          id={`${id}-file`}
          className="visually-hidden"
          type="file"
          accept={COVER_TYPES}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) upload(file);
          }}
        />
        <div className="row" ref={actions}>
          <Button icon="upload" busy={busy} onClick={() => input.current?.click()}>
            Upload cover
          </Button>
          {cover && (
            <Button kind="danger" aria-disabled={busy} onClick={() => !busy && setRemoving(true)}>
              Remove cover
            </Button>
          )}
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <p className="small quiet" role="status">
          {busy ? "Saving the cover…" : done}
        </p>
      </div>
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
            () => requestAnimationFrame(() => actions.current?.querySelector("button")?.focus()),
          )
        }
      >
        <p>This deletes the cover of {subject.title}. You can upload another at any time.</p>
      </Confirm>
    </div>
  );
}
