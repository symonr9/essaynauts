"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { shownDate } from "@/features/library/shared/dates";
import { statusLabel, type Status } from "@/features/library/shared/library";
import { type Medium, wordsFor } from "@/features/library/shared/media";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Field, Message } from "@/ui/controls";
import { rescueFocus } from "@/ui/rescue-focus";
import { Loaded } from "@/ui/loaded";
import { PageHeader } from "@/features/help/client/page-header";
import { Paged } from "@/ui/paged";
import { useResource } from "@/ui/use-resource";
import {
  type Candidate,
  type Decision,
  DECISIONS,
  fieldLabel,
  type FieldChange,
  type ImportRow,
  type ImportRowPage,
  type ImportSource,
  type ImportSummary,
  mediumOf,
  ROW_KINDS,
  NO_SHELF,
  type RowKind,
  shelfLabel,
  SOURCES,
  type Target,
} from "../shared/imports";

export function ImportPage() {
  const open = useResource<{ current: ImportSummary | null }>("/imports/current");
  return (
    <>
      <PageHeader title="Import to your library" icon={iconFor("/library")} help="library" back="/library" />
      <Loaded resource={open} what="your import">
        {({ current }) => <Import initial={current} />}
      </Loaded>
    </>
  );
}

function Import({ initial }: { initial: ImportSummary | null }) {
  const [batch, setBatch] = useState(initial);
  if (!batch) return <ChooseFile onRead={setBatch} />;
  if (batch.state === "preview" || batch.state === "applying") {
    return <Review key={batch.id} batch={batch} onChange={setBatch} />;
  }
  return <Result batch={batch} onAgain={() => setBatch(null)} />;
}

const dayOf = (time: number) => {
  const date = new Date(time);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

/** Where each service keeps its export. The file itself says which service wrote it. */
const HOW: Record<ImportSource, string> = {
  goodreads: "Open My Books, then Import and Export, and choose Export Library.",
  letterboxd:
    "Open Settings, then Data, and choose Export your data. Unzip the file. Import ratings.csv for your ratings and diary.csv for your dates, one after the other.",
  imdb: "Open Your ratings, or a list, and choose Export.",
};

function ChooseFile({ onRead }: { onRead: (batch: ImportSummary) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [exported, setExported] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const read = async () => {
    const chosen = file.current?.files?.[0];
    if (!chosen) {
      setError("Choose a file first.");
      file.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onRead(await api<ImportSummary>("POST", `/imports?exported=${exported}`, chosen));
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <form
      className="panel stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void read();
      }}
    >
      <p>Export your library from one of these, then pick the file here.</p>
      <dl className="stack-tight">
        {(Object.keys(HOW) as ImportSource[]).map((source) => (
          <div key={source}>
            <dt>
              <strong>{SOURCES[source].name}</strong>
            </dt>
            <dd>{HOW[source]}</dd>
          </div>
        ))}
      </dl>
      <Field label="Exported file (CSV)" error={error}>
        {(control) => (
          <input
            {...control}
            ref={file}
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              setError(null);
              const chosen = event.target.files?.[0];
              setExported(chosen ? dayOf(chosen.lastModified) : "");
            }}
          />
        )}
      </Field>
      <Field
        label="When you exported it"
        hint="Filled in from the file. Correct it if it is wrong. Without a date, Essaynauts asks before every change to what you already have."
      >
        {(control) => (
          <input
            {...control}
            type="date"
            value={exported}
            onChange={(event) => setExported(event.target.value)}
          />
        )}
      </Field>
      <p className="small quiet">
        Titles, creators, years, ratings, dates and tags are used, with editions and shelves from Goodreads.
        Shelves and genres become tags, up to the 200 you use most. Reviews are not imported.
      </p>
      <div>
        <Button type="submit" kind="primary" busy={busy}>
          {busy ? "Reading the file…" : "Preview the import"}
        </Button>
      </div>
    </form>
  );
}

