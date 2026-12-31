"use client";

import { type FormEvent, useId, useState } from "react";
import { messageOf } from "@/ui/api";
import { Button, CancelButton, Dialog, Message, useFinish } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Icon } from "@/ui/icon";
import { SearchBox } from "@/ui/search-box";
import { IconSwitch } from "@/ui/switch";
import { MoreHere, useMore } from "@/ui/use-more";
import type { Planet } from "../shared/planets";
import { type JournalEntry, type JournalPage, KIND_LABEL, shownName } from "../shared/worlds";
import { Later, Portrait } from "./art";
import { moveTo } from "./placing";

const KINDS = [
  { value: "both", label: "Everyone", icon: "all" },
  { value: "fauna", label: "Fauna only", icon: "fauna" },
  { value: "flora", label: "Flora only", icon: "flora" },
] as const;

interface AddFindsProps {
  planet: Planet;
  /** How many more fit. */
  room: number;
  onClose: () => void;
}

/** Choose who else lives on one planet. */
export function AddFinds({ planet, room, onClose }: AddFindsProps) {
  return (
    <Dialog title={`Add to ${planet.name}`} open onClose={onClose} wide>
      {room > 0 ? (
        <Chooser planet={planet} room={room} />
      ) : (
        <div className="stack">
          <p>{planet.name} is full. Move someone to another planet first.</p>
          <div className="row">
            <CancelButton label="Close" />
          </div>
        </div>
      )}
    </Dialog>
  );
}

function Chooser({ planet, room }: Omit<AddFindsProps, "onClose">) {
  const finish = useFinish();
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("both");
  const [isHomeless, setHomeless] = useState(true);
  const [chosen, setChosen] = useState<JournalEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEntered({ dirty: false, busy });
  const query = new URLSearchParams({
    ...(q && { q }),
    ...(kind !== "both" && { kind }),
    ...(isHomeless ? { planet: "none" } : { "not-on": planet.id }),
    sort: "found",
  }).toString();
  const toggle = (find: JournalEntry) =>
    setChosen((now) =>
      now.some(({ id }) => id === find.id) ? now.filter(({ id }) => id !== find.id) : [...now, find],
    );
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await moveTo(chosen, planet);
      finish();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <div className="place-picker">
      <search>
        <form
          className="place-tools"
          aria-label="Find Flora and Fauna"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            setQ(typed.trim());
          }}
        >
          <SearchBox
            label="Search by name, work or observation"
            value={typed}
            onChange={(next) => {
              setTyped(next);
              if (!next) setQ("");
            }}
          />
          <button
            type="button"
            className="chip-toggle"
            aria-pressed={isHomeless}
            onClick={() => setHomeless(!isHomeless)}
          >
            {isHomeless && <Icon name="check" />}
            Not placed yet
          </button>
          <span className="place-sort">
            <IconSwitch label="Show" value={kind} options={KINDS} onChange={setKind} />
          </span>
        </form>
      </search>
      <Finds
        key={query}
        query={query}
        chosen={chosen}
        isNarrowed={q !== "" || kind !== "both"}
        isFull={chosen.length >= room}
        onToggle={toggle}
        onEveryone={isHomeless ? () => setHomeless(false) : undefined}
      />
      <div className="place-foot">
        {error && <Message tone="bad">{error}</Message>}
        <div className="row place-actions">
          <span role="status" className="small quiet">
            {chosen.length} chosen, room for {room}
          </span>
          <CancelButton busy={busy} />
          <Button
            kind="primary"
            busy={busy}
            aria-disabled={busy || !chosen.length}
            onClick={() => void save()}
          >
            Add {chosen.length || ""}
          </Button>
        </div>
      </div>
    </div>
  );
}

interface FindsProps {
  query: string;
  chosen: JournalEntry[];
  /** No more fit, so only those chosen can be pressed. */
  isFull: boolean;
  /** The reader searched or chose a kind. */
  isNarrowed: boolean;
  onToggle: (find: JournalEntry) => void;
  onEveryone?: () => void;
}

function Finds({ query, chosen, isFull, isNarrowed, onToggle, onEveryone }: FindsProps) {
  const list = useMore<JournalPage>(`/journal?${query}`);
  const id = useId();
  const finds = list.pages?.flatMap(({ specimens }) => specimens) ?? [];
  return (
    <div className="pick-scroll" tabIndex={-1}>
      <fieldset className="place-planets">
        <legend className="visually-hidden" id={id}>
          Flora and Fauna
        </legend>
        {finds.map((find) => {
          const isOn = chosen.some((one) => one.id === find.id);
          return (
            <label key={find.id} className="place-planet">
              <input
                className="drawn-input"
                type="checkbox"
                checked={isOn}
                disabled={isFull && !isOn}
                onChange={() => onToggle(find)}
              />
              <Later className="art-sprite-small">{() => <Portrait specimen={find} />}</Later>
              <strong>{shownName(find)}</strong>
              <span className="small quiet">
                {find.planet ? `On ${find.planet.name}` : KIND_LABEL[find.kind]}
              </span>
            </label>
          );
        })}
        {list.pages && !finds.length && (
          <div className="empty quiet">
            <p>{onEveryone && !isNarrowed ? "Nobody is waiting for a planet." : "Nobody found."}</p>
            {onEveryone && (
              <div>
                <Button onClick={onEveryone}>Look on other planets</Button>
              </div>
            )}
          </div>
        )}
        <div className="place-more">
          <MoreHere list={list} what="finds" />
        </div>
      </fieldset>
    </div>
  );
}
