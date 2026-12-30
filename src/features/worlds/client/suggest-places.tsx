"use client";

import { useState } from "react";
import { messageOf } from "@/ui/api";
import { Button, CancelButton, Dialog, Message, useFinish } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Loaded } from "@/ui/loaded";
import { useResource } from "@/ui/use-resource";
import type { Suggestions } from "../shared/planets";
import { shownName } from "../shared/worlds";
import { Later, Portrait } from "./art";
import { keepFocus, move } from "./placing";

/** Suggest a planet for each find without one. Nothing moves until the reader has looked it over. */
export function SuggestPlaces({ onClose }: { onClose: () => void }) {
  const resource = useResource<Suggestions>("/planets/suggest", { still: true });
  return (
    <Dialog title="Suggested planets" open onClose={onClose}>
      <Loaded resource={resource} what="suggestions">
        {(found) =>
          found.moves.length ? (
            <Review found={found} />
          ) : (
            <div className="stack">
              <p>
                {found.left
                  ? "No planet has room right now. Add to your library to find another, move someone out, or raise the limit in Settings."
                  : "Everyone already has a planet."}
              </p>
              <div className="row">
                <CancelButton label="Close" />
              </div>
            </div>
          )
        }
      </Loaded>
    </Dialog>
  );
}

function Review({ found }: { found: Suggestions }) {
  const finish = useFinish();
  /** Where each goes. An empty choice leaves one out. */
  const [to, setTo] = useState<Record<string, string>>(() =>
    Object.fromEntries(found.moves.map(({ find, planetId }) => [find.id, planetId])),
  );
  const [start] = useState(to);
  /** Every choice lists every planet, so only the row in use has them all. */
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Where each went before it was left out, for when it is chosen again. */
  const [last, setLast] = useState<Record<string, string>>({});
  useEntered({ dirty: to !== start, busy });
  const planets = new Map(found.planets.map((planet) => [planet.id, planet]));
  const load = new Map<string, number>();
  for (const id of Object.values(to)) if (id) load.set(id, (load.get(id) ?? 0) + 1);
  const crowded = [...load].flatMap(([id, count]) => {
    const planet = planets.get(id)!;
    return count > planet.room ? [planet] : [];
  });
  const moves = found.moves.flatMap(({ find }) => (to[find.id] ? [{ id: find.id, to: to[find.id]! }] : []));
  const choose = (id: string, planetId: string) => {
    if (!planetId) setLast((now) => ({ ...now, [id]: to[id]! }));
    setTo((now) => ({ ...now, [id]: planetId }));
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await move(moves, `${moves.length} ${moves.length === 1 ? "find has" : "finds have"} a planet now.`);
      finish();
      keepFocus();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <div className="place-picker">
      <p className="quiet">
        Based on their themes and the works behind them. Change or leave out any you like.
      </p>
      <ul className="pick-scroll suggest-list">
        {found.moves.map(({ find, planetId }) => {
          const chosen = to[find.id]!;
          const name = shownName(find);
          const back = last[find.id] ?? planetId;
          return (
            <li key={find.id} className="suggest-row">
              <input
                type="checkbox"
                aria-label={`Place ${name}`}
                checked={chosen !== ""}
                onChange={() => choose(find.id, chosen ? "" : back)}
              />
              <Later className="art-sprite-tiny">{() => <Portrait specimen={find} size="tiny" />}</Later>
              <span className="suggest-name">{name}</span>
              <select
                aria-label={`Planet for ${name}`}
                value={chosen}
                onPointerDown={() => setActive(find.id)}
                onFocus={() => setActive(find.id)}
                onChange={(event) => choose(find.id, event.target.value)}
              >
                <option value="">Leave out</option>
                {(active === find.id ? found.planets : chosen ? [planets.get(chosen)!] : []).map((planet) => (
                  <option key={planet.id} value={planet.id}>
                    {planet.name}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
      <div className="place-foot">
        {crowded.length > 0 && (
          <Message tone="warn">
            {crowded[0]!.name} has room for {crowded[0]!.room} more. Choose another planet for some of them.
          </Message>
        )}
        {found.left > 0 && (
          <p className="small quiet">
            {found.left} more {found.left === 1 ? "isn’t" : "aren’t"} in this list. Place these first, then
            come back.
          </p>
        )}
        {error && <Message tone="bad">{error}</Message>}
        <div className="row place-actions">
          <CancelButton busy={busy} label="Not now" />
          <Button
            kind="primary"
            busy={busy}
            aria-disabled={busy || !moves.length || crowded.length > 0}
            onClick={() => void save()}
          >
            Place {moves.length || ""}
          </Button>
        </div>
      </div>
    </div>
  );
}
