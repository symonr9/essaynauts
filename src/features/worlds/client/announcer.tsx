"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/ui/api";
import { onEarned, tellArrived } from "@/ui/changes";
import { Button, CancelButton, Dialog } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { showToast } from "@/ui/toast";
import { isTyping } from "@/ui/typing";
import { useResource } from "@/ui/use-resource";
import type { Earned, Growing, PlanetDetails } from "../shared/planets";
import { TIER_LABEL } from "../shared/random";
import { shownName, type SpecimenPage } from "../shared/worlds";
import { PlanetArt, planetPath, Portrait, Sapling } from "./art";
import { Forming } from "./design-line";
import { freshJournal } from "./journal-place";
import { placeFinds } from "./placing";
import { PlanetName } from "./planet-name";
import { settleAll } from "./settling";

const count = (total: number, one: string, many = `${one}s`) => `${total} ${total === 1 ? one : many}`;

/** While the reader writes, a window would be in the way. A message says it there. */
const isWriting = () => /^\/(essays|notes|import)\/./.test(location.pathname) || isTyping();
/** How long a new planet waits for the dialog that added its work to close. */
const PATIENCE_MS = 3000;
async function whenClear(): Promise<boolean> {
  for (let waited = 0; waited <= PATIENCE_MS; waited += 100) {
    if (!document.querySelector("dialog:modal")) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

/** One summary for everything that many saves brought. */
function tellMany({ planets, many }: Earned): void {
  const { works, notes, plants, seeds } = many!;
  const found = [
    planets.length && count(planets.length, "planet"),
    plants.length && count(plants.length, "plant"),
  ]
    .filter(Boolean)
    .join(" and ");
  const from = [works && count(works, "work"), notes && count(notes, "note")].filter(Boolean).join(" and ");
  if (!found) {
    if (seeds)
      showToast({
        isMinor: true,
        title: `You planted ${count(seeds, "seed")}`,
        text: `From ${from}. Add more notes to grow them.`,
      });
    return;
  }
  showToast({
    title: `You discovered ${found}`,
    text: `From ${from}`,
    action: { label: "See them", href: planets.length ? "/planets" : freshJournal("flora") },
    isLasting: true,
  });
}

async function tellPlant({ id, notes, goal, isGrown }: NonNullable<Earned["plant"]>): Promise<void> {
  if (isGrown) {
    const plant = await api<SpecimenPage>("GET", `/journal/${id}`);
    showToast({
      picture: <Portrait specimen={plant} />,
      title: `You discovered ${shownName(plant)}`,
      text: `${TIER_LABEL[plant.tier]} Flora, grown from your notes${plant.book ? ` on ${plant.book.title}` : ""}`,
      action: {
        label: "Place",
        icon: "place",
        // It may have got its design or a planet since.
        onSelect: () => {
          api<SpecimenPage>("GET", `/journal/${id}`)
            .catch(() => plant)
            .then((now) => placeFinds([now]));
        },
      },
      isLasting: true,
    });
    return;
  }
  if (notes !== 1) return;
  const seed = await api<Growing>("GET", `/plants/${id}`);
  showToast({
    // A full-grown plant that still waits says more than a new seed.
    isMinor: true,
    picture: <Sapling growing={seed} />,
    title: "You planted a seed",
    text: `${count(goal - notes, "more note")}${seed.work ? ` on ${seed.work.title}` : ""} until it’s grown`,
    progress: { value: notes, max: goal },
  });
}

/** Says what a saved work or Note brought, wherever it was saved. */
export function Announcer() {
  const [planetId, setPlanetId] = useState<string | null>(null);
  useEffect(
    () =>
      onEarned((reply) => {
        const earned = reply as Earned;
        const { planets, plant, many, left } = earned;
        const tell = async () => {
          if (many) return tellMany(earned);
          const [planet] = planets;
          if (planet) {
            if (!isWriting() && (await whenClear()) && !isWriting()) return setPlanetId(planet);
            const { planet: found } = await api<PlanetDetails>("GET", `/planets/${planet}`);
            showToast({
              picture: <PlanetArt planet={found} />,
              title: "You discovered a planet",
              text: found.isForming ? "It’s still taking shape." : found.name,
              action: { label: "Visit", href: planetPath(planet) },
              isLasting: true,
            });
          } else if (plant) await tellPlant(plant);
          else if (left !== null)
            showToast({ isMinor: true, title: `${count(left, "more work")} until your next planet` });
        };
        if (!planets.length && !plant && !many && left === null) return;
        // Its design comes first, so nothing is announced without a name. A failure is no reason to interrupt.
        settleAll()
          .catch(() => {})
          .then(tell)
          .catch(() => {})
          .finally(tellArrived);
      }),
    [],
  );
  return planetId && <PlanetFound key={planetId} id={planetId} onClose={() => setPlanetId(null)} />;
}

/** A new planet, and what led to it. */
function PlanetFound({ id, onClose }: { id: string; onClose: () => void }) {
  const resource = useResource<PlanetDetails>(`/planets/${id}`);
  const router = useRouter();
  const isLeaving = useRef(false);
  const close = () => {
    if (isLeaving.current) return;
    isLeaving.current = true;
    void api("POST", "/planets/seen", { ids: [id] }).catch(() => {});
    onClose();
  };
  return (
    <Dialog title="You discovered a planet" open onClose={close}>
      <Loaded resource={resource} what="your planet">
        {({ planet, sources, hidden }) => (
          <div className="planet-found" data-creature tabIndex={-1}>
            <PlanetArt
              planet={planet}
              size="medium"
              label={planet.isForming ? "Its silhouette" : `The planet ${planet.name}`}
            />
            {planet.isForming ? (
              <Forming kind="planet" id={id} />
            ) : (
              <h3 className="serif">
                <PlanetName planet={planet} onSaved={resource.set}>
                  {planet.name}
                </PlanetName>
              </h3>
            )}
            {sources.length > 0 && (
              <p className="quiet">
                Inspired by {sources.map(({ title }) => title).join(", ")}
                {hidden > 0 && ` and ${count(hidden, "hidden work")}`}
              </p>
            )}
            <div className="row">
              <CancelButton label="Done" />
              <Button
                kind="primary"
                icon="worlds"
                onClick={() => {
                  close();
                  router.push(planetPath(id));
                }}
              >
                Visit
              </Button>
            </div>
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}
