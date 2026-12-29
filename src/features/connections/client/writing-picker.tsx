"use client";

import { type FormEvent, useState } from "react";
import { displayTitle, type EssayPage } from "@/features/essays/shared/essays";
import { kindLabel, type NotePage } from "@/features/notes/shared/notes";
import { Button, Dialog, Field } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Paged } from "@/ui/paged";
import { SearchBox } from "@/ui/search-box";
import type { Linkable } from "../shared/connections";

export interface Picked {
  kind: Linkable;
  id: string;
}

const KIND_LABEL: Record<Linkable, string> = { note: "Notes", essay: "Essays" };
const LISTS: Record<Linkable, string> = { note: "/notes?", essay: "/essays?" };
type AnyPage = { next: string | null } & Partial<NotePage & EssayPage>;

const itemsOf = (page: AnyPage) => [
  ...(page.notes ?? []).map((note) => ({
    id: note.id,
    title: note.text.slice(0, 200) || note.url || "",
    detail: kindLabel(note.kind),
  })),
  ...(page.essays ?? []).map((essay) => ({ id: essay.id, title: displayTitle(essay.title), detail: "" })),
];

interface PickerProps {
  kinds: Linkable[];
  /** The record being linked, which cannot be linked to itself. */
  self?: Picked;
  onPick: (picked: Picked) => void;
  onClose: () => void;
}

/** Find one Note or essay. Choosing it applies at once and closes the dialog. */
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
  // Nothing is written here. A choice closes the dialog.
  useEntered({ dirty: false });
  const choose = (id: string) => {
    onPick({ kind, id });
    onClose();
  };
  const find = (event: FormEvent) => {
    event.preventDefault();
    setQuery(search.trim());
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
        <SearchBox label="Search by words" value={search} onChange={setSearch} maxLength={120} />
      </form>
      <Paged<AnyPage> path={`${LISTS[kind]}${new URLSearchParams({ q: query })}`} what={KIND_LABEL[kind]}>
        {(page) => {
          const all = itemsOf(page);
          const items = all.filter((item) => item.id !== self?.id);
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
                    ? "The only match is the page you’re on."
                    : query
                      ? "No results. Try different words."
                      : "Nothing here yet."}
                </p>
              )}
            </>
          );
        }}
      </Paged>
    </>
  );
}
