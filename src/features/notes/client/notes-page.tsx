"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { newKey } from "@/features/connections/client/reflections";
import { TagSelect } from "@/features/library/client/tags";
import { api, messageOf } from "@/ui/api";
import { Button, Dialog, Field, Message, Notice, Tabs } from "@/ui/controls";
import { EmptyTrash } from "@/ui/empty-trash";
import { FilterBar } from "@/ui/filter-bar";
import { PageHeader } from "@/features/help/client/page-header";
import { focusRow, Paged, SLOW_LIST } from "@/ui/paged";
import { IconSwitch, type SwitchOption } from "@/ui/switch";
import { draftsUnder, forgetDraft } from "@/ui/use-draft";
import { useKept } from "@/ui/use-kept";
import type { Resource } from "@/ui/use-resource";
import {
  kindLabel,
  KINDS,
  type NoteKind,
  type NotePage,
  type NoteSort,
  type NoteSummary,
  type QuotePage,
} from "../shared/notes";
import { NoteCard, sourceLine } from "./note-card";

type View = "all" | "quotes" | "trash";

export function NotesPage() {
  const [view, setView] = useKept<View>("notes:view", "all");
  return (
    <>
      <PageHeader
        title="Notes"
        icon={iconFor("/notes")}
        help="notes"
        actions={
          <Link className="button" data-kind="primary" href="/notes/new">
            New Note
          </Link>
        }
      />
      <Tabs
        label="Notes"
        value={view}
        onChange={setView}
        options={[
          { value: "all", label: "All Notes" },
          { value: "quotes", label: "All quotes" },
          { value: "trash", label: "Trash" },
        ]}
      >
        {view === "all" && <AllNotes />}
        {view === "quotes" && <AllQuotes />}
        {view === "trash" && <TrashedNotes />}
      </Tabs>
    </>
  );
}

const START = { q: "", kind: "" as NoteKind | "", tag: "", sort: "recent" as NoteSort };

const SORT_OPTIONS = [
  { value: "recent", label: "Recently changed", icon: "clock" },
  { value: "oldest", label: "Oldest first", icon: "oldest" },
] as const satisfies readonly SwitchOption<NoteSort>[];

type Layout = "grid" | "rows";
const LAYOUTS = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "rows", label: "List", icon: "rows" },
] as const satisfies readonly SwitchOption<Layout>[];

