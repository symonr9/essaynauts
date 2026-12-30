"use client";

import { type RefObject, useState, useSyncExternalStore } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Message, Notice } from "@/ui/controls";
import { OnPage } from "@/ui/on-page";
import { rescueFocus } from "@/ui/rescue-focus";
import type { PlanetRecipe } from "../shared/planet";
import type { Planet, PlanetDetails } from "../shared/planets";
import { worldChanged } from "./design-line";
import { Redesign } from "./redesign";

interface Looks {
  /** How the planet looked before the last change. */
  before: PlanetRecipe | null;
  /** The look a new design was asked for in place of. Undo reaches it once that design is here. */
  asked: PlanetRecipe | null;
}
const NONE: Looks = { before: null, asked: null };
/** Kept until the app is loaded again, so leaving the page keeps the way back. */
const looks = new Map<string, Looks>();
const listeners = new Set<() => void>();
const keep = (id: string, next: Looks) => {
  looks.set(id, next);
  for (const heard of listeners) heard();
};
const subscribe = (heard: () => void) => {
  listeners.add(heard);
  return () => void listeners.delete(heard);
};

interface ChangePlanetProps {
  planet: Planet;
  isDynamic: boolean;
  onChange: (next: PlanetDetails) => void;
  /** Takes the keyboard when the button that was pressed goes away. */
  around: RefObject<HTMLElement | null>;
}

/** Give a planet another look, and take the last one back. */
export function ChangePlanet({ planet, isDynamic, onChange, around }: ChangePlanetProps) {
  const { id, recipe, isForming, influence } = planet;
  const [isOpen, setIsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { before, asked } = useSyncExternalStore(
    subscribe,
    () => looks.get(id) ?? NONE,
    () => NONE,
  );
  // The design that was asked for is here, unless it failed and the old one stayed.
  const isReplaced = asked && !isForming && JSON.stringify(recipe) !== JSON.stringify(asked);
  const last = isReplaced ? asked : before;
  // A planet never repeats what stayed with the reader, so an earlier look with it is gone for good.
  const earlier = last && last.motif !== influence ? last : null;
  const show = (next: PlanetDetails) => {
    onChange(next);
    worldChanged();
  };
  const undo = async () => {
    setProblem(null);
    try {
      show(await api<PlanetDetails>("PUT", `/planets/${id}`, { recipe: earlier }));
      keep(id, NONE);
      setNotice("Back to the previous look.");
    } catch (error) {
      setNotice(null);
      setProblem(messageOf(error));
    }
    rescueFocus(() => around.current);
  };
  return (
    <>
      {recipe && !isForming && (
        <div className="row">
          <Button icon="adjust" iconOnly="Change this planet" onClick={() => setIsOpen(true)} />
          {earlier && <Button icon="restore" iconOnly="Undo the last change" onClick={() => void undo()} />}
        </div>
      )}
      <Notice>{notice}</Notice>
      {problem && <Message tone="bad">{problem}</Message>}
      {/* Outside the part of the page it changes, so nothing there reaches in. */}
      <OnPage>
        <Redesign
          planet={planet}
          isDynamic={isDynamic}
          open={isOpen}
          onClose={() => setIsOpen(false)}
          onAsked={() => keep(id, { before: last, asked: recipe })}
          onSaved={(next) => {
            setProblem(null);
            const isAsked = next.planet.isForming === true;
            if (!isAsked) keep(id, { before: recipe, asked: null });
            show(next);
            setNotice(isAsked ? null : "Planet updated.");
            // The button that opened the dialog is gone while the planet forms.
            if (isAsked) rescueFocus(() => around.current);
          }}
        />
      </OnPage>
    </>
  );
}
