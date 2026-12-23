"use client";

import { type MouseEvent, useState } from "react";
import { useSettings } from "@/features/settings/client/settings-context";
import { messageOf } from "@/ui/api";
import { Button, Field } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { type CoverSubject, coverSearchUrl, engineName, ENGINES, isOwnAddress } from "../shared/cover-search";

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
  onPicture: (file: File) => void;
  onProblem: (text: string) => void;
}

/** Find a cover on the web and bring it in with one press. */
export function CoverTools({ subject, busy, onPicture, onProblem }: CoverToolsProps) {
  const { settings, change } = useSettings();
  const [engine, setEngine] = useState<string | null>(null);
  const chosen = engine ?? settings.imageSearch;
  /** Stays in the list after another engine is picked, so the reader can go back to it. */
  const [own] = useState(isOwnAddress(settings.imageSearch) ? settings.imageSearch : null);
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
  const choose = async (next: string) => {
    setEngine(next);
    try {
      await change({ imageSearch: next });
    } catch (error) {
      onProblem(messageOf(error));
    }
    setEngine(null);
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
        <Field label="Search with">
          {(control) => (
            <select {...control} value={chosen} onChange={(event) => void choose(event.target.value)}>
              {ENGINES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              {own && <option value={own}>Your own address</option>}
            </select>
          )}
        </Field>
      </div>
      <p className="small quiet">
        In the search, open a picture and choose Copy image. Then come back and choose Paste cover.
      </p>
    </div>
  );
}
