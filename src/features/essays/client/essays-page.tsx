"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TagSelect } from "@/features/library/client/tags";
import { shownDay } from "@/features/library/shared/dates";
import { newKey } from "@/features/connections/client/reflections";
import { NewPrompt, PromptCard, SavedPrompts } from "@/features/prompts/client/prompts";
import { useArrivingArt } from "@/features/worlds/client/settling";
import { draftsUnder, forgetDraft, hasDraft } from "@/ui/use-draft";
import { api, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { iconFor } from "@/app/shell/destinations";
import { Button, CancelButton, Dialog, Message, Notice, Tabs } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { EmptyTrash } from "@/ui/empty-trash";
import { FilterBar } from "@/ui/filter-bar";
import { SearchBox } from "@/ui/search-box";
import { Icon } from "@/ui/icon";
import { ActionMenu, type MenuItem } from "@/ui/menu";
import { PageHeader } from "@/features/help/client/page-header";
import { InPageTop } from "@/ui/page-top";
import { Loaded } from "@/ui/loaded";
import { rescueFocus, SLOW_LIST } from "@/ui/rescue-focus";
import { type Direction, IconSwitch, type SortOption, SortMenu, type SwitchOption } from "@/ui/switch";
import { leaveFor, useKept } from "@/ui/use-kept";
import { useTab } from "@/ui/use-tab";
import { useResource } from "@/ui/use-resource";
import {
  displayTitle,
  type Essay,
  ESSAY_SORTS,
  type EssayPage,
  type EssaySort,
  type EssaySummary,
  type EssayView,
  ESSAY_TYPES,
  typeLabel,
} from "../shared/essays";
import { EssayArtwork, missingArt } from "./essay-art";
import { type MoveName, moveEssay, moveItem, MoveQuestion, MOVES } from "./moves";
import { OutlineChoice } from "./outlines";

const EMPTY: Record<EssayView, string> = {
  active: "No essays yet. Start your first one.",
  archive: "Essays you archive will show up here.",
  trash: "Trash is empty.",
};

const SORTS: readonly SortOption<EssaySort>[] = ESSAY_SORTS.map((option) => ({
  ...option,
  icon: option.value === "recent" ? "clock" : "a-z",
  by: option.value === "recent" ? "date" : "name",
}));
type Layout = "grid" | "list";
const LAYOUTS: readonly SwitchOption<Layout>[] = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "list", label: "List", icon: "rows" },
];

const VIEWS = [
  { value: "active", label: "Essays", icon: "essay" },
  { value: "prompt", label: "New prompt", icon: "prompt" },
  { value: "saved", label: "Saved prompts", icon: "save" },
  { value: "archive", label: "Archive", icon: "archive" },
  { value: "trash", label: "Trash", icon: "trash" },
] as const;

export function EssaysPage() {
  const [view, setView] = useTab<(typeof VIEWS)[number]["value"]>("essays:view", VIEWS);
  // The small prompt is drawn once the list shows, and waits behind the other tabs with the same quote.
  const [hasPrompt, setHasPrompt] = useState(view === "active");
  if (view === "active" && !hasPrompt) setHasPrompt(true);
  const [starting, setStarting] = useState(false);
  return (
    <>
      <PageHeader
        title="Essays"
        icon={iconFor("/essays")}
        help="essays"
        actions={
          <>
            <Button icon="outline" iconOnly="Type or outline" onClick={() => setStarting(true)} />
            <Link className="button" data-kind="primary" href="/essays/new">
              <Icon name="plus" />
              <span>
                New<span className="phone-hidden"> essay</span>
              </span>
            </Link>
          </>
        }
      />
      <Tabs
        label="Essays"
        value={view}
        onChange={setView}
        options={[...VIEWS]}
        inTop
        side
        beside={hasPrompt && <PromptCard hidden={view !== "active"} />}
      >
        {view === "prompt" ? (
          <NewPrompt />
        ) : view === "saved" ? (
          <SavedPrompts />
        ) : (
          <EssayList key={view} view={view} />
        )}
      </Tabs>
      <StartDialog open={starting} onClose={() => setStarting(false)} />
    </>
  );
}

function StartDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog title="New essay" open={open} onClose={onClose}>
      <StartForm />
    </Dialog>
  );
}

