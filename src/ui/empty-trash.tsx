"use client";

import { type ReactNode, useState } from "react";
import { api, messageOf } from "./api";
import { Button, Dialog, Message } from "./controls";

/** What Trash held at one moment. Emptying it leaves alone whatever arrived later. */
export interface TrashCount {
  at: string;
  total: number;
  /** Those with a creature the reader found. Each needs its own choice. */
  fauna: { id: string; title: string }[];
  /** All of those, when there are more than the list holds. */
  faunaTotal: number;
  /** One of the records the page asked about is here. */
  hasDraft: boolean;
}
export interface Emptied {
  removed: string[];
  creatures: string[];
  left: number;
  pendingImages: number;
}

interface EmptyTrashProps {
  /** "essays" or "notes", as the address names them. */
  kind: "essays" | "notes";
  /** "essay" or "Note", as the reader knows them. */
  one: string;
  /** Records with an unsaved reflection in this tab, whether or not they are in Trash. */
  drafts: () => string[];
  /** Called after each batch, so drafts about removed records can go too. */
  onRemoved: (batch: Emptied) => void;
  onDone: (removed: number, pendingImages: number) => Promise<void>;
  /** What is lost. */
  children: ReactNode;
}

/** Delete everything in one Trash, however many pages it fills. The server removes it in batches. */
export function EmptyTrash({ kind, one, drafts, onRemoved, onDone, children }: EmptyTrashProps) {
  const [asked, setAsked] = useState<TrashCount | null>(null);
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  /** What is already gone, so a retry after a failure adds to it and closing still updates the list. */
  const [gone, setGone] = useState({ removed: 0, pendingImages: 0 });
  const [error, setError] = useState<string | null>(null);
  const many = (count: number) => `${count} ${count === 1 ? one : `${one}s`}`;
  const fauna = asked?.fauna ?? [];
  const undecided = fauna.some(({ id }) => keep[id] === undefined);
  const choose = (items: { id: string }[], value: boolean) =>
    setKeep((before) => ({ ...before, ...Object.fromEntries(items.map(({ id }) => [id, value])) }));
  const ask = async () => {
    setError(null);
    setKeep({});
    setGone({ removed: 0, pendingImages: 0 });
    try {
      const among = drafts().slice(0, 100).join(",");
      setAsked(await api<TrashCount>("GET", `/trash/${kind}${among && `?drafts=${among}`}`));
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const close = () => {
    // The button closes the dialog, and the dialog then says that it closed.
    if (busy || !asked) return;
    setAsked(null);
    if (gone.removed) void onDone(gone.removed, gone.pendingImages);
  };
  const empty = async () => {
    if (!asked) return;
    setBusy(true);
    setError(null);
    let { removed, pendingImages } = gone;
    try {
      for (let left = 1; left > 0;) {
        const batch = await api<Emptied>("POST", `/trash/${kind}/empty`, {
          before: asked.at,
          removeFauna: fauna.filter(({ id }) => keep[id] === false).map(({ id }) => id),
        });
        onRemoved(batch);
        removed += batch.removed.length;
        pendingImages = batch.pendingImages;
        left = batch.left;
        setGone({ removed, pendingImages });
      }
      setAsked(null);
      await onDone(removed, pendingImages);
    } catch (reason) {
      setError(
        removed
          ? `${messageOf(reason)} ${many(removed)} ${removed === 1 ? "was" : "were"} deleted before it stopped.`
          : messageOf(reason),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button kind="danger" onClick={() => void ask()}>
        Empty Trash
      </Button>
      {error && !asked && <Message tone="bad">{error}</Message>}
      <Dialog
        title={asked ? `Delete ${many(asked.total - gone.removed)} forever?` : ""}
        open={asked !== null}
        onClose={close}
        busy={busy}
      >
        {children}
        {asked?.hasDraft && <p>You have an unsaved reflection on one of these. It will be deleted too.</p>}
        {fauna.length > 0 && (
          <div className="stack-tight">
            <p>Choose what to do with the Fauna from {many(fauna.length)}.</p>
            {fauna.length > 1 && (
              <div className="row">
                <Button onClick={() => choose(fauna, true)}>Keep all</Button>
                <Button onClick={() => choose(fauna, false)}>Remove all</Button>
              </div>
            )}
            <ul className="stack-tight trash-fauna">
              {fauna.map((item) => (
                <li key={item.id}>
                  <fieldset className="row">
                    <legend>{item.title.trim() || "Untitled essay"}</legend>
                    {[true, false].map((value) => (
                      <label key={String(value)} className="row">
                        <input
                          type="radio"
                          name={`trash-fauna-${item.id}`}
                          checked={keep[item.id] === value}
                          onChange={() => choose([item], value)}
                        />
                        {value ? "Keep in the Field Journal" : "Delete it too"}
                      </label>
                    ))}
                  </fieldset>
                </li>
              ))}
            </ul>
            {asked!.faunaTotal > fauna.length && (
              <p>
                The Fauna from {many(asked!.faunaTotal - fauna.length)} more will stay in the Field Journal.
              </p>
            )}
          </div>
        )}
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          <Button data-autofocus="" onClick={close}>
            Cancel
          </Button>
          <Button
            kind="danger"
            busy={busy}
            aria-disabled={undecided}
            onClick={() => !undecided && void empty()}
          >
            Delete forever
          </Button>
        </div>
      </Dialog>
    </>
  );
}