type View = "review" | "ready" | "other";
const KINDS_IN: Record<View, RowKind[]> = {
  review: ["conflict", "choose"],
  ready: ["new", "update", "connect"],
  other: ["same", "hidden", "repeat", "invalid"],
};
const VIEW_LABEL: Record<View, string> = {
  review: "Needs your choice",
  ready: "Ready to add or update",
  other: "Left as they are",
};

interface ReviewProps {
  batch: ImportSummary;
  onChange: (batch: ImportSummary) => void;
}

function Review({ batch, onChange }: ReviewProps) {
  const { one, many } = SOURCES[batch.source];
  const count = (view: View) => KINDS_IN[view].reduce((total, kind) => total + (batch.kinds[kind] ?? 0), 0);
  const [view, setView] = useState<View>(count("review") ? "review" : "ready");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    return () => {
      stop.current = true;
    };
  }, []);

  /** Quick choices wait for each other, because each one needs the generation the one before it made. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** A choice failed while the reader was already approving. Stop, because the approval included it. */
  const missed = useRef(false);
  const latest = useRef(batch);
  useEffect(() => {
    latest.current = batch;
  }, [batch]);
  const accept = (next: ImportSummary) => {
    latest.current = next;
    onChange(next);
  };
  const refresh = () => api<ImportSummary>("GET", `/imports/${latest.current.id}`).then(accept, () => {});
  const choose = (body: object) => {
    setError(null);
    queue.current = queue.current.then(async () => {
      const { id, generation } = latest.current;
      try {
        accept(await api<ImportSummary>("POST", `/imports/${id}/choices`, { generation, ...body }));
      } catch (reason) {
        missed.current = true;
        setError(`${messageOf(reason)} Your last choice was not saved, so make it again.`);
        if (reason instanceof ApiError && reason.status === 409) await refresh();
      }
    });
    return queue.current;
  };
  /** Each request applies a few rows. Leaving the page pauses the import between requests. */
  const apply = async () => {
    stop.current = false;
    setRunning(true);
    setError(null);
    try {
      // Approve what the reader sees, including a choice that is still being sent.
      missed.current = false;
      await queue.current;
      if (missed.current) {
        setRunning(false);
        return;
      }
      const { generation } = latest.current;
      let next = latest.current;
      do {
        next = await api<ImportSummary>("POST", `/imports/${batch.id}/apply`, {
          generation,
        });
        if (stop.current) return;
        accept(next);
      } while (next.state === "applying");
    } catch (reason) {
      setError(messageOf(reason));
      // Some rows may be saved already, so show where the import really is.
      await refresh();
    }
    setRunning(false);
    rescueFocus(() => heading.current);
  };
  const answerAll = (all: Decision) => void choose({ all }).then(() => rescueFocus(() => heading.current));
  const end = async () => {
    setError(null);
    try {
      onChange(await api<ImportSummary>("POST", `/imports/${batch.id}/end`));
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const total = batch.applied + batch.pending;
  const paused = batch.state === "applying" && !running;
  return (
    <>
      <section className="panel stack" aria-labelledby="review-title">
        <h2 id="review-title" ref={heading} tabIndex={-1}>
          {batch.state === "applying" ? `Adding your ${many}` : "Check before anything changes"}
        </h2>
        {batch.state === "applying" ? (
          <>
            <progress max={total} value={batch.applied} aria-label="Saved so far" />
            <p role="status">
              {batch.applied} of {total} {many} are saved.
              {paused && " The import paused. Continue from here, or stop and keep what was added."}
            </p>
          </>
        ) : (
          <>
            {batch.conflicts > 0 && (
              <Message tone="warn">
                {batch.applied} {batch.applied === 1 ? `${one} was` : `${many} were`} saved. {batch.conflicts}{" "}
                {batch.conflicts === 1 ? one : many} changed after the preview, so look at{" "}
                {batch.conflicts === 1 ? "it" : "them"} again below.
              </Message>
            )}
            {batch.careful && (
              <Message tone="warn">
                {batch.exportedOn
                  ? "This file is older than one you imported before. Nothing in your library changes unless you choose the file’s value."
                  : "This file has no export date, so it may be old. Nothing in your library changes unless you choose the file’s value."}
              </Message>
            )}
            <p>
              The file lists {batch.total} {batch.total === 1 ? one : many}. {batch.selected} selected.
              {batch.missing > 0 &&
                ` ${batch.missing} ${batch.missing === 1 ? one : many} from earlier imports ${batch.missing === 1 ? "is" : "are"} not in it and will stay as ${batch.missing === 1 ? "it is" : "they are"}.`}
            </p>
            <Shelves batch={batch} onChoose={choose} />
            {batch.undecided > 0 && (
              <div className="stack-tight">
                <p>
                  {batch.undecided} selected {batch.undecided === 1 ? `${one} has` : `${many} have`} an open
                  question. Anything you leave open is not changed, and the next import asks again. These
                  buttons answer only the open ones.
                </p>
                <div className="row">
                  <Button onClick={() => answerAll("keep")}>Keep mine for the rest</Button>
                  <Button onClick={() => answerAll("use")}>Use the file’s for the rest</Button>
                </div>
              </div>
            )}
          </>
        )}
        {error && <Message tone="bad">{error}</Message>}
        <div className="row">
          {!running && (
            <Button
              kind="primary"
              aria-disabled={batch.state === "preview" && batch.selected === 0}
              onClick={() => void apply()}
            >
              {batch.state === "applying"
                ? "Continue"
                : `Import ${batch.pending} ${batch.pending === 1 ? one : many}`}
            </Button>
          )}
          {!running && (
            <Button onClick={() => void end()}>
              {batch.applied > 0 ? "Stop and keep what was added" : "Cancel"}
            </Button>
          )}
        </div>
      </section>
      {batch.state === "preview" && (
        <section className="stack" aria-label="What the file lists">
          <div className="row" role="group" aria-label="Show">
            {(Object.keys(KINDS_IN) as View[]).map((option) => (
              <Button key={option} aria-pressed={view === option} onClick={() => setView(option)}>
                {VIEW_LABEL[option]} ({count(option)})
              </Button>
            ))}
          </div>
          <Rows batch={batch} view={view} onChoose={choose} />
        </section>
      )}
    </>
  );
}

/** Each tick selects or clears one shelf at once. Choices made on single books elsewhere stay. */
function Shelves({ batch, onChoose }: { batch: ImportSummary; onChoose: (body: object) => Promise<void> }) {
  /** Show a tick at once. The saved count takes over when it arrives. */
  const [early, setEarly] = useState<Record<string, boolean>>({});
  // Only a service with shelves or kinds has anything to choose here.
  if (batch.shelves.every(({ name }) => name === NO_SHELF)) return null;
  return (
    <fieldset className="row">
      <legend className="small">
        <strong>{batch.source === "goodreads" ? "Shelves" : "Kinds"} to import</strong>
      </legend>
      {batch.shelves.map(({ name, rows, selected }) => (
        <label key={name} className="row">
          <input
            type="checkbox"
            ref={(box) => {
              if (box) box.indeterminate = early[name] === undefined && selected > 0 && selected < rows;
            }}
            checked={early[name] ?? selected === rows}
            onChange={(event) => {
              const ticked = event.target.checked;
              setEarly((before) => ({ ...before, [name]: ticked }));
              void onChoose({ shelves: [{ name, selected: ticked }] }).then(() =>
                setEarly(({ [name]: done, ...others }) => (void done, others)),
              );
            }}
          />
          <span>
            <bdi>{shelfLabel(name)}</bdi> ({selected} of {rows} selected)
          </span>
        </label>
      ))}
    </fieldset>
  );
}

interface RowsProps {
  batch: ImportSummary;
  view: View;
  onChoose: (body: object) => Promise<void>;
}

function Rows({ batch, view, onChoose }: RowsProps) {
  const query = new URLSearchParams(KINDS_IN[view].map((kind) => ["kind", kind]));
  return (
    <Paged<ImportRowPage> path={`/imports/${batch.id}/rows?${query}`} what="the file">
      {({ rows }, { reload }) =>
        rows.length ? (
          <ul className="stack-tight">
            {rows.map((row) => (
              <li key={row.line}>
                <RowCard
                  row={row}
                  onChoose={async (change) => {
                    await onChoose({ rows: [{ line: row.line, ...change }] });
                    await reload();
                  }}
                />
              </li>
            ))}
            <Refresh key={batch.generation} first={batch.generation} reload={reload} />
          </ul>
        ) : (
          <p className="quiet">Nothing here.</p>
        )
      }
    </Paged>
  );
}

/** Bulk choices change rows on this page too, so read them again for each new generation. */
function Refresh({ first, reload }: { first: number; reload: () => Promise<void> }) {
  const latest = useRef(reload);
  useEffect(() => {
    if (first > 1) void latest.current();
  }, [first]);
  return null;
}

const show = (medium: Medium, change: FieldChange, value: FieldChange["local"]) => {
  if (value === null || value === "") return "nothing";
  if (change.field === "status") return statusLabel(value as Status, medium);
  if (change.field === "rating") return `${value} of 5`;
  if (change.field === "finishedOn") return shownDate(String(value));
  return String(value);
};
const DECISION_LABEL: Record<Decision, string> = {
  keep: "Keep mine",
  use: "Use the file’s",
  later: "Decide later",
};

const sameTarget = (a: Target | undefined, b: Target) => JSON.stringify(a) === JSON.stringify(b);
const targetOf = (candidate: Candidate): Target =>
  candidate.in === "library" ? { bookId: candidate.bookId } : { line: candidate.line };

interface RowCardProps {
  row: ImportRow;
  onChoose: (change: { selected?: boolean; target?: Target; fields?: object }) => Promise<void>;
}

function RowCard({ row: saved, onChoose: send }: RowCardProps) {
  /** Show a choice at once. The saved row takes over when it arrives. */
  const [early, setEarly] = useState<Parameters<RowCardProps["onChoose"]>[0] | null>(null);
  const row = {
    ...saved,
    selected: early?.selected ?? saved.selected,
    choice: {
      ...saved.choice,
      target: early?.target ?? saved.choice.target,
      fields: { ...saved.choice.fields, ...early?.fields },
    },
  };
  const onChoose: RowCardProps["onChoose"] = async (change) => {
    setEarly((before) => ({ ...before, ...change, fields: { ...before?.fields, ...change.fields } }));
    await send(change);
    setEarly(null);
  };
  const { incoming, proposal, choice } = row;
  const medium = mediumOf(incoming ?? {});
  const words = wordsFor(medium);
  const name = incoming
    ? `${incoming.title}${incoming.author ? `, ${incoming.author}` : ""}`
    : `Line ${row.line}`;
  const selectable =
    row.result !== "applied" &&
    (KINDS_IN.review.includes(proposal.kind) || KINDS_IN.ready.includes(proposal.kind));
  const details = [
    row.shelf && shelfLabel(row.shelf),
    incoming?.rating && `${incoming.rating} of 5`,
    incoming?.finishedOn &&
      `${medium === "book" ? "Read" : words.status.finished} ${shownDate(incoming.finishedOn)}`,
    incoming?.isbn && `ISBN ${incoming.isbn}`,
    // A book that is there already gets only what the line below says.
    !proposal.bookId && incoming?.firstYear && `${words.firstYear} ${incoming.firstYear}`,
    !proposal.bookId && incoming?.tags?.length && `Tags: ${incoming.tags.join(", ")}`,
  ].filter(Boolean);
  return (
    <article className="card" aria-label={name}>
      <div className="row row-between">
        <div className="grow">
          <h3 className="serif">{incoming?.title ?? `Line ${row.line}`}</h3>
          <p className="small quiet">{[incoming?.author, ...details].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="badge">{row.result === "applied" ? "Saved" : ROW_KINDS[proposal.kind]}</span>
        {selectable && (proposal.kind !== "choose" || choice.target) && (
          <label className="row">
            <input
              type="checkbox"
              checked={row.selected}
              aria-label={`Import ${name}`}
              onChange={(event) => void onChoose({ selected: event.target.checked })}
            />
            Import
          </label>
        )}
      </div>
      {proposal.reason && <p className="small">{proposal.reason}</p>}
      {proposal.kind === "choose" && (
        <fieldset className="stack-tight">
          <legend className="small">
            <strong>Which {words.noun} is it?</strong>
          </legend>
          {proposal.candidates.map((candidate) => {
            const target = targetOf(candidate);
            return (
              <label key={JSON.stringify(target)} className="row">
                <input
                  type="radio"
                  name={`match-${row.line}`}
                  checked={sameTarget(choice.target, target)}
                  onChange={() => void onChoose({ target })}
                />
                <span>
                  {medium === "book" ? "Another edition of" : "The same as"} <bdi>{candidate.title}</bdi>
                  {candidate.author && (
                    <>
                      , <bdi>{candidate.author}</bdi>
                    </>
                  )}
                  {candidate.in === "file" && ` (line ${candidate.line} of this file)`}
                </span>
              </label>
            );
          })}
          <label className="row">
            <input
              type="radio"
              name={`match-${row.line}`}
              checked={choice.target === "new"}
              onChange={() => void onChoose({ target: "new" })}
            />
            A separate {words.noun}
          </label>
        </fieldset>
      )}
      {proposal.adds && proposal.adds.tags.length > 0 && (
        <p className="small">
          Adds tags: <bdi>{proposal.adds.tags.join(", ")}</bdi>.
        </p>
      )}
      {proposal.adds?.firstYear && (
        <p className="small">
          {words.firstYear} becomes {proposal.adds.firstYear}.
        </p>
      )}
      {proposal.changes.map((change) =>
        change.ask ? (
          <fieldset key={change.field} className="row">
            <legend className="small">
              <strong>{fieldLabel(change.field, medium)}</strong>: yours is{" "}
              <bdi>{show(medium, change, change.local)}</bdi>, the file says{" "}
              <bdi>{show(medium, change, change.incoming)}</bdi>
            </legend>
            {DECISIONS.map((decision) => (
              <label key={decision} className="row">
                <input
                  type="radio"
                  name={`${change.field}-${row.line}`}
                  checked={choice.fields?.[change.field] === decision}
                  onChange={() => void onChoose({ selected: true, fields: { [change.field]: decision } })}
                />
                {DECISION_LABEL[decision]}
              </label>
            ))}
          </fieldset>
        ) : (
          <p key={change.field} className="small">
            {fieldLabel(change.field, medium)} changes from <bdi>{show(medium, change, change.local)}</bdi> to{" "}
            <bdi>{show(medium, change, change.incoming)}</bdi>.
          </p>
        ),
      )}
    </article>
  );
}

function Result({ batch, onAgain }: { batch: ImportSummary; onAgain: () => void }) {
  const { one, many } = SOURCES[batch.source];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="panel stack" aria-labelledby="result-title">
      <h2 id="result-title" ref={heading} tabIndex={-1}>
        {batch.applied ? `Your ${many} are in the library` : "Nothing was imported"}
      </h2>
      <p>
        {batch.applied} {batch.applied === 1 ? `${one} was` : `${many} were`} saved.
        {batch.conflicts > 0 && ` ${batch.conflicts} changed meanwhile and stayed as you had them.`}
        {batch.failed > 0 && ` ${batch.failed} could not be used.`} Essaynauts removed the file’s contents. It
        remembers only the values you used or turned down, to compare with your next file.
      </p>
      {batch.gained > 0 && (
        <p>
          {batch.gained} {batch.gained === 1 ? "discovery is" : "discoveries are"} waiting. They are already
          yours, so look whenever you like.
        </p>
      )}
      <div className="row">
        {batch.gained > 0 && (
          <Link className="button" data-kind="primary" href="/library/discoveries">
            See what you found
          </Link>
        )}
        <Link className="button" href="/library">
          Open the library
        </Link>
        <Button onClick={onAgain}>Import another file</Button>
      </div>
    </section>
  );
}
