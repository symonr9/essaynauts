"use client";

import { useRouter } from "next/navigation";
import { ActionMenu } from "@/ui/menu";
import { kindLabel, type NoteSummary } from "../shared/notes";

export const noteTitle = (note: Pick<NoteSummary, "kind" | "text" | "url">) =>
  `${kindLabel(note.kind).toLowerCase()}: ${(note.text || note.url || "").slice(0, 60)}`;

interface NoteMenuProps {
  note: NoteSummary;
  /** Says what happened. */
  onDone: (result: { tone: "good" | "bad"; text: string }) => void;
  onTrash: () => void;
}

/** What can be done with a Note from any list it appears in. */
export function NoteMenu({ note, onDone, onTrash }: NoteMenuProps) {
  const router = useRouter();
  const words = note.text || note.url || "";
  return (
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
              () => onDone({ tone: "bad", text: "Your browser blocked copying." }),
            ),
        },
        { label: "Move to Trash", icon: "trash", divided: true, onSelect: onTrash },
      ]}
    />
  );
}
