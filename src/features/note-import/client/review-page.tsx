"use client";

import Link from "next/link";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { PageHeader } from "@/features/help/client/page-header";
import { kindLabel } from "@/features/notes/shared/notes";
import { api, ApiError } from "@/ui/api";
import { Button, Confirm, Message, Notice, Tabs } from "@/ui/controls";
import { Icon } from "@/ui/icon";
import { ActionMenu } from "@/ui/menu";
import { Paged } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { SearchBox } from "@/ui/search-box";
import { useKept } from "@/ui/use-kept";
import { useResource } from "@/ui/use-resource";
import { type ReadSettings, settingsKey, settingsOf } from "../shared/read";
import {
  countNotes,
  type FileView,
  type Filter,
  FILTERS,
  type Group,
  GROUPS,
  type Review,
  type RowPage,
  type RowView,
} from "../shared/review";
import { BulkBar, kindIcon } from "./bulk-bar";
import { NoteEditor } from "./note-editor";
import { Looks } from "./looks";
import { Questions } from "./questions";
import { type Actions, unsavedIn, useReview } from "./use-review";

interface ReviewPageProps {
  review: Review;
  onChange: (review: Review) => void;
}

/** Check what an import will add, change it, then add it. */
export function ReviewPage({ review, onChange }: ReviewPageProps) {
  const actions = useReview(review, onChange);
  const [editing, setEditing] = useState<number | null>(null);
  const { counts } = review;
  const [view, setView] = useKept<View>(`note-import:${review.id}`, {
    filter: firstFilled(counts),
    q: "",
    group: "file",
  });
  // Read another way, every Note can need an answer. An empty list would look as if they were gone.
  const readAs = settingsKey(review);
  const [shownAs, setShownAs] = useState(readAs);
  if (shownAs !== readAs) {
    setShownAs(readAs);
    if (!counts[view.filter]) setView({ ...view, filter: firstFilled(counts), q: "" });
  }
  const heading = useRef<HTMLHeadingElement>(null);
  const triedRef = useRef(false);
  /** The Note to focus once the list shows it again. */
  const nextRef = useRef<{ position: number; control: string } | null>(null);
  useEffect(() => heading.current?.focus(), []);
  const total = counts.ready + counts.choice + counts.out + counts.already;
  const files = `${review.files.toLocaleString("en")} ${review.files === 1 ? "file" : "files"}`;
  const isPreview = review.state === "preview";
  return (
    <>
      <PageHeader
        title="Review your import"
        icon={iconFor("/notes")}
        help="notes"
        back="/notes"
        headingRef={heading}
        lead={
          isPreview ? `${countNotes(total)} from ${files}. Nothing is added until you import.` : undefined
        }
      />
      {!isPreview ? (
        <Applying actions={actions} />
      ) : editing !== null ? (
        <NoteEditor
          key={`${editing} ${settingsKey(review)}`}
          actions={actions}
          position={editing}
          query={queryOf(view)}
          onMove={setEditing}
          onClose={() => {
            nextRef.current = { position: editing, control: ".import-open" };
            setEditing(null);
          }}
        />
      ) : (
        <Preview
          actions={actions}
          view={view}
          setView={setView}
          onOpen={setEditing}
          focusRef={nextRef}
          triedRef={triedRef}
        />
      )}
    </>
  );
}

interface View {
  filter: Filter;
  q: string;
  group: Group;
}
const queryOf = ({ filter, q, group }: View) => new URLSearchParams({ filter, q, group }).toString();

interface PreviewProps {
  actions: Actions;
  view: View;
  setView: (view: View) => void;
  onOpen: (position: number) => void;
  focusRef: RefObject<{ position: number; control: string } | null>;
  /** Import was pressed, and what came of it was not shown yet. */
  triedRef: RefObject<boolean>;
}

const firstFilled = (counts: Review["counts"]) =>
  FILTERS.find(({ value }) => counts[value] > 0)?.value ?? "ready";

