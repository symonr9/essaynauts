"use client";

import { type RefObject, useState, useSyncExternalStore } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, Message, Notice } from "@/ui/controls";
import { OnPage } from "@/ui/on-page";
import { rescueFocus } from "@/ui/rescue-focus";
import type { PlanetRecipe } from "../shared/planet";
import type { BookWorld, World } from "../shared/worlds";
import { worldChanged } from "./design-line";
import { Redesign } from "./redesign";

interface Looks {
  /** How the world looked before the last change. */
  before: PlanetRecipe | null;
  /** The look a new design was asked for in place of. Undo reaches it once that design is here. */
  asked: PlanetRecipe | null;
}
const NONE: Looks = { before: null, asked: null };
/** Kept until the app is loaded again, so a planet's own window and the World tab take back the same change. */
const looks = new Map<string, Looks>();
const listeners = new Set<() => void>();
const keep = (bookId: string, next: Looks) => {
  looks.set(bookId, next);
  for (const heard of listeners) heard();
};
const subscribe = (heard: () => void) => {
  listeners.add(heard);
  return () => void listeners.delete(heard);
};

interface ChangeWorldProps {
  world: World;
  isDynamic: boolean;
  onChange: (next: BookWorld) => void;
  /** Takes the keyboard when the button that was pressed goes away. */
  around: RefObject<HTMLElement | null>;
}

/** Give a planet another look, and take the last one back. */
export function ChangeWorld({ world, isDynamic, onChange, around }: ChangeWorldProps) {
  const { bookId, recipe, isForming, influence } = world;
  const [isOpen, setIsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { before, asked } = useSyncExternalStore(
    subscribe,
    () => looks.get(bookId) ?? NONE,
    () => NONE,
  );
  // The design that was asked for is here, unless it failed and the old one stayed.
  const isReplaced = asked && !isForming && JSON.stringify(recipe) !== JSON.stringify(asked);
  const last = isReplaced ? asked : before;
  // A world never repeats what stayed with the reader, so an earlier look with it is gone for good.
  const earlier = last && last.motif !== influence ? last : null;
  const show = (next: BookWorld) => {
    onChange(next);
    worldChanged();
  };
  const undo = async () => {
    setProblem(null);
    try {
      show(await api<BookWorld>("PUT", `/worlds/${bookId}`, { recipe: earlier }));
      keep(bookId, NONE);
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
          <Button icon="adjust" iconOnly="Change this world" onClick={() => setIsOpen(true)} />
          {earlier && <Button icon="restore" iconOnly="Undo the last change" onClick={() => void undo()} />}
        </div>
      )}
      <Notice>{notice}</Notice>
      {problem && <Message tone="bad">{problem}</Message>}
      {/* Outside the part of the page it changes, so nothing there reaches in. */}
      <OnPage>
        <Redesign
          world={world}
          isDynamic={isDynamic}
          open={isOpen}
          onClose={() => setIsOpen(false)}
          onAsked={() => keep(bookId, { before: last, asked: recipe })}
          onSaved={(next) => {
            setProblem(null);
            const isAsked = next.world?.isForming === true;
            if (!isAsked) keep(bookId, { before: recipe, asked: null });
            show(next);
            setNotice(isAsked ? null : "World updated.");
            // The button that opened the dialog is gone while the planet forms.
            if (isAsked) rescueFocus(() => around.current);
          }}
        />
      </OnPage>
    </>
  );
}
