"use client";

import { useState, useSyncExternalStore, type DragEvent } from "react";
import { api, messageOf } from "@/ui/api";
import { inFront, rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import { showToast, showToastSoon } from "@/ui/toast";
import type { Move, Placed } from "../shared/planets";
import { shownName, type Specimen } from "../shared/worlds";
import { worldChanged } from "./design-line";
import { live } from "./living";

/** What placing needs to know about a find. */
export type Find = Pick<
  Specimen,
  "id" | "name" | "nickname" | "kind" | "tier" | "recipe" | "isForming" | "planet"
>;

/* One window for choosing a planet stands over the whole app. Anything that shows a find can open it. */
export type Asked =
  | {
      what: "place";
      finds: Find[];
      /** Just found, so the window introduces it. */
      isNew?: boolean;
      onPlaced?: () => void;
    }
  /** Suggest a planet for everyone without one. */
  | { what: "suggest" };
let asked: Asked | null = null;
const listeners = new Set<() => void>();
export function askPlace(next: Asked | null): void {
  asked = next;
  for (const heard of listeners) heard();
}
export const useAsked = () =>
  useSyncExternalStore(
    (heard) => {
      listeners.add(heard);
      return () => void listeners.delete(heard);
    },
    () => asked,
    () => null,
  );
export const placeFinds = (finds: Find[], more: { isNew?: boolean; onPlaced?: () => void } = {}) =>
  askPlace({ what: "place", finds, ...more });

/** Such as "Harbor Cat" or "3 finds". */
export const nameFinds = (finds: Find[]): string =>
  finds.length === 1 ? shownName(finds[0]!) : `${finds.length} finds`;

const send = async (moves: Move[]) => {
  const placed = await api<Placed>("POST", "/planets/place", { moves });
  worldChanged();
  // Whoever moved in is in the log at once.
  const homes = new Set(moves.flatMap(({ to }) => to ?? []));
  if (homes.size) void live([...homes]);
  return placed;
};

/** Move finds, and offer to put everything back. It throws when nothing was moved. */
export async function move(moves: Move[], said: string): Promise<void> {
  const { undo } = await send(moves);
  if (!undo.length) return;
  // The window that moved them closes first.
  void showToastSoon({
    title: said,
    action: {
      label: "Undo",
      icon: "restore",
      onSelect: () => {
        send(undo)
          .then(() => showToast({ title: "Undone. Everything is back in place." }))
          .catch((error: unknown) => showToast({ title: messageOf(error), isProblem: true }));
      },
    },
  });
}

/** Move finds to a planet, or off theirs. */
export function moveTo(finds: Find[], planet: { id: string; name: string } | null): Promise<void> {
  const [who, many] = [nameFinds(finds), finds.length > 1];
  return move(
    finds.map(({ id }) => ({ id, to: planet?.id ?? null })),
    planet
      ? `${who} ${many ? "live" : "lives"} on ${planet.name} now.`
      : `${who} ${many ? "aren’t" : "isn’t"} on a planet now.`,
  );
}
/** The same from a menu or a drop, where no window is open to say what went wrong. */
export const moveNow = (finds: Find[], planet: { id: string; name: string } | null): void =>
  void moveTo(finds, planet).catch((error: unknown) =>
    showToast({ title: messageOf(error), isProblem: true }),
  );

/** What opened a window for placing often goes once its find has a home. Focus then goes to the nearest place left. */
export const keepFocus = () =>
  rescueFocus(() => {
    const near = (selector: string) => inFront().querySelector<HTMLElement>(selector);
    return near(".homeless button") ?? near(".window-body") ?? near("#content");
  }, SLOW_LIST);

/** What the pointer carries. It never leaves this tab. */
let carried: Find[] | null = null;

/** Let the pointer carry these finds to a planet. Everything it does can be done with a button too. */
export const carries = (finds: Find[]) => ({
  draggable: true,
  onDragStart: (event: DragEvent) => {
    carried = finds;
    event.stopPropagation();
    event.dataTransfer.effectAllowed = "move";
    // Firefox carries nothing without some data.
    event.dataTransfer.setData("text/plain", finds.map(shownName).join(", "));
  },
  onDragEnd: () => void (carried = null),
});

/** A planet, or null for the place without one, that takes in what the pointer carries. */
export function useDrop(planet: { id: string; name: string } | null) {
  const [isOver, setOver] = useState(false);
  const takes = () => carried?.some((find) => (find.planet?.id ?? null) !== (planet?.id ?? null)) ?? false;
  return {
    "data-over": isOver || undefined,
    onDragOver: (event: DragEvent) => {
      if (!takes()) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      if (!isOver) setOver(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (event: DragEvent) => {
      setOver(false);
      if (!takes()) return;
      event.preventDefault();
      moveNow(carried!, planet);
      carried = null;
    },
  };
}