function Preview({ actions, view, setView, onOpen, focusRef, triedRef }: PreviewProps) {
  const { review, busy, error, done, say, send, fail } = actions;
  const { counts } = review;
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [keeps, setKeeps] = useState(false);
  const [search, setSearch] = useState(view.q);
  const readAs = settingsKey(review);
  const [searchedAs, setSearchedAs] = useState(readAs);
  if (searchedAs !== readAs) {
    setSearchedAs(readAs);
    setSearch(view.q);
  }
  const [asking, setAsking] = useState<"import" | "cancel" | "unsaved" | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const show = (next: Partial<View>) => {
    setSelected(new Set());
    setView({ ...view, ...next });
  };
  const query = queryOf(view);
  const shown = `${review.generation} ${query}`;
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });
  const select = async (key: string | null) => {
    try {
      const more = key === null ? "" : `&key=${encodeURIComponent(key)}`;
      const { positions } = await api<{ positions: number[] }>(
        "GET",
        `/note-imports/${review.id}/positions?${query}${more}`,
      );
      // Another list is on screen by now, and these places are not in it.
      if (shownRef.current !== shown) return;
      setSelected((before) => new Set(key === null ? positions : [...before, ...positions]));
    } catch (reason) {
      await fail(reason);
    }
  };
  // Places can mean other Notes after a change. Only a bulk change that leaves its Notes in the list keeps them.
  const [chosenIn, setChosenIn] = useState(review.generation);
  if (chosenIn !== review.generation) {
    setChosenIn(review.generation);
    if (!keeps) setSelected(new Set());
    setKeeps(false);
  }
  /** After the rows of the newest version arrived, give focus to the Note that took the place of the last one. */
  const settle = useCallback(() => {
    const wanted = focusRef.current;
    focusRef.current = null;
    if (!wanted) return;
    rescueFocus(() => {
      const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
      const row = rows.find((one) => Number(one.dataset.row) >= wanted.position) ?? rows.at(-1);
      return row?.querySelector<HTMLElement>(wanted.control) ?? list.current;
    });
  }, [focusRef]);
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Import was pressed far below, and this says why nothing was added.
    if (!triedRef.current) return;
    triedRef.current = false;
    if (review.recheck) notice.current?.focus();
  }, [review.recheck, review.generation, triedRef]);
  const unsaved = unsavedIn(review);
  const start = () => {
    triedRef.current = true;
    void apply(actions);
  };
  const [total, setTotal] = useState(counts[view.filter]);
  return (
    <>
      <div ref={notice} tabIndex={-1} className="focus-target" hidden={!review.recheck}>
        {review.recheck && (
          <Message tone="warn">
            Your library changed while this was open. Look at the works below again, then import.
          </Message>
        )}
      </div>
      {unsaved.length > 0 && (
        <Message tone="warn">
          <p>What you typed in {countNotes(unsaved.length)} is not saved yet.</p>
          <div>
            <Button onClick={() => onOpen(unsaved[0]!)}>Open it</Button>
          </div>
        </Message>
      )}
      {review.newer > 0 && view.filter !== "out" && (
        <Message>
          <p>
            {countNotes(review.newer)} {review.newer === 1 ? "looks" : "look"} like a newer version of one you
            have, so {review.newer === 1 ? "it is" : "they are"} left out.
          </p>
          <div>
            <Button onClick={() => show({ filter: "out" })}>See left out</Button>
          </div>
        </Message>
      )}
      <Questions actions={actions} />
      <Looks actions={actions} />
      <HowRead actions={actions} />
      <Tabs
        label="Notes in this import"
        value={view.filter}
        onChange={(filter) => show({ filter })}
        options={FILTERS.filter(
          ({ value }) => value !== "already" || counts.already > 0 || view.filter === "already",
        ).map(({ value, label }) => ({ value, label: `${label} ${counts[value].toLocaleString("en")}` }))}
      >
        <search className="import-tools">
          <form
            className="row"
            aria-label="Find in this import"
            onSubmit={(event) => {
              event.preventDefault();
              show({ q: search.trim() });
            }}
          >
            <SearchBox
              label="Find in these Notes"
              placeholder="Find in these Notes"
              value={search}
              onChange={(next) => {
                setSearch(next);
                if (!next && view.q) show({ q: "" });
              }}
            />
            <ActionMenu
              className="import-choice"
              choice
              label="Group by"
              text={`By ${view.group}`}
              items={GROUPS.map(({ value, label }) => ({
                label,
                checked: value === view.group,
                onSelect: () => show({ group: value }),
              }))}
            />
          </form>
        </search>
        {counts[view.filter] > 0 && (
          <BulkBar
            actions={actions}
            filter={view.filter}
            isSearched={view.q !== ""}
            total={total}
            selected={selected}
            onAll={() => void select(null)}
            onClear={() => {
              setSelected(new Set());
              rescueFocus(() => list.current?.querySelector<HTMLElement>("[data-row] input"));
            }}
            onChange={(left) => {
              setKeeps(!left);
              const shown = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
              const last = shown.filter((row) => selected.has(Number(row.dataset.row))).at(-1);
              if (left && last) {
                focusRef.current = { position: Number(last.dataset.row) + 1, control: "input" };
              }
            }}
            onFailed={() => {
              setKeeps(false);
              focusRef.current = null;
            }}
          />
        )}
        <div ref={list} tabIndex={-1} className="focus-target">
          <Rows
            review={review}
            query={query}
            view={view}
            selected={selected}
            onSelect={setSelected}
            onGroup={(key) => void select(key)}
            onOpen={onOpen}
            onTotal={setTotal}
            onFresh={settle}
          />
        </div>
      </Tabs>
      <div className="import-foot">
        {error && <Message tone="bad">{error}</Message>}
        <Notice>{done}</Notice>
        <div className="row">
          {review.undo && (
            <Button
              kind="quiet"
              icon="restore"
              busy={busy}
              title={`Undo ${review.undo}`}
              onClick={() => {
                setKeeps(false);
                void send("undo", {}, "The last change is undone.").then(() =>
                  rescueFocus(() => list.current, 60),
                );
              }}
            >
              Undo last change
            </Button>
          )}
          <span className="import-foot-end row">
            <Button onClick={() => setAsking("cancel")}>
              {review.added ? "Stop and keep what was added" : "Cancel import"}
            </Button>
            <Button
              kind="primary"
              busy={busy}
              aria-disabled={counts.ready === 0}
              onClick={() => {
                say(null);
                if (unsaved.length) setAsking("unsaved");
                else if (counts.choice) setAsking("import");
                else start();
              }}
            >
              Import {countNotes(counts.ready + review.extra)}
            </Button>
          </span>
        </div>
      </div>
      <Confirm
        title={`${countNotes(counts.choice)} still ${counts.choice === 1 ? "needs" : "need"} a choice`}
        open={asking === "import"}
        action={`Import ${countNotes(counts.ready + review.extra)}`}
        tone="primary"
        cancel="Go back"
        onClose={() => setAsking(null)}
        onConfirm={start}
      >
        <p>
          {counts.choice === 1 ? "It is" : "They are"} left out this time. Import the same text again later to
          answer.
        </p>
      </Confirm>
      <Confirm
        title="Some changes are not saved"
        open={asking === "unsaved"}
        action="Open it"
        tone="primary"
        cancel="Go back"
        onClose={() => setAsking(null)}
        onConfirm={() => onOpen(unsaved[0]!)}
      >
        <p>
          You typed something in {countNotes(unsaved.length)} and did not save it. Save or discard it, then
          import.
        </p>
      </Confirm>
      <Confirm
        title={review.added ? "Stop this import?" : "Cancel this import?"}
        open={asking === "cancel"}
        action={review.added ? "Stop" : "Cancel import"}
        cancel="Keep reviewing"
        onClose={() => setAsking(null)}
        onConfirm={() => void end(actions)}
      >
        <p>
          {review.added
            ? `${countNotes(review.added)} stay in Essaynauts. The rest is not added.`
            : "Nothing is added, and your changes here are lost. Your files stay as they are."}
        </p>
      </Confirm>
    </>
  );
}