function AllNotes() {
  const [shown, setShown] = useKept("notes", START);
  const [layout, setLayout] = useKept<Layout>("notes:layout", "grid");
  const [filters, setFilters] = useState(shown);
  const change = (next: Partial<typeof START>) => setFilters((current) => ({ ...current, ...next }));
  const active = [shown.kind, shown.tag].filter(Boolean).length;
  const filtered = Boolean(shown.q) || active > 0;
  const sortBy = (sort: NoteSort) => {
    change({ sort });
    setShown({ ...shown, sort });
  };
  return (
    <>
      <FilterBar
        label="Find Notes"
        keep="notes"
        active={active}
        onSubmit={() => setShown(filters)}
        onClear={
          filtered
            ? () => {
                const cleared = { ...START, sort: shown.sort };
                setFilters(cleared);
                setShown(cleared);
              }
            : undefined
        }
        search={
          <Field label="Find words or a source">
            {(control) => (
              <input
                {...control}
                type="search"
                autoComplete="off"
                value={filters.q}
                onChange={(event) => change({ q: event.target.value })}
              />
            )}
          </Field>
        }
        end={
          <>
            <IconSwitch label="Sort" value={shown.sort} options={SORT_OPTIONS} onChange={sortBy} />
            <IconSwitch label="View" value={layout} options={LAYOUTS} onChange={setLayout} />
          </>
        }
      >
        <Field label="Kind">
          {(control) => (
            <select
              {...control}
              value={filters.kind}
              onChange={(event) => change({ kind: event.target.value as NoteKind | "" })}
            >
              <option value="">Any kind</option>
              {KINDS.map((kind) => (
                <option key={kind.value} value={kind.value}>
                  {kind.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TagSelect value={filters.tag} onChange={(tag) => change({ tag })} />
      </FilterBar>
      <Paged<NotePage> path={`/notes?${new URLSearchParams(shown)}`} what="Notes">
        {({ notes }) =>
          notes.length ? (
            <ul className={layout === "grid" ? "grid" : "list-rows"} aria-label="Notes">
              {notes.map((note) => (
                <li key={note.id}>
                  <NoteCard note={note} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">
              {filtered
                ? "No Notes match. Change the search or filters, or choose Clear filters."
                : "Save a thought, a Quote, a memory or a link. They will appear here."}
            </p>
          )
        }
      </Paged>
    </>
  );
}

function AllQuotes() {
  const [query, setQuery] = useKept("quotes", "");
  const [search, setSearch] = useState(query);
  return (
    <>
      <FilterBar
        label="Find Quotes"
        keep="quotes"
        active={0}
        onSubmit={() => setQuery(search)}
        onClear={
          query
            ? () => {
                setSearch("");
                setQuery("");
              }
            : undefined
        }
        search={
          <Field label="Find words in your Quotes">
            {(control) => (
              <input
                {...control}
                type="search"
                autoComplete="off"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </Field>
        }
      />
      <p className="small quiet">Every Quote and highlight appears once, newest first.</p>
      <Paged<QuotePage> path={`/quotes?q=${encodeURIComponent(query)}`} what="Quotes">
        {({ quotes }) =>
          quotes.length ? (
            <ul className="stack-tight">
              {quotes.map((quote) => (
                <li key={quote.id} className="card">
                  <blockquote className="serif prose clamp">{quote.text}</blockquote>
                  {quote.comment && <p className="small prose clamp">{quote.comment}</p>}
                  <p className="row small">
                    {quote.highlighted && <span className="badge">Highlight</span>}
                    <span className="quiet">
                      {sourceLine({
                        source: quote.book,
                        attribution: quote.attribution,
                        place: quote.place,
                      }) || "Source not recorded"}
                    </span>
                    <Link href={`/notes/${quote.noteId}`} aria-label={`Open: ${quote.text.slice(0, 60)}`}>
                      {quote.highlighted ? "Open the whole Quote" : "Open"}
                    </Link>
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">
              {query ? "No Quote matches that." : "Quotes you save from your books appear here."}
            </p>
          )
        }
      </Paged>
    </>
  );
}

const titleOf = (note: NoteSummary) =>
  `${kindLabel(note.kind)}: ${(note.text || note.url || "").slice(0, 60)}`;

function TrashedNotes() {
  const [removing, setRemoving] = useState<NoteSummary[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const reloadList = useRef<() => Promise<void>>(async () => {});
  const run = async (work: () => Promise<unknown>, done: string, position: number) => {
    setError(null);
    setNotice(null);
    try {
      await work();
      setNotice(done);
      setRemoving(null);
      await reloadList.current();
      focusRow(list.current, position);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <>
      {error && <Message tone="bad">{error}</Message>}
      <Notice>{notice}</Notice>
      <Paged<NotePage> path="/notes?view=trash" what="Notes in Trash">
        {({ notes }, { reload }: Resource<NotePage>, first) => (
          <>
            {notes.length > 0 ? (
              <div>
                <EmptyTrash
                  kind="notes"
                  one="Note"
                  drafts={() => draftsUnder(newKey({ kind: "note", id: "" }))}
                  onRemoved={({ removed }) => {
                    for (const id of removed) forgetDraft(newKey({ kind: "note", id }));
                  }}
                  onDone={async (count) => {
                    setNotice(`${count} ${count === 1 ? "Note was" : "Notes were"} deleted.`);
                    await first();
                    focusRow(list.current, 0, SLOW_LIST);
                  }}
                >
                  <p>
                    This cannot be undone. Essaynauts removes their highlights, earlier wording and tags too.
                    Essays and reflections keep the words they already copied. Files you downloaded, backups,
                    and library copies made before an upgrade or a restore, are not changed.
                  </p>
                </EmptyTrash>
              </div>
            ) : (
              <p className="empty quiet">Trash is empty.</p>
            )}
            <ul ref={list} tabIndex={-1} className="stack-tight focus-target">
              {notes.map((note, position) => (
                <li key={note.id} className="card row row-between">
                  <p className="grow">{titleOf(note)}</p>
                  <div className="row">
                    <Button
                      aria-label={`Restore ${titleOf(note)}`}
                      onClick={() => {
                        reloadList.current = reload;
                        void run(
                          () => api("POST", `/notes/${note.id}/restore`),
                          "The Note is restored.",
                          position,
                        );
                      }}
                    >
                      Restore
                    </Button>
                    <Button
                      kind="danger"
                      aria-label={`Delete forever ${titleOf(note)}`}
                      onClick={() => {
                        reloadList.current = reload;
                        setRemoving([note]);
                      }}
                    >
                      Delete forever
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <Dialog title="Delete forever" open={removing !== null} onClose={() => setRemoving(null)}>
              <p>
                This cannot be undone. Essaynauts removes{" "}
                {removing?.length === 1 ? "this Note" : `these ${removing?.length} Notes`} with its
                highlights, earlier wording and tags. Essays and reflections keep the words they already
                copied. Files you downloaded, backups, and library copies made before an upgrade or a restore,
                are not changed.
              </p>
              <ul className="stack-tight">
                {removing?.slice(0, 10).map((note) => (
                  <li key={note.id}>{titleOf(note)}</li>
                ))}
                {(removing?.length ?? 0) > 10 && <li>and {removing!.length - 10} more</li>}
              </ul>
              <div className="row">
                <Button onClick={() => setRemoving(null)}>Cancel</Button>
                <Button
                  kind="danger"
                  onClick={() => {
                    reloadList.current = reload;
                    const ids = removing!.map((note) => note.id);
                    void run(
                      async () => {
                        await api("POST", "/notes/delete", { ids });
                        for (const id of ids) forgetDraft(newKey({ kind: "note", id }));
                      },
                      `${ids.length} ${ids.length === 1 ? "Note was" : "Notes were"} deleted.`,
                      notes.findIndex((note) => note.id === ids[0]),
                    );
                  }}
                >
                  Delete forever
                </Button>
              </div>
            </Dialog>
          </>
        )}
      </Paged>
    </>
  );
}