function StartForm() {
  const create = useCreate();
  const router = useRouter();
  const [type, setType] = useState("");
  const [mini, setMini] = useState(false);
  const [outline, setOutline] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEntered({ busy });
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const essay = await create<Essay>("/essays", { type: type || null, mini, outline: outline || null });
      router.push(`/essays/${essay.id}`);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <>
      <OutlineChoice value={outline} onChange={setOutline} />
      <fieldset className="stack-tight">
        <legend>Essay type</legend>
        {[{ value: "", label: "No type", example: "You can choose one later." }, ...ESSAY_TYPES].map(
          (option) => (
            <label key={option.value} className="choice">
              <input
                type="radio"
                name="essay-type"
                checked={type === option.value}
                onChange={() => setType(option.value)}
              />
              <span>
                <strong>{option.label}</strong>
                <span className="choice-hint small quiet">{option.example}</span>
              </span>
            </label>
          ),
        )}
      </fieldset>
      <label className="choice">
        <input type="checkbox" checked={mini} onChange={(event) => setMini(event.target.checked)} />
        <span>
          <strong>Mini-essay</strong>
          <span className="choice-hint small quiet">Aim for about 500 words.</span>
        </span>
      </label>
      {error && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button kind="primary" busy={busy} onClick={() => void start()}>
          Start writing
        </Button>
        <CancelButton busy={busy} />
      </div>
    </>
  );
}

