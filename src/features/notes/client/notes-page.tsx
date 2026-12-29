"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { newKey, Reflections } from "@/features/connections/client/reflections";
import { AllSubjects } from "@/features/connections/client/subjects-page";
import { TagSelect } from "@/features/library/client/tags";
import { api, messageOf } from "@/ui/api";
import { Button, Dialog, Field, Message, Notice, Tabs } from "@/ui/controls";
import { EmptyTrash } from "@/ui/empty-trash";
import { FilterBar } from "@/ui/filter-bar";
import { SearchBox } from "@/ui/search-box";
import { PageHeader } from "@/features/help/client/page-header";
import { focusRow, Paged } from "@/ui/paged";
import { SLOW_LIST } from "@/ui/rescue-focus";
import { Icon } from "@/ui/icon";
import { IconLink } from "@/ui/icon-link";
import { type Direction, IconSwitch, type SortOption, SortMenu, type SwitchOption } from "@/ui/switch";
import { draftsUnder, forgetDraft } from "@/ui/use-draft";
import { leaveFor, useKept } from "@/ui/use-kept";
import { useTab } from "@/ui/use-tab";
import type { Resource } from "@/ui/use-resource";
import {
  KINDS,
  type NoteKind,
  type NotePage,
  type NoteSort,
  type NoteSummary,
  type QuotePage,
} from "../shared/notes";
import { CoverToggle } from "./cover-toggle";
import { sourceLine, WordsCard } from "./note-card";
import { NoteList } from "./note-list";
import { noteTitle as titleOf } from "./note-menu";

/** The same title where it begins a line. */
const shownTitle = (note: NoteSummary) => titleOf(note).replace(/^./, (first) => first.toUpperCase());

const VIEWS = [
  { value: "all", label: "All notes", icon: "thought" },
  { value: "quotes", label: "All quotes", icon: "quote" },
  { value: "subjects", label: "All subjects", icon: "subject" },
  { value: "reflections", label: "All reflections", icon: "reflect" },
  { value: "trash", label: "Trash", icon: "trash" },
] as const;

export function NotesPage() {
  const [view, setView] = useTab<(typeof VIEWS)[number]["value"]>("notes:view", VIEWS);
  return (
    <>
      <PageHeader
        title="Notes"
        icon={iconFor("/notes")}
        help="notes"
        actions={
          <>
            <IconLink icon="paste" label="Import notes" href="/import/notes" />
            <Link
              className="button"
              data-kind="primary"
              href="/notes/new"
              data-tip="Alt+N"
              aria-keyshortcuts="Alt+N"
            >
              <Icon name="plus" />
              <span>
                New<span className="phone-hidden"> note</span>
              </span>
            </Link>
          </>
        }
      />
      <Tabs label="Notes" value={view} onChange={setView} options={[...VIEWS]} inTop side>
        {view === "all" && <AllNotes />}
        {view === "quotes" && <AllQuotes />}
        {view === "subjects" && <AllSubjects />}
        {view === "reflections" && <Reflections />}
        {view === "trash" && <TrashedNotes />}
      </Tabs>
    </>
  );
}

const START = {
  q: "",
  kind: "" as NoteKind | "",
  tag: "",
  sort: "recent" as NoteSort,
  dir: "desc" as Direction,
};

const SORT_OPTIONS = [
  { value: "recent", label: "Date changed", icon: "clock", by: "date" },
  { value: "added", label: "Date added", icon: "added", by: "date" },
] as const satisfies readonly SortOption<NoteSort>[];

type Layout = "grid" | "rows";
const LAYOUTS = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "rows", label: "List", icon: "rows" },
] as const satisfies readonly SwitchOption<Layout>[];

