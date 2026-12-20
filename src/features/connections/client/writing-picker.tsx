"use client";

import { type FormEvent, useState } from "react";
import { displayTitle, type EssayPage } from "@/features/essays/shared/essays";
import { kindLabel, type NotePage } from "@/features/notes/shared/notes";
import { api, messageOf } from "@/ui/api";
import { Button, Dialog, Field, Message } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import { cleanName, type Linkable, nameKey, type Subject, type SubjectPage } from "../shared/connections";

export interface Picked {
  kind: Linkable;
  id: string;
}

const KIND_LABEL: Record<Linkable, string> = { note: "Notes", essay: "Essays", subject: "Subjects" };
const LISTS: Record<Linkable, string> = { note: "/notes?", essay: "/essays?", subject: "/subjects?" };
type AnyPage = { next: string | null } & Partial<NotePage & EssayPage & SubjectPage>;

const itemsOf = (page: AnyPage) => [
  ...(page.notes ?? []).map((note) => ({
    id: note.id,
    title: note.text.slice(0, 200) || note.url || "",
    detail: kindLabel(note.kind),
  })),
  ...(page.essays ?? []).map((essay) => ({ id: essay.id, title: displayTitle(essay.title), detail: "" })),
  ...(page.subjects ?? []).map((subject) => ({ id: subject.id, title: subject.name, detail: "" })),
];

interface PickerProps {
  kinds: Linkable[];
  /** The record being linked, which cannot be linked to itself. */
  self?: Picked;
  onPick: (picked: Picked) => void;
  onClose: () => void;
}

/** Find one Note, essay or subject. Choosing it applies at once and closes the dialog. */
export function WritingPicker({ title, open, ...props }: PickerProps & { title: string; open: boolean }) {
  return (
    <Dialog title={title} open={open} onClose={props.onClose}>
      <Picker {...props} />
    </Dialog>
  );
}

function Picker({ kinds, self, onPick, onClose }: PickerProps) {
  const [kind, setKind] = useState(kinds[0]!);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const choose = (id: string) => {
    onPick({ kind, id });
    onClose();
  };
  const create = async (name: string) => {
    setError(null);
    try {
      choose((await api<Subject>("POST", "/subjects", { name })).id);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const find = (event: FormEvent) => {
    event.preventDefault();
    setQuery(cleanName(search));
  };
  return (
    <>
      <form className="row row-end" onSubmit={find}>
        {kinds.length > 1 && (
          <Field label="Look in">
            {(control) => (
              <select {...control} value={kind} onChange={(event) => setKind(event.target.value as Linkable)}>
                {kinds.map((option) => (
                  <option key={option} value={option}>
                    {KIND_LABEL[option]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="Find words">
          {(control) => (
            <input
              {...control}
              type="search"
              autoComplete="off"
              maxLength={120}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" icon="search">
          Search
        </Button>
      </form>
      {error && <Message tone="bad">{error}</Message>}
      <Paged<AnyPage> path={`${LISTS[kind]}${new URLSearchParams({ q: query })}`} what={KIND_LABEL[kind]}>
        {(page) => {
          const all = itemsOf(page);
          const items = all.filter((item) => item.id !== self?.id);
          const isNew =
            kind === "subject" && query && !all.some((item) => nameKey(item.title) === nameKey(query));
          return (
            <>
              {items.length > 0 ? (
                <ul className="stack-tight">
                  {items.map((item) => (
                    <li key={item.id}>
                      <Button className="button-wide" onClick={() => choose(item.id)}>
                        <span className="clamp">
                          {item.detail && <span className="quiet">{item.detail} · </span>}
                          {item.title}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="quiet">
                  {all.length
                    ? "The only match is the one you are linking from."
                    : query
                      ? "Nothing matches that."
                      : kind === "subject"
                        ? "Type a name and search to add your first subject."
                        : "Nothing here yet."}
                </p>
              )}
              {isNew && (
                <div>
                  <Button icon="plus" onClick={() => void create(query)}>
                    Add the subject “{query}”
                  </Button>
                </div>
              )}
            </>
          );
        }}
      </Paged>
    </>
  );
}