function EssayList({ view }: { view: EssayView }) {
  const router = useRouter();
  const [tag, setTag] = useKept(`essays:${view}:tag`, "");
  const [query, setQuery] = useKept(`essays:${view}:search`, "");
  // What the reader has typed or chosen but not yet applied.
  const [search, setSearch] = useState(query);
  const [tagChoice, setTagChoice] = useState(tag);
  const [sort, setSort] = useKept<EssaySort>("essays:sort", "recent");
  const [dir, setDir] = useKept<Direction>("essays:dir", "desc");
  const [layout, setLayout] = useKept<Layout>("essays:layout", "grid");
  const [after, setAfter] = useState<string[]>([]);
  const cursor = after.at(-1);
  const page = useResource<EssayPage>(
    `/essays?art=1&view=${view}&sort=${sort}&dir=${dir}${tag ? `&tag=${tag}` : ""}${query ? `&q=${encodeURIComponent(query)}` : ""}${cursor ? `&after=${encodeURIComponent(cursor)}` : ""}`,
    { keep: true },
  );
  const list = useRef<HTMLDivElement>(null);
  useArrivingArt(missingArt(page.data?.essays), page.reload);
  const [error, setError] = useState<string | null>(null);
  // An essay deleted from its own page says so here.
  const isLoaded = page.data !== undefined;
  const [arrival] = useKept<string | null>("essays:arrival", null);
  const [notice, setNotice] = useState(arrival);
  useEffect(() => {
    if (!arrival || !isLoaded) return;
    leaveFor("essays:arrival", null);
    rescueFocus(() => list.current);
  }, [arrival, isLoaded]);
  const [removing, setRemoving] = useState<EssaySummary[] | null>(null);
  const [asking, setAsking] = useState<{ essay: EssaySummary; name: MoveName } | null>(null);
  /** Read the list again and move focus to whatever took the removed essay's place. */
  const reload = async (position: number, frames?: number) => {
    await page.reload();
    rescueFocus(() => {
      const rows = list.current?.querySelectorAll("li") ?? [];
      const row = rows[Math.min(position, rows.length - 1)];
      return row?.querySelector<HTMLElement>("a, button") ?? list.current;
    }, frames);
  };
  const move = async (essay: EssaySummary, name: MoveName) => {
    setError(null);
    setNotice(null);
    const position = page.data?.essays.findIndex((item) => item.id === essay.id) ?? 0;
    try {
      // The essay may be open in another tab. The move still applies there, and this list reads it again.
      await moveEssay(essay.id, name);
      setNotice(`${displayTitle(essay.title)} ${MOVES[name].done}`);
      await reload(position);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const removed = async (count: number, pendingImages: number, position: number, frames?: number) => {
    const done = `${count} ${count === 1 ? "essay was" : "essays were"} deleted.`;
    setNotice(
      pendingImages
        ? `${done} One of its images is open in another program, so we’ll delete it next time you open Essaynauts.`
        : done,
    );
    await reload(position, frames);
  };
  const actions = (essay: EssaySummary): MenuItem[] => {
    const ask = (name: MoveName) => moveItem(name, () => setAsking({ essay, name }));
    if (view === "trash") {
      return [
        ask("restore"),
        {
          label: "Delete forever",
          icon: "trash",
          danger: true,
          divided: true,
          onSelect: () => setRemoving([essay]),
        },
      ];
    }
    return [
      { label: "Open", icon: "essay", onSelect: () => router.push(`/essays/${essay.id}`) },
      ask(view === "active" ? "archive" : "unarchive"),
      ask("trash"),
    ];
  };
  const restart = () => setAfter([]);
  const filtered = Boolean(query || tag);
  return (
    <>
      {error && <Message tone="bad">{error}</Message>}
      <Notice>{notice}</Notice>
      <FilterBar
        inTop
        label="Find essays"
        keep={`essays:${view}`}
        search={<SearchBox label="Search titles" value={search} onChange={setSearch} />}
        active={tag ? 1 : 0}
        onSubmit={() => {
          setQuery(search.trim());
          setTag(tagChoice);
          restart();
        }}
        onClear={
          filtered
            ? () => {
                setSearch("");
                setTagChoice("");
                setQuery("");
                setTag("");
                restart();
              }
            : undefined
        }
        end={
          <>
            <SortMenu
              value={sort}
              dir={dir}
              options={SORTS}
              onChange={(next, turned) => {
                setSort(next);
                setDir(turned);
                restart();
              }}
            />
            <IconSwitch label="View" value={layout} options={LAYOUTS} onChange={setLayout} />
          </>
        }
      >
        {view !== "trash" && <TagSelect value={tagChoice} onChange={setTagChoice} />}
      </FilterBar>
      <InPageTop slot="list">
        <p role="status" className="small quiet list-count">
          {page.data && `${page.data.total} ${page.data.total === 1 ? "essay" : "essays"}`}
        </p>
      </InPageTop>
      <Loaded resource={page} what="essays">
        {({ essays, next }) => (
          <div ref={list} tabIndex={-1} className="stack focus-target">
            {essays.length === 0 && (
              <p className="empty quiet">
                {after.length
                  ? "This page is empty. Go back to the previous page."
                  : filtered
                    ? "No essays found. Try a different title or tag."
                    : EMPTY[view]}
              </p>
            )}
            {view === "trash" && essays.length > 0 && (
              <div>
                <EmptyTrash
                  kind="essays"
                  one="essay"
                  drafts={() => draftsUnder(newKey({ kind: "essay", id: "" }))}
                  onRemoved={({ removed, creatures }) => {
                    for (const id of creatures) forgetDraft(`journal:${id}`);
                    for (const id of removed) forgetDraft(newKey({ kind: "essay", id }));
                  }}
                  onDone={async (count, pendingImages) => {
                    setAfter([]);
                    await removed(count, pendingImages, 0, SLOW_LIST);
                  }}
                >
                  <p>
                    You can’t undo this. It permanently deletes these essays, their recovery copies, and any
                    images only they use. Your notes, subjects and reflections won’t be deleted. Copies may
                    remain in your backups, downloads and previous libraries.
                  </p>
                </EmptyTrash>
              </div>
            )}
            {/* The same essays in the same order, whichever way they are shown. */}
            <ul className={`essay-${layout}`}>
              {essays.map((essay) => {
                const name = displayTitle(essay.title);
                return (
                  <li key={essay.id} className="card essay-card">
                    <h2 className="serif">
                      {view === "trash" ? (
                        name
                      ) : (
                        <Link className="card-link" href={`/essays/${essay.id}`}>
                          {name}
                        </Link>
                      )}
                    </h2>
                    <p className="essay-meta small quiet">
                      <span className="badge">{essay.state === "complete" ? "Complete" : "Draft"}</span>
                      <span>
                        {[
                          typeLabel(essay.type),
                          `${essay.wordCount} ${essay.wordCount === 1 ? "word" : "words"}`,
                          `Changed ${shownDay(essay.modifiedAt)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </p>
                    {essay.preview && <p className="essay-preview small">{essay.preview}</p>}
                    {essay.art && <EssayArtwork art={essay.art} />}
                    <ActionMenu
                      className="card-menu essay-actions"
                      label={`Actions for ${name}`}
                      items={actions(essay)}
                    />
                  </li>
                );
              })}
            </ul>
            <div className="row">
              {after.length > 0 && (
                <Button onClick={() => setAfter(after.slice(0, -1))}>Previous page</Button>
              )}
              {next && <Button onClick={() => setAfter([...after, next])}>Next page</Button>}
            </div>
          </div>
        )}
      </Loaded>
      <MoveQuestion
        essay={asking?.essay ?? null}
        name={asking?.name ?? "trash"}
        onClose={() => setAsking(null)}
        onConfirm={() => {
          if (asking) void move(asking.essay, asking.name);
        }}
      />
      <DeleteDialog
        essays={removing}
        onClose={() => setRemoving(null)}
        onDone={async (count, pendingImages) => {
          const position = page.data?.essays.findIndex((item) => item.id === removing?.[0]?.id) ?? 0;
          setRemoving(null);
          await removed(count, pendingImages, position);
        }}
      />
    </>
  );
}

interface DeleteProps {
  essays: EssaySummary[] | null;
  onClose: () => void;
  onDone: (count: number, pendingImages: number) => Promise<void>;
}

function DeleteDialog({ essays, onClose, onDone }: DeleteProps) {
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creatures = (essays ?? []).filter((essay) => essay.unlocked);
  const undecided = creatures.some((essay) => keep[essay.id] === undefined);
  const close = () => {
    setError(null);
    setKeep({});
    onClose();
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const items = essays!.map(({ id }) => ({ id, keepCreature: keep[id] ?? false }));
      const { pendingImages, creatures: gone } = await api<{ pendingImages: number; creatures: string[] }>(
        "POST",
        "/trash/delete",
        { items },
      );
      for (const id of gone) forgetDraft(`journal:${id}`);
      for (const { id } of items) forgetDraft(newKey({ kind: "essay", id }));
      await onDone(items.length, pendingImages);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Delete forever" open={essays !== null} onClose={close} busy={busy}>
      <p>
        You can’t undo this. It permanently deletes the essay, its recovery copies, and any images only it
        uses. Your notes, subjects and reflections won’t be deleted. Copies may remain in your backups,
        downloads and previous libraries.
      </p>
      {essays?.some(({ id }) => hasDraft(newKey({ kind: "essay", id }))) && (
        <p>You have an unsaved reflection on one of these essays. It will be deleted too.</p>
      )}
      <ul className="stack-tight">
        {essays?.map((essay) => (
          <li key={essay.id}>
            <strong>{displayTitle(essay.title)}</strong>
            {essay.unlocked && (
              <fieldset className="row">
                <legend className="small">Its Fauna</legend>
                {[true, false].map((value) => (
                  <label key={String(value)} className="row">
                    <input
                      type="radio"
                      name={`creature-${essay.id}`}
                      checked={keep[essay.id] === value}
                      onChange={() => setKeep({ ...keep, [essay.id]: value })}
                    />
                    {value ? "Keep in the Field Journal" : "Delete it too"}
                  </label>
                ))}
              </fieldset>
            )}
          </li>
        ))}
      </ul>
      {undecided && <p className="small quiet">First, choose what to do with each Fauna.</p>}
      {error && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button busy={busy} onClick={close}>
          Cancel
        </Button>
        <Button
          kind="danger"
          busy={busy}
          aria-disabled={undecided}
          onClick={() => {
            if (!undecided) void remove();
          }}
        >
          Delete forever
        </Button>
      </div>
    </Dialog>
  );
}

/** Opens an essay at once, blank or linked to the book or Note in the address. */
export function NewEssay() {
  const create = useCreate();
  const router = useRouter();
  const search = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const start = async () => {
    setError(null);
    try {
      const essay = await create<Essay>("/essays", {
        books: search.getAll("book"),
        noteId: search.get("note"),
      });
      router.replace(`/essays/${essay.id}`);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  useEffect(() => {
    // React may run this twice in development. One visit makes one essay.
    if (started.current) return;
    started.current = true;
    void start();
  });
  return error ? (
    <Message tone="bad">
      <p>{error}</p>
      <div>
        <Button onClick={() => void start()}>Try again</Button>
      </div>
    </Message>
  ) : (
    <p role="status" className="quiet">
      Opening a blank page…
    </p>
  );
}