function AllNotes() {
  const [shown, setShown] = useKept("notes", START);
  const [layout, setLayout] = useKept<Layout>("notes:layout", "grid");
  const [filters, setFilters] = useState(shown);
  const [tagVersion, setTagVersion] = useState(0);
  const change = (next: Partial<typeof START>) => setFilters((current) => ({ ...current, ...next }));
  const active = [shown.kind, shown.tag].filter(Boolean).length;
  const filtered = Boolean(shown.q) || active > 0;
  const sortBy = (sort: NoteSort, dir: Direction) => {
    change({ sort, dir });
    setShown({ ...shown, sort, dir });
  };
  return (
    <>
      <FilterBar
        inTop
        label="Find notes"
        keep="notes"
        active={active}
        onSubmit={() => setShown(filters)}
        onClear={
          filtered
            ? () => {
                const cleared = { ...START, sort: shown.sort, dir: shown.dir };
                setFilters(cleared);
                setShown(cleared);
              }
            : undefined
        }
        search={
          <SearchBox label="Search by words or source" value={filters.q} onChange={(q) => change({ q })} />
        }
        end={
          <>
            <SortMenu value={shown.sort} dir={shown.dir} options={SORT_OPTIONS} onChange={sortBy} />
            <div className="switch-pair">
              <CoverToggle kind={shown.kind} />
              <IconSwitch label="View" value={layout} options={LAYOUTS} onChange={setLayout} />
            </div>
          </>
        }
      >
        <Field label="Type">
          {(control) => (
            <select
              {...control}
              value={filters.kind}
              onChange={(event) => change({ kind: event.target.value as NoteKind | "" })}
            >
              <option value="">Any type</option>
              {KINDS.map((kind) => (
                <option key={kind.value} value={kind.value}>
                  {kind.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TagSelect key={tagVersion} value={filters.tag} onChange={(tag) => change({ tag })} />
      </FilterBar>
      <Paged<NotePage> main path={`/notes?${new URLSearchParams(shown)}`} what="notes">
        {({ notes }, { reload }) => (
          <>
            <NoteList
              notes={notes}
              layout={layout === "grid" ? "grid" : "list-rows"}
              reload={reload}
              onTags={() => setTagVersion((version) => version + 1)}
              empty={
                filtered
                  ? "No notes found. Try a different search, or clear your filters."
                  : "Save a thought, a quote, a memory or a link. They will show up here."
              }
            />
            {shown.q && notes.length === 0 && (
              <p className="small quiet">
                <Link href="/search" onClick={() => leaveFor("search:text", shown.q)}>
                  Search your whole library
                </Link>{" "}
                for more results.
              </p>
            )}
          </>
        )}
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
        inTop
        label="Find quotes"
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
        search={<SearchBox label="Search your quotes" value={search} onChange={setSearch} />}
        end={<CoverToggle kind="quote" />}
      />
      <p className="small quiet">All your quotes and highlights, newest first.</p>
      <Paged<QuotePage> main path={`/quotes?q=${encodeURIComponent(query)}`} what="quotes">
        {({ quotes }) =>
          quotes.length ? (
            <ul className="grid">
              {quotes.map((quote) => (
                <li key={quote.id}>
                  <WordsCard
                    label={quote.highlighted ? "Highlight" : "Quote"}
                    icon="quote"
                    href={`/notes/${quote.noteId}`}
                    words={quote.text}
                    isQuoted
                    commentary={quote.comment}
                    cover={{ kind: "quote", work: quote.book }}
                    about={
                      sourceLine({
                        source: quote.book,
                        attribution: quote.attribution,
                        place: quote.place,
                      }) || "Source not recorded"
                    }
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty quiet">
              {query ? "No quotes found. Try different words." : "Quotes you save will show up here."}
            </p>
          )
        }
      </Paged>
    </>
  );
}

function TrashedNotes() {
  const [removing, setRemoving] = useState<NoteSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const reloadList = useRef<() => Promise<void>>(async () => {});
  const run = async (work: () => Promise<unknown>, done: string, position: number) => {
    setBusy(true);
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
    } finally {
      setBusy(false);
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
                  one="note"
                  drafts={() => draftsUnder(newKey({ kind: "note", id: "" }))}
                  onRemoved={({ removed }) => {
                    for (const id of removed) forgetDraft(newKey({ kind: "note", id }));
                  }}
                  onDone={async (count) => {
                    setNotice(`${count} ${count === 1 ? "note was" : "notes were"} deleted.`);
                    await first();
                    focusRow(list.current, 0, SLOW_LIST);
                  }}
                >
                  <p>
                    You can’t undo this. It permanently deletes these notes with their highlights, earlier
                    versions and tags. Quotes already in your essays and reflections won’t change. Copies may
                    remain in your backups, downloads and previous libraries.
                  </p>
                </EmptyTrash>
              </div>
            ) : (
              <p className="empty quiet">Trash is empty.</p>
            )}
            <ul ref={list} tabIndex={-1} className="stack-tight focus-target">
              {notes.map((note, position) => (
                <li key={note.id} className="card row row-between">
                  <p className="grow">{shownTitle(note)}</p>
                  <div className="row">
                    <Button
                      icon="restore"
                      iconOnly={`Restore ${titleOf(note)}`}
                      onClick={() => {
                        reloadList.current = reload;
                        void run(() => api("POST", `/notes/${note.id}/restore`), "Note restored.", position);
                      }}
                    />
                    <Button
                      kind="danger"
                      icon="trash"
                      iconOnly={`Delete forever ${titleOf(note)}`}
                      onClick={() => {
                        reloadList.current = reload;
                        setRemoving([note]);
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <Dialog
              title="Delete forever"
              open={removing !== null}
              onClose={() => setRemoving(null)}
              busy={busy}
            >
              <p>
                You can’t undo this. It permanently deletes{" "}
                {removing?.length === 1 ? "this note" : `these ${removing?.length} notes`} with any
                highlights, earlier versions and tags. Quotes already in your essays and reflections won’t
                change. Copies may remain in your backups, downloads and previous libraries.
              </p>
              <ul className="stack-tight">
                {removing?.slice(0, 10).map((note) => (
                  <li key={note.id}>{shownTitle(note)}</li>
                ))}
                {(removing?.length ?? 0) > 10 && <li>and {removing!.length - 10} more</li>}
              </ul>
              <div className="row">
                <Button busy={busy} onClick={() => setRemoving(null)}>
                  Cancel
                </Button>
                <Button
                  kind="danger"
                  busy={busy}
                  onClick={() => {
                    reloadList.current = reload;
                    const ids = removing!.map((note) => note.id);
                    void run(
                      async () => {
                        await api("POST", "/notes/delete", { ids });
                        for (const id of ids) forgetDraft(newKey({ kind: "note", id }));
                      },
                      `${ids.length} ${ids.length === 1 ? "note was" : "notes were"} deleted.`,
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
