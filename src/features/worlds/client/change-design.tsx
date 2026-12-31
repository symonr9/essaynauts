"use client";

import { type RefObject, useRef, useState } from "react";
import { messageOf } from "@/ui/api";
import { Button, Confirm, Message } from "@/ui/controls";
import type { MenuItem } from "@/ui/menu";
import { OnPage } from "@/ui/on-page";
import { rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import type { Specimen } from "../shared/worlds";
import { chooseDesign, shuffleDesign } from "./design-line";

/** Other looks for a plant or creature, as items for a menu or for buttons, and the question before one is lost. */
export function useChangeDesign(
  specimen: Specimen | null,
  canDesign: boolean,
  within: RefObject<HTMLElement | null>,
) {
  const isDrawn = specimen?.recipe?.drawn !== undefined;
  const [asking, setAsking] = useState<"new" | "preset" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (what: "new" | "preset") => {
    if (!specimen) return;
    const { id } = specimen;
    const around = within.current?.closest<HTMLElement>("[data-creature]") ?? null;
    setBusy(true);
    setError(null);
    // A preset gives way to another one.
    (what === "preset" && !isDrawn ? shuffleDesign(id) : chooseDesign(id, what === "preset"))
      .then(() => rescueFocus(() => around, SLOW_LIST))
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setBusy(false));
  };
  const press = (what: "new" | "preset") => () => {
    if (busy) return;
    // Another preset is one press away. A design from a model cannot.
    if (isDrawn) setAsking(what);
    else change(what);
  };
  const items: MenuItem[] =
    !specimen?.recipe || specimen.isForming || specimen.isEvolved
      ? []
      : [
          ...(canDesign ? [{ label: "New design", icon: "design", onSelect: press("new") } as const] : []),
          {
            label: isDrawn ? "Use a preset" : "Shuffle",
            icon: isDrawn ? "preset" : "random",
            onSelect: press("preset"),
          },
        ];
  const question = (
    <>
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
  return { items, busy, question };
}

/** Give a plant or creature another look, once it has one. */
export function ChangeDesign({ specimen, canDesign }: { specimen: Specimen; canDesign: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const { items, busy, question } = useChangeDesign(specimen, canDesign, row);
  if (!items.length) return null;
  return (
    <>
      <div className="row" ref={row}>
        {items.map(({ label, icon, onSelect }) => (
          <Button
            key={label}
            icon={icon}
            iconOnly={label}
            data-tip={label === "New design" ? "New Dynamic design" : undefined}
            busy={busy}
            onClick={onSelect}
          />
        ))}
      </div>
      {question}
    </>
  );
}
