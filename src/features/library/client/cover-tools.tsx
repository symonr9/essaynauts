"use client";

import { type MouseEvent, type Ref, useRef } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { Button } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { type CoverSubject, coverSearchUrl, engineName } from "../shared/cover-search";
import { COVER_TYPES } from "../shared/cover-types";

const WIDTH = 720;
const NO_PICTURE = "There is no picture to paste. Copy the picture itself, not its link, then try again.";
const REFUSED = "This browser did not allow that. Press Ctrl+V, or Command+V on a Mac, to paste the picture.";

/** Pictures in a paste or a drop. A copied picture often comes with its address, which is not used. */
export const pictureIn = (data: DataTransfer): File | null =>
  Array.from(data.files).find((file) => file.type.startsWith("image/")) ?? null;

async function copiedPicture(): Promise<File | null> {
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((one) => one.startsWith("image/"));
    if (type) return new File([await item.getType(type)], "cover", { type });
  }
  return null;
}

/** Open the search in a small window at the right edge, so the reader can see both. A phone opens a tab. */
function openBeside(event: MouseEvent<HTMLAnchorElement>) {
  // The reader asked for a tab or a window of their own.
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (!window.matchMedia("(min-width: 60rem)").matches) return;
  event.preventDefault();
  const left = Math.max(0, window.screenX + window.outerWidth - WIDTH);
  window.open(
    event.currentTarget.href,
    "_blank",
    `popup,noopener,noreferrer,width=${WIDTH},height=${window.outerHeight},left=${left},top=${window.screenY}`,
  );
}

interface CoverToolsProps {
  subject: CoverSubject;
  busy: boolean;
  /** Takes focus when another button goes away. */
  uploadRef?: Ref<HTMLButtonElement>;
  onPicture: (file: File) => void;
  onProblem: (text: string) => void;
}

/** Find a cover on the web, paste one or choose a file. Settings hold the search engine. */
export function CoverTools({ subject, busy, uploadRef, onPicture, onProblem }: CoverToolsProps) {
  const { imageSearch: chosen } = useSettings().settings;
  const input = useRef<HTMLInputElement>(null);
  const paste = async () => {
    let file: File | null;
    try {
      file = await copiedPicture();
    } catch {
      return onProblem(REFUSED);
    }
    if (file) onPicture(file);
    else onProblem(NO_PICTURE);
  };
  return (
    <div className="stack-tight">
      <div className="row row-end">
        {subject.title.trim() ? (
          <a
            className="button"
            href={coverSearchUrl(chosen, subject)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openBeside}
          >
            <Icon name="external" />
            Search the web
            <span className="visually-hidden"> with {engineName(chosen)} (opens a website)</span>
          </a>
        ) : (
          <Button
            icon="external"
            onClick={() => onProblem("Add a title first, so there is something to search for.")}
          >
            Search the web
          </Button>
        )}
        <Button icon="image" busy={busy} onClick={() => void paste()}>
          Paste cover
        </Button>
        {/* The cover itself shows the choice. The browser's own file box would only name a file, and miss a paste. */}
        <input
          ref={input}
          hidden
          type="file"
          accept={COVER_TYPES}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // An empty input can take the same file again.
            event.target.value = "";
            if (file) onPicture(file);
          }}
        />
        <Button ref={uploadRef} icon="upload" busy={busy} onClick={() => input.current?.click()}>
          Upload cover
        </Button>
      </div>
      <p className="small quiet">
        In the search, open a picture and choose Copy image. Then come back and choose Paste cover.
      </p>
    </div>
  );
}
