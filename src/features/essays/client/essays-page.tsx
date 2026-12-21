"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TagSelect } from "@/features/library/client/tags";
import { newKey } from "@/features/connections/client/reflections";
import { draftsUnder, forgetDraft, hasDraft } from "@/ui/use-draft";
import { api, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { iconFor } from "@/app/shell/destinations";
import { Button, Confirm, Dialog, Field, Message, Notice, Tabs } from "@/ui/controls";
import { EmptyTrash } from "@/ui/empty-trash";
import { FilterBar } from "@/ui/filter-bar";
import { Icon, type IconName } from "@/ui/icon";
import { ActionMenu, type MenuItem } from "@/ui/menu";
import { PageHeader } from "@/features/help/client/page-header";
import { Loaded } from "@/ui/loaded";
import { SLOW_LIST } from "@/ui/paged";
import { rescueFocus } from "@/ui/rescue-focus";
import { IconSwitch, type SwitchOption } from "@/ui/switch";
import { useKept } from "@/ui/use-kept";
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
import { OutlineChoice } from "./outlines";

const EMPTY: Record<EssayView, string> = {
  active: "Your essays will appear here. Start with a blank page.",
  archive: "Archived essays keep their status and links.",
  trash: "Trash is empty.",
};

const SORTS: readonly SwitchOption<EssaySort>[] = ESSAY_SORTS.map((option) => ({
  ...option,
  icon: option.value === "recent" ? "clock" : "a-z",
}));
type Layout = "grid" | "list";
const LAYOUTS: readonly SwitchOption<Layout>[] = [
  { value: "grid", label: "Grid", icon: "grid" },
  { value: "list", label: "List", icon: "rows" },
];

type MoveName = "archive" | "unarchive" | "trash" | "restore";
interface Move {
  action: string;
  icon: IconName;
  title: (name: string) => string;
  text: string;
  tone: "primary" | "danger";
  done: string;
}
/** Each move asks first. Trash is the only one that takes an essay out of reach, so it alone reads as danger. */
const MOVES: Record<MoveName, Move> = {
  archive: {
    action: "Archive",
    icon: "archive",
    title: (name) => `Archive "${name}"?`,
    text: "Archived essays keep their status and links. You can unarchive it at any time.",
    tone: "primary",
    done: "is archived.",
  },
  unarchive: {
    action: "Unarchive",
    icon: "unarchive",
    title: (name) => `Unarchive "${name}"?`,
    text: "It goes back to your essays with its status and links.",
    tone: "primary",
    done: "is back with your essays.",
  },
  trash: {
    action: "Move to Trash",
    icon: "trash",
    title: (name) => `Move "${name}" to Trash?`,
    text: "Trash keeps its links, reflections and Fauna with it. They return if you restore it.",
    tone: "danger",
    done: "is in Trash.",
  },
  restore: {
    action: "Restore",
    icon: "restore",
    title: (name) => `Restore "${name}"?`,
    text: "It comes back with its links, reflections and Fauna.",
    tone: "primary",
    done: "is restored.",
  },
};

export function EssaysPage() {
  const [view, setView] = useKept<EssayView>("essays:view", "active");
  const [starting, setStarting] = useState(false);
  return (
    <>
      <PageHeader
        title="My essays"
        icon={iconFor("/essays")}
        help="essays"
        actions={
          <>
            <Link className="button" href="/prompts">
              Find a prompt
            </Link>
            <Button onClick={() => setStarting(true)}>Type or outline</Button>
            <Link className="button" data-kind="primary" href="/essays/new">
              <Icon name="plus" />
              New essay
            </Link>
          </>
        }
      />
      <Tabs
        label="Essays"
        value={view}
        onChange={setView}
        options={[
          { value: "active", label: "Essays" },
          { value: "archive", label: "Archive" },
          { value: "trash", label: "Trash" },
        ]}
      >
        <EssayList key={view} view={view} />
      </Tabs>
      <StartDialog open={starting} onClose={() => setStarting(false)} />
    </>
  );
}

function StartDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog title="New essay" open={open} onClose={onClose}>
      <StartForm onClose={onClose} />
    </Dialog>
  );
}

