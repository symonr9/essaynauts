"use client";

import { useId, useState } from "react";
import { settleAll, useLatest } from "@/features/worlds/client/settling";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, CancelButton, Dialog, Field, Message, StagePicker } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Loaded } from "@/ui/loaded";
import { RatingInput } from "@/ui/rating";
import { useResource } from "@/ui/use-resource";
import type { Book, Status } from "../shared/library";
import { wordsFor } from "../shared/media";
import { ReadingDate, today } from "./reading-date";
import { statusStages } from "./reading-fields";

/** The work to change, and whether the reader has just finished it. */
export interface ReadingChange {
  id: string;
  title: string;
  isFinishing?: boolean;
}

interface ReadingDialogProps {
  change: ReadingChange | null;
  onClose: () => void;
  onSaved: (text: string) => void;
  /** The list behind the dialog shows the change, which may have taken the pressed button out of it. */
  onListed: () => void;
  /** Reads the list behind the dialog again, once for the change and once for what grew from it. */
  reload: () => Promise<void>;
}

/** Status, rating and the date finished, from any list. The rest is on the work's own page. */
export function ReadingDialog({ change, onClose, onListed, reload, ...props }: ReadingDialogProps) {
  const latest = useLatest(reload);
  const refresh = (isGrowing: boolean) => {
    void reload().then(onListed);
    // A first start or finish grows something, and the list shows it when it is ready.
    if (isGrowing)
      settleAll().then(
        () => latest.current?.(),
        () => {},
      );
  };
  return (
    <Dialog title={change?.title ?? ""} open={change !== null} onClose={onClose}>
      {change && <Reading {...change} {...props} refresh={refresh} onClose={onClose} />}
    </Dialog>
  );
}

type ReadingProps = ReadingChange &
  Omit<ReadingDialogProps, "change" | "onListed" | "reload"> & { refresh: (isGrowing: boolean) => void };

/** The form arrives after the dialog opened, so it takes focus itself. */
const startHere = (form: HTMLFormElement | null) =>
  form?.querySelector<HTMLElement>("input:checked")?.focus();

function Reading(props: ReadingProps) {
  const book = useResource<Book>(`/books/${props.id}`);
  return (
    <Loaded resource={book} what="this work">
      {/* A newer version starts the form again, so nothing older is saved over it. */}
      {(data) => <ReadingForm key={data.revision} {...props} book={data} onReload={book.reload} />}
    </Loaded>
  );
}

function ReadingForm(props: ReadingProps & { book: Book; onReload: () => Promise<void> }) {
  const { book, isFinishing, onClose, onSaved, refresh, onReload } = props;
  const words = wordsFor(book.medium);
  const datesHint = useId();
  const saved = { status: book.status, rating: book.rating, finishedOn: book.finishedOn ?? "" };
  const [start] = useState(() =>
    isFinishing ? { ...saved, status: "finished" as Status, finishedOn: today() } : saved,
  );
  const [value, setValue] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; isStale: boolean } | null>(null);
  const change = (next: Partial<typeof value>) => setValue((now) => ({ ...now, ...next }));
  useEntered({ dirty: JSON.stringify(value) !== JSON.stringify(start), busy });
  const setStatus = (status: Status) => {
    // Finishing means today, also for another reading. A date the reader entered here stays.
    const isEntered = value.finishedOn !== saved.finishedOn && value.finishedOn !== today();
    const isNew = status === "finished" && (saved.status !== "finished" || !saved.finishedOn);
    change({ status, ...(!isEntered && { finishedOn: isNew ? today() : saved.finishedOn }) });
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api<Book>("PATCH", `/books/${book.id}`, {
        baseRevision: book.revision,
        status: value.status,
        rating: value.rating,
        finishedOn: value.finishedOn || null,
      });
    } catch (reason) {
      const isStale = reason instanceof ApiError && reason.code === "stale_revision";
      setError({ text: messageOf(reason), isStale });
      setBusy(false);
      return;
    }
    onClose();
    onSaved(`Saved ${book.title}.`);
    refresh(value.status !== saved.status);
  };
  return (
    <form
      ref={startHere}
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <StagePicker<Status>
        legend="Status"
        name="quick-status"
        value={value.status}
        options={statusStages(words.status)}
        onChange={setStatus}
      />
      <Field label="Rating">
        {({ id }) => <RatingInput id={id} value={value.rating} onChange={(rating) => change({ rating })} />}
      </Field>
      <div className="stack-tight">
        <ReadingDate
          legend="Finished on"
          aria-describedby={datesHint}
          value={value.finishedOn}
          onChange={(finishedOn) => change({ finishedOn })}
        />
        <p id={datesHint} className="small quiet">
          Optional, and a year alone is enough.
        </p>
      </div>
      {error && (
        <Message tone="bad">
          <p>{error.text}</p>
          {error.isStale && (
            <div>
              <Button onClick={() => void onReload()}>Load the newer version</Button>
            </div>
          )}
        </Message>
      )}
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          Save
        </Button>
        <CancelButton busy={busy} />
      </div>
    </form>
  );
}