async function end({ review, accept, fail }: Actions) {
  try {
    accept(await api<Review>("POST", `/note-imports/${review.id}/end`, {}));
  } catch (reason) {
    await fail(reason);
  }
}

/** Approve what the page shows. The first Notes are added at once, and the progress view goes on from there. */
const apply = ({ send }: Actions) => send("apply", {}, "");

/** Each request adds a few Notes. Leaving the page pauses the import between requests. */
function Applying({ actions }: { actions: Actions }) {
  const { review, accept, fail, error } = actions;
  const [paused, setPaused] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { id, generation, state } = review;
  const latest = useRef({ accept, fail });
  useEffect(() => {
    latest.current = { accept, fail };
  });
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (paused || state !== "applying") return;
    let isGone = false;
    const run = async () => {
      try {
        for (;;) {
          const next = await api<Review>("POST", `/note-imports/${id}/apply`, { generation });
          if (isGone) return;
          latest.current.accept(next);
          if (next.state !== "applying") return;
        }
      } catch (reason) {
        if (isGone) return;
        setPaused(true);
        await latest.current.fail(reason);
      }
    };
    void run();
    return () => {
      isGone = true;
    };
  }, [paused, state, id, generation]);
  const total = review.added + review.counts.ready + review.extra;
  const [asking, setAsking] = useState(false);
  const tenths = Math.floor((review.added / Math.max(total, 1)) * 10);
  return (
    <section className="panel stack" aria-labelledby="import-progress">
      <h2 id="import-progress" ref={heading} tabIndex={-1}>
        Adding your Notes
      </h2>
      <p role="status" className="visually-hidden">
        {tenths > 0 && `${tenths * 10}% added`}
      </p>
      <progress max={total} value={review.added} aria-label="Added so far" />
      <p>
        {review.added.toLocaleString("en")} of {countNotes(total)}
      </p>
      {error && paused && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button kind={paused ? "primary" : undefined} onClick={() => setPaused(!paused)}>
          {paused ? "Continue" : "Pause"}
        </Button>
        {paused && <Button onClick={() => setAsking(true)}>Stop and keep what was added</Button>}
      </div>
      <Confirm
        title="Stop this import?"
        open={asking}
        action="Stop"
        cancel="Go back"
        onClose={() => setAsking(false)}
        onConfirm={() => void end(actions)}
      >
        <p>
          {countNotes(review.added)} {review.added === 1 ? "stays" : "stay"} in Essaynauts. The other{" "}
          {countNotes(review.counts.ready + review.extra)} and your changes to them are lost.
        </p>
      </Confirm>
    </section>
  );
}