function StartForm({ onClose }: { onClose: () => void }) {
  const create = useCreate();
  const router = useRouter();
  const [type, setType] = useState("");
  const [mini, setMini] = useState(false);
  const [outline, setOutline] = useState("");
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setError(null);
    try {
      const essay = await create<Essay>("/essays", { type: type || null, mini, outline: outline || null });
      router.push(`/essays/${essay.id}`);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <>
      <OutlineChoice value={outline} onChange={setOutline} />
      <fieldset className="stack-tight">
        <legend>Essay type</legend>
        {[{ value: "", label: "No type", example: "Decide later, or never." }, ...ESSAY_TYPES].map(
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
          <span className="choice-hint small quiet">
            Aim for 500 words. You can write more or remove the target.
          </span>
        </span>
      </label>
      {error && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button kind="primary" onClick={() => void start()}>
          Start writing
        </Button>
        <Button onClick={onClose}>Cancel</Button>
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
  const [layout, setLayout] = useKept<Layout>("essays:layout", "grid");
  const [after, setAfter] = useState<string[]>([]);
  const cursor = after.at(-1);
  const page = useResource<EssayPage>(
    `/essays?view=${view}&sort=${sort}${tag ? `&tag=${tag}` : ""}${query ? `&q=${encodeURIComponent(query)}` : ""}${cursor ? `&after=${encodeURIComponent(cursor)}` : ""}`,
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<EssaySummary[] | null>(null);
  const [asking, setAsking] = useState<{ essay: EssaySummary; name: MoveName } | null>(null);
  const list = useRef<HTMLDivElement>(null);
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
      await api("POST", `/essays/${essay.id}/move/${name}`);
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
        ? `${done} Another program is using an image from it. Essaynauts will remove that file at the next start.`
        : done,
    );
    await reload(position, frames);
  };
  const actions = (essay: EssaySummary): MenuItem[] => {
    const ask = (name: MoveName, more: Partial<MenuItem> = {}): MenuItem => ({
      label: MOVES[name].action,
      icon: MOVES[name].icon,
      onSelect: () => setAsking({ essay, name }),
      ...more,
    });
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
      ask("trash", { danger: true, divided: true }),
    ];
  };
  const restart = () => setAfter([]);
  const filtered = Boolean(query || tag);
  const asked = asking && MOVES[asking.name];
  return (
    <>
      {error && <Message tone="bad">{error}</Message>}
      <Notice>{notice}</Notice>
      <FilterBar
        label="Find essays"
        keep={`essays:${view}`}
        search={
          <Field label="Search titles">
            {(control) => (
              <input
                {...control}
                type="search"
                maxLength={200}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </Field>
        }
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
            <IconSwitch
              label="Sort"
              value={sort}
              options={SORTS}
              onChange={(next) => {
                setSort(next);
                restart();
              }}
            />
            <IconSwitch label="View" value={layout} options={LAYOUTS} onChange={setLayout} />
          </>
        }
      >
        {view !== "trash" && <TagSelect value={tagChoice} onChange={setTagChoice} />}
      </FilterBar>
      <Loaded resource={page} what="essays">
        {({ essays, next }) => (
          <div ref={list} tabIndex={-1} className="stack focus-target">
            {essays.length === 0 && (
              <p className="empty quiet">
                {after.length
                  ? "Nothing is left on this page. Choose Previous page to go back."
                  : filtered
                    ? "No essay here matches. Change the title or tag, then search again."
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
                    This cannot be undone. Essaynauts removes their text, recovery copies, links, tags and
                    images no other essay uses. Linked Notes and subjects stay. Files you downloaded, backups,
                    and library copies made before an upgrade or a restore, are not changed.
                  </p>
                </EmptyTrash>
              </div>
            )}
            {/* The same essays in the same order, whichever way they are shown. */}
            <ul className={`essay-${layout}`}>
              {essays.map((essay) => {
                const name = displayTitle(essay.title);
                return (
                  <li key={essay.id} className="essay-card">
                    <h2 className="serif">
                      {view === "trash" ? name : <Link href={`/essays/${essay.id}`}>{name}</Link>}
                    </h2>
                    <p className="essay-meta small quiet">
                      <span className="badge">{essay.state === "complete" ? "Complete" : "Draft"}</span>
                      <span>
                        {[
                          typeLabel(essay.type),
                          `${essay.wordCount} ${essay.wordCount === 1 ? "word" : "words"}`,
                          `Changed ${new Date(essay.modifiedAt).toLocaleDateString()}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </p>
                    <ActionMenu
                      className="essay-actions"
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
      <Confirm
        title={asking && asked ? asked.title(displayTitle(asking.essay.title)) : ""}
        open={asking !== null}
        action={asked?.action ?? ""}
        tone={asked?.tone ?? "primary"}
        cancel="Keep it here"
        onClose={() => setAsking(null)}
        onConfirm={() => {
          if (asking) void move(asking.essay, asking.name);
        }}
      >
        <p>{asked?.text}</p>
      </Confirm>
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
  const [error, setError] = useState<string | null>(null);
  const creatures = (essays ?? []).filter((essay) => essay.unlocked);
  const undecided = creatures.some((essay) => keep[essay.id] === undefined);
  const close = () => {
    setError(null);
    setKeep({});
    onClose();
  };
  const remove = async () => {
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
    }
  };
  return (
    <Dialog title="Delete forever" open={essays !== null} onClose={close}>
      <p>
        This cannot be undone. Essaynauts removes the text, its recovery copies and images no other essay
        uses. Its links and tags go too. Linked Notes and subjects stay, and your reflections stay without the
        essay. Files you downloaded, backups, and library copies made before an upgrade or a restore, are not
        changed.
      </p>
      {essays?.some(({ id }) => hasDraft(newKey({ kind: "essay", id }))) && (
        <p>A reflection you began on one of these essays was not saved. It goes too.</p>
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
                    {value ? "Keep in the Field Journal" : "Remove it too"}
                  </label>
                ))}
              </fieldset>
            )}
          </li>
        ))}
      </ul>
      {undecided && <p className="small quiet">Choose what happens to each Fauna first.</p>}
      {error && <Message tone="bad">{error}</Message>}
      <div className="row">
        <Button onClick={close}>Cancel</Button>
        <Button
          kind="danger"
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
        <Button onClick={() => void start()}>Retry</Button>
      </div>
    </Message>
  ) : (
    <p role="status" className="quiet">
      Opening a blank page…
    </p>
  );
}
