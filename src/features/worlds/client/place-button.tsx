"use client";

import { Button } from "@/ui/controls";
import { shownName } from "../shared/worlds";
import { type Find, placeFinds } from "./placing";

/** Choose where a find lives. */
export function PlaceButton({ find }: { find: Find }) {
  return (
    <Button
      kind="quiet"
      icon="place"
      iconOnly={find.planet ? `Move ${shownName(find)}` : `Place ${shownName(find)}`}
      data-tip={find.planet ? "Move to another planet" : "Place on a planet"}
      onClick={() => placeFinds([find])}
    />
  );
}
