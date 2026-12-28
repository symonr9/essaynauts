"use client";

import { type MouseEvent, type Ref } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { Button } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { PictureButtons } from "@/ui/picture";
import { type CoverSubject, coverSearchUrl, engineName } from "../shared/cover-search";

const WIDTH = 720;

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
        <PictureButtons
          noun="cover"
          busy={busy}
          uploadRef={uploadRef}
          onPicture={onPicture}
          onProblem={onProblem}
        />
      </div>
      <p className="small quiet">
        In the search, open a picture and choose Copy image. Then come back and choose Paste cover.
      </p>
    </div>
  );
}