/** How the files were read, with what could not be used. */
const SETTINGS: { value: Exclude<keyof ReadSettings, "auto">; label: string; hint?: string }[] = [
  {
    value: "titled",
    label: "The first line is a title",
    hint: "A line right below it names who made it.",
  },
  {
    value: "blanks",
    label: "Each blank line starts a Note",
    hint: "Headings then become the chapter of the Notes below them.",
  },
  {
    value: "copied",
    label: "The text is copied from the source",
    hint: "Each Note is a Quote. A line such as “-Jane Austen” below quoted words names the speaker.",
  },
  {
    value: "labels",
    label: "A short line above a passage is a comment on it",
    hint: "This needs both choices above.",
  },
  {
    value: "topics",
    label: "A heading below another one is a tag",
    hint: "Without it, both are the chapter. This needs Notes that start at blank lines.",
  },
  { value: "headings", label: "Each heading starts a Note" },
  { value: "quotes", label: "Lines that start with > are Quotes" },
];

function HowRead({ actions }: { actions: Actions }) {
  const { review, send } = actions;
  const resource = useResource<{ files: FileView[] }>(`/note-imports/${review.id}/files`);
  const [asking, setAsking] = useState<{ message: string; again: () => void } | null>(null);
  const { reload } = resource;
  const now = settingsKey(review);
  const first = useRef(now);
  useEffect(() => {
    if (now !== first.current) void reload();
    first.current = now;
  }, [now, reload]);
  // Stays open after the first choice, because the others often go with it.
  const [opens] = useState(review.passages || (review.auto && review.blanks));
  const files = resource.data?.files ?? [];
  const unreadable = files.filter(({ problem }) => problem);
  const unsaved = unsavedIn(review).length;
  const change = async (next: Partial<ReadSettings>, agreed = false, reset = false) => {
    if (unsaved && !agreed) {
      const message = `What you typed in ${countNotes(unsaved)} is not saved and would be lost.`;
      return setAsking({ message, again: () => void change(next, true) });
    }
    // Edits that were saved are another question, with their own count.
    try {
      await send("settings", { ...settingsOf(review), ...next, reset }, "The files were read again.");
    } catch (reason) {
      setAsking({ message: (reason as ApiError).message, again: () => void change(next, true, true) });
    }
  };
  return (
    <>
      <details className="import-read" open={review.unreadable > 0 || opens || undefined}>
        <summary>
          {review.auto && review.blanks
            ? "Read as passages copied from a work. Change how"
            : "How this was read"}
          {unreadable.length > 0 && (
            <span className="badge">
              {unreadable.length} {unreadable.length === 1 ? "file" : "files"} not read
            </span>
          )}
        </summary>
        <div className="stack">
          {review.passages && (
            <Message>
              Some of these Notes are long and hold blank lines. If each blank line starts a new passage,
              choose that here.
            </Message>
          )}
          <fieldset className="stack-tight">
            <legend>Read it this way</legend>
            <label className="import-option">
              <input
                type="checkbox"
                checked={review.auto}
                onChange={(event) => void change({ auto: event.target.checked })}
              />
              <span>
                Decide from what each file looks like
                <span className="small quiet import-hint">
                  The choices below show what was found. Change one to decide yourself.
                </span>
              </span>
            </label>
            {SETTINGS.map(({ value, label, hint }) => (
              <label key={value} className="import-option">
                <input
                  type="checkbox"
                  checked={review[value]}
                  onChange={(event) => void change({ auto: false, [value]: event.target.checked })}
                />
                <span>
                  {label}
                  {hint && <span className="small quiet import-hint">{hint}</span>}
                </span>
              </label>
            ))}
          </fieldset>
          {files.length > 0 && (
            <ul className="stack-tight">
              {files.slice(0, 50).map((file) => (
                <li key={file.position}>
                  <strong>{file.name}</strong>
                  <ul className="small quiet">
                    {file.problem && <li>Not read. {file.problem}</li>}
                    {file.unknown.length > 0 && (
                      <li>
                        Fields not used: {listed(file.unknown.map(({ name, value }) => `${name}: ${value}`))}
                      </li>
                    )}
                    {file.emptyHeadings.length > 0 && (
                      <li>Headings with nothing below them: {listed(file.emptyHeadings)}</li>
                    )}
                    {file.problems.slice(0, 5).map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
      <Confirm
        title="Some of your changes would be reset"
        open={asking !== null}
        action="Read again"
        onClose={() => setAsking(null)}
        onConfirm={() => asking?.again()}
      >
        <p>{asking?.message}</p>
      </Confirm>
    </>
  );
}
const listed = (all: string[]) =>
  `${all.slice(0, 5).join("; ")}${all.length > 5 ? ` and ${all.length - 5} more` : ""}`;

interface RowsProps {
  review: Review;
  query: string;
  view: View;
  selected: Set<number>;
  onSelect: (next: Set<number>) => void;
  onGroup: (key: string) => void;
  onOpen: (position: number) => void;
  onTotal: (total: number) => void;
  /** The rows are those of the newest version. */
  onFresh: () => void;
}

const EMPTY: Record<Filter, string> = {
  ready: "No Notes are ready.",
  choice: "Every Note has what it needs.",
  out: "Nothing is left out.",
  already: "Nothing here was imported before.",
};

function Rows({ review, query, view, selected, onSelect, onGroup, onOpen, onTotal, onFresh }: RowsProps) {
  /** Where a range starts when Shift is held. */
  const anchor = useRef<number | null>(null);
  return (
    <Paged<RowPage> path={`/note-imports/${review.id}/rows?${query}`} what="Notes">
      {(page, { reload }) => {
        const toggle = (position: number, isOn: boolean, isRange: boolean) => {
          const next = new Set(selected);
          const all = page.rows.map((row) => row.position);
          const from = isRange && anchor.current !== null ? all.indexOf(anchor.current) : -1;
          const to = all.indexOf(position);
          const range = from < 0 ? [position] : all.slice(Math.min(from, to), Math.max(from, to) + 1);
          for (const one of range) {
            if (isOn) next.add(one);
            else next.delete(one);
          }
          anchor.current = position;
          onSelect(next);
        };
        const labels = new Map(page.groups.map((group) => [group.key, group]));
        return (
          <>
            <Follow
              generation={review.generation}
              from={page.generation}
              total={page.total}
              reload={reload}
              onTotal={onTotal}
              onFresh={onFresh}
            />
            {page.rows.length === 0 && (
              <p className="empty quiet">{view.q ? "No Notes match that." : EMPTY[view.filter]}</p>
            )}
            {page.groups.map(({ key }) => {
              const { label, count } = labels.get(key)!;
              const name = view.group === "kind" ? kindLabel(label as RowView["kind"]) : label;
              return (
                <section key={key} aria-label={name}>
                  <div className="import-group">
                    <h2>
                      <Icon
                        name={
                          view.group === "file"
                            ? "file"
                            : view.group === "kind"
                              ? kindIcon(label as RowView["kind"])
                              : "library"
                        }
                      />
                      <span>{name}</span>
                    </h2>
                    <span className="quiet small">{countNotes(count)}</span>
                    <Button kind="quiet" aria-label={`Select all in ${name}`} onClick={() => onGroup(key)}>
                      Select all
                    </Button>
                  </div>
                  <ul className="import-rows">
                    {page.rows
                      .filter((row) => row.group === key)
                      .map((row) => (
                        <Row
                          key={row.position}
                          row={row}
                          isOn={selected.has(row.position)}
                          onToggle={toggle}
                          onOpen={onOpen}
                        />
                      ))}
                  </ul>
                </section>
              );
            })}
          </>
        );
      }}
    </Paged>
  );
}

interface FollowProps {
  generation: number;
  /** The version that the rows on screen are from. */
  from: number;
  total: number;
  reload: () => Promise<void>;
  onTotal: (total: number) => void;
  onFresh: () => void;
}

/** Changes reach rows on this page, so read them again after each one. */
function Follow({ generation, from, total, reload, onTotal, onFresh }: FollowProps) {
  // The first rows can be from before a change that was made while they loaded.
  const seen = useRef(from);
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  }, [reload]);
  useEffect(() => {
    if (generation === seen.current) return onFresh();
    seen.current = generation;
    void latest.current().then(onFresh);
  }, [generation, onFresh]);
  useEffect(() => onTotal(total), [total, onTotal]);
  return null;
}

interface RowProps {
  row: RowView;
  isOn: boolean;
  onToggle: (position: number, isOn: boolean, isRange: boolean) => void;
  onOpen: (position: number) => void;
}

function Row({ row, isOn, onToggle, onOpen }: RowProps) {
  const {
    position,
    kind,
    text,
    url,
    work,
    place,
    speaker,
    makes,
    tags,
    also,
    commentary,
    reason,
    earlier,
    unused,
  } = row;
  const words = text || url || "No words";
  const name = words.slice(0, 80);
  return (
    <li data-row={position} data-on={isOn || undefined}>
      <label className="import-check">
        <input
          type="checkbox"
          aria-label={`Select: ${name}`}
          checked={isOn}
          onChange={(event) =>
            onToggle(position, event.target.checked, (event.nativeEvent as MouseEvent).shiftKey === true)
          }
        />
      </label>
      <div className="import-words">
        <button
          type="button"
          className={kind === "quote" ? "import-open serif" : "import-open"}
          aria-label={`Open: ${name}`}
          dir="auto"
          onClick={() => onOpen(position)}
        >
          {words}
        </button>
        {commentary && (
          <p className="small quiet import-comment" dir="auto">
            {commentary}
          </p>
        )}
        {reason && (
          <p className="small import-reason">
            {reason}{" "}
            {earlier && <Link href={`/notes/${earlier.id}`}>Open the earlier one: {earlier.title}</Link>}
          </p>
        )}
        {makes > 1 && <p className="small quiet">Becomes {makes} Quotes, one for each paragraph.</p>}
        {unused.length > 0 && (
          <p className="small quiet">{unused.join(" and ")} will not be kept with this kind of Note.</p>
        )}
      </div>
      <span className="import-kind quiet">
        <Icon name={kindIcon(kind)} />
        {kindLabel(kind)}
      </span>
      <span className="import-from" data-state={work?.state}>
        {work ? work.label : <span className="quiet">No work</span>}
        {work?.state === "new" && <span className="small quiet"> · new</span>}
        {also.length > 0 && <span className="small quiet"> · also {also.join(", ")}</span>}
        {place && <span className="small quiet import-place">{place}</span>}
        {speaker && <span className="small quiet import-place">Said by {speaker}</span>}
      </span>
      <span className="import-tags">
        {tags.slice(0, 4).map((tag) => (
          <span key={tag} className="badge">
            {tag}
          </span>
        ))}
        {tags.length > 4 && <span className="small quiet">+{tags.length - 4}</span>}
      </span>
    </li>
  );
}
