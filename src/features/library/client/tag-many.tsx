"use client";

import { useId, useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Button, CancelButton, Dialog, Field } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Loaded } from "@/ui/loaded";
import { useResource } from "@/ui/use-resource";
import { cleanTag, MAX_TAG, type Tagged } from "../shared/library";
import type { TagList } from "./tags";

interface TagManyProps {
  kind: Tagged;
  ids: string[];
  /** Counts them as the reader knows them, such as "3 Notes". */
  count: (total: number) => string;
  /** Null while the dialog is closed. */
  way: "add" | "remove" | null;
  onClose: () => void;
  onDone: (text: string) => void;
}

/** Put one tag on everything selected, or take it off. */
export function TagMany({ way, onClose, ...props }: TagManyProps) {
  const title = `${way === "remove" ? "Remove a tag from" : "Add a tag to"} ${props.count(props.ids.length)}`;
  return (
    <Dialog title={title} open={way !== null} onClose={onClose}>
      {way && <TagForm {...props} isRemoving={way === "remove"} onClose={onClose} />}
    </Dialog>
  );
}

/** Your tags may arrive after the dialog opened, so the choice takes focus itself. */
const startHere = (select: HTMLSelectElement | null) => select?.focus();

function TagForm(props: Omit<TagManyProps, "way"> & { isRemoving: boolean }) {
  const { kind, ids, count, isRemoving, onClose, onDone } = props;
  const known = useResource<TagList>("/tags");
  const tags = known.data?.tags;
  const list = useId();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEntered({ dirty: name.trim() !== "", busy });
  const save = async () => {
    const tag = cleanTag(name);
    if (!tag) return setError(isRemoving ? "Choose a tag." : "Type a tag.");
    if (!isRemoving && tag.includes(",")) return setError("Add one tag at a time, without a comma.");
    setBusy(true);
    setError(null);
    try {
      const { changed } = await api<{ changed: number }>("POST", `/tagged/${kind}`, {
        ids,
        name: tag,
        off: isRemoving,
      });
      onClose();
      const rest = ids.length - changed;
      const others = rest > 0 ? ` ${rest} ${isRemoving ? "did not have it" : "already had it"}.` : "";
      if (!changed)
        return onDone(`“${tag}” was ${isRemoving ? "not on any of them" : "on all of them already"}.`);
      onDone(
        isRemoving
          ? `Removed “${tag}” from ${count(changed)}.${others}`
          : `Added “${tag}” to ${count(changed)}.${others}`,
      );
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  if (isRemoving && !tags?.length) {
    return (
      <Loaded resource={known} what="your tags">
        {() => <p>There are no tags yet.</p>}
      </Loaded>
    );
  }
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <Field label="Tag" error={error}>
        {(control) =>
          isRemoving ? (
            <select
              {...control}
              ref={startHere}
              value={name}
              onChange={(event) => setName(event.target.value)}
            >
              <option value="">Choose a tag</option>
              {tags?.map((tag) => (
                <option key={tag.id} value={tag.name}>
                  {tag.name}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input
                {...control}
                list={list}
                value={name}
                maxLength={MAX_TAG}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
              <datalist id={list}>
                {tags?.map((tag) => (
                  <option key={tag.id} value={tag.name} />
                ))}
              </datalist>
            </>
          )
        }
      </Field>
      <div className="row">
        <Button type="submit" kind="primary" busy={busy}>
          {isRemoving ? "Remove tag" : "Add tag"}
        </Button>
        <CancelButton busy={busy} />
      </div>
    </form>
  );
}
