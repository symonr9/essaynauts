"use client";

import { useRef, useState } from "react";
import { messageOf } from "@/ui/api";
import { Button, Confirm, Message } from "@/ui/controls";
import { OnPage } from "@/ui/on-page";
import { rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import type { Specimen } from "../shared/worlds";
import { chooseDesign, shuffleDesign } from "./design-line";

/** Give a plant or creature another look, once it has one. */
export function ChangeDesign({ specimen, canDesign }: { specimen: Specimen; canDesign: boolean }) {
  const { id, isForming } = specimen;
  const isDrawn = specimen.recipe?.drawn !== undefined;
  const [asking, setAsking] = useState<"new" | "preset" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const row = useRef<HTMLDivElement>(null);
  if (isForming || !specimen.recipe) return null;
  const change = (what: "new" | "preset") => {
    const around = row.current?.closest<HTMLElement>("[data-creature]") ?? null;
    setBusy(true);
    setError(null);
    // A preset gives way to another one.
    (what === "preset" && !isDrawn ? shuffleDesign(id) : chooseDesign(id, what === "preset"))
      .then(() => rescueFocus(() => around, SLOW_LIST))
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setBusy(false));
  };
  const press = (what: "new" | "preset") => {
    // Another preset is one press away. A design from a model cannot.
    if (isDrawn) setAsking(what);
    else change(what);
  };
  return (
    <>
      <div className="row" ref={row}>
        {canDesign && (
          <Button
            icon="design"
            iconOnly="New design"
            data-tip="New Dynamic design"
            busy={busy}
            onClick={() => press("new")}
          />
        )}
        <Button
          icon={isDrawn ? "preset" : "random"}
          iconOnly={isDrawn ? "Use a preset" : "Shuffle"}
          busy={busy}
          onClick={() => press("preset")}
        />
      </div>
      {error && <Message tone="bad">{error}</Message>}
      <OnPage>
        <Confirm
          title={asking === "preset" ? "Use a preset?" : "Make a new design?"}
          open={asking !== null}
          action={asking === "preset" ? "Use a preset" : "Make a new design"}
          tone="primary"
          onClose={() => setAsking(null)}
          onConfirm={() => asking && change(asking)}
        >
          <p>
            {asking === "preset"
              ? "You’ll lose the design it has now. Your nickname and observations will stay."
              : "The design it has now will be replaced for good once the new one is ready. Your nickname and observations will stay."}
          </p>
        </Confirm>
      </OnPage>
    </>
  );
}
