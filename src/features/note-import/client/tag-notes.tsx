import { useState } from "react";
import { TagChips, withTags } from "@/features/library/client/tags";
import { tagKey } from "@/features/library/shared/library";
import { Button, CancelButton, Dialog } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import type { ImportNote } from "../shared/import";

export interface TagChange {
  add: string[];
  /** Keys of the tags to take off. */
  remove: ReadonlySet<string>;
}
/** Give one Note the tags it lacks and take others off. A suggested tag that the reader adds is theirs from then on. */
export function withChange({ tags, suggested }: ImportNote, { add, remove }: TagChange): Partial<ImportNote> {
  const added = new Set(add.map(tagKey));
  const own = tags.filter((name) => !remove.has(tagKey(name)));
  const has = new Set(own.map(tagKey));
  return {
    tags: [...own, ...add.filter((name) => !has.has(tagKey(name)))],
    suggested: suggested.filter((name) => !remove.has(tagKey(name)) && !added.has(tagKey(name))),
  };
}

interface TagNotesProps {
  /** The Notes to change, or null while the window is closed. */
  notes: ImportNote[] | null;
  onClose: () => void;
  onSave: (change: TagChange) => void;
}

/** Add tags to many Notes at once, or take tags off all of them. */
export function TagNotes({ notes, onClose, onSave }: TagNotesProps) {
  const total = notes?.length ?? 0;
  return (
    <Dialog
      title={`Tags for ${total} ${total === 1 ? "Note" : "Notes"}`}
      open={notes !== null}
      onClose={onClose}
    >
      {notes && <TagForm notes={notes} onSave={onSave} />}
    </Dialog>
  );
}

function TagForm({ notes, onSave }: { notes: ImportNote[]; onSave: (change: TagChange) => void }) {
  const [add, setAdd] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [remove, setRemove] = useState<ReadonlySet<string>>(new Set());
  useEntered({ dirty: add.length > 0 || text.trim() !== "" || remove.size > 0 });
  const used = new Map<string, { name: string; count: number }>();
  for (const { tags, suggested } of notes) {
    for (const [key, name] of new Map([...suggested, ...tags].map((name) => [tagKey(name), name]))) {
      used.set(key, { name, count: (used.get(key)?.count ?? 0) + 1 });
    }
  }
  const present = [...used].sort(
    ([, one], [, other]) => other.count - one.count || one.name.localeCompare(other.name),
  );
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        // A name that was typed and not added yet counts too.
        onSave({ add: withTags(add, text), remove });
      }}
    >
      <TagChips
        tags={add}
        text={text}
        onText={setText}
        onChange={(tags, next) => {
          setAdd(tags);
          if (next !== undefined) setText(next);
        }}
      />
      {present.length > 0 && (
        <fieldset className="field">
          <legend>Take off</legend>
          <div className="row import-used-tags">
            {present.map(([key, { name, count }]) => (
              <label key={key} className="row small">
                <input
                  type="checkbox"
                  checked={remove.has(key)}
                  onChange={(event) => {
                    const next = new Set(remove);
                    next[event.target.checked ? "add" : "delete"](key);
                    setRemove(next);
                  }}
                />
                <span>
                  {name} <span className="quiet">({count})</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="row">
        <Button type="submit" kind="primary">
          Save tags
        </Button>
        <CancelButton />
      </div>
    </form>
  );
}
