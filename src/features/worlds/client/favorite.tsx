"use client";

import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button } from "@/ui/controls";

interface FavoriteButtonProps {
  /** As the server last told it. */
  find: { id: string; isFavorite: boolean };
  name: string;
  /** A planet has favorites of its own. */
  of?: "find" | "planet";
}

/** A heart that marks one find. It changes at once and goes back if the change could not be saved. */
export function FavoriteButton({ find, name, of = "find" }: FavoriteButtonProps) {
  // The reader's choice counts until the find is read again. It may have changed in a window meanwhile.
  const [chosen, setChosen] = useState<{ over: typeof find; value: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isSaving = useRef(false);
  const wanted = useRef(false);
  const latest = useRef(find);
  useEffect(() => void (latest.current = find), [find]);
  const isOn = chosen?.over === find ? chosen.value : find.isFavorite;
  const press = async () => {
    const before = isOn;
    wanted.current = !isOn;
    setChosen({ over: find, value: !isOn });
    setProblem(null);
    // A press while an earlier one is being saved is saved after it, so the last press counts.
    if (isSaving.current) return;
    isSaving.current = true;
    let saved = before;
    try {
      while (saved !== wanted.current) {
        const favorite = wanted.current;
        await (of === "planet"
          ? api("PATCH", `/planets/${find.id}`, { favorite })
          : api("PUT", `/journal/${find.id}/favorite`, { favorite }));
        saved = favorite;
      }
    } catch (reason) {
      setProblem(messageOf(reason));
    } finally {
      isSaving.current = false;
      // An answer that was on its way before this one may have replaced the find.
      setChosen({ over: latest.current, value: saved });
    }
  };
  return (
    <span className="favorite">
      <Button
        kind="quiet"
        icon="heart"
        iconOnly={`Favorite ${name}`}
        data-tip={isOn ? "Remove from favorites" : "Add to favorites"}
        data-tip-live=""
        aria-pressed={isOn}
        onClick={() => void press()}
      />
      {problem && (
        <span role="alert" className="small field-error">
          {problem}
        </span>
      )}
    </span>
  );
}
