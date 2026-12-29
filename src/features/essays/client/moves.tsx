"use client";

import { refreshDesigns } from "@/features/worlds/client/design-line";
import { api } from "@/ui/api";
import { Confirm } from "@/ui/controls";
import type { IconName } from "@/ui/icon";
import type { MenuItem } from "@/ui/menu";
import { displayTitle } from "../shared/essays";

export type MoveName = "archive" | "unarchive" | "trash" | "restore";
interface Move {
  action: string;
  /** What its button says once the question is asked, when that is more exact. */
  confirm?: string;
  icon: IconName;
  title: (name: string) => string;
  text: string;
  tone: "primary" | "danger";
  done: string;
}

/** Each move asks first. Trash is the only one that takes an essay out of reach, so it alone reads as danger. */
export const MOVES: Record<MoveName, Move> = {
  archive: {
    action: "Archive",
    icon: "archive",
    title: (name) => `Archive “${name}”?`,
    text: "You can unarchive it anytime.",
    tone: "primary",
    done: "was archived.",
  },
  unarchive: {
    action: "Unarchive",
    icon: "unarchive",
    title: (name) => `Unarchive “${name}”?`,
    text: "It will go back to your essays.",
    tone: "primary",
    done: "was unarchived.",
  },
  trash: {
    action: "Delete",
    confirm: "Move to Trash",
    icon: "trash",
    title: (name) => `Delete “${name}”?`,
    text: "You can restore it from Trash, along with its links, reflections and Fauna.",
    tone: "danger",
    done: "was moved to Trash.",
  },
  restore: {
    action: "Restore",
    icon: "restore",
    title: (name) => `Restore “${name}”?`,
    text: "Its links, reflections and Fauna will come back too.",
    tone: "primary",
    done: "was restored.",
  },
};

export const moveItem = (name: MoveName, onSelect: () => void): MenuItem => ({
  label: MOVES[name].action,
  icon: MOVES[name].icon,
  onSelect,
  ...(name === "trash" && { danger: true, divided: true }),
});

export async function moveEssay(id: string, name: MoveName): Promise<void> {
  await api("POST", `/essays/${id}/move/${name}`);
  // A creature whose essay left Trash can form again. The move is done, whatever comes of that.
  if (name === "restore") refreshDesigns().catch(() => {});
}

interface MoveQuestionProps {
  essay: { title: string } | null;
  name: MoveName;
  onClose: () => void;
  onConfirm: () => void;
}

/** Ask before an essay moves. It shows while there is an essay to ask about. */
export function MoveQuestion({ essay, name, onClose, onConfirm }: MoveQuestionProps) {
  const { title, text, action, confirm, tone } = MOVES[name];
  return (
    <Confirm
      title={essay ? title(displayTitle(essay.title)) : ""}
      open={essay !== null}
      action={confirm ?? action}
      tone={tone}
      cancel="Cancel"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p>{text}</p>
    </Confirm>
  );
}
