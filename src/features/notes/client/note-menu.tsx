"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "@/ui/api";
import { Confirm } from "@/ui/controls";
import { ActionMenu } from "@/ui/menu";
import { kindLabel, type NoteSummary } from "../shared/notes";

export const noteTitle = (note: Pick<NoteSummary, "kind" | "text" | "url">) =>
  `${kindLabel(note.kind)}: ${(note.text || note.url || "").slice(0, 60)}`;

interface NoteMenuProps {
  note: NoteSummary;
  /** Says what happened, after the list was read again. */
  onDone: (result: { tone: "good" | "bad"; text: string }) => void;
}

/** What can be done with a Note from any list it appears in. */
export function NoteMenu({ note, onDone }: NoteMenuProps) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const words = note.text || note.url || "";
  const run = async (work: () => Promise<unknown>, text: string) => {
    try {
      await work();
      onDone({ tone: "good", text });
    } catch (reason) {
      onDone({ tone: "bad", text: messageOf(reason) });
    }
  };
  return (
    <>
      <ActionMenu
        className="card-menu"
        label={`Actions for ${noteTitle(note)}`}
        items={[
          {
            label: "Start an essay from this",
            icon: "essay",
            onSelect: () => router.push(`/essays/new?note=${note.id}`),
          },
          {
            label: "Copy the words",
            icon: "copy",
            onSelect: () =>
              void navigator.clipboard.writeText(words).then(
                () => onDone({ tone: "good", text: "Copied." }),
                () => onDone({ tone: "bad", text: "The browser did not allow copying." }),
              ),
          },
          { label: "Move to Trash", icon: "trash", divided: true, onSelect: () => setAsking(true) },
        ]}
      />
      <Confirm
        title="Move to Trash"
        open={asking}
        action="Move to Trash"
        tone="primary"
        onClose={() => setAsking(false)}
        onConfirm={() => void run(() => api("POST", `/notes/${note.id}/trash`), "The Note is in Trash.")}
      >
        <p>You can restore this Note from Trash. Its tags, highlights and links stay with it.</p>
      </Confirm>
    </>
  );
}
