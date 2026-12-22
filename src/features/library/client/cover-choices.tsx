"use client";

import { useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import { FoundCover } from "./cover";

const SHOWN = 12;

interface CoverChoicesProps {
  covers: number[];
  chosen: number | null;
  busy: boolean;
  onChoose: (coverId: number) => void;
}

/** The covers one source has for a work. The server fetches each, and only as it comes into view. */
export function CoverChoices({ covers, chosen, busy, onChoose }: CoverChoicesProps) {
  const [isLong, setIsLong] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  if (covers.length < 2 && !(covers.length === 1 && chosen !== covers[0])) return null;
  return (
    <div className="stack-tight" role="group" aria-label="Covers from Open Library">
      <ul ref={list} className="row cover-choices" role="list">
        {covers.slice(0, isLong ? undefined : SHOWN).map((id, index) => (
          <li key={id}>
            <button
              type="button"
              className="cover-choice"
              aria-pressed={id === chosen}
              aria-label={`Cover ${index + 1} of ${covers.length}`}
              aria-disabled={busy}
              onClick={() => !busy && onChoose(id)}
            >
              <FoundCover coverId={id} size="small" />
            </button>
          </li>
        ))}
      </ul>
      {!isLong && covers.length > SHOWN && (
        <div>
          <Button
            kind="quiet"
            onClick={() => {
              setIsLong(true);
              rescueFocus(() => list.current?.children[SHOWN]?.querySelector("button"));
            }}
          >
            Show more covers
          </Button>
        </div>
      )}
    </div>
  );
}

interface WorkCoversProps {
  work: string;
  busy: boolean;
  onChoose: (coverId: number) => void;
  onProblem: (text: string) => void;
}

/** The same choice for a book already in the library, asked for only when the reader wants it. */
export function WorkCovers({ work, busy, onChoose, onProblem }: WorkCoversProps) {
  const [covers, setCovers] = useState<number[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const load = async () => {
    setIsLoading(true);
    try {
      const found = await api<{ covers: number[] }>("GET", `/lookup/covers?work=${encodeURIComponent(work)}`);
      if (found.covers.length) {
        setCovers(found.covers);
        rescueFocus(() => area.current?.querySelector<HTMLElement>(".cover-choice"));
      } else onProblem("Open Library has no covers for this book.");
    } catch (reason) {
      onProblem(messageOf(reason));
    }
    setIsLoading(false);
  };
  return (
    <div ref={area}>
      {covers ? (
        <CoverChoices
          covers={covers}
          chosen={chosen}
          busy={busy}
          onChoose={(id) => {
            setChosen(id);
            onChoose(id);
          }}
        />
      ) : (
        <Button icon="library" busy={isLoading} onClick={() => void load()}>
          Covers from Open Library
        </Button>
      )}
    </div>
  );
}
