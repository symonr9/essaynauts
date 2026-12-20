"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TagSelect } from "@/features/library/client/tags";
import { newKey } from "@/features/connections/client/reflections";
import { forgetDraft, hasDraft } from "@/ui/use-draft";
import { api, messageOf } from "@/ui/api";
import { useCreate } from "@/ui/use-create";
import { Button, Dialog, Field, Message, Notice, Tabs } from "@/ui/controls";
import { Loaded } from "@/ui/loaded";
import { rescueFocus } from "@/ui/rescue-focus";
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

const EMPTY: Record<EssayView, string> = {
  active: "Your essays will appear here. Start with a blank page.",
  archive: "Archived essays keep their status and links.",
  trash: "Trash is empty.",
};

export function EssaysPage() {
  const [view, setView] = useKept<EssayView>("essays:view", "active");
  const [starting, setStarting] = useState(false);
  return (
    <>
      <div className="row row-between">
        <h1>My essays</h1>
        <div className="row">
          <Link className="button" href="/prompts">
            Find a prompt
          </Link>
          <Button onClick={() => setStarting(true)}>Choose a type</Button>
          <Link className="button" data-kind="primary" href="/essays/new">
            New essay
          </Link>
        </div>
      </div>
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
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setError(null);
    try {
      const essay = await create<Essay>("/essays", { type: type || null, mini });
      router.push(`/essays/${essay.id}`);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return (
    <>
      <fieldset className="stack-tight">
        <legend className="visually-hidden">Essay type</legend>
        {[{ value: "", label: "No type", example: "Begin with an empty page." }, ...ESSAY_TYPES].map(
          (option) => (
            <label key={option.value} className="choice">
              <input
                type="radio"
                name="essay-type"
                checked={type === option.value}
                onChange={() => setType(option.value)}
              />
              <span>
                <strong>{option.label}</strong> <span className="small quiet">{option.example}</span>
              </span>
            </label>
          ),
        )}
      </fieldset>
      <label className="choice">
        <input type="checkbox" checked={mini} onChange={(event) => setMini(event.target.checked)} />
        <span>
          <strong>Mini-essay</strong>{" "}
          <span className="small quiet">Aim for 500 words. You can write more or remove the target.</span>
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
  const [tag, setTag] = useKept(`essays:${view}:tag`, "");
  const [query, setQuery] = useKept(`essays:${view}:search`, "");
  const [search, setSearch] = useState(query);
  const [sort, setSort] = useKept<EssaySort>("essays:sort", "recent");
  const [after, setAfter] = useState<string[]>([]);
  const cursor = after.at(-1);
  const page = useResource<EssayPage>(
    `/essays?view=${view}&sort=${sort}${tag ? `&tag=${tag}` : ""}${query ? `&q=${encodeURIComponent(query)}` : ""}${cursor ? `&after=${encodeURIComponent(cursor)}` : ""}`,
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<EssaySummary[] | null>(null);
  const list = useRef<HTMLDivElement>(null);
  /** Read the list again and move focus to whatever took the removed essay's place. */
  const reload = async (position: number) => {
    await page.reload();
    rescueFocus(() => {
      const rows = list.current?.querySelectorAll("li") ?? [];
      const row = rows[Math.min(position, rows.length - 1)];
      return row?.querySelector<HTMLElement>("a, button") ?? list.current;
    });
  };
  const move = async (essay: EssaySummary, name: string, done: string) => {
    setError(null);
    setNotice(null);
    const position = page.data?.essays.findIndex((item) => item.id === essay.id) ?? 0;
    try {
      await api("POST", `/essays/${essay.id}/move/${name}`);
      setNotice(`${displayTitle(essay.title)} ${done}`);
      await reload(position);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const actions = (essay: EssaySummary) => {
    const name = displayTitle(essay.title);
    const button = (label: string, run: () => void, danger = false) => (
      <Button key={label} kind={danger ? "danger" : undefined} aria-label={`${label}: ${name}`} onClick={run}>
        {label}
      </Button>
    );
    const trash = () => button("Move to Trash", () => void move(essay, "trash", "is in Trash."));
    if (view === "active")
      return [button("Archive", () => void move(essay, "archive", "is archived.")), trash()];
    if (view === "archive") {
      return [button("Unarchive", () => void move(essay, "unarchive", "is back with your essays.")), trash()];
    }
    return [
      button("Restore", () => void move(essay, "restore", "is restored.")),
      button("Delete forever", () => setRemoving([essay]), true),
    ];
  };
  return (
    <>
      {error && <Message tone="bad">{error}</Message>}
      <Notice>{notice}</Notice>
      {view !== "trash" && (
        <form
          role="search"
          className="filters"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search.trim());
            setAfter([]);
          }}
        >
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
          <TagSelect
            value={tag}
            onChange={(next) => {
              setTag(next);
              setAfter([]);
            }}
          />
          <Field label="Sort by">
            {(control) => (
              <select
                {...control}
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as EssaySort);
                  setAfter([]);
                }}
              >
                {ESSAY_SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button type="submit" icon="search">
            Search
          </Button>
        </form>
      )}
      {view !== "trash" && (
        <p className="small quiet">
          Moving an essay to Trash keeps its links, reflections and Fauna with it. They return if you restore
          it.
        </p>
      )}
      <Loaded resource={page} what="essays">
        {({ essays, next }) => (
          <div ref={list} tabIndex={-1} className="stack focus-target">
            {essays.length === 0 && (
              <p className="empty quiet">
                {after.length
                  ? "Nothing is left on this page. Choose Previous page to go back."
                  : query || tag
                    ? "No essay here matches. Change the title or tag, then search again."
                    : EMPTY[view]}
              </p>
            )}
            {view === "trash" && essays.length > 0 && (
              <div>
                <Button kind="danger" onClick={() => setRemoving(essays)}>
                  Delete all {essays.length} shown
                </Button>
              </div>
            )}
            <ul className="stack-tight">
              {essays.map((essay) => (
                <li key={essay.id} className="card row row-between">
                  <div className="grow">
                    <h2 className="serif">
                      {view === "trash" ? (
                        displayTitle(essay.title)
                      ) : (
                        <Link href={`/essays/${essay.id}`}>{displayTitle(essay.title)}</Link>
                      )}
                    </h2>
                    <p className="small quiet">
                      {[
                        essay.state === "complete" ? "Complete" : "Draft",
                        typeLabel(essay.type),
                        `${essay.wordCount} ${essay.wordCount === 1 ? "word" : "words"}`,
                        `Changed ${new Date(essay.modifiedAt).toLocaleDateString()}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="row">{actions(essay)}</div>
                </li>
              ))}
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
      <DeleteDialog
        essays={removing}
        onClose={() => setRemoving(null)}
        onDone={async (count, pendingImages) => {
          const position = page.data?.essays.findIndex((item) => item.id === removing?.[0]?.id) ?? 0;
          setRemoving(null);
          const done = `${count} ${count === 1 ? "essay was" : "essays were"} deleted.`;
          setNotice(
            pendingImages
              ? `${done} Another program is using an image from it. Essaynauts will remove that file at the next start.`
              : done,
          );
          await reload(position);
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
        essay. Files you downloaded, and library copies made before an upgrade, are not changed.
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
